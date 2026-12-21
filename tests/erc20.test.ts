import { describe, it, expect } from "vitest";
import { initial, apply, parseAmount, MAX_UINT, type Action, type State } from "../src/widgets/erc20/erc20";

// 玩具 ERC-20：角色只用名字（Alice、Bob、DEX 合约、骗子合约），没有任何真实地址。

const run = (s: State, ...acts: Action[]) => {
  let cur = s;
  for (const a of acts) {
    const r = apply(cur, a);
    if (!r.ok) throw new Error(r.error);
    cur = r.state;
  }
  return cur;
};

describe("initial state", () => {
  it("Alice holds 1000, nobody has any allowance", () => {
    const s = initial();
    expect(s.balances.Alice).toBe(1000n);
    expect(s.balances.DEX + s.balances.Scam + s.balances.Bob).toBe(0n);
    expect(s.allowances.Alice.DEX).toBe(0n);
  });
});

describe("transfer", () => {
  it("moves tokens and emits a Transfer event", () => {
    const s = run(initial(), { kind: "transfer", from: "Alice", to: "Bob", amount: 100n });
    expect(s.balances.Alice).toBe(900n);
    expect(s.balances.Bob).toBe(100n);
    expect(s.events[s.events.length - 1]).toMatchObject({ name: "Transfer", from: "Alice", to: "Bob", amount: 100n });
  });
  it("fails when balance is insufficient", () => {
    const r = apply(initial(), { kind: "transfer", from: "Alice", to: "Bob", amount: 1001n });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("余额不足");
  });
});

describe("approve + transferFrom", () => {
  it("approve only records an allowance; balances do not move", () => {
    const s = run(initial(), { kind: "approve", owner: "Alice", spender: "DEX", amount: 300n });
    expect(s.allowances.Alice.DEX).toBe(300n);
    expect(s.balances.Alice).toBe(1000n);
    expect(s.events[s.events.length - 1]).toMatchObject({ name: "Approval", from: "Alice", to: "DEX", amount: 300n });
  });
  it("transferFrom spends the allowance", () => {
    const s = run(
      initial(),
      { kind: "approve", owner: "Alice", spender: "DEX", amount: 300n },
      { kind: "transferFrom", spender: "DEX", from: "Alice", to: "DEX", amount: 200n },
    );
    expect(s.balances.Alice).toBe(800n);
    expect(s.balances.DEX).toBe(200n);
    expect(s.allowances.Alice.DEX).toBe(100n);
  });
  it("transferFrom beyond the allowance fails, state unchanged", () => {
    const s0 = run(initial(), { kind: "approve", owner: "Alice", spender: "DEX", amount: 100n });
    const r = apply(s0, { kind: "transferFrom", spender: "DEX", from: "Alice", to: "DEX", amount: 101n });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("授权额度不足");
  });
  it("a spender without allowance cannot take anything", () => {
    const r = apply(initial(), { kind: "transferFrom", spender: "Scam", from: "Alice", to: "Scam", amount: 1n });
    expect(r.ok).toBe(false);
  });
  it("approve overwrites the old allowance (it does not add)", () => {
    const s = run(
      initial(),
      { kind: "approve", owner: "Alice", spender: "DEX", amount: 300n },
      { kind: "approve", owner: "Alice", spender: "DEX", amount: 50n },
    );
    expect(s.allowances.Alice.DEX).toBe(50n);
  });
});

describe("unlimited approval", () => {
  it("MAX_UINT is 2^256 − 1 and is not decreased by transferFrom", () => {
    expect(MAX_UINT).toBe(2n ** 256n - 1n);
    const s = run(
      initial(),
      { kind: "approve", owner: "Alice", spender: "Scam", amount: MAX_UINT },
      { kind: "transferFrom", spender: "Scam", from: "Alice", to: "Scam", amount: 1000n },
    );
    expect(s.balances.Alice).toBe(0n);
    expect(s.balances.Scam).toBe(1000n);
    expect(s.allowances.Alice.Scam).toBe(MAX_UINT);
  });
  it("tokens received later are also at risk while the allowance stands", () => {
    const s = run(
      initial(),
      { kind: "transfer", from: "Alice", to: "Bob", amount: 100n },
      { kind: "approve", owner: "Alice", spender: "Scam", amount: MAX_UINT },
      { kind: "transferFrom", spender: "Scam", from: "Alice", to: "Scam", amount: 900n },
      { kind: "transfer", from: "Bob", to: "Alice", amount: 50n },
      { kind: "transferFrom", spender: "Scam", from: "Alice", to: "Scam", amount: 50n },
    );
    expect(s.balances.Alice).toBe(0n);
    expect(s.balances.Scam).toBe(950n);
  });
  it("revoking (approve 0) stops further transferFrom", () => {
    const s = run(
      initial(),
      { kind: "approve", owner: "Alice", spender: "Scam", amount: MAX_UINT },
      { kind: "approve", owner: "Alice", spender: "Scam", amount: 0n },
    );
    const r = apply(s, { kind: "transferFrom", spender: "Scam", from: "Alice", to: "Scam", amount: 1n });
    expect(r.ok).toBe(false);
  });
});

describe("parseAmount", () => {
  it("accepts whole numbers and the word 无限", () => {
    expect(parseAmount("250")).toEqual({ ok: true, value: 250n });
    expect(parseAmount(" 0 ")).toEqual({ ok: true, value: 0n });
    expect(parseAmount("无限")).toEqual({ ok: true, value: MAX_UINT });
  });
  it("rejects decimals, negatives, text, empty, and anything above 2^256 − 1", () => {
    for (const bad of ["", "1.5", "-3", "abc", (2n ** 256n).toString()]) {
      const r = parseAmount(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
