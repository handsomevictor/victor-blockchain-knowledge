import { describe, it, expect } from "vitest";
import { arbTarget, poolAtPrice, priceS, arbStep, DEFAULT_PEG } from "../src/widgets/pegarb/pegarb";
import {
  churnPerDay, queueDays, lstBand, arbAnnualReturn, breakEvenDays, simulateLst, validateLstDisc, queueTrend,
  DEFAULT_LSTD, type LstDiscParams,
} from "../src/widgets/lstdiscount/lstdiscount";

const P = (over: Partial<LstDiscParams> = {}): LstDiscParams => ({ ...DEFAULT_LSTD, ...over });

describe("exit churn (same numbers as section 11.7)", () => {
  it("Electra: min(256, max(128, S/65536)) per epoch × 225 epochs", () => {
    expect(churnPerDay(44_600_000, "electra")).toBe(57_600);
    expect(churnPerDay(5_000_000, "electra")).toBe(128 * 225); // 5e6/65536 ≈ 76 → 下限 128
    expect(churnPerDay(12_000_000, "electra")).toBeCloseTo((12_000_000 / 65_536) * 225, 6);
  });
  it("EIP-8061 exit: max(128, S/32768) per epoch, no cap", () => {
    expect(churnPerDay(44_600_000, "eip8061")).toBeCloseTo((44_600_000 / 32_768) * 225, 6);
    expect(churnPerDay(44_600_000, "eip8061")).toBeGreaterThan(306_000);
    expect(churnPerDay(44_600_000, "eip8061")).toBeLessThan(306_500);
    expect(churnPerDay(1_000_000, "eip8061")).toBe(128 * 225);
  });
  it("queue days = queue / churn + fixed extra wait", () => {
    expect(queueDays(1_376_000, 57_600, 1)).toBeCloseTo(1_376_000 / 57_600 + 1, 12);
    expect(queueDays(0, 57_600, 1.1)).toBeCloseTo(1.1, 12);
  });
});

describe("no-arbitrage band is the chapter-23 band (pegarb.arbTarget)", () => {
  it("with zero risk premium the lower edge equals arbTarget exactly", () => {
    for (const [f, d, c] of [[0, 25, 0.05], [0.001, 3, 0.06], [0.01, 60, 0.1]] as const) {
      const ours = lstBand({ fee: f, days: d, capital: c, risk: 0 });
      const ch23 = arbTarget({ redeemFee: f, mintFee: 0, delayDays: d, capitalRate: c });
      expect(ours.low).toBeCloseTo(ch23.low, 14);
    }
  });
  it("risk premium simply adds to the required annual return", () => {
    const a = lstBand({ fee: 0, days: 25, capital: 0.05, risk: 0.03 });
    const b = arbTarget({ redeemFee: 0, mintFee: 0, delayDays: 25, capitalRate: 0.08 });
    expect(a.low).toBeCloseTo(b.low, 14);
    expect(a.low).toBeCloseTo(1 / (1 + (0.08 * 25) / 365), 14);
  });
  it("upper edge is 1 + mint fee: minting an LST is instant (no waiting cost)", () => {
    expect(lstBand({ fee: 0, days: 40, capital: 0.1, risk: 0.05 }).high).toBe(1);
  });
  it("lower edge falls as waiting, capital cost, risk premium or fee rise", () => {
    const base = { fee: 0, days: 25, capital: 0.05, risk: 0.01 };
    const low = (o: Partial<typeof base>) => lstBand({ ...base, ...o }).low;
    expect(low({ days: 50 })).toBeLessThan(low({}));
    expect(low({ capital: 0.08 })).toBeLessThan(low({}));
    expect(low({ risk: 0.05 })).toBeLessThan(low({}));
    expect(low({ fee: 0.001 })).toBeLessThan(low({}));
    expect(low({ days: 0 })).toBeCloseTo(1, 14);
  });
  it("book example: 25 days, 5% → about 0.99659", () => {
    expect(lstBand({ fee: 0, days: 25, capital: 0.05, risk: 0 }).low).toBeCloseTo(0.996587, 6);
  });
});

describe("arbitrageur's annualised return", () => {
  it("((1 − f)/p − 1) × 365 / d, and it equals the required return exactly at the band edge", () => {
    expect(arbAnnualReturn(0.99, 0, 30)).toBeCloseTo((1 / 0.99 - 1) * (365 / 30), 12);
    const edge = lstBand({ fee: 0.001, days: 20, capital: 0.06, risk: 0.02 }).low;
    expect(arbAnnualReturn(edge, 0.001, 20)).toBeCloseTo(0.08, 12);
  });
  it("break-even waiting days for a given price", () => {
    // p = 0.98, 要求 8%：(1/0.98 − 1) × 365 / 0.08 ≈ 93.1 天
    expect(breakEvenDays(0.98, 0, 0.08)).toBeCloseTo((1 / 0.98 - 1) * 365 / 0.08, 9);
    expect(breakEvenDays(1.0, 0, 0.08)).toBe(0); // 不打折就没有等待的余地
    expect(breakEvenDays(0.99, 0, 0)).toBe(Infinity);
  });
});

describe("panic simulation (reuses pegarb.arbStep on a StableSwap pool)", () => {
  it("one round with an empty queue matches pegarb.arbStep directly", () => {
    const p = P({ startPrice: 0.97, queueEth: 0, sellPerRound: 0, rounds: 1, cap: 50_000 });
    const sim = simulateLst(p);
    const pool = poolAtPrice(p.depth, p.A, 0.97);
    const days = queueDays(0, churnPerDay(p.totalStake, p.rule), p.extraDays);
    const direct = arbStep(pool, {
      ...DEFAULT_PEG, depth: p.depth, A: p.A, redeemFee: p.fee, mintFee: 0, delayDays: days,
      capitalRate: p.capital + p.risk, cap: p.cap, minRedeem: 0, paused: false,
    });
    expect(sim.rows[0].redeemed).toBeCloseTo(direct.amountS, 6);
    expect(sim.rows[0].profit).toBeCloseTo(direct.profit, 6);
    expect(sim.rows[0].priceAfter).toBeCloseTo(priceS(direct.pool), 9);
  });
  it("redemptions join the exit queue; the queue drains by churn each day", () => {
    const p = P({ startPrice: 0.95, queueEth: 100_000, sellPerRound: 0, rounds: 2, cap: 30_000 });
    const sim = simulateLst(p);
    const churn = churnPerDay(p.totalStake, p.rule);
    const r1 = sim.rows[0];
    expect(r1.queueBefore).toBeCloseTo(Math.max(0, 100_000 - churn), 6);
    expect(r1.queueAfter).toBeCloseTo(r1.queueBefore + r1.redeemed, 6);
    expect(sim.rows[1].queueBefore).toBeCloseTo(Math.max(0, r1.queueAfter - churn), 6);
  });
  it("a longer queue pushes the lower edge down and leaves the price lower", () => {
    const short = simulateLst(P({ startPrice: 0.97, queueEth: 0, rounds: 6 }));
    const long = simulateLst(P({ startPrice: 0.97, queueEth: 3_000_000, rounds: 6 }));
    expect(long.rows.at(-1)!.low).toBeLessThan(short.rows.at(-1)!.low);
    expect(long.rows.at(-1)!.priceAfter).toBeLessThan(short.rows.at(-1)!.priceAfter);
  });
  it("withdrawals closed (2022 before Shapella): no arbitrage, panic selling just sinks the price", () => {
    const sim = simulateLst(P({ startPrice: 0.99, withdrawalsOpen: false, sellPerRound: 10_000, rounds: 5 }));
    expect(sim.rows.every((r) => r.redeemed === 0)).toBe(true);
    for (let i = 1; i < sim.rows.length; i++) expect(sim.rows[i].priceAfter).toBeLessThan(sim.rows[i - 1].priceAfter);
  });
  it("price never ends a round above 1 or below where it started the round after selling", () => {
    const sim = simulateLst(P({ startPrice: 0.96, sellPerRound: 20_000, rounds: 8 }));
    for (const r of sim.rows) {
      expect(r.priceAfter).toBeLessThanOrEqual(1 + 1e-12);
      expect(r.priceAfter).toBeGreaterThanOrEqual(r.priceAfterSell - 1e-12);
    }
  });
});


describe("simulation bookkeeping (acceptance round 1)", () => {
  it("day 2 waiting days = queueBefore / churn + extra", () => {
    const p = P({ startPrice: 0.95, queueEth: 500_000, rounds: 3, cap: 40_000, extraDays: 1.5 });
    const sim = simulateLst(p);
    const r2 = sim.rows[1];
    expect(r2.days).toBeCloseTo(r2.queueBefore / sim.churn + 1.5, 12);
    expect(r2.queueBefore).toBeCloseTo(Math.max(0, sim.rows[0].queueAfter - sim.churn), 6);
  });
  it("a queue shorter than one day of churn never goes negative", () => {
    const sim = simulateLst(P({ queueEth: 10_000, startPrice: 0.999, rounds: 2 }));
    expect(sim.rows[0].queueBefore).toBe(0);
    for (const r of sim.rows) { expect(r.queueBefore).toBeGreaterThanOrEqual(0); expect(r.days).toBeCloseTo(r.queueBefore / sim.churn + DEFAULT_LSTD.extraDays, 12); }
  });
  it("with a redemption fee the first day still matches pegarb.arbStep", () => {
    const p = P({ startPrice: 0.96, queueEth: 0, fee: 0.005, rounds: 1, cap: 50_000 });
    const sim = simulateLst(p);
    const days = queueDays(0, churnPerDay(p.totalStake, p.rule), p.extraDays);
    const direct = arbStep(poolAtPrice(p.depth, p.A, 0.96), {
      ...DEFAULT_PEG, depth: p.depth, A: p.A, redeemFee: 0.005, mintFee: 0, delayDays: days,
      capitalRate: p.capital + p.risk, cap: p.cap, minRedeem: 0, paused: false,
    });
    expect(direct.kind).toBe("redeem");
    expect(sim.rows[0].redeemed).toBeCloseTo(direct.amountS, 6);
    expect(sim.rows[0].profit).toBeCloseTo(direct.profit, 6);
  });
  it("every row's lower edge is lstBand(fee, days, capital, risk) — risk premium included", () => {
    const p = P({ startPrice: 0.96, fee: 0.002, risk: 0.03, sellPerRound: 20_000, rounds: 8 });
    const sim = simulateLst(p);
    for (const r of sim.rows) expect(r.low).toBeCloseTo(lstBand({ fee: 0.002, days: r.days, capital: p.capital, risk: 0.03 }).low, 14);
  });
  it("totals equal the sums of the rows", () => {
    const sim = simulateLst(P({ startPrice: 0.95, sellPerRound: 25_000, rounds: 12 }));
    expect(sim.totalRedeemed).toBeCloseTo(sim.rows.reduce((a, r) => a + r.redeemed, 0), 6);
    expect(sim.totalProfit).toBeCloseTo(sim.rows.reduce((a, r) => a + r.profit, 0), 9);
    expect(sim.totalProfit).toBeGreaterThan(0);
  });
  it("queue trend: default scenario shrinks; heavy selling with big arbitrage makes it grow", () => {
    const d = simulateLst(DEFAULT_LSTD);
    expect(queueTrend(d.rows)).toBe("shrink");
    expect(d.rows.at(-1)!.low).toBeGreaterThan(d.rows[0].low);
    const g = simulateLst(P({ cap: 80_000, sellPerRound: 60_000 }));
    expect(queueTrend(g.rows)).toBe("grow");
    expect(g.rows.at(-1)!.low).toBeLessThan(g.rows[0].low);
  });
  it("says flat when every day's redemptions clear before the next day (lower bound does not move)", () => {
    for (const p of [P({ queueEth: 0 }), P({ queueEth: 0, cap: 30_000, sellPerRound: 33_000 }), P({ rounds: 1 })]) {
      const s = simulateLst(p);
      expect(queueTrend(s.rows)).toBe("flat");
      expect(s.rows.at(-1)!.low).toBe(s.rows[0].low);
    }
  });
  it("always agrees with the direction the lower bound moves", () => {
    for (const queueEth of [0, 10_000, 200_000, 1_376_000])
      for (const cap of [30_000, 60_000, 90_000])
        for (const sellPerRound of [0, 33_000, 60_000, 90_000]) {
          const { rows } = simulateLst(P({ queueEth, cap, sellPerRound }));
          const move = Math.sign(rows.at(-1)!.low - rows[0].low);
          expect(queueTrend(rows)).toBe(move < 0 ? "grow" : move > 0 ? "shrink" : "flat");
        }
  });
});

describe("validation", () => {
  it("accepts defaults", () => expect(validateLstDisc(DEFAULT_LSTD)).toBeNull());
  it("rejects start price above 1 or too low", () => {
    expect(validateLstDisc(P({ startPrice: 1.01 }))).toMatch(/起始价格/);
    expect(validateLstDisc(P({ startPrice: 0.4 }))).toMatch(/起始价格/);
  });
  it("rejects fee ≥ 50%, negative rates, sells too large", () => {
    expect(validateLstDisc(P({ fee: 0.5 }))).toMatch(/赎回费/);
    expect(validateLstDisc(P({ capital: -0.01 }))).toMatch(/资金成本|风险/);
    expect(validateLstDisc(P({ sellPerRound: DEFAULT_LSTD.depth }))).toMatch(/抛售/);
    expect(validateLstDisc(P({ rounds: 0 }))).toMatch(/天数|轮/);
  });
  it("rejects capital + risk above 200%/yr and more than 60 days", () => {
    expect(validateLstDisc(P({ capital: 1.5, risk: 0.51 }))).toMatch(/200%/);
    expect(validateLstDisc(P({ capital: 1.5, risk: 0.5 }))).toBeNull();
    expect(validateLstDisc(P({ rounds: 61 }))).toMatch(/天数/);
    expect(validateLstDisc(P({ rounds: 60 }))).toBeNull();
  });
});
