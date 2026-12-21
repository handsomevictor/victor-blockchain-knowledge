import { describe, it, expect } from "vitest";
import {
  START_COINS, DUST_P2WPKH, planTx, autoSelect, applyPayment, inputCost, vbytes, balance,
  type Coin,
} from "../src/widgets/utxo/utxo";

// 全部金额都是虚构的，单位：聪（sat）。不出现任何地址或交易 ID。

const ids = (cs: Coin[]) => cs.map((c) => c.id);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("wallet basics", () => {
  it("balance is the sum of coins", () => {
    expect(balance(START_COINS)).toBe(sum(START_COINS.map((c) => c.amount)));
    expect(balance(START_COINS)).toBe(372_600);
  });
  it("P2WPKH vbytes = 10.5 + 68·in + 31·out, rounded up", () => {
    expect(vbytes(1, 2)).toBe(141);
    expect(vbytes(1, 1)).toBe(110);
    expect(vbytes(2, 2)).toBe(209);
    expect(vbytes(3, 2)).toBe(277);
  });
  it("cost of spending one input = 68 vB × fee rate", () => {
    expect(inputCost(1)).toBe(68);
    expect(inputCost(10)).toBe(680);
  });
  it("dust line for a P2WPKH output is 294 sat", () => {
    expect(DUST_P2WPKH).toBe(294);
  });
});

describe("planTx", () => {
  const coins: Coin[] = [
    { id: "a", amount: 50_000, note: "" },
    { id: "b", amount: 30_000, note: "" },
    { id: "c", amount: 1_000, note: "" },
  ];
  it("pays, makes change, and fee = inputs − outputs", () => {
    const p = planTx(coins, ["a"], 20_000, 2);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.vsize).toBe(141);
    expect(p.fee).toBe(282);
    expect(p.outputs).toEqual([
      { kind: "pay", amount: 20_000 },
      { kind: "change", amount: 50_000 - 20_000 - 282 },
    ]);
    expect(p.inputTotal - sum(p.outputs.map((o) => o.amount))).toBe(p.fee);
  });
  it("two inputs cost more fee than one", () => {
    const p = planTx(coins, ["a", "b"], 60_000, 2);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.vsize).toBe(209);
      expect(p.fee).toBe(418);
      expect(p.outputs[1]).toEqual({ kind: "change", amount: 80_000 - 60_000 - 418 });
    }
  });
  it("drops change below the dust line into the fee", () => {
    // 50,000 − 49,700 − 141×1 = 159 < 294 → 不找零，只有 1 个输出，手续费 = 300
    const p = planTx(coins, ["a"], 49_700, 1);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.outputs).toEqual([{ kind: "pay", amount: 49_700 }]);
      expect(p.fee).toBe(300);
      expect(p.droppedChange).toBe(50_000 - 49_700 - 141);
      expect(p.vsize).toBe(110);
    }
  });
  it("says exactly how much is missing", () => {
    const p = planTx(coins, ["b"], 30_000, 1);
    expect(p.ok).toBe(false);
    if (!p.ok) {
      expect(p.reason).toContain("还差");
      expect(p.reason).toContain("110"); // 1 进 1 出 110 vB × 1 sat/vB
    }
  });
  it("rejects invalid input with Chinese messages", () => {
    const bad = (r: ReturnType<typeof planTx>) => (r.ok ? "" : r.reason);
    expect(bad(planTx(coins, ["a"], 0, 1))).toMatch(/大于 0 的整数/);
    expect(bad(planTx(coins, ["a"], 12.5, 1))).toMatch(/整数/);
    expect(bad(planTx(coins, ["a"], Number.NaN, 1))).toMatch(/整数/);
    expect(bad(planTx(coins, ["a"], 200, 1))).toMatch(/粉尘/);
    expect(bad(planTx(coins, [], 10_000, 1))).toMatch(/还没选/);
    expect(bad(planTx(coins, ["a"], 10_000, 0))).toMatch(/费率/);
    expect(bad(planTx(coins, ["a"], 10_000, Number.NaN))).toMatch(/费率/);
    expect(bad(planTx(coins, ["a"], 10_000, 2000))).toMatch(/费率/);
    expect(bad(planTx(coins, ["zzz"], 10_000, 1))).toMatch(/还没选/);
  });
  it("conservation holds for many random plans", () => {
    for (let t = 0; t < 500; t++) {
      const pick = START_COINS.filter(() => Math.random() < 0.5).map((c) => c.id);
      const pay = 294 + Math.floor(Math.random() * 300_000);
      const rate = [0.1, 1, 2, 5, 20, 100][t % 6];
      const p = planTx(START_COINS, pick, pay, rate);
      if (!p.ok) continue;
      expect(p.inputTotal).toBe(sum(p.outputs.map((o) => o.amount)) + p.fee);
      expect(p.fee).toBeGreaterThanOrEqual(Math.ceil(p.vsize * rate));
      for (const o of p.outputs) expect(o.amount).toBeGreaterThanOrEqual(DUST_P2WPKH);
    }
  });
});

describe("autoSelect", () => {
  it("prefers the smallest single coin that covers payment + fee", () => {
    expect(autoSelect(START_COINS, 20_000, 1)).toEqual(["c"]); // 30,000 那张
    expect(autoSelect(START_COINS, 70_000, 1)).toEqual(["b"]); // 80,000 那张
  });
  it("otherwise adds coins from largest down", () => {
    expect(autoSelect(START_COINS, 300_000, 1)).toEqual(["a", "b"]);
  });
  it("skips coins that cost more to spend than they are worth", () => {
    // 600 聪那张在 10 sat/vB 时花掉要 680 聪手续费，不值得
    const sel = autoSelect(START_COINS, 371_000, 10);
    expect(sel).toBeNull();
    const all = autoSelect(START_COINS, 350_000, 1);
    expect(all).not.toBeNull();
    expect(all).not.toContain("e");
  });
  it("returns null when the wallet cannot afford it", () => {
    expect(autoSelect(START_COINS, 10_000_000, 1)).toBeNull();
  });
  it("whatever it picks actually works", () => {
    for (const pay of [500, 5_000, 29_000, 79_000, 100_000, 240_000, 330_000, 360_000]) {
      for (const rate of [1, 5, 25]) {
        const sel = autoSelect(START_COINS, pay, rate);
        if (sel) expect(planTx(START_COINS, sel, pay, rate).ok).toBe(true);
      }
    }
  });
});

describe("applyPayment", () => {
  it("removes spent coins and adds the change as a new unconfirmed coin", () => {
    const p = planTx(START_COINS, ["a"], 100_000, 2);
    if (!p.ok) throw new Error("setup");
    const { coins: after } = applyPayment(START_COINS, p, 1);
    expect(ids(after)).not.toContain("a");
    const change = after.find((c) => c.fresh);
    expect(change?.amount).toBe(250_000 - 100_000 - 282);
    expect(balance(after)).toBe(balance(START_COINS) - 100_000 - 282);
  });
  it("adds nothing when the change was dropped", () => {
    const p = planTx(START_COINS, ["b"], 79_800, 1);
    if (!p.ok) throw new Error("setup");
    expect(p.outputs.length).toBe(1);
    const { coins: after } = applyPayment(START_COINS, p, 1);
    expect(after.length).toBe(START_COINS.length - 1);
  });
  it("does not mutate the input", () => {
    const copy = START_COINS.map((c) => ({ ...c }));
    const p = planTx(START_COINS, ["a"], 1_000, 1);
    if (p.ok) applyPayment(START_COINS, p, 1);
    expect(START_COINS).toEqual(copy);
  });
});
