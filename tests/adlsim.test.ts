import { describe, it, expect } from "vitest";
import { runWaterfall, adlScore, markEquity, bankruptcy, DEFAULT_POSITIONS, DEFAULT_PARAMS, type Pos, type Params } from "../src/widgets/adlsim/adlsim";
import { liqPrice, maintRate } from "../src/widgets/margin/margin";

const P = (over: Partial<Params> = {}): Params => ({ ...DEFAULT_PARAMS, ...over });
const prices = [900, 1000, 1150, 1290, 1350, 1420, 1500, 1580, 1650, 1750, 1900, 2100];

describe("building blocks", () => {
  it("mark equity = margin + side × size × (mark − entry)", () => {
    const p: Pos = { id: "x", side: -1, entry: 1600, size: 10, margin: 1600 };
    expect(markEquity(p, 1500)).toBeCloseTo(1600 + 1000, 9);
  });
  it("bankruptcy price = entry − side × margin / size", () => {
    expect(bankruptcy({ id: "a", side: 1, entry: 1500, size: 10, margin: 1500 })).toBeCloseTo(1350, 9);
    expect(bankruptcy({ id: "b", side: -1, entry: 1500, size: 10, margin: 1500 })).toBeCloseTo(1650, 9);
  });
  it("ADL score (Binance FAQ): PnL% × effective leverage for winners, PnL% ÷ leverage for losers; PnL% = PnL / notional, leverage = notional / equity", () => {
    const w: Pos = { id: "w", side: -1, entry: 1700, size: 10, margin: 3400 }; // 5x 空单
    const mark = 1500;
    const pnl = 2000, eq = 5400, notional = 15_000;
    expect(adlScore(w, mark)).toBeCloseTo((pnl / notional) * (notional / eq), 9);
    expect(adlScore(w, mark)).toBeCloseTo(pnl / eq, 9); // 盈利时约掉名义价值
    const l: Pos = { id: "l", side: -1, entry: 1450, size: 10, margin: 1450 };
    const pnl2 = -500, eq2 = 950;
    expect(adlScore(l, mark)).toBeCloseTo((pnl2 / notional) / (notional / eq2), 9);
  });
});

describe("liquidation trigger", () => {
  it("a position is liquidated exactly when the mark passes the chapter-15 liquidation price", () => {
    const l = 0.02; // = maintRate(25)
    expect(maintRate(25)).toBeCloseTo(l, 12);
    for (const pos of DEFAULT_POSITIONS) {
      const lp = liqPrice({ side: pos.side, entry: pos.entry, size: pos.size, margin: pos.margin, maxLev: 25 });
      if (lp === null) continue;
      const beyond = lp * (1 - pos.side * 0.001);
      const inside = lp * (1 + pos.side * 0.001);
      const a = runWaterfall(DEFAULT_POSITIONS, P({ mark: beyond, maint: l }));
      const b = runWaterfall(DEFAULT_POSITIONS, P({ mark: inside, maint: l }));
      expect(a.rows.find((r) => r.id === pos.id)!.liquidated).toBe(true);
      expect(b.rows.find((r) => r.id === pos.id)!.liquidated).toBe(false);
    }
  });
});

describe("conservation of money", () => {
  it("Σ mark equity + insurance fund before = Σ final value + fund after + slippage paid to the outside market, for every price and setting", () => {
    for (const mark of prices) {
      for (const fund of [0, 2_000, 50_000]) {
        for (const slip of [0, 0.02, 0.08]) {
          for (const penalty of [0, 0.01]) {
            const r = runWaterfall(DEFAULT_POSITIONS, P({ mark, fund, slip, penalty }));
            const before = DEFAULT_POSITIONS.reduce((s, p) => s + markEquity(p, mark), 0) + fund;
            const after = r.rows.reduce((s, x) => s + x.finalValue, 0) + r.fundAfter + r.slippageOut;
            expect(after).toBeCloseTo(before, 6);
            expect(r.fundAfter).toBeGreaterThanOrEqual(-1e-9);
          }
        }
      }
    }
  });
  it("nobody ends with negative value: losses beyond margin go to the fund or to ADL", () => {
    for (const mark of prices) {
      const r = runWaterfall(DEFAULT_POSITIONS, P({ mark, fund: 0, slip: 0.05 }));
      for (const x of r.rows) expect(x.finalValue).toBeGreaterThanOrEqual(-1e-9);
    }
  });
});

describe("waterfall order", () => {
  it("a big enough insurance fund absorbs every shortfall, so no ADL", () => {
    for (const mark of prices) {
      const r = runWaterfall(DEFAULT_POSITIONS, P({ mark, fund: 1e9 }));
      expect(r.adl.length).toBe(0);
    }
  });
  it("an empty fund forces ADL whenever some position is bankrupt at its execution price", () => {
    const r = runWaterfall(DEFAULT_POSITIONS, P({ mark: 1290, fund: 0, slip: 0.03 }));
    const bankrupt = r.rows.filter((x) => x.status === "adl-source");
    expect(bankrupt.length).toBeGreaterThan(0);
    expect(r.adl.length).toBeGreaterThan(0);
  });
  it("ADL hits opposite-side positions in descending score order, and settles at the bankrupt position's bankruptcy price", () => {
    const params = P({ mark: 1290, fund: 0, slip: 0.03 });
    const r = runWaterfall(DEFAULT_POSITIONS, params);
    for (const ev of r.adl) {
      const src = DEFAULT_POSITIONS.find((p) => p.id === ev.from)!;
      const dst = DEFAULT_POSITIONS.find((p) => p.id === ev.to)!;
      expect(dst.side).toBe(-src.side);
      expect(ev.price).toBeCloseTo(bankruptcy(src), 9);
    }
    // 第一次被减仓的，是对手方里分数最高的
    const first = r.adl[0];
    const src = DEFAULT_POSITIONS.find((p) => p.id === first.from)!;
    const opp = r.queue.filter((q) => q.side === -src.side);
    expect(first.to).toBe(opp[0].id);
    for (let i = 1; i < opp.length; i++) expect(opp[i - 1].score).toBeGreaterThanOrEqual(opp[i].score);
  });
  it("the deleveraged winner gives up exactly the bankrupt position's shortfall at the mark", () => {
    const r = runWaterfall(DEFAULT_POSITIONS, P({ mark: 1290, fund: 0, slip: 0.03 }));
    const shortfall = r.rows.filter((x) => x.status === "adl-source").reduce((s, x) => s + Math.max(0, -x.markEquity), 0);
    const givenUp = r.adl.reduce((s, e) => s + e.givenUp, 0);
    expect(givenUp).toBeCloseTo(shortfall, 6);
  });
  it("penalties from orderly liquidations flow into the fund", () => {
    const r = runWaterfall(DEFAULT_POSITIONS, P({ mark: 1420, fund: 1_000, slip: 0, penalty: 0.01 }));
    const liq = r.rows.filter((x) => x.status === "liquidated");
    expect(liq.length).toBeGreaterThan(0);
    expect(r.penaltiesIn).toBeGreaterThan(0);
    expect(r.fundAfter).toBeCloseTo(1_000 + r.penaltiesIn - r.fundPaid, 9);
  });
});

describe("ADL price: bankruptcy price only for positions already bankrupt at the mark", () => {
  // D：多 20 @ 1,480，保证金 1,480，破产价 1,406。标记价 1,410 时按标记价还有 80 美元，
  // 只是加上 8% 滑点才变负。若按破产价 1,406 对它做 ADL，对面空单反而以比标记价更好的价格平仓，
  // 和“ADL 对被减仓者更差”矛盾。所以这种仓位改按标记价与对面成交：自己拿回按标记价的余额，对面不多不少。
  it("a position still solvent at the mark (only slippage makes it negative) is deleveraged at the mark, not at its bankruptcy price", () => {
    const r = runWaterfall(DEFAULT_POSITIONS, P({ mark: 1410, slip: 0.08, fund: 0 }));
    const d = r.rows.find((x) => x.id === "D")!;
    expect(d.markEquity).toBeGreaterThanOrEqual(0);
    const evs = r.adl.filter((e) => e.from === "D");
    expect(evs.length).toBeGreaterThan(0);
    for (const e of evs) { expect(e.price).toBeCloseTo(1410, 9); expect(e.givenUp).toBeCloseTo(0, 9); }
    expect(d.finalValue).toBeCloseTo(d.markEquity, 9);
    expect(r.badDebt).toBe(0);
  });
  it("across a grid of prices, funds and slippage, ADL never hands the hit position a better price than the mark", () => {
    for (const mark of prices) for (const fund of [0, 300, 1000]) for (const slip of [0, 0.01, 0.03, 0.08]) {
      const r = runWaterfall(DEFAULT_POSITIONS, P({ mark, fund, slip }));
      for (const ev of r.adl) {
        expect(ev.givenUp).toBeGreaterThanOrEqual(-1e-9);
        const src = r.rows.find((x) => x.id === ev.from)!;
        expect(ev.price).toBeCloseTo(src.markEquity < 0 ? bankruptcy(src) : mark, 9);
      }
    }
  });
});

describe("default scenario (the widget's starting point)", () => {
  it("shows all three outcomes in order: ADL for A, the fund pays for D, an orderly liquidation of B with a penalty", () => {
    const r = runWaterfall(DEFAULT_POSITIONS, DEFAULT_PARAMS);
    expect(r.steps.map((s) => `${s.id}:${s.kind}`)).toEqual(["A:adl-source", "D:fund", "B:liquidated"]);
    expect(r.adl[0].to).toBe("E");
    expect(r.fundAfter).toBeCloseTo(DEFAULT_PARAMS.fund - r.fundPaid + r.penaltiesIn, 9);
    expect(r.steps[r.steps.length - 1].fundAfter).toBeCloseTo(r.fundAfter, 9);
  });
});
