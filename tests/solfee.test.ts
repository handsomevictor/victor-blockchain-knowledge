import { describe, it, expect } from "vitest";
import {
  solanaFee,
  parseIntField,
  hotQueue,
  formatSol,
  usd,
  LAMPORTS_PER_SIGNATURE,
  MAX_TX_CU,
} from "../src/widgets/solfee/solfee";

describe("solanaFee", () => {
  it("one signature, no priority fee: 5000 lamports, half burned", () => {
    const f = solanaFee({ signatures: 1, cuLimit: 200_000, cuPrice: 0 });
    expect(f).toEqual({ base: 5000n, priority: 0n, total: 5000n, burned: 2500n, toLeader: 2500n });
  });
  it("priority fee = CU price (micro-lamports) × CU limit ÷ 10⁶", () => {
    // 200,000 CU × 10,000 micro-lamports = 2×10⁹ micro-lamports = 2000 lamports
    const f = solanaFee({ signatures: 1, cuLimit: 200_000, cuPrice: 10_000 });
    expect(f.priority).toBe(2000n);
    expect(f.total).toBe(7000n);
    expect(f.burned).toBe(2500n);
    expect(f.toLeader).toBe(4500n);
  });
  it("rounds the priority fee up to a whole lamport", () => {
    // 1 CU × 1 micro-lamport = 0.000001 lamport → 1 lamport
    expect(solanaFee({ signatures: 1, cuLimit: 1, cuPrice: 1 }).priority).toBe(1n);
    // 300,000 × 3 = 900,000 micro → 0.9 → 1
    expect(solanaFee({ signatures: 1, cuLimit: 300_000, cuPrice: 3 }).priority).toBe(1n);
    // 1,400,000 × 1,000,000 = 1.4×10¹² micro = 1,400,000 lamports
    expect(solanaFee({ signatures: 1, cuLimit: MAX_TX_CU, cuPrice: 1_000_000 }).priority).toBe(1_400_000n);
  });
  it("base fee scales with signatures; burn is half of the base fee only", () => {
    const f = solanaFee({ signatures: 3, cuLimit: 100_000, cuPrice: 50_000 });
    expect(f.base).toBe(3n * LAMPORTS_PER_SIGNATURE);
    expect(f.priority).toBe(5000n);
    expect(f.burned).toBe(7500n);
    expect(f.toLeader).toBe(7500n + 5000n);
    expect(f.burned + f.toLeader).toBe(f.total);
  });
});

describe("parseIntField", () => {
  it("accepts integers with optional commas inside the range", () => {
    expect(parseIntField("200,000", 1, MAX_TX_CU, "CU 上限")).toEqual({ ok: true, value: 200000 });
    expect(parseIntField(" 7 ", 1, 10, "签名数")).toEqual({ ok: true, value: 7 });
  });
  it("rejects bad input with Chinese messages", () => {
    for (const bad of ["", "abc", "-1", "1.5", "0", "1e3", "1400001"]) {
      const r = parseIntField(bad, 1, MAX_TX_CU, "CU 上限");
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe("hotQueue (local fee market toy model)", () => {
  it("per-block capacity for one hot account = floor(account cap / CU per tx)", () => {
    const q = hotQueue({ competitors: 0, maxPrice: 0, myPrice: 0, cuPerTx: 200_000, accountCap: 12_000_000 });
    expect(q.perBlock).toBe(60);
    expect(q.rank).toBe(0);
    expect(q.block).toBe(1);
  });
  it("counts competitors who bid at least as much as me (ties go to them)", () => {
    // 100 competitors bid 0, 1000, 2000, …, 99,000 (evenly spaced from 0 to maxPrice)
    const q = hotQueue({ competitors: 100, maxPrice: 99_000, myPrice: 50_000, cuPerTx: 200_000, accountCap: 12_000_000 });
    expect(q.rank).toBe(50); // 50,000 … 99,000
    expect(q.block).toBe(1); // 50 ahead < 60 per block
    const low = hotQueue({ competitors: 100, maxPrice: 99_000, myPrice: 0, cuPerTx: 200_000, accountCap: 12_000_000 });
    expect(low.rank).toBe(100);
    expect(low.block).toBe(2); // 100 ahead → second block
  });
  it("a bigger transaction fits fewer times per block", () => {
    const q = hotQueue({ competitors: 30, maxPrice: 1000, myPrice: 0, cuPerTx: 1_000_000, accountCap: 12_000_000 });
    expect(q.perBlock).toBe(12);
    expect(q.block).toBe(Math.floor(30 / 12) + 1);
  });
});

describe("formatting", () => {
  it("formats lamports as SOL without exponent notation", () => {
    expect(formatSol(5000n)).toBe("0.000005");
    expect(formatSol(2_039_280n)).toBe("0.00203928");
    expect(formatSol(1_000_000_000n)).toBe("1");
    expect(formatSol(0n)).toBe("0");
  });
  it("converts to dollars at an assumed price", () => {
    expect(usd(5000n, 200)).toBe("$0.001");
    expect(usd(2_039_280n, 150)).toBe("$0.306");
    expect(usd(1n, 100)).toBe("<$0.001");
  });
});

import { feeV1, microPerCu, ACCOUNT_CU_CAP, BLOCK_CU_LIMIT } from "../src/widgets/solfee/solfee";

describe("v1 transactions: priority fee written as a lamport total", () => {
  it("base fee unchanged, priority fee taken as given", () => {
    expect(feeV1({ signatures: 1, priorityLamports: 2000 })).toEqual({ base: 5000n, priority: 2000n, total: 7000n, burned: 2500n, toLeader: 4500n });
  });
  it("same bid per CU as the legacy form when the totals match", () => {
    const legacy = solanaFee({ signatures: 1, cuLimit: 200_000, cuPrice: 10_000 });
    expect(microPerCu(legacy.priority, 200_000)).toBe(10_000);
    expect(microPerCu(2000n, 200_000)).toBe(10_000);
    expect(microPerCu(0n, 200_000)).toBe(0);
  });
});

describe("limits at 200 ms slots (Agave slot_params, as of 2026-12)", () => {
  it("block 50M CU, one writable account 20M CU", () => {
    expect(BLOCK_CU_LIMIT).toBe(50_000_000);
    expect(ACCOUNT_CU_CAP).toBe(20_000_000);
    expect(hotQueue({ competitors: 0, maxPrice: 0, myPrice: 0, cuPerTx: 200_000, accountCap: ACCOUNT_CU_CAP }).perBlock).toBe(100);
  });
});
