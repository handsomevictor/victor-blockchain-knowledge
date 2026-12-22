import { describe, it, expect } from "vitest";
import { pricePath, simulate, fundingSchedule, breakevenAnnual, parseSigned, DEFAULT_BASIS, type BasisInput, type PathKind } from "../src/widgets/basistrade/basistrade";
import { liqPrice } from "../src/widgets/margin/margin";

const base = (over: Partial<BasisInput> = {}): BasisInput => ({ ...DEFAULT_BASIS, ...over });
const KINDS: PathKind[] = ["flat", "up", "down", "dip", "spike"];

describe("price paths", () => {
  it("every path starts at p0 and has days + 1 points", () => {
    for (const k of KINDS) {
      const p = pricePath(k, 45_100, 90);
      expect(p.length).toBe(91);
      expect(p[0]).toBe(45_100);
      for (const x of p) expect(x).toBeGreaterThan(0);
    }
  });
  it("up ends +50%, down ends −50%, dip and spike come back to p0", () => {
    expect(pricePath("up", 100, 60)[60]).toBeCloseTo(150, 9);
    expect(pricePath("down", 100, 60)[60]).toBeCloseTo(50, 9);
    expect(pricePath("dip", 100, 60)[60]).toBeCloseTo(100, 9);
    expect(pricePath("spike", 100, 60)[60]).toBeCloseTo(100, 9);
    expect(Math.max(...pricePath("spike", 100, 60))).toBeCloseTo(160, 9);
    expect(Math.min(...pricePath("dip", 100, 60))).toBeCloseTo(60, 9);
  });
});

describe("funding schedule", () => {
  it("interpolates the annualised rate linearly from start to end, daily rate = annual / 365", () => {
    const s = fundingSchedule(0.3, 0.1, 5);
    expect(s.length).toBe(5);
    expect(s[0]).toBeCloseTo(0.3 / 365, 15);
    expect(s[4]).toBeCloseTo(0.1 / 365, 15);
    expect(s[2]).toBeCloseTo(0.2 / 365, 15);
  });
});

describe("cash-and-carry simulation", () => {
  it("splits capital into spot and short-perp margin by the short leverage", () => {
    const r = simulate(base({ capital: 150_000, p0: 50_000, shortLev: 2 }));
    expect(r.q).toBeCloseTo(150_000 / (50_000 * 1.5), 12); // 2 BTC
    expect(r.spotCost).toBeCloseTo(100_000, 6);
    expect(r.margin).toBeCloseTo(50_000, 6);
  });

  it("is delta neutral: spot PnL + perp PnL = 0 on every day of every path (until liquidation)", () => {
    for (const k of KINDS) {
      const inp = base({ shortLev: 1 });
      const r = simulate({ ...inp, path: pricePath(k, inp.p0, inp.days) });
      expect(r.liquidatedDay).toBeNull();
      for (const row of r.rows) expect(row.spotPnl + row.perpPnl).toBeCloseTo(0, 6);
    }
  });

  it("portfolio value minus collected funding stays equal to the starting capital, whatever the price does", () => {
    for (const k of KINDS) {
      const inp = base({ shortLev: 1, fundStartAnn: 0.2, fundEndAnn: -0.05 });
      const r = simulate({ ...inp, path: pricePath(k, inp.p0, inp.days) });
      for (const row of r.rows) expect(row.value - row.fundingCum).toBeCloseTo(inp.capital, 6);
    }
  });

  it("flat price, constant funding: total funding = notional × annual × days / 365", () => {
    const inp = base({ fundStartAnn: 0.1, fundEndAnn: 0.1, days: 90 });
    const r = simulate({ ...inp, path: pricePath("flat", inp.p0, inp.days) });
    const notional = r.q * inp.p0;
    expect(r.funding).toBeCloseTo((notional * 0.1 * 90) / 365, 6);
  });

  it("funding accumulates day by day on the current notional q × p_t", () => {
    const inp = base({ fundStartAnn: 0.25, fundEndAnn: -0.1, days: 30 });
    const path = pricePath("up", inp.p0, inp.days);
    const r = simulate({ ...inp, shortLev: 1, path });
    const sched = fundingSchedule(0.25, -0.1, 30);
    let cum = 0;
    for (let t = 1; t <= 30; t++) {
      cum += r.q * path[t] * sched[t - 1];
      expect(r.rows[t].fundingCum).toBeCloseTo(cum, 6);
    }
    expect(r.funding).toBeCloseTo(cum, 6);
  });

  it("net = funding − fees − capital cost when not liquidated; fees are 4 fills", () => {
    const inp = base({ feeRate: 0.0005, capitalCostAnn: 0.04, days: 90, fundStartAnn: 0.1, fundEndAnn: 0.1 });
    const path = pricePath("down", inp.p0, inp.days);
    const r = simulate({ ...inp, path });
    const fees = inp.feeRate * r.q * inp.p0 * 2 + inp.feeRate * r.q * path[90] * 2;
    expect(r.fees).toBeCloseTo(fees, 6);
    expect(r.capitalCost).toBeCloseTo((inp.capital * 0.04 * 90) / 365, 6);
    expect(r.net).toBeCloseTo(r.funding - r.fees - r.capitalCost, 6);
  });

  it("negative funding makes the trade lose money", () => {
    const inp = base({ fundStartAnn: -0.1, fundEndAnn: -0.1 });
    const r = simulate({ ...inp, path: pricePath("flat", inp.p0, inp.days) });
    expect(r.funding).toBeLessThan(0);
    expect(r.net).toBeLessThan(0);
  });

  it("break-even funding makes net exactly zero on a flat path", () => {
    const inp = base();
    const be = breakevenAnnual(inp);
    const r = simulate({ ...inp, fundStartAnn: be, fundEndAnn: be, path: pricePath("flat", inp.p0, inp.days) });
    expect(r.net).toBeCloseTo(0, 6);
  });

  it("2x short leg is liquidated when price rises ~48%; 1x is not", () => {
    const inp = base({ shortLev: 2, fundStartAnn: 0, fundEndAnn: 0 });
    const path = pricePath("up", inp.p0, inp.days);
    const r2 = simulate({ ...inp, path });
    expect(r2.liquidatedDay).not.toBeNull();
    const r1 = simulate({ ...inp, shortLev: 1, path });
    expect(r1.liquidatedDay).toBeNull();
  });

  it("with zero funding, the first liquidated day is the first day the price reaches the chapter-15 short liquidation price", () => {
    for (const lev of [2, 3, 5]) {
      const inp = base({ shortLev: lev, fundStartAnn: 0, fundEndAnn: 0, maintRate: 0.0125 });
      const path = pricePath("spike", inp.p0, inp.days);
      const r = simulate({ ...inp, path });
      const lp = liqPrice({ side: -1, entry: inp.p0, size: r.q, margin: r.margin, maxLev: 40 })!; // maintRate(40) = 1.25%
      expect(r.liqPrice).toBeCloseTo(lp, 6);
      const first = path.findIndex((p) => p > lp);
      expect(r.liquidatedDay).toBe(first);
    }
  });

  it("after liquidation the spot leg is unhedged: a price round trip still loses the short margin", () => {
    const inp = base({ shortLev: 2, fundStartAnn: 0, fundEndAnn: 0, feeRate: 0, capitalCostAnn: 0 });
    const r = simulate({ ...inp, path: pricePath("spike", inp.p0, inp.days) });
    expect(r.liquidatedDay).not.toBeNull();
    // 价格最后回到起点：现货不亏不赚，空头保证金全部亏掉
    expect(r.net).toBeCloseTo(-r.margin, 6);
  });
});

describe("parseSigned", () => {
  it("accepts negative and positive percentages", () => {
    expect(parseSigned("-12.5", -500, 500, "x")).toEqual({ ok: true, value: -12.5 });
    expect(parseSigned(" 30 ", -500, 500, "x")).toEqual({ ok: true, value: 30 });
  });
  it("rejects junk with a Chinese message", () => {
    for (const bad of ["", "abc", "1e3", "--1", "600"]) {
      const r = parseSigned(bad, -500, 500, "年化资金费");
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
