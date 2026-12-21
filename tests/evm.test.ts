import { describe, it, expect } from "vitest";
import {
  PROGRAMS, runTx, validateGasLimit, memoryCost, sstoreCost, bytecodeHex, INTRINSIC_GAS, TX_GAS_CAP, WORD,
} from "../src/widgets/evm/evm";

// 玩具 EVM：只实现 STOP、ADD、MUL、SUB、PUSH0、PUSH1、DUP1、MLOAD、MSTORE、SLOAD、SSTORE、REVERT。
// gas 数值按截至 2026-12 主网规则（Berlin 的 EIP-2929 冷/热访问 + Istanbul 的 EIP-2200 SSTORE 计价 + London 的 EIP-3529）。

const prog = (id: string) => {
  const p = PROGRAMS.find((x) => x.id === id);
  if (!p) throw new Error(`no program ${id}`);
  return p;
};
const last = <T,>(xs: T[]) => xs[xs.length - 1];

describe("constants", () => {
  it("intrinsic gas is 21000; per-transaction cap is 2^24 (EIP-7825)", () => {
    expect(INTRINSIC_GAS).toBe(21000);
    expect(TX_GAS_CAP).toBe(2 ** 24);
    expect(TX_GAS_CAP).toBe(16_777_216);
  });
});

describe("memory expansion cost 3w + floor(w²/512)", () => {
  it("first word costs 3, 32 words cost 98, 1024 words cost 5120", () => {
    expect(memoryCost(0)).toBe(0);
    expect(memoryCost(1)).toBe(3);
    expect(memoryCost(32)).toBe(3 * 32 + 2);
    expect(memoryCost(1024)).toBe(3 * 1024 + 2048);
  });
});

describe("SSTORE pricing (EIP-2200 + EIP-2929)", () => {
  it("0 → nonzero on a cold slot: 20000 + 2100", () => {
    expect(sstoreCost({ original: 0n, current: 0n, next: 1n, cold: true })).toBe(22100);
  });
  it("0 → nonzero on a warm slot: 20000", () => {
    expect(sstoreCost({ original: 0n, current: 0n, next: 1n, cold: false })).toBe(20000);
  });
  it("nonzero → other nonzero, warm: 2900; cold: 5000", () => {
    expect(sstoreCost({ original: 5n, current: 5n, next: 6n, cold: false })).toBe(2900);
    expect(sstoreCost({ original: 5n, current: 5n, next: 6n, cold: true })).toBe(5000);
  });
  it("writing the same value back: 100 (warm read price)", () => {
    expect(sstoreCost({ original: 5n, current: 5n, next: 5n, cold: false })).toBe(100);
  });
  it("slot already changed earlier in this transaction: 100", () => {
    expect(sstoreCost({ original: 0n, current: 7n, next: 8n, cold: false })).toBe(100);
  });
});

describe("bytecode", () => {
  it("counter program is 5F 54 60 01 01 5F 55 00", () => {
    expect(bytecodeHex(prog("counter0").code)).toBe("5f546001015f5500");
  });
  it("PUSH1 takes two bytes, so PCs go 0,1,2,4,5,6,7", () => {
    const t = runTx(prog("counter0"), 100000);
    const pcs = t.steps.slice(1).map((s) => s.pcBefore);
    expect(pcs).toEqual([0, 1, 2, 4, 5, 6, 7]);
  });
});

describe("pure arithmetic (2 + 3) × 4", () => {
  it("leaves 20 on the stack and costs 3+3+3+3+5 = 17 gas", () => {
    const t = runTx(prog("calc"), 30000);
    const end = last(t.steps);
    expect(end.status).toBe("stopped");
    expect(end.stack).toEqual([20n]);
    expect(t.execGas).toBe(17);
    expect(t.totalGas).toBe(21000 + 17);
  });
});

describe("counter +1 when slot 0 holds 0", () => {
  it("costs 2 + 2100 + 3 + 3 + 2 + 20000 = 22110 execution gas", () => {
    const t = runTx(prog("counter0"), 100000);
    expect(last(t.steps).status).toBe("stopped");
    expect(t.execGas).toBe(22110);
    expect(t.totalGas).toBe(43110);
    expect(t.finalStorage.get(0n)).toBe(1n);
  });
  it("SLOAD is cold (2100) and makes the slot warm, so SSTORE pays no cold surcharge", () => {
    const t = runTx(prog("counter0"), 100000);
    const costs = t.steps.slice(1).map((s) => s.cost);
    expect(costs).toEqual([2, 2100, 3, 3, 2, 20000, 0]);
  });
  it("gas limit exactly 43110 succeeds; 43109 runs out of gas and rolls back", () => {
    expect(last(runTx(prog("counter0"), 43110).steps).status).toBe("stopped");
    const t = runTx(prog("counter0"), 43109);
    const end = last(t.steps);
    expect(end.status).toBe("oog");
    expect(t.totalGas).toBe(43109); // 全部扣光
    expect(t.finalStorage.get(0n) ?? 0n).toBe(0n); // 存储回滚
  });
  it("gas limit 30000: fails at SSTORE (the 6th instruction)", () => {
    const t = runTx(prog("counter0"), 30000);
    const end = last(t.steps);
    expect(end.status).toBe("oog");
    expect(end.failedOp).toBe("SSTORE");
    expect(t.totalGas).toBe(30000);
  });
});

describe("counter +1 when slot 0 already holds 5", () => {
  it("SSTORE costs 2900, total execution 5010, slot becomes 6", () => {
    const t = runTx(prog("counter5"), 100000);
    expect(t.execGas).toBe(2 + 2100 + 3 + 3 + 2 + 2900);
    expect(t.execGas).toBe(5010);
    expect(t.finalStorage.get(0n)).toBe(6n);
  });
});

describe("memory vs storage", () => {
  it("MSTORE of one word costs 3 + 3 (expansion); SSTORE of same value costs 22100", () => {
    const t = runTx(prog("memory"), 100000);
    const costs = t.steps.slice(1).map((s) => s.cost);
    expect(costs).toEqual([3, 2, 6, 3, 2, 22100, 0]);
    expect(t.execGas).toBe(22116);
    const end = last(t.steps);
    expect(end.memory.length).toBe(WORD);
    expect(end.memory[WORD - 1]).toBe(0x2a);
    expect(t.finalStorage.get(0n)).toBe(42n);
  });
});

describe("REVERT", () => {
  it("undoes the storage write but charges only the gas used so far", () => {
    const t = runTx(prog("revert"), 100000);
    const end = last(t.steps);
    expect(end.status).toBe("reverted");
    expect(t.execGas).toBe(3 + 2 + 22100 + 2 + 2 + 0);
    expect(t.totalGas).toBe(21000 + 22109);
    expect(t.finalStorage.get(0n) ?? 0n).toBe(0n);
    // 执行过程中存储确实被写过
    expect(t.steps.some((s) => s.storage.get(0n) === 7n)).toBe(true);
  });
});

describe("256-bit words wrap around", () => {
  it("SUB 0 − 1 gives 2^256 − 1", () => {
    const t = runTx(prog("wrap"), 30000);
    expect(last(t.steps).stack).toEqual([2n ** 256n - 1n]);
  });
});

describe("validateGasLimit", () => {
  it("accepts integers in [21000, 2^24]", () => {
    expect(validateGasLimit("21000")).toEqual({ ok: true, value: 21000 });
    expect(validateGasLimit(" 50,000 ")).toEqual({ ok: true, value: 50000 });
    expect(validateGasLimit("16777216")).toEqual({ ok: true, value: 16777216 });
  });
  it("rejects empty, non-numbers, decimals, too small, too large with Chinese messages", () => {
    for (const bad of ["", "abc", "21000.5", "-5", "20999", "16777217", "1e9"]) {
      const r = validateGasLimit(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
