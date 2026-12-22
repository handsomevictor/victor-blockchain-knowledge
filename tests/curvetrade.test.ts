import { describe, it, expect } from "vitest";
import {
  PUMP, startState, curveEnd, trade, migrate, runBoost, price, marketCap, progress, raised, liquidate, priceAtSold, soldAtPriceMultiple,
  poolPriceAtOutstanding, tradeNote, migrateNote, boostNote, holdingsText, axisLabel, percentText, poolPath, previewNote, outstanding, validateTradeInput, positionNote, feeRate, multipleNote, type CurveState,
} from "../src/widgets/curvetrade/curvetrade";

const total = (s: CurveState) => s.you + s.others + s.reserveTokens + s.burned;
const realSol = (s: CurveState) => s.realSol;
/** 买满曲线并迁移 */
const graduated = () => migrate(trade(startState(), "others", "buy", 500).state);

describe("curve parameters and closed forms", () => {
  it("reproduces the on-chain parameters by hand", () => {
    const e = curveEnd();
    expect(PUMP.vTok - PUMP.curveTok).toBe(279_900_000);
    expect(e.x).toBeCloseTo((30 * 1_073_000_000) / 279_900_000, 10);
    expect(e.raise).toBeCloseTo(85.005359, 5);
    expect(e.multiple).toBeCloseTo((1073 / 279.9) ** 2, 10); // 14.696
    expect(marketCap(startState())).toBeCloseTo(27.958993, 5);
    expect(price(startState()) * 1e6).toBeCloseTo(0.027959, 6);
  });
  it("priceAtSold agrees with trading there, and inverts", () => {
    for (const b of [0.3, 7, 41, 80]) {
      const s = trade(startState(), "you", "buy", b).state;
      expect(priceAtSold(s.you)).toBeCloseTo(price(s), 14);
      expect(soldAtPriceMultiple(price(s) / price(startState()))).toBeCloseTo(s.you, 2);
    }
    expect(priceAtSold(PUMP.curveTok) / priceAtSold(0)).toBeCloseTo(14.695814, 5);
  });
});

describe("trading on the curve", () => {
  it("1 SOL from the start: fee on top, hand-checked output", () => {
    const r = trade(startState(), "you", "buy", 1);
    const net = 1 / 1.0125;
    expect(r.fee).toBeCloseTo(1 - net, 12);
    expect(r.tokens).toBeCloseTo((1_073_000_000 * net) / (30 + net), 3); // 34.199M
    expect(r.avg * 1e6).toBeCloseTo(0.029240, 6);
    expect(r.state.youPaid).toBeCloseTo(1, 12);
    expect(r.state.realSol).toBeCloseTo(net, 12);
    expect(r.impact).toBeCloseTo(net / (30 + net), 12);
    const z = trade(r.state, "you", "sell", 50), dy = r.tokens / 2, y = 1_073_000_000 - r.tokens;
    expect(z.impact).toBeCloseTo(dy / (y + dy), 12); // 卖出的价格冲击按放进去的枚数算
    expect(r.cappedRefund).toBe(0);
  });
  it("conserves tokens and SOL through a long random-looking path", () => {
    let s = startState(), inflow = 0, fees = 0;
    const path = [["you", "buy", 3], ["others", "buy", 12], ["you", "sell", 40], ["others", "buy", 25], ["others", "sell", 70], ["you", "sell", 100], ["you", "buy", 1]] as const;
    for (const [w, d, a] of path) {
      const r = trade(s, w, d, a);
      inflow += d === "buy" ? r.sol : -r.sol; fees += r.fee; s = r.state;
      expect(total(s)).toBeCloseTo(PUMP.supply, 3);
      expect(realSol(s)).toBeCloseTo(inflow - fees, 9);
      expect(s.fees).toBeCloseTo(fees, 12);
    }
    expect(s.you).toBeGreaterThan(0);
    expect(s.others).toBeGreaterThan(0);
  });
  it("a round trip costs exactly the two fees and returns the price", () => {
    for (const b of [0.1, 5, 60]) {
      const a = trade(startState(), "you", "buy", b);
      const z = trade(a.state, "you", "sell", 100);
      expect(z.state.you).toBeCloseTo(0, 6);
      expect(b - z.sol).toBeCloseTo(a.fee + z.fee, 10);
      expect((b - z.sol) / b).toBeCloseTo(1 - (1 - 0.0125) / 1.0125, 10); // 2.469%
      expect(price(z.state)).toBeCloseTo(price(startState()), 14);
    }
  });
  it("caps a buy at what the curve has left and refunds the rest", () => {
    const r = trade(startState(), "you", "buy", 200);
    expect(r.state.complete).toBe(true);
    expect(r.tokens).toBeCloseTo(793_100_000, 3);
    expect(r.sol).toBeCloseTo(85.005359 * 1.0125, 5);
    expect(r.cappedRefund).toBeCloseTo(200 - r.sol, 10);
    expect(r.state.realSol).toBeCloseTo(85.005359, 5);
    expect(progress(r.state)).toBe(1);
    expect(trade(startState(), "you", "buy", 86.06).state.complete).toBe(false);
  });
  it("blocks every trade between completion and migration", () => {
    const s = trade(startState(), "you", "buy", 200).state;
    expect(validateTradeInput(s, "you", "buy", 1)).toBe("曲线已经卖光，迁移之前买卖都暂停。先点“迁移到外盘”。");
    expect(validateTradeInput(s, "you", "sell", 50)).toMatch(/迁移之前买卖都暂停/);
    expect(() => trade(s, "you", "sell", 50)).toThrow();
  });
  it("cannot sell more than was bought, nor with an empty hand", () => {
    const s = trade(startState(), "others", "buy", 5).state;
    expect(validateTradeInput(s, "you", "sell", 50)).toBe("你手里还没有币，没有东西可卖。");
    expect(validateTradeInput(startState(), "others", "sell", 50)).toBe("其他人手里还没有币，没有东西可卖。");
    expect(validateTradeInput(s, "others", "sell", 100.5)).toBe("卖出比例要在 0 到 100 之间。");
    expect(validateTradeInput(s, "others", "sell", 0)).toBe("卖出比例要大于 0。");
    expect(validateTradeInput(s, "you", "buy", 0)).toBe("买入金额要大于 0。");
    expect(validateTradeInput(s, "you", "buy", 0.0009)).toBe("买入金额至少填 0.001 SOL。");
    expect(validateTradeInput(s, "you", "buy", 0.001)).toBeNull();
    expect(validateTradeInput(s, "you", "buy", 1001)).toBe("买入金额最多填 1,000 SOL。");
    expect(validateTradeInput(s, "you", "buy", 1000)).toBeNull();
    expect(() => trade(s, "you", "sell", 10)).toThrow();
  });
});

describe("migration", () => {
  it("is continuous up to the 0.015 SOL migration cost", () => {
    const before = trade(startState(), "others", "buy", 500).state, after = migrate(before);
    const gap = price(after) / price(before) - 1;
    expect(gap).toBeLessThan(0);
    expect(gap).toBeCloseTo(-0.000244, 6);
    expect(after.phase).toBe("pool");
    expect(after.y).toBe(206_900_000);
    expect(after.x).toBeCloseTo(84.990359, 5);
    expect(total(after)).toBeCloseTo(PUMP.supply, 3);
    // 不扣迁移费时，误差只剩万分之 0.7（参数取整造成）
    expect((after.x + 0.015) / after.y / price(before) - 1).toBeCloseTo(-0.0000676, 7);
  });
  it("splits the pool into 67.41 real + 17.58 virtual SOL; virtual = what nobody could ever withdraw", () => {
    const s = graduated();
    expect(s.virtualSol).toBeCloseTo((84.990359 * 206.9) / 1000, 5);
    expect(s.virtualSol).toBeCloseTo(17.584505, 5);
    expect(s.realSol).toBeCloseTo(67.405854, 5);
    expect(s.realSol + s.virtualSol).toBeCloseTo(s.x, 10);
    // 毕业后所有人立刻全卖：真实 SOL 恰好被取光，只剩这笔交易自己留下的 LP 费（0.02%）
    const z = trade(s, "others", "sell", 100);
    expect(z.state.realSol).toBeCloseTo(0.0002 * 67.405854, 6);
    expect(z.state.reserveTokens).toBeCloseTo(PUMP.supply, 2);
  });
  it("only a completed curve migrates, once; boost only once, in the pool", () => {
    expect(() => migrate(startState())).toThrow();
    expect(() => migrate(graduated())).toThrow();
    expect(() => runBoost(startState())).toThrow();
    expect(() => runBoost(runBoost(graduated()).state)).toThrow();
  });
  it("boost buys with 17.58 SOL, burns what it buys and lifts the price", () => {
    const g = graduated(), b = runBoost(g);
    expect(b.spent).toBeCloseTo(g.virtualSol, 12);
    expect(b.burned).toBeCloseTo(206_900_000 - (84.990359 * 206_900_000) / (84.990359 + 17.584505), -2); // 35.47M
    expect(b.state.burned).toBeCloseTo(b.burned, 6);
    expect(price(b.state) / price(g)).toBeCloseTo(((84.990359 + 17.584505) / 84.990359) ** 2, 6); // 1.4566
    expect(b.state.realSol).toBeCloseTo(g.realSol + 17.584505, 5);
    expect(b.state.virtualSol).toBe(g.virtualSol);
    expect(total(b.state)).toBeCloseTo(PUMP.supply, 2);
    expect(b.state.others).toBe(g.others);
    // 全部卖出也不会取走超过真实余额的 SOL
    expect(trade(b.state, "others", "sell", 100).state.realSol).toBeGreaterThan(0);
  });
  it("the same order moves the price further in the pool than at the end of the curve", () => {
    const g = graduated(), e = curveEnd();
    const pool = price(trade(g, "you", "buy", 10).state) / price(g);
    const curve = ((e.x + 10 / 1.0125) / e.x) ** 2;
    expect(pool).toBeGreaterThan(curve);
  });
  it("market cap is price × 1 billion (official definition); fee tier follows it", () => {
    const b = runBoost(graduated()).state;
    expect(marketCap(b)).toBeCloseTo(price(b) * 1e9, 8);
    expect(marketCap(graduated())).toBeCloseTo(410.78, 2);
    expect(feeRate(startState())).toBe(0.0125);
    expect(feeRate(graduated())).toBe(0.0125); // 410.8 SOL < 420
    let s = graduated(); s = trade(s, "you", "buy", 5).state;
    expect(price(s) * 1e9).toBeGreaterThan(420);
    expect(feeRate(s)).toBe(0.012);
    for (const [cap, f] of [[419.9, 0.0125], [420, 0.012], [1470, 0.0115], [4420, 0.01], [9820, 0.0095], [98_239, 0.00325], [98_240, 0.003]] as const) {
      expect(feeRate({ ...s, x: cap / 1e9 * 1e6, y: 1e6 })).toBeCloseTo(f, 12);
    }
  });
  it("draws a pool curve that touches the bonding curve at graduation", () => {
    const g = graduated();
    expect(poolPriceAtOutstanding(g, PUMP.curveTok)).toBeCloseTo(price(g), 14);
    expect(poolPriceAtOutstanding(g, 500e6)).toBeLessThan(priceAtSold(500e6));
    const s = trade(g, "others", "sell", 30).state;
    expect(poolPriceAtOutstanding(g, outstanding(s)) / price(s)).toBeCloseTo(1, 3); // 差的那点是 LP 费
  });
  it("pool fees: LP share stays in the pool, so a round trip pays both fees and k never falls", () => {
    let s = trade(startState(), "you", "buy", 500).state; s = migrate(s);
    const k = s.x * s.y;
    const a = trade(s, "others", "buy", 10), z = trade(a.state, "others", "sell", 100);
    expect(z.state.x * z.state.y).toBeGreaterThanOrEqual(k * (1 - 1e-12));
    expect(10 - z.sol).toBeGreaterThan(0.2);
    expect(10 - z.sol).toBeLessThan(0.27);
    expect(total(z.state)).toBeCloseTo(PUMP.supply, 2);
  });
});

// 官方费用页（2026-12-07）SOL 计价毕业池：[市值下限, 创建者, 平台, LP]，单位 %
const OFFICIAL: [number, number, number, number][] = [
  [0, 0.3, 0.93, 0.02], [420, 0.95, 0.05, 0.2], [1470, 0.9, 0.05, 0.2], [2460, 0.85, 0.05, 0.2], [3440, 0.8, 0.05, 0.2], [4420, 0.75, 0.05, 0.2],
  [9820, 0.7, 0.05, 0.2], [14740, 0.65, 0.05, 0.2], [19650, 0.6, 0.05, 0.2], [24560, 0.55, 0.05, 0.2], [29470, 0.5, 0.05, 0.2], [34380, 0.45, 0.05, 0.2],
  [39300, 0.4, 0.05, 0.2], [44210, 0.35, 0.05, 0.2], [49120, 0.3, 0.05, 0.2], [54030, 0.275, 0.05, 0.2], [58940, 0.25, 0.05, 0.2], [63860, 0.225, 0.05, 0.2],
  [68770, 0.2, 0.05, 0.2], [73681, 0.175, 0.05, 0.2], [78590, 0.15, 0.05, 0.2], [83500, 0.125, 0.05, 0.2], [88400, 0.1, 0.05, 0.2], [93330, 0.075, 0.05, 0.2], [98240, 0.05, 0.05, 0.2],
];
/** 把池子摆到指定市值（SOL），其余字段沿用刚毕业的池子 */
const atCap = (cap: number): CurveState => { const g = graduated(), y = 1e8, x = (cap / 1e9) * y; return { ...g, x, y, reserveTokens: y, realSol: x - g.virtualSol }; };

describe("official fee schedule", () => {
  it("every one of the 25 tiers: total rate at, inside and just below each threshold", () => {
    expect(OFFICIAL.length).toBe(25);
    OFFICIAL.forEach(([lo, c, p, l], i) => {
      const rate = (c + p + l) / 100;
      expect(feeRate(atCap(lo || 1))).toBeCloseTo(rate, 12);
      const next = OFFICIAL[i + 1]?.[0] ?? 200_000;
      expect(feeRate(atCap((lo + next) / 2))).toBeCloseTo(rate, 12);
      expect(feeRate(atCap(next - 0.5))).toBeCloseTo(rate, 12);
    });
  });
  it("the LP share of the fee stays in the pool: 0.02% below 420 SOL, 0.20% above", () => {
    for (const [cap, lp] of [[411, 0.0002], [419, 0.0002], [421, 0.002], [2460, 0.002], [54_030, 0.002], [150_000, 0.002]] as const) {
      const s = atCap(cap), b = trade(s, "others", "buy", 0.5), net = b.sol - b.fee;
      expect((b.state.realSol - s.realSol - net) / net).toBeCloseTo(lp, 8);
      const z = trade(s, "others", "sell", 1), gross = z.sol + z.fee;
      expect((gross - (s.realSol - z.state.realSol)) / gross).toBeCloseTo(lp, 8);
    }
  });
});

describe("the whole life of a coin adds up", () => {
  it("traders' total P&L = −(fees leaving the system + 0.015 + SOL left in the pool), LP fees not counted twice", () => {
    for (const boost of [false, true]) for (const pump of [0, 40]) {
      let paid = 0, got = 0, out = 0; // out：付给平台和创建者的手续费
      let s = startState();
      const go = (w: "you" | "others", d: "buy" | "sell", a: number) => {
        const lp = s.phase === "curve" ? 0 : marketCap(s) < 420 ? 0.0002 : 0.002, r = trade(s, w, d, a), gross = d === "buy" ? r.sol - r.fee : r.sol + r.fee;
        if (d === "buy") paid += r.sol; else got += r.sol;
        out += r.fee - lp * gross; s = r.state;
      };
      go("you", "buy", 5); go("others", "buy", 30); go("others", "sell", 40); go("others", "buy", 500);
      s = migrate(s);
      if (boost) s = runBoost(s).state;
      if (pump) go("others", "buy", pump);
      go("you", "sell", 100); go("others", "sell", 100);
      // 没跑 BOOST 时，挪出来的 17.58 SOL 也没回到任何人手里，一起算作“留下的”
      const left = s.realSol + (boost ? 0 : s.virtualSol);
      expect(got - paid).toBeCloseTo(-(out + 0.015 + left), 8);
      if (!boost) expect(left).toBeCloseTo(17.6, 0);
      else { expect(left).toBeGreaterThan(0.3); expect(left).toBeLessThan(1); }
    }
  });
});

describe("bookkeeping", () => {
  it("in the pool, pricing SOL = real + virtual after every trade (LP fee included)", () => {
    let s = graduated();
    for (const [w, d, a] of [["you", "buy", 12], ["others", "sell", 40], ["you", "sell", 50], ["others", "buy", 300], ["others", "sell", 90]] as const) {
      s = trade(s, w, d, a).state;
      expect(s.x).toBeCloseTo(s.realSol + s.virtualSol, 9);
      expect(s.y).toBeCloseTo(s.reserveTokens, 3);
    }
    s = runBoost(s).state;
    expect(s.x).toBeCloseTo(s.realSol + s.virtualSol, 9);
  });
  it("other people's trades never touch your own ledger", () => {
    let s = trade(startState(), "you", "buy", 2).state;
    s = trade(trade(s, "others", "buy", 9).state, "others", "sell", 100).state;
    expect(s.youPaid).toBeCloseTo(2, 12);
    expect(s.youGot).toBe(0);
  });
  it("progress counts tokens, not SOL, and stays full after graduation", () => {
    const half = trade(startState(), "you", "buy", 17.586666 * 1.0125).state;
    expect(progress(half)).toBeCloseTo(0.5, 6);
    expect(progress(startState())).toBe(0);
    expect(progress(trade(graduated(), "others", "sell", 60).state)).toBe(1);
  });
});

describe("what the reader sees", () => {
  it("full sentences for a buy, a sell and a capped buy", () => {
    const a = trade(startState(), "you", "buy", 1);
    expect(tradeNote(a)).toBe("你付 1.0000 SOL（其中手续费 0.0123），拿到 3,419.92 万枚，均价每百万枚 0.0292 SOL；现价从 0.0280 涨到 0.0298（+6.7%）。");
    const z = trade(a.state, "you", "sell", 100);
    expect(tradeNote(z)).toBe("你卖出 3,419.92 万枚，到手 0.9753 SOL（已扣手续费 0.0123），均价每百万枚 0.0285 SOL；现价从 0.0298 跌到 0.0280（−6.3%）。");
    const c = trade(startState(), "others", "buy", 100);
    expect(tradeNote(c)).toBe("其他人付 86.0679 SOL（其中手续费 1.0626），拿到 79,310.00 万枚，均价每百万枚 0.1085 SOL；现价从 0.0280 涨到 0.4109（+1,369.6%）。曲线只剩这么多，多出的 13.9321 SOL 没有花掉。");
  });
  it("never says rise or fall when the shown price does not move", () => {
    expect(tradeNote(trade(startState(), "you", "buy", 0.001))).toMatch(/现价几乎不变（0\.0280）。$/);
  });
  it("migration, boost, holdings and preview lines, in full", () => {
    let s = trade(startState(), "you", "buy", 1).state;
    s = trade(s, "others", "buy", 500).state;
    const g = migrate(s);
    expect(migrateNote(s, g)).toBe("迁移完成：剩下的 20,690.00 万枚和约 84.99 SOL 进入外盘池。现价从 0.4109 变成 0.4108，低了万分之 2.4，来自 0.015 SOL 的迁移费和参数取整。");
    const b = runBoost(g);
    expect(boostNote(g, b)).toBe("BOOST 用 17.58 SOL 买入并销毁 3,546.91 万枚，现价从 0.4108 涨到 0.5983（假设这期间没有别人交易）。");
    expect(holdingsText(g)).toBe("3,420 / 75,890");
    expect(holdingsText(trade(startState(), "others", "buy", 1).state)).toBe("0 / 3,420");
    const t = trade(startState(), "you", "buy", 1);
    expect(previewNote(t)).toBe(`预览：${tradeNote(t)}价格冲击 3.19%。`);
    expect(percentText(0.0125)).toBe("1.25%");
    expect(percentText(progress(t.state), 1)).toBe("4.3%");
  });
  it("migration note follows the numbers it is given, it is not a fixed string", () => {
    const s = trade(startState(), "others", "buy", 500).state, g = migrate(s);
    expect(migrateNote(s, { ...g, x: g.x * 0.99 })).toMatch(/低了万分之 102\.4，/);
    expect(migrateNote(s, { ...g, x: g.x * 1.01 })).toMatch(/高了万分之 97\.5，/);
  });
  it("the drawn pool curve reaches the top of the chart and passes through the current point", () => {
    let s = runBoost(graduated()).state;
    for (let i = 0; i < 5; i++) s = trade(s, "others", "buy", 1000).state;
    const top = price(s) * 1.1, pts = poolPath(s, top);
    expect(pts[0].q).toBeCloseTo(0, 3);
    expect(pts.at(-1)!.p / top).toBeCloseTo(1, 6);
    pts.forEach((a, i) => { expect(a.p).toBeCloseTo(poolPriceAtOutstanding(s, a.q), 12); if (i) expect(a.q).toBeGreaterThan(pts[i - 1].q); });
    // 相邻两点的价格最多差 1 倍，曲线才不会断开一大截
    for (let i = 1; i < pts.length; i++) expect(pts[i].p / pts[i - 1].p).toBeLessThan(2);
    expect(pts.at(-1)!.q).toBeGreaterThan(outstanding(s));
  });
  it("axis labels stay short however high the price goes", () => {
    expect([0, 0.3, 0.6, 9.876, 67.77, 678.9, 5679.86, 56_798, 1_234_567].map(axisLabel)).toEqual(["0.00", "0.30", "0.60", "9.88", "67.8", "679", "5680", "5.7万", "123万"]);
    for (let e = -1; e < 7.95; e += 0.1) expect(axisLabel(10 ** e).length).toBeLessThanOrEqual(5);
  });
  it("a near-total collapse is not rounded to −100%", () => {
    let s = graduated();
    for (let i = 0; i < 6; i++) s = trade(s, "others", "buy", 1000).state;
    const z = trade(s, "others", "sell", 100);
    expect(z.after).toBeGreaterThan(0);
    expect(1 - z.after / z.before).toBeGreaterThan(0.9995);
    expect(tradeNote(z)).toMatch(/（跌掉 99\.9% 以上）。$/);
  });
  it("direction words follow the action over a grid", () => {
    for (const pre of [0, 10, 60]) for (const amt of [0.5, 5, 20]) {
      const s = pre ? trade(startState(), "others", "buy", pre).state : startState();
      const b = trade(s, "you", "buy", amt);
      expect(b.after).toBeGreaterThan(b.before);
      expect(tradeNote(b)).toMatch(/涨到/);
      const z = trade(b.state, "you", "sell", 60);
      expect(z.after).toBeLessThan(z.before);
      expect(tradeNote(z)).toMatch(/跌到/);
    }
  });
  it("position note compares cost with what selling everything now would really bring", () => {
    let s = trade(startState(), "you", "buy", 1).state;
    expect(liquidate(s)).toBeCloseTo((1 / 1.0125) * 0.9875, 10);
    expect(positionNote(s)).toBe("你一共付出 1.0000 SOL、收回 0.0000 SOL。现在全部卖掉能再拿 0.9753 SOL，合计亏 0.0247 SOL。");
    s = trade(s, "others", "buy", 20).state;
    const v = liquidate(s);
    expect(v).toBeGreaterThan(1);
    expect(v).toBeLessThan(s.you * price(s)); // 账面市值高于真正能卖到的
    expect(positionNote(s)).toMatch(new RegExp(`再拿 ${v.toFixed(4)} SOL，合计赚 ${(v - 1).toFixed(4)} SOL。$`));
    expect(positionNote(startState())).toBe("你还没有买过。");
    const out = trade(trade(startState(), "you", "buy", 1).state, "you", "sell", 100).state;
    expect(positionNote(out)).toBe("你一共付出 1.0000 SOL、收回 0.9753 SOL，手里已经没有币，合计亏 0.0247 SOL。");
  });
  it("position is unknown while trading is paused, and liquidate is 0 then", () => {
    const s = trade(startState(), "you", "buy", 500).state;
    expect(liquidate(s)).toBe(0);
    expect(positionNote(s)).toBe("你一共付出 86.0679 SOL、收回 0.0000 SOL。曲线已卖光，迁移完成前暂时卖不掉。");
  });
  it("multiple note", () => {
    expect(multipleNote(startState())).toBe("现价是开盘价的 1.00 倍。");
    expect(multipleNote(graduated())).toBe("现价是开盘价的 14.69 倍。");
  });
  it("raised never counts the virtual 30 SOL", () => {
    expect(raised(startState())).toBe(0);
    expect(raised(trade(startState(), "you", "buy", 10.125).state)).toBeCloseTo(10, 10);
  });
});
