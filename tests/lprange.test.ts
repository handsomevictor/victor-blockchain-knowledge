import { describe, it, expect } from "vitest";
import {
  ilV2, v2Position, efficiency, liquidityForValue, rangeAmounts, inRangeFraction, v3Position,
} from "../src/widgets/lprange/lprange";

const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

describe("impermanent loss for a full-range (v2) position", () => {
  it("IL = 2√r/(1+r) − 1: zero at r = 1, −20% at r = 4 and r = 1/4", () => {
    expect(ilV2(1)).toBe(0);
    expect(ilV2(4)).toBeCloseTo(-0.2, 12);
    expect(ilV2(0.25)).toBeCloseTo(-0.2, 12);
  });
  it("matches the table values", () => {
    expect(ilV2(1.25)).toBeCloseTo(-0.00619, 5);
    expect(ilV2(1.5)).toBeCloseTo(-0.02020, 5);
    expect(ilV2(2)).toBeCloseTo(-0.05719, 5);
    expect(ilV2(3)).toBeCloseTo(-0.13397, 5);
    expect(ilV2(5)).toBeCloseTo(-0.25464, 5);
    expect(ilV2(10)).toBeCloseTo(-0.42504, 5);
    expect(ilV2(0.5)).toBeCloseTo(-0.05719, 5);
  });
  it("is never positive", () => {
    const rand = rng(3);
    for (let i = 0; i < 1000; i++) expect(ilV2(0.01 + rand() * 100)).toBeLessThanOrEqual(0);
  });
  it("v2Position: LP value = V0·√r, hold value = V0·(1+r)/2", () => {
    const r = v2Position(10_000, 3000, 12000, 0, 365);
    expect(r.hodl).toBeCloseTo(25_000, 8);
    expect(r.lpNoFee).toBeCloseTo(20_000, 8);
    expect(r.il).toBeCloseTo(-0.2, 12);
  });
  it("adds simple fee income on the starting value", () => {
    const r = v2Position(10_000, 3000, 3000, 0.2, 182.5);
    expect(r.fees).toBeCloseTo(1000, 8);
    expect(r.lp).toBeCloseTo(11_000, 8);
  });
});

describe("concentrated liquidity (v3 range)", () => {
  const p0 = 3000;
  it("capital efficiency at the geometric centre = 1 / (1 − (pa/pb)^¼)", () => {
    for (const [pa, pb] of [[1500, 6000], [2700, 3333.33], [300, 30000]]) {
      const c = Math.sqrt(pa * pb);
      expect(efficiency(c, pa, pb)).toBeCloseTo(1 / (1 - (pa / pb) ** 0.25), 9);
    }
    expect(efficiency(3000, 1500, 6000)).toBeCloseTo(3.41421, 4);
  });
  it("a ±10%-ish range is about 20× as efficient as full range", () => {
    expect(efficiency(3000, 2700, 3000 / 0.9)).toBeCloseTo(1 / (1 - 0.9 ** 0.5), 6);
    expect(efficiency(3000, 2700, 3000 / 0.9)).toBeGreaterThan(19);
  });
  it("the deposit is worth exactly V0 at the start", () => {
    const L = liquidityForValue(10_000, p0, 2000, 4500);
    const a = rangeAmounts(L, p0, 2000, 4500);
    expect(a.x * p0 + a.y).toBeCloseTo(10_000, 8);
  });
  it("below the range the position is entirely the risky token; above, entirely USDC", () => {
    const L = liquidityForValue(10_000, p0, 2000, 4500);
    const lo = rangeAmounts(L, 1500, 2000, 4500);
    expect(lo.y).toBe(0);
    expect(lo.x).toBeGreaterThan(0);
    const hi = rangeAmounts(L, 6000, 2000, 4500);
    expect(hi.x).toBe(0);
    expect(hi.y).toBeGreaterThan(0);
    // 两端连续
    const atA = rangeAmounts(L, 2000, 2000, 4500);
    expect(atA.y).toBeCloseTo(0, 9);
    expect(atA.x).toBeCloseTo(lo.x, 9);
    const atB = rangeAmounts(L, 4500, 2000, 4500);
    expect(atB.x).toBeCloseTo(0, 12);
    expect(atB.y).toBeCloseTo(hi.y, 6);
  });
  it("a very wide range behaves like v2", () => {
    for (const r of [0.25, 0.5, 2, 4]) {
      const v = v3Position(10_000, p0, p0 * r, p0 * 1e-8, p0 * 1e8, 0, 30);
      expect(v.il).toBeCloseTo(ilV2(r), 3);
      expect(v.eff).toBeCloseTo(1, 3);
    }
  });
  it("for small moves, v3 IL ≈ efficiency × v2 IL", () => {
    const v = v3Position(10_000, p0, p0 * 1.01, 2700, 3000 / 0.9, 0, 30);
    expect(v.il / ilV2(1.01) / v.eff).toBeCloseTo(1, 1);
    expect(Math.abs(v.il)).toBeGreaterThan(Math.abs(ilV2(1.01)) * 15);
  });
  it("IL is never positive; while the price stays in the range it is at least as big as v2's (random cases)", () => {
    const rand = rng(5);
    let checkedInside = 0;
    for (let i = 0; i < 1000; i++) {
      const pa = p0 * (0.1 + rand() * 0.85);
      const pb = p0 * (1.05 + rand() * 9);
      const r = 0.1 + rand() * 9;
      const v = v3Position(10_000, p0, p0 * r, pa, pb, 0, 30);
      expect(v.il).toBeLessThanOrEqual(1e-12);
      if (v.outOfRange === null) { expect(v.il).toBeLessThanOrEqual(ilV2(r) + 1e-12); checkedInside++; }
    }
    expect(checkedInside).toBeGreaterThan(100);
  });
  it("reports which side the price left the range", () => {
    expect(v3Position(10_000, p0, 1000, 2000, 4500, 0, 30).outOfRange).toBe("below");
    expect(v3Position(10_000, p0, 9000, 2000, 4500, 0, 30).outOfRange).toBe("above");
    expect(v3Position(10_000, p0, 3500, 2000, 4500, 0, 30).outOfRange).toBeNull();
  });
  it("fee income = v2 fee × efficiency × share of time in range", () => {
    const v = v3Position(10_000, p0, 9000, 2000, 4500, 0.2, 365);
    const frac = inRangeFraction(p0, 9000, 2000, 4500);
    expect(v.fees).toBeCloseTo(10_000 * 0.2 * v.eff * frac, 6);
  });
});

describe("inRangeFraction (price walks in a straight line on a log scale)", () => {
  it("is 1 when the price never leaves the range", () => {
    expect(inRangeFraction(3000, 3000, 2000, 4500)).toBe(1);
    expect(inRangeFraction(3000, 4000, 2000, 4500)).toBe(1);
  });
  it("counts the share of the log path inside the range", () => {
    // 3000 → 9000：log 距离 ln3，其中 3000→4500 的 ln1.5 在区间内
    expect(inRangeFraction(3000, 9000, 2000, 4500)).toBeCloseTo(Math.log(1.5) / Math.log(3), 12);
    expect(inRangeFraction(3000, 1000, 2000, 4500)).toBeCloseTo(Math.log(1.5) / Math.log(3), 12);
  });
});
