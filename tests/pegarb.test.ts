import { describe, it, expect } from "vitest";
import { outStable, getD, marginalStable } from "../src/widgets/stableswap/stableswap";
import {
  priceS, sellS, buyS, poolAtPrice, arbTarget, arbStep, simulate, validatePeg, DEFAULT_PEG, type PegParams,
} from "../src/widgets/pegarb/pegarb";

const base = (over: Partial<PegParams> = {}): PegParams => ({ ...DEFAULT_PEG, ...over });

describe("pool trades reuse the chapter-20 StableSwap formulas", () => {
  it("selling S into the pool pays exactly outStable(dx, s, u, A)", () => {
    const pool = { s: 1_200_000, u: 800_000, A: 100 };
    const r = sellS(pool, 50_000);
    expect(r.out).toBeCloseTo(outStable(50_000, 1_200_000, 800_000, 100), 9);
    expect(r.pool.s).toBeCloseTo(1_250_000, 9);
    expect(r.pool.u).toBeCloseTo(800_000 - r.out, 9);
  });
  it("buying S with USDC pays exactly outStable(du, u, s, A)", () => {
    const pool = { s: 1_200_000, u: 800_000, A: 100 };
    const r = buyS(pool, 30_000);
    expect(r.out).toBeCloseTo(outStable(30_000, 800_000, 1_200_000, 100), 9);
    expect(r.pool.u).toBeCloseTo(830_000, 9);
  });
  it("trades keep the invariant D unchanged (no pool fee)", () => {
    const pool = { s: 1_000_000, u: 1_000_000, A: 50 };
    const r = sellS(pool, 300_000);
    expect(getD(r.pool.s, r.pool.u, 50).D).toBeCloseTo(getD(1e6, 1e6, 50).D, 3);
  });
  it("price of S = marginalStable(s, u, A); a balanced pool prices S at 1", () => {
    expect(priceS({ s: 1e6, u: 1e6, A: 100 })).toBeCloseTo(1, 6);
    const p = { s: 1.5e6, u: 0.5e6, A: 100 };
    expect(priceS(p)).toBeCloseTo(marginalStable(1.5e6, 0.5e6, 100), 12);
    expect(priceS(p)).toBeLessThan(1);
  });
  it("A = 0 is constant product: price = u / s", () => {
    expect(priceS({ s: 2e6, u: 1e6, A: 0 })).toBeCloseTo(0.5, 5);
  });
});

describe("pool at a target price", () => {
  it("hits the requested price and keeps D of the balanced pool", () => {
    for (const A of [0, 10, 100, 1000]) {
      for (const target of [0.5, 0.9, 0.97, 1.03, 1.2]) {
        const p = poolAtPrice(1_000_000, A, target);
        expect(priceS(p)).toBeCloseTo(target, 6);
        expect(getD(p.s, p.u, A).D).toBeCloseTo(2_000_000, 2);
        if (target < 1) expect(p.s).toBeGreaterThan(p.u);
        else expect(p.s).toBeLessThan(p.u);
      }
    }
  });
});

describe("no-arbitrage band", () => {
  it("lower edge = (1 − redeem fee)/(1 + delay cost), upper edge = (1 + mint fee)(1 + delay cost)", () => {
    const t = arbTarget(base({ redeemFee: 0.005, mintFee: 0.002, delayDays: 2, capitalRate: 0.0365 }));
    const h = 0.0365 * 2 / 365;
    expect(t.low).toBeCloseTo(0.995 / (1 + h), 12);
    expect(t.high).toBeCloseTo(1.002 * (1 + h), 12);
  });
});

describe("one arbitrage step", () => {
  it("below the peg: buys S in the pool and redeems; price ends at the lower edge", () => {
    const p = base({ redeemFee: 0, delayDays: 0, cap: 1e12, minRedeem: 0 });
    const pool = poolAtPrice(1_000_000, 100, 0.97);
    const r = arbStep(pool, p);
    expect(r.kind).toBe("redeem");
    expect(priceS(r.pool)).toBeCloseTo(1, 6);
    // 利润 = 赎回所得 − 付出的 USDC
    expect(r.profit).toBeCloseTo(r.amountS - r.usdc, 6);
    expect(r.profit).toBeGreaterThan(0);
  });
  it("with a redemption fee the price stops at 1 − fee, not at 1", () => {
    for (const fee of [0.001, 0.005, 0.01]) {
      const p = base({ redeemFee: fee, delayDays: 0, cap: 1e12, minRedeem: 0 });
      const r = arbStep(poolAtPrice(1_000_000, 100, 0.95), p);
      expect(priceS(r.pool)).toBeCloseTo(1 - fee, 6);
      expect(r.profit).toBeCloseTo(r.amountS * (1 - fee) - r.usdc, 6);
    }
  });
  it("the stopping point is the profit-maximising size (a bit more or less earns less)", () => {
    const p = base({ redeemFee: 0.002, delayDays: 0, cap: 1e12, minRedeem: 0 });
    const pool = poolAtPrice(1_000_000, 100, 0.96);
    const r = arbStep(pool, p);
    const profitAt = (du: number) => buyS(pool, du).out * (1 - 0.002) - du;
    expect(profitAt(r.usdc)).toBeCloseTo(r.profit, 6);
    expect(profitAt(r.usdc * 0.95)).toBeLessThan(r.profit);
    expect(profitAt(r.usdc * 1.05)).toBeLessThan(r.profit);
  });
  it("inside the band nothing happens", () => {
    const p = base({ redeemFee: 0.01, delayDays: 0, minRedeem: 0 });
    const r = arbStep(poolAtPrice(1_000_000, 100, 0.995), p);
    expect(r.kind).toBe("none");
    expect(r.profit).toBe(0);
  });
  it("redemptions paused → no arbitrage below the peg", () => {
    const p = base({ paused: true });
    const r = arbStep(poolAtPrice(1_000_000, 100, 0.9), p);
    expect(r.kind).toBe("none");
  });
  it("per-round cap limits how much S is redeemed", () => {
    const p = base({ redeemFee: 0, delayDays: 0, cap: 50_000, minRedeem: 0 });
    const r = arbStep(poolAtPrice(1_000_000, 100, 0.9), p);
    expect(r.amountS).toBeCloseTo(50_000, 6);
    expect(priceS(r.pool)).toBeLessThan(1);
    expect(priceS(r.pool)).toBeGreaterThan(0.9);
  });
  it("minimum redemption: a deviation too small to cover the minimum ticket is left alone", () => {
    // 价格 0.9995：最优套利量很小，而且按最低赎回额硬买会亏
    const p = base({ redeemFee: 0, delayDays: 0, cap: 1e12, minRedeem: 5_000_000 });
    const r = arbStep(poolAtPrice(1_000_000, 100, 0.9995), p);
    expect(r.kind).toBe("none");
  });
  it("above the peg: mints at 1 + fee and sells into the pool; price ends at the upper edge", () => {
    const p = base({ mintFee: 0.001, delayDays: 0, cap: 1e12, minRedeem: 0 });
    const r = arbStep(poolAtPrice(1_000_000, 100, 1.03), p);
    expect(r.kind).toBe("mint");
    expect(priceS(r.pool)).toBeCloseTo(1.001, 6);
    expect(r.profit).toBeCloseTo(r.usdc - r.amountS * 1.001, 6);
    expect(r.profit).toBeGreaterThan(0);
  });
  it("delay with a capital cost widens the band", () => {
    const p = base({ redeemFee: 0, delayDays: 30, capitalRate: 0.1, cap: 1e12, minRedeem: 0 });
    const r = arbStep(poolAtPrice(1_000_000, 100, 0.95), p);
    expect(priceS(r.pool)).toBeCloseTo(1 / (1 + 0.1 * 30 / 365), 6);
  });
});

describe("multi-round simulation", () => {
  it("price converges towards the band edge and never overshoots", () => {
    const p = base({ startPrice: 0.95, redeemFee: 0.001, delayDays: 0, cap: 100_000, minRedeem: 0, sellPerRound: 0, rounds: 30 });
    const s = simulate(p);
    const prices = s.rows.map((r) => r.priceAfter);
    for (let i = 1; i < prices.length; i++) expect(prices[i]).toBeGreaterThanOrEqual(prices[i - 1] - 1e-9);
    expect(prices.at(-1)!).toBeCloseTo(0.999, 5);
    for (const x of prices) expect(x).toBeLessThanOrEqual(0.999 + 1e-7);
  });
  it("supply falls by exactly the redeemed amount; reserves fall by what was paid out", () => {
    const p = base({ startPrice: 0.95, redeemFee: 0.002, delayDays: 0, cap: 100_000, minRedeem: 0, rounds: 10 });
    const s = simulate(p);
    const redeemed = s.rows.reduce((a, r) => a + (r.kind === "redeem" ? r.amountS : 0), 0);
    expect(s.supplyStart - s.supplyEnd).toBeCloseTo(redeemed, 4);
    expect(s.reservesStart - s.reservesEnd).toBeCloseTo(redeemed * (1 - 0.002), 4);
    expect(s.feeIncome).toBeCloseTo(redeemed * 0.002, 6);
  });
  it("selling pressure larger than the redemption cap keeps pushing the price down", () => {
    const p = base({ startPrice: 0.99, redeemFee: 0, delayDays: 0, cap: 20_000, minRedeem: 0, sellPerRound: 100_000, rounds: 8 });
    const s = simulate(p);
    expect(s.rows.at(-1)!.priceAfter).toBeLessThan(0.99);
  });
  it("paused redemptions: price only moves with selling pressure", () => {
    const p = base({ startPrice: 0.97, paused: true, sellPerRound: 0, rounds: 5 });
    const s = simulate(p);
    for (const r of s.rows) expect(r.priceAfter).toBeCloseTo(0.97, 6);
  });
});

describe("input validation", () => {
  it("rejects a start price outside (0, 2) and a fee of 100% or more", () => {
    expect(validatePeg(base({ startPrice: 0 }))).toMatch(/价格/);
    expect(validatePeg(base({ redeemFee: 1 }))).toMatch(/费/);
    expect(validatePeg(base())).toBeNull();
  });
  it("rejects selling (or buying) more than 90% of one side of the pool per round", () => {
    expect(validatePeg(base({ sellPerRound: 950_000 }))).toMatch(/抛售/);
    expect(validatePeg(base({ sellPerRound: -950_000 }))).toMatch(/抛售/);
    expect(validatePeg(base({ sellPerRound: 900_000 }))).toBeNull();
  });
});

describe("the default scenario matches the numbers quoted in 23.6", () => {
  it("round 1 ≈ 0.9937 (profit ≈ 3,932), round 2 ≈ 0.9987, then nobody trades", () => {
    const s = simulate(DEFAULT_PEG);
    expect(s.rows[0].kind).toBe("redeem");
    expect(Math.abs(s.rows[0].priceAfter - 0.99374)).toBeLessThan(5e-5);
    expect(Math.abs(s.rows[0].profit - 3932)).toBeLessThan(1);
    expect(s.rows[1].kind).toBe("redeem");
    expect(Math.abs(s.rows[1].priceAfter - 0.99871)).toBeLessThan(5e-5);
    expect(Math.abs(s.rows[1].profit - 676)).toBeLessThan(1);
    for (const r of s.rows.slice(2)) {
      expect(r.kind).toBe("none");
      expect(r.priceAfter).toBeCloseTo(s.rows[1].priceAfter, 12);
    }
  });
});

describe("holding cost is charged on both sides", () => {
  const h = (0.1 * 30) / 365;
  it("redeem: profit = amount × (1 − fee) − USDC paid × (1 + h)", () => {
    const p = base({ redeemFee: 0.003, delayDays: 30, capitalRate: 0.1, cap: 1e12, minRedeem: 0 });
    const pool = poolAtPrice(1_000_000, 100, 0.95);
    const r = arbStep(pool, p);
    expect(r.kind).toBe("redeem");
    expect(buyS(pool, r.usdc).out).toBeCloseTo(r.amountS, 4);
    expect(r.profit).toBeCloseTo(r.amountS * (1 - 0.003) - r.usdc * (1 + h), 6);
    expect(r.profit).toBeGreaterThan(0);
  });
  it("mint: profit = USDC received − amount × (1 + fee) × (1 + h)", () => {
    const p = base({ mintFee: 0.002, delayDays: 30, capitalRate: 0.1, cap: 1e12, minRedeem: 0 });
    const pool = poolAtPrice(1_000_000, 100, 1.05);
    const r = arbStep(pool, p);
    expect(r.kind).toBe("mint");
    expect(sellS(pool, r.amountS).out).toBeCloseTo(r.usdc, 4);
    expect(r.profit).toBeCloseTo(r.usdc - r.amountS * 1.002 * (1 + h), 6);
    expect(priceS(r.pool)).toBeCloseTo(1.002 * (1 + h), 6);
  });
});

describe("minimum ticket below the per-round cap", () => {
  const pool = poolAtPrice(1_000_000, 100, 0.995);
  const p0 = base({ redeemFee: 0, delayDays: 0, cap: 1e12, minRedeem: 0 });
  const opt = arbStep(pool, p0);
  it("forcing the minimum is still profitable → trades exactly the minimum", () => {
    const min = opt.amountS * 1.4;
    const r = arbStep(pool, { ...p0, minRedeem: min, cap: min * 2 });
    expect(r.kind).toBe("redeem");
    expect(r.amountS).toBe(min);
    expect(r.profit).toBeGreaterThan(0);
    expect(r.profit).toBeLessThan(opt.profit);
  });
  it("forcing the minimum would lose money → does nothing", () => {
    const min = opt.amountS * 3;
    const r = arbStep(pool, { ...p0, minRedeem: min, cap: min * 2 });
    expect(r.kind).toBe("none");
    expect(r.amountS).toBe(0);
    // 确认硬做真的亏：买到 min 个 S 要付的 USDC 超过 min
    const D = getD(pool.s, pool.u, 100).D;
    expect(D).toBeGreaterThan(0);
    let lo = 0, hi = min * 2;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (buyS(pool, mid).out < min) lo = mid; else hi = mid; }
    expect(hi).toBeGreaterThan(min);
  });
  it("mint side: cap, minimum ticket and losing minimum are all respected", () => {
    const up = poolAtPrice(1_000_000, 100, 1.05);
    const capped = arbStep(up, base({ mintFee: 0, delayDays: 0, cap: 50_000, minRedeem: 0 }));
    expect(capped.kind).toBe("mint");
    expect(capped.amountS).toBe(50_000);
    expect(priceS(capped.pool)).toBeGreaterThan(1);
    expect(priceS(capped.pool)).toBeLessThan(1.05);

    const near = poolAtPrice(1_000_000, 100, 1.005);
    const m0 = base({ mintFee: 0, delayDays: 0, cap: 1e12, minRedeem: 0 });
    const o = arbStep(near, m0);
    expect(o.kind).toBe("mint");
    const forced = arbStep(near, { ...m0, minRedeem: o.amountS * 1.4, cap: o.amountS * 3 });
    expect(forced.kind).toBe("mint");
    expect(forced.amountS).toBe(o.amountS * 1.4);
    expect(forced.profit).toBeGreaterThan(0);
    expect(arbStep(near, { ...m0, minRedeem: o.amountS * 3, cap: o.amountS * 6 }).kind).toBe("none");
    expect(arbStep(near, { ...m0, minRedeem: o.amountS * 2, cap: o.amountS }).kind).toBe("none");
  });
  it("with no minimum, a pool already at the band edge is reported as inside the band", () => {
    const scenarios: Partial<PegParams>[] = [
      {}, { startPrice: 1.03 }, { redeemFee: 0.01 }, { delayDays: 30, capitalRate: 0.1 }, { A: 0 }, { A: 5000 }, { startPrice: 0.51 }, { startPrice: 1.49 },
    ];
    for (const over of scenarios) {
      const s = simulate(base({ ...over, minRedeem: 0, rounds: 8 }));
      const idle = s.rows.filter((r) => r.kind === "none");
      expect(idle.length).toBeGreaterThan(0);
      for (const r of idle) expect(r.note).toBe("在无套利区间内");
    }
  });
});

describe("mint-side accounting", () => {
  it("supply rises by the minted amount, reserves by amount × (1 + fee), fee income = amount × fee", () => {
    const s = simulate(base({ startPrice: 1.03, mintFee: 0.002, delayDays: 0, cap: 100_000, minRedeem: 0, rounds: 10 }));
    const minted = s.rows.reduce((a, r) => a + (r.kind === "mint" ? r.amountS : 0), 0);
    expect(minted).toBeGreaterThan(0);
    expect(s.rows.some((r) => r.kind === "redeem")).toBe(false);
    expect(s.supplyEnd - s.supplyStart).toBeCloseTo(minted, 4);
    expect(s.reservesEnd - s.reservesStart).toBeCloseTo(minted * 1.002, 4);
    expect(s.feeIncome).toBeCloseTo(minted * 0.002, 6);
    expect(s.reservesEnd - s.supplyEnd).toBeCloseTo(s.feeIncome, 4);
  });
});
