import { describe, it, expect } from "vitest";
import { swap, arbitrage, makePool } from "../src/widgets/amm/amm";
import {
  growth, netApr, netApy, rebaseState, wrappedState, rewardSplit, series,
  cachedRebasePool, syncedRebasePool, wrappedPool, validateLst, DEFAULT_LST, type LstParams,
} from "../src/widgets/lstrate/lstrate";

const P = (over: Partial<LstParams> = {}): LstParams => ({ ...DEFAULT_LST, ...over });

describe("compounding", () => {
  it("net APR = gross × (1 − fee)", () => {
    expect(netApr(0.026, 0.1)).toBeCloseTo(0.0234, 12);
    expect(netApr(0.05, 0)).toBeCloseTo(0.05, 12);
  });
  it("growth compounds the daily net rate: (1 + r(1 − f)/365)^n", () => {
    expect(growth(0.026, 0.1, 365)).toBeCloseTo((1 + 0.0234 / 365) ** 365, 12);
    expect(growth(0.026, 0.1, 0)).toBe(1);
    expect(growth(0.03, 0.2, 730)).toBeCloseTo((1 + 0.024 / 365) ** 730, 12);
  });
  it("net APY = growth over 365 days − 1, slightly above net APR", () => {
    const y = netApy(0.026, 0.1);
    expect(y).toBeCloseTo((1 + 0.0234 / 365) ** 365 - 1, 12);
    expect(y).toBeGreaterThan(0.0234);
    expect(y).toBeLessThan(0.0234 * 1.02);
  });
  it("fee 100% means no growth; fee 0 keeps the whole gross rate", () => {
    expect(growth(0.03, 1, 365)).toBe(1);
    expect(growth(0.03, 0, 365)).toBeCloseTo((1 + 0.03 / 365) ** 365, 12);
  });
});

describe("rebase token vs exchange-rate token", () => {
  it("the two give exactly the same value on every day", () => {
    for (const days of [0, 1, 30, 365, 1000]) {
      const p = P({ deposit: 10, apr: 0.026, fee: 0.1, rate0: 1.2, days });
      expect(rebaseState(p, days).value).toBeCloseTo(wrappedState(p, days).value, 10);
    }
  });
  it("rebase: balance grows, price stays 1, shares stay constant", () => {
    const p = P({ deposit: 10, rate0: 1.2 });
    const a = rebaseState(p, 0), b = rebaseState(p, 365);
    expect(a.balance).toBeCloseTo(10, 12);
    expect(b.balance).toBeCloseTo(10 * growth(p.apr, p.fee, 365), 10);
    expect(b.price).toBe(1);
    expect(a.shares).toBeCloseTo(10 / 1.2, 12);
    expect(b.shares).toBeCloseTo(a.shares, 12);
  });
  it("exchange-rate: balance constant = deposit / rate0, rate grows", () => {
    const p = P({ deposit: 12, rate0: 1.2 });
    const a = wrappedState(p, 0), b = wrappedState(p, 200);
    expect(a.balance).toBeCloseTo(10, 12);
    expect(b.balance).toBeCloseTo(10, 12);
    expect(b.rate).toBeCloseTo(1.2 * growth(p.apr, p.fee, 200), 12);
    expect(b.value).toBeCloseTo(12 * growth(p.apr, p.fee, 200), 10);
  });
  it("rebase shares equal the wrapped balance (wstETH is just Lido shares)", () => {
    const p = P({ deposit: 7, rate0: 1.25 });
    expect(rebaseState(p, 100).shares).toBeCloseTo(wrappedState(p, 100).balance, 12);
  });
});

describe("who gets the rewards", () => {
  it("fee = f/(1 − f) × net rewards, gross = net + fee", () => {
    const p = P({ deposit: 100, apr: 0.026, fee: 0.1, days: 365 });
    const s = rewardSplit(p);
    expect(s.net).toBeCloseTo(100 * (growth(0.026, 0.1, 365) - 1), 10);
    expect(s.fee).toBeCloseTo((s.net * 0.1) / 0.9, 10);
    expect(s.gross).toBeCloseTo(s.net + s.fee, 10);
  });
  it("fee matches a day-by-day simulation", () => {
    const p = P({ deposit: 50, apr: 0.04, fee: 0.15, days: 400 });
    let v = 50, fee = 0;
    for (let d = 0; d < 400; d++) {
      const gross = (v * 0.04) / 365;
      fee += gross * 0.15;
      v += gross * 0.85;
    }
    const s = rewardSplit(p);
    expect(s.net).toBeCloseTo(v - 50, 9);
    expect(s.fee).toBeCloseTo(fee, 9);
  });
  it("fee 0 → nothing taken; fee 100% → net 0 and fee is reported as gross of a no-growth pool", () => {
    expect(rewardSplit(P({ fee: 0 })).fee).toBe(0);
    const s = rewardSplit(P({ fee: 1, deposit: 10, apr: 0.03, days: 365 }));
    expect(s.net).toBe(0);
    expect(s.fee).toBeCloseTo((10 * 0.03 * 365) / 365, 10);
  });
});

describe("series for the chart", () => {
  it("starts at day 0, ends at the last day, and is monotone", () => {
    const p = P({ days: 365 });
    const s = series(p, 12);
    expect(s[0].day).toBe(0);
    expect(s.at(-1)!.day).toBe(365);
    for (let i = 1; i < s.length; i++) {
      expect(s[i].rebaseBalance).toBeGreaterThanOrEqual(s[i - 1].rebaseBalance);
      expect(s[i].rate).toBeGreaterThanOrEqual(s[i - 1].rate);
      expect(s[i].wrappedBalance).toBeCloseTo(s[0].wrappedBalance, 12);
    }
  });
});

describe("putting the tokens in an x·y = k pool (reuses chapter 20 amm.ts)", () => {
  it("cached reserves: the rebase surplus sits outside the reserves and anyone can skim it", () => {
    const r = cachedRebasePool({ tokens: 1000, eth: 1000, fee: 0.003 }, 1.01);
    expect(r.actual).toBeCloseTo(1010, 9);
    expect(r.reserve).toBe(1000);
    expect(r.skimmable).toBeCloseTo(10, 9);
    expect(r.spot).toBeCloseTo(1, 12); // 价格没动，但收益不归 LP
  });
  it("synced reserves: price falls below 1 and the arbitrage equals amm.arbitrage at 1", () => {
    const r = syncedRebasePool({ tokens: 1000, eth: 1000, fee: 0.003 }, 1.01);
    expect(r.spotBefore).toBeCloseTo(1000 / 1010, 12);
    const direct = arbitrage(makePool(1010, 1000 / 1010, 0.003), 1);
    expect(r.arbProfit).toBeCloseTo(direct.profit, 9);
    expect(r.spotAfter).toBeLessThan(1);
    expect(r.spotAfter).toBeGreaterThan(r.spotBefore);
  });
  it("wrapped token: reserves unchanged, fair price rises, arbitrage via amm.arbitrage", () => {
    const r = wrappedPool({ tokens: 1000, eth: 1200, fee: 0.003 }, 1.2, 1.01);
    expect(r.fair).toBeCloseTo(1.212, 12);
    expect(r.spotBefore).toBeCloseTo(1.2, 12);
    const direct = arbitrage(makePool(1000, 1.2, 0.003), 1.212);
    expect(r.arbProfit).toBeCloseTo(direct.profit, 9);
  });
  it("with no pool fee, synced-rebase and wrapped lose exactly the same value to arbitrage", () => {
    const a = syncedRebasePool({ tokens: 1000, eth: 1000, fee: 0 }, 1.02);
    const b = wrappedPool({ tokens: 1000 / 1.2, eth: 1000, fee: 0 }, 1.2, 1.02);
    expect(a.arbProfit).toBeCloseTo(b.arbProfit, 9);
    // 无手续费时利润 = (√(P·y) − √x)²
    expect(a.arbProfit).toBeCloseTo((Math.sqrt(1020) - Math.sqrt(1000)) ** 2, 9);
  });
  it("arbitrage trades are real amm swaps (k never falls)", () => {
    const r = wrappedPool({ tokens: 1000, eth: 1200, fee: 0.003 }, 1.2, 1.05);
    const s = swap(makePool(1000, 1.2, 0.003), "buy", r.arbIn);
    expect(s.kAfter).toBeGreaterThanOrEqual(s.kBefore);
    expect(r.arbIn).toBeCloseTo(s.amountIn, 9);
  });
  it("growth 1 → nothing to skim and no arbitrage", () => {
    expect(cachedRebasePool({ tokens: 500, eth: 500, fee: 0.003 }, 1).skimmable).toBe(0);
    expect(syncedRebasePool({ tokens: 500, eth: 500, fee: 0.003 }, 1).arbProfit).toBe(0);
    expect(wrappedPool({ tokens: 500, eth: 600, fee: 0.003 }, 1.2, 1).arbProfit).toBe(0);
  });
});

describe("validation (Chinese messages, no crash)", () => {
  it("accepts the defaults", () => expect(validateLst(DEFAULT_LST)).toBeNull());
  it("rejects fee ≥ 100% and negative / huge APR", () => {
    expect(validateLst(P({ fee: 1 }))).toMatch(/抽成/);
    expect(validateLst(P({ apr: -0.01 }))).toMatch(/年化/);
    expect(validateLst(P({ apr: 2 }))).toMatch(/年化/);
  });
  it("rejects non-integer or too many days, non-positive deposit or rate", () => {
    expect(validateLst(P({ days: 10.5 }))).toMatch(/天数/);
    expect(validateLst(P({ days: 20000 }))).toMatch(/天数/);
    expect(validateLst(P({ deposit: 0 }))).toMatch(/存入/);
    expect(validateLst(P({ rate0: 0 }))).toMatch(/汇率/);
    expect(validateLst(P({ apr: NaN }))).toMatch(/数字/);
  });
});
