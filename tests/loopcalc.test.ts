import { describe, it, expect } from "vitest";
import { loopRounds, leverageAfter, maxLeverage, netApy, liqRatio, daysToLiq, flashPlan, validateLoop } from "../src/widgets/loopcalc/loopcalc";

describe("loop rounds (geometric series)", () => {
  it("deposits A, A·t, A·t², …; debt is the sum of every borrow", () => {
    const r = loopRounds(100, 0.75, 3);
    expect(r.map((x) => x.deposit)).toEqual([100, 75, 56.25, 42.1875]);
    expect(r.map((x) => x.borrow)).toEqual([0, 75, 56.25, 42.1875]);
    const last = r[r.length - 1];
    expect(last.totalDeposit).toBeCloseTo(273.4375, 12);
    expect(last.totalDebt).toBeCloseTo(173.4375, 12);
    expect(last.totalDeposit - last.totalDebt).toBeCloseTo(100, 12);
  });
  it("leverage after n loops = (1 − tⁿ⁺¹)/(1 − t) and tends to 1/(1 − t)", () => {
    for (const t of [0.5, 0.75, 0.9]) {
      for (const n of [0, 1, 2, 5, 10]) {
        const sum = loopRounds(1, t, n).at(-1)!.totalDeposit;
        expect(leverageAfter(t, n)).toBeCloseTo(sum, 12);
        expect(leverageAfter(t, n)).toBeCloseTo((1 - t ** (n + 1)) / (1 - t), 12);
        expect(leverageAfter(t, n)).toBeLessThan(maxLeverage(t));
      }
      expect(leverageAfter(t, 400)).toBeCloseTo(maxLeverage(t), 9);
      expect(maxLeverage(t)).toBeCloseTo(1 / (1 - t), 15);
    }
  });
});

describe("net yield on your own money", () => {
  it("= L × supply − (L − 1) × borrow", () => {
    expect(netApy(4, 0.03, 0.025)).toBeCloseTo(4 * 0.03 - 3 * 0.025, 15);
    expect(netApy(1, 0.05, 0.2)).toBeCloseTo(0.05, 15);
  });
  it("turns negative once the borrow rate exceeds supply·L/(L−1)", () => {
    const L = 5, s = 0.03;
    const be = (s * L) / (L - 1);
    expect(netApy(L, s, be)).toBeCloseTo(0, 15);
    expect(netApy(L, s, be + 0.001)).toBeLessThan(0);
  });
  it("matches a direct interest calculation on the totals", () => {
    const r = loopRounds(10, 0.8, 6).at(-1)!;
    const L = r.totalDeposit / 10;
    const direct = (r.totalDeposit * 0.04 - r.totalDebt * 0.05) / 10;
    expect(netApy(L, 0.04, 0.05)).toBeCloseTo(direct, 12);
  });
});

describe("liquidation", () => {
  it("collateral-to-debt price ratio at HF = 1 is (L − 1)/(L × LT)", () => {
    const L = 4, lt = 0.83;
    const k = liqRatio(L, lt)!;
    expect(k).toBeCloseTo(3 / (4 * 0.83), 15);
    // HF = L·k·LT / (L − 1) = 1
    expect((L * k * lt) / (L - 1)).toBeCloseTo(1, 15);
  });
  it("is null (never liquidated by price) without leverage", () => {
    expect(liqRatio(1, 0.8)).toBeNull();
  });
  it("more leverage → liquidation ratio closer to 1 (a smaller drop liquidates you)", () => {
    let prev = 0;
    for (const L of [1.5, 2, 3, 4, 5]) {
      const k = liqRatio(L, 0.9)!;
      expect(k).toBeGreaterThan(prev);
      prev = k;
    }
  });
  it("days until interest alone pushes HF to 1 when borrow > supply", () => {
    // HF(t) = HF0 · e^{(s − b)·t}；HF0 = L·LT/(L − 1)
    const L = 4, lt = 0.93, s = 0.03, b = 0.06;
    const hf0 = (L * lt) / (L - 1);
    const d = daysToLiq(L, lt, s, b)!;
    expect(hf0 * Math.exp((s - b) * (d / 365))).toBeCloseTo(1, 9);
    expect(daysToLiq(L, lt, 0.06, 0.03)).toBeNull();
  });
});

describe("flash-loan one-click version", () => {
  it("reaches leverage L in one transaction: flash (L−1)A, deposit L·A, borrow (L−1)A to repay", () => {
    const f = flashPlan(10, 4);
    expect(f.flash).toBeCloseTo(30, 12);
    expect(f.deposit).toBeCloseTo(40, 12);
    expect(f.borrow).toBeCloseTo(30, 12);
    expect(f.deposit - f.borrow).toBeCloseTo(10, 12);
  });
});

describe("validation", () => {
  it("rejects LTV ≥ liquidation threshold, LTV = 100%, negatives and loops out of range", () => {
    expect(validateLoop({ ltv: 0.75, lt: 0.8, loops: 5 })).toBeNull();
    expect(validateLoop({ ltv: 0.8, lt: 0.8, loops: 5 })).toMatch(/清算阈值/);
    expect(validateLoop({ ltv: 0.85, lt: 0.8, loops: 5 })).toMatch(/清算阈值/);
    expect(validateLoop({ ltv: 1, lt: 1, loops: 5 })).toMatch(/100%/);
    expect(validateLoop({ ltv: -0.1, lt: 0.8, loops: 5 })).not.toBeNull();
    expect(validateLoop({ ltv: 0.5, lt: 0.8, loops: 41 })).not.toBeNull();
    expect(validateLoop({ ltv: 0.5, lt: 0.8, loops: 2.5 })).not.toBeNull();
  });
});

describe("shared parseNum wording", () => {
  it("puts a space between a Latin name and the Chinese message", async () => {
    const { parseNum } = await import("../src/widgets/margin/margin");
    const r = parseNum("abc", 0, 100, "每轮借款比例 LTV");
    expect(!r.ok && r.error).toBe("每轮借款比例 LTV 要是数字，例如 2.5。");
    const e = parseNum("", 0, 100, "ETH 的数量");
    expect(!e.ok && e.error).toBe("请填写 ETH 的数量。");
    const c = parseNum("", 0, 100, "入场价");
    expect(!c.ok && c.error).toBe("请填写入场价。");
    const d = parseNum("0", 1, 100, "入场价");
    expect(!d.ok && d.error).toBe("入场价要大于 0。");
  });
});
