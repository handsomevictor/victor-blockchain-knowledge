import { describe, it, expect } from "vitest";
import {
  makePool, getOut, pump, roundTripCost, holdCost, twap, twapCumulative, median, attack, bestAttack, parseNum,
  FAIR, type Setup,
} from "../src/widgets/oraclemanip/oraclemanip";

// 虚构的 XYZ/USDC 恒定乘积池：公允价 10 USDC，手续费 0.3%；闪电贷手续费 0.05%；借贷协议 LTV 75%。
const base: Omit<Setup, "F"> = { depth: 1_000_000, kind: "spot", N: 30, k: 1, j: 1, lendable: 5_000_000, ltv: 0.75 };

describe("AMM", () => {
  it("makePool puts depth USDC and depth/10 XYZ at fair price 10", () => {
    const p = makePool(1_000_000);
    expect(p.usdc).toBe(1_000_000);
    expect(p.token).toBe(100_000);
    expect(p.usdc / p.token).toBe(FAIR);
  });
  it("getOut follows the constant-product formula with fee taken from the input", () => {
    // 0.997·500000·100000 / (1e6 + 0.997·500000) = 33,266.5999…
    expect(getOut(500_000, 1_000_000, 100_000, 0.003)).toBeCloseTo(33266.5999332666, 6);
  });
  it("x·y never decreases after a swap (fees stay in the pool)", () => {
    const p = makePool(1_000_000);
    const r = pump(p, 300_000);
    expect(r.after.usdc * r.after.token).toBeGreaterThanOrEqual(p.usdc * p.token);
  });
  it("pumping 500k USDC into a 1M pool moves the price from 10 to about 22.48", () => {
    const r = pump(makePool(1_000_000), 500_000);
    expect(r.price).toBeCloseTo(22.4775, 6);
  });
  it("with zero fee the price ratio is ((s + F)/s)²", () => {
    const p = { ...makePool(1_000_000), fee: 0 };
    const r = pump(p, 414_213.562);
    expect(r.price / FAIR).toBeCloseTo(2, 5);
  });
  it("a fee-free round trip costs nothing; with fees it costs about F·(2f + flash fee)", () => {
    const p0 = { ...makePool(1_000_000), fee: 0 };
    expect(roundTripCost(p0, 200_000, 0)).toBeCloseTo(0, 6);
    expect(roundTripCost(makePool(1_000_000), 500_000, 0.0005)).toBeCloseTo(2250.99598898995, 4);
    const small = roundTripCost(makePool(1e9), 1000, 0.0005);
    expect(small / 1000).toBeCloseTo(0.0065, 4);
  });
  it("holding a pumped price against arbitrage costs F − out·fair per block", () => {
    expect(holdCost(makePool(1_000_000), 500_000)).toBeCloseTo(167334.000667334, 4);
  });
});

describe("TWAP and median", () => {
  it("TWAP over the last N blocks equals the cumulative-price method (Uniswap v2 style)", () => {
    const prices = [10, 10, 10, 22, 22, 10, 10, 15, 10, 10];
    for (const N of [1, 3, 5, 10]) {
      expect(twapCumulative(prices, N, 12)).toBeCloseTo(twap(prices, N), 12);
    }
    expect(twap(prices, 5)).toBeCloseTo((10 + 10 + 15 + 10 + 10) / 5, 12);
  });
  it("k pumped blocks out of N move the TWAP by k/N of the jump", () => {
    const series = [...Array(27).fill(10), 22, 22, 22];
    expect(twap(series, 30)).toBeCloseTo(10 + (3 / 30) * 12, 12);
  });
  it("median of three with one source manipulated stays at the fair price", () => {
    expect(median([22.5, 10, 10])).toBe(10);
    expect(median([22.5, 22.5, 10])).toBe(22.5);
    expect(median([3, 1, 2, 4])).toBe(2.5);
  });
});

describe("attack accounting (hand example: 1M pool, spot oracle, F = 500k)", () => {
  const r = attack({ ...base, F: 500_000 });
  it("oracle reads the pumped price", () => {
    expect(r.oraclePrice).toBeCloseTo(22.4775, 6);
  });
  it("attacker posts just enough collateral to borrow everything lendable", () => {
    // V = L / (LTV·ratio) = 5e6 / (0.75·2.24775) = 2,965,928.89
    expect(r.collateral).toBeCloseTo(2965928.891854817, 3);
    expect(r.borrowed).toBeCloseTo(5_000_000, 6);
  });
  it("bad debt = borrowed − collateral at fair value; extra = borrowed − LTV·collateral", () => {
    expect(r.badDebt).toBeCloseTo(2034071.108145183, 3);
    expect(r.extraBorrow).toBeCloseTo(2775553.331108887, 3);
    expect(r.cost).toBeCloseTo(2250.99598898995, 4);
    expect(r.profit).toBeCloseTo(r.badDebt - r.cost, 6);
  });
});

describe("who can be attacked profitably", () => {
  it("spot price oracle on a shallow pool: profitable", () => {
    const b = bestAttack({ ...base, kind: "spot" });
    expect(b.worth).toBe(true);
    expect(b.result.profit).toBeGreaterThan(1_000_000);
  });
  it("spot price oracle on a deep pool (1 billion USDC): no profitable attack", () => {
    const b = bestAttack({ ...base, depth: 1e9, kind: "spot" });
    expect(b.worth).toBe(false);
  });
  it("profit shrinks as the pool deepens", () => {
    const p = [1e5, 1e6, 1e7, 1e8].map((d) => bestAttack({ ...base, depth: d, kind: "spot" }).result.profit);
    for (let i = 1; i < p.length; i++) expect(p[i]).toBeLessThan(p[i - 1]);
  });
  it("TWAP with a flash loan only (k = 0 blocks held) does not move the oracle at all", () => {
    const r = attack({ ...base, kind: "twap", k: 0, F: 500_000 });
    expect(r.oraclePrice).toBeCloseTo(FAIR, 12);
    expect(r.borrowed).toBe(0);
    expect(r.extraBorrow).toBe(0);
  });
  it("TWAP (30 blocks) is far less attractive than the spot price on the same pool", () => {
    const spot = bestAttack({ ...base, kind: "spot" });
    const tw = bestAttack({ ...base, kind: "twap", N: 30 });
    expect(tw.result.profit).toBeLessThan(spot.result.profit / 2);
  });
  it("median of three: manipulating one source is useless; two of three breaks it", () => {
    const one = attack({ ...base, kind: "median", j: 1, F: 500_000 });
    expect(one.oraclePrice).toBe(FAIR);
    expect(bestAttack({ ...base, kind: "median", j: 1 }).worth).toBe(false);
    const two = attack({ ...base, kind: "median", j: 2, F: 500_000 });
    expect(two.oraclePrice).toBeCloseTo(22.4775, 6);
    expect(two.cost).toBeCloseTo(2 * 2250.99598898995, 3);
  });
  it("a lower lending cap shrinks the loot", () => {
    const big = bestAttack({ ...base, kind: "spot" }).result.profit;
    const small = bestAttack({ ...base, kind: "spot", lendable: 100_000 }).result.profit;
    expect(small).toBeLessThan(big);
    expect(small).toBeLessThan(100_000);
  });
  it("if LTV·ratio ≤ 1 the attacker posts no collateral and only pays the cost", () => {
    const r = attack({ ...base, F: 10_000 }); // 价格只涨约 2%，75% × 1.02 < 1
    expect(r.collateral).toBe(0);
    expect(r.borrowed).toBe(0);
    expect(r.profit).toBeCloseTo(-r.cost, 9);
  });
});

describe("parseNum", () => {
  it("handles commas and gives Chinese errors", () => {
    expect(parseNum("1,000,000", 1, 1e10, "池子深度")).toEqual({ ok: true, value: 1_000_000 });
    expect(parseNum("", 1, 1e10, "池子深度")).toMatchObject({ ok: false });
    expect(parseNum("x", 1, 1e10, "池子深度")).toMatchObject({ ok: false });
    expect(parseNum("0", 1, 1e10, "池子深度")).toMatchObject({ ok: false });
  });
});
