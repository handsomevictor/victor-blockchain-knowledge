import { describe, it, expect } from "vitest";
import {
  cost, prices, tradeCost, maxLoss, sharesToReach, makerLossIf, logSumExp, validateLmsr, pathPrices, impactNote, validateTrade, reachNote,
} from "../src/widgets/lmsr/lmsr";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe("prices are a softmax of q / b", () => {
  it("start equal and always sum to 1", () => {
    for (const n of [2, 3, 4]) {
      const z = Array(n).fill(0);
      prices(z, 100).forEach((p) => expect(p).toBeCloseTo(1 / n, 14));
      for (const b of [0.5, 10, 100, 5000]) for (const q of [[30, -12, 7, 99], [0, 0, 500, 1]]) {
        const p = prices(q.slice(0, n), b);
        expect(sum(p)).toBeCloseTo(1, 12);
        p.forEach((x) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); });
      }
    }
  });
  it("matches a hand calculation: b = 100, q = (50, 0)", () => {
    const e = Math.exp(0.5);
    expect(prices([50, 0], 100)[0]).toBeCloseTo(e / (e + 1), 12); // 0.6225
    expect(tradeCost([0, 0], 0, 50, 100)).toBeCloseTo(100 * Math.log((e + 1) / 2), 10); // 28.09
  });
  it("price is the derivative of the cost", () => {
    const q = [40, 10, -5], b = 60, h = 1e-4;
    for (let i = 0; i < 3; i++) {
      const up = q.slice(); up[i] += h;
      const dn = q.slice(); dn[i] -= h;
      expect((cost(up, b) - cost(dn, b)) / (2 * h)).toBeCloseTo(prices(q, b)[i], 6);
    }
  });
});

describe("trade cost", () => {
  it("is path independent: any split or order of trades costs the same", () => {
    const b = 80;
    let q = [0, 0, 0], paid = 0;
    for (const [i, s] of [[0, 30], [2, 15], [0, -10], [1, 40], [0, 20]] as const) {
      paid += tradeCost(q, i, s, b);
      q = q.map((x, j) => (j === i ? x + s : x));
    }
    expect(q).toEqual([40, 40, 15]);
    expect(paid).toBeCloseTo(cost([40, 40, 15], b) - cost([0, 0, 0], b), 10);
  });
  it("lies between the price before and the price after, per share", () => {
    for (const b of [20, 100, 1000]) {
      const c = tradeCost([0, 0], 0, 50, b) / 50;
      expect(c).toBeGreaterThan(prices([0, 0], b)[0]);
      expect(c).toBeLessThan(prices([50, 0], b)[0]);
    }
  });
  it("a complete set costs exactly 1 per set", () => {
    for (const n of [2, 3, 4]) {
      const q = [3, 50, -20, 8].slice(0, n);
      expect(cost(q.map((x) => x + 25), 40) - cost(q, 40)).toBeCloseTo(25, 10);
    }
  });
  it("selling back refunds what was paid", () => {
    const paid = tradeCost([5, 9], 1, 33, 70);
    expect(tradeCost([5, 42], 1, -33, 70)).toBeCloseTo(-paid, 10);
  });
});

describe("maximum loss b ln n", () => {
  it("bounds the loss for every outcome, from an equal start", () => {
    for (const n of [2, 3, 4]) for (const b of [10, 100, 700]) for (const q of [[400, 0, 0, 0], [30, 90, 10, 5], [2000, 1, 7, 0]]) {
      const qq = q.slice(0, n);
      for (let i = 0; i < n; i++) expect(makerLossIf(qq, i, b)).toBeLessThanOrEqual(maxLoss(b, n) + 1e-9);
    }
  });
  it("is approached when the market becomes certain of the true outcome", () => {
    expect(makerLossIf([5000, 0], 0, 100)).toBeCloseTo(maxLoss(100, 2), 6);
    expect(maxLoss(100, 2)).toBeCloseTo(69.3147, 4);
    expect(maxLoss(100, 4)).toBeCloseTo(138.6294, 4);
  });
  it("equals b ln(n p): positive when traders raised the winner above 1/n, negative (a profit) otherwise", () => {
    const q = [60, 0, -10], b = 50, p = prices(q, b);
    for (let i = 0; i < 3; i++) expect(makerLossIf(q, i, b)).toBeCloseTo(b * Math.log(3 * p[i]), 10);
    expect(makerLossIf(q, 0, b)).toBeGreaterThan(0);
    expect(makerLossIf(q, 2, b)).toBeLessThan(0);
  });
});

describe("shares needed to move the price", () => {
  it("lands on the target and grows in proportion to b", () => {
    for (const q of [[0, 0], [20, -4], [10, 30, 5], [1, 2, 3, 4]]) for (const t of [0.05, 0.5, 0.8, 0.99]) {
      const s = sharesToReach(q, 0, t, 100);
      const q2 = q.slice(); q2[0] += s;
      expect(prices(q2, 100)[0]).toBeCloseTo(t, 10);
    }
    expect(sharesToReach([0, 0], 0, 0.8, 1000)).toBeCloseTo(10 * sharesToReach([0, 0], 0, 0.8, 100), 8);
    expect(sharesToReach([0, 0], 0, 0.8, 100)).toBeCloseTo(100 * Math.log(4), 10); // 138.63
  });
  it("the same trade moves the price less when b is larger", () => {
    const bs = [10, 30, 100, 300, 1000];
    const p = bs.map((b) => prices([50, 0], b)[0]);
    for (let i = 1; i < p.length; i++) expect(p[i]).toBeLessThan(p[i - 1]);
  });
});

describe("numerical stability", () => {
  it("log-sum-exp does not overflow or underflow", () => {
    expect(logSumExp([1000, 1000])).toBeCloseTo(1000 + Math.LN2, 10);
    expect(logSumExp([-1000, -1000])).toBeCloseTo(-1000 + Math.LN2, 10);
    expect(Number.isFinite(logSumExp([1e6, 0]))).toBe(true);
  });
  it("tiny and huge b stay finite", () => {
    for (const b of [1e-3, 0.1, 1e6, 1e9]) {
      const p = prices([100000, 0, 50], b);
      expect(sum(p)).toBeCloseTo(1, 12);
      expect(p.every(Number.isFinite)).toBe(true);
      const c = tradeCost([100000, 0, 50], 1, 10, b);
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(10);
    }
    expect(prices([100000, 0], 1e-3)[0]).toBeCloseTo(1, 12);
    expect(prices([10, 0], 1e9)[0]).toBeCloseTo(0.5, 6);
    // b 极大时成本 ≈ 现价 × 份数：不能因为大数相减丢精度
    expect(tradeCost([0, 0], 0, 10, 1e9)).toBeCloseTo(5, 6);
    expect(tradeCost([0, 0], 0, 10, 1e13)).toBeCloseTo(5, 6);
    expect(cost([10, 0], 1e13) - cost([0, 0], 1e13)).not.toBeCloseTo(5, 6); // 直接相减在这里已经不准
  });
});

describe("chart path, text and validation", () => {
  it("path starts at the current price and ends at the new one, monotone", () => {
    const pts = pathPrices([0, 0], 0, 100, 50, 21);
    expect(pts.length).toBe(21);
    expect(pts[0]).toEqual({ s: 0, p: 0.5 });
    expect(pts[20].s).toBe(100);
    expect(pts[20].p).toBeCloseTo(prices([100, 0], 50)[0], 12);
    for (let i = 1; i < pts.length; i++) expect(pts[i].p).toBeGreaterThan(pts[i - 1].p);
    const sell = pathPrices([0, 0], 0, -100, 50, 11);
    expect(sell[10].p).toBeLessThan(0.5);
  });
  it("the note names the direction the price really moved, on a parameter grid", () => {
    for (const n of [2, 3, 4]) for (const b of [5, 100, 2000]) for (const s of [-80, -1, 0, 1, 80]) for (const i of [0, n - 1]) {
      const q = [10, 0, 25, 5].slice(0, n);
      const p0 = prices(q, b)[i];
      const q2 = q.map((x, j) => (j === i ? x + s : x));
      const p1 = prices(q2, b)[i];
      const t = impactNote(p0, p1);
      const shown = (x: number) => (x * 100).toFixed(1);
      if (shown(p1) === shown(p0)) expect(t).toMatch(/几乎不动/);
      else if (p1 > p0) { expect(t).toMatch(/推高/); expect(t).not.toMatch(/压低/); }
      else { expect(t).toMatch(/压低/); expect(t).not.toMatch(/推高/); }
    }
  });
  it("the note gives the old price first and the new price second", () => {
    expect(impactNote(0.5, 0.6225)).toBe("这笔单子把价格从 50.0% 推高到 62.3%。");
    expect(impactNote(0.8, 0.25)).toBe("这笔单子把价格从 80.0% 压低到 25.0%。");
    expect(impactNote(0.5, 0.50001)).toBe("这笔单子让价格几乎不动（50.0%）。");
  });
  it("the reach note only claims proportionality from the same starting price", () => {
    expect(reachNote(138.63, 0.8)).toBe("想把它推到 80%，要买约 139 份。从同一个价格出发，b 翻倍，要买的份数也翻倍。");
    expect(reachNote(1386.3, 0.8)).toContain("约 1,386 份");
    expect(reachNote(0.2, 0.8)).toBe("它已经在 80% 或更高。");
    expect(reachNote(-40, 0.8)).toBe("它已经在 80% 或更高。");
    // 同一起点成比例；开市后已有成交、q 不变只改 b，则不成比例
    expect(sharesToReach([0, 0], 0, 0.8, 200)).toBeCloseTo(2 * sharesToReach([0, 0], 0, 0.8, 100), 9);
    expect(sharesToReach([50, 0], 0, 0.8, 200)).not.toBeCloseTo(2 * sharesToReach([50, 0], 0, 0.8, 100), 0);
  });
  it("trade validation names the outstanding amount", () => {
    expect(validateTrade([1234, 0], 0, -2000)).toBe("大家手里只有 1,234 份，最多卖回这么多。");
  });
  it("cannot sell more shares than are outstanding", () => {
    expect(validateTrade([10, 0], 0, -10)).toBeNull();
    expect(validateTrade([10, 0], 0, -11)).toMatch(/最多/);
    expect(validateTrade([10, 0], 1, -1)).toMatch(/最多/);
    expect(validateTrade([10, 0], 1, 5)).toBeNull();
    expect(validateTrade([1_999_999, 0], 0, 5)).toMatch(/上限/);
  });
  it("validation", () => {
    expect(validateLmsr({ b: 0, shares: 1 })).toMatch(/b/);
    expect(validateLmsr({ b: 100001, shares: 1 })).toMatch(/b/);
    expect(validateLmsr({ b: NaN, shares: 1 })).toMatch(/b/);
    expect(validateLmsr({ b: 10, shares: 2e6 })).toMatch(/份/);
    expect(validateLmsr({ b: 10, shares: NaN })).toMatch(/份/);
    expect(validateLmsr({ b: 10, shares: 5 })).toBeNull();
    expect(validateLmsr({ b: 1, shares: -1_000_000 })).toBeNull();
  });
});
