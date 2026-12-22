import { describe, it, expect } from "vitest";
import { simulateOrder, resultNote, devShareNote, footNote, totals, bar, amount, signed, realizedNote, validateOrder, DEFAULT_ORDER, maxBudget, type OrderParams, type SellOrder } from "../src/widgets/memepnl/memepnl";
import { PUMP, startState, trade } from "../src/widgets/curvetrade/curvetrade";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const base: OrderParams = { dev: 5, n: 10, each: 2, order: "fifo", hold: 0, run: 1 };
const grid: OrderParams[] = [];
for (const dev of [0, 1, 5, 30]) for (const n of [1, 4, 12, 30]) for (const each of [0.1, 1, 1.8]) for (const order of ["fifo", "lifo", "random"] as SellOrder[]) for (const hold of [0, 1, 3]) {
  const p = { dev, n, each, order, hold, run: 3 };
  if (!validateOrder(p)) grid.push(p);
}

describe("money is only moved around, minus fees", () => {
  it("grid is not empty", () => expect(grid.length).toBeGreaterThan(200));
  it("total P&L = −fees for every order, and the curve ends empty", () => {
    for (const p of grid) {
      const r = simulateOrder(p);
      expect(sum(r.rows.map((x) => x.pnl))).toBeCloseTo(-r.fees, 9);
      expect(r.total).toBeCloseTo(-r.fees, 9);
      expect(r.fees).toBeGreaterThan(0);
      expect(r.leftSol).toBeCloseTo(0, 9);
      expect(r.gain - r.loss).toBeCloseTo(r.total, 9);
      for (const x of r.rows) expect(x.pnl).toBeCloseTo(x.got - x.paid, 12);
    }
  });
  it("last in, first out: everybody loses exactly their own two fees", () => {
    for (const p of grid.filter((g) => g.order === "lifo" && g.hold === 0)) {
      const r = simulateOrder(p);
      for (const x of r.rows) expect(x.pnl).toBeCloseTo(x.paid * ((1 - PUMP.curveFee) / (1 + PUMP.curveFee) - 1), 9);
    }
  });
  it("first in, first out: earlier buyers of equal size always do better", () => {
    for (const p of grid.filter((g) => g.order === "fifo" && g.hold === 0 && g.n > 1)) {
      const b = simulateOrder(p).rows.filter((x) => !x.dev).map((x) => x.pnl);
      for (let i = 1; i < b.length; i++) expect(b[i]).toBeLessThan(b[i - 1]);
      expect(b.at(-1)!).toBeLessThan(0);
    }
  });
  it("hand check with two buyers: 10 SOL then 10 SOL, first one sells first", () => {
    const r = simulateOrder({ dev: 0, n: 2, each: 10, order: "fifo", hold: 0, run: 1 });
    const n = 10 / 1.0125, k = 30 * 1073e6;
    const a = 1073e6 - k / (30 + n), out = 30 + 2 * n - k / (k / (30 + 2 * n) + a);
    expect(r.rows[0].got).toBeCloseTo(out * 0.9875, 9);
    expect(r.rows[1].got).toBeCloseTo((2 * n - out) * 0.9875, 9);
    expect(r.rows[0].pnl).toBeGreaterThan(3);
    expect(r.rows[0].name).toBe("买家 1");
  });
  it("agrees with the curve trader on the first buy", () => {
    const r = simulateOrder(base), t = trade(startState(), "you", "buy", 5);
    expect(r.rows[0].dev).toBe(true);
    expect(r.rows[0].tokens).toBeCloseTo(t.tokens, 4);
    expect(r.devShare).toBeCloseTo(t.tokens / 1e9, 12);
  });
  it("the developer gains by leaving first and only loses fees by leaving last", () => {
    for (const dev of [1, 5, 20]) {
      const f = simulateOrder({ ...base, dev }).rows[0].pnl, l = simulateOrder({ ...base, dev, order: "lifo" }).rows[0].pnl;
      expect(f).toBeGreaterThan(0);
      expect(l).toBeLessThan(0);
    }
  });
  it("creator share of the fee is 0.30 / 1.25", () => {
    const r = simulateOrder(base);
    expect(r.creatorFee).toBeCloseTo((r.fees * 0.3) / 1.25, 12);
  });
  it("random order is reproducible, a permutation, and depends on the number", () => {
    const p = { ...base, order: "random" as const };
    expect(simulateOrder(p)).toEqual(simulateOrder(p));
    const seqs = new Set([1, 2, 3, 4, 5].map((run) => simulateOrder({ ...p, run }).rows.map((x) => x.rank).join()));
    expect(seqs.size).toBeGreaterThan(1);
    expect(simulateOrder(p).rows.map((x) => x.rank).sort((a, b) => a - b)).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
  });
});

describe("table pieces", () => {
  it("small amounts keep two significant digits instead of showing 0.00", () => {
    expect([6.071, 0.5, 0.0987, 0.01, 0.001, 0.0074, 0.000024691, 0, 1e-13].map(amount)).toEqual(["6.07", "0.50", "0.099", "0.010", "0.0010", "0.0074", "0.000025", "0.00", "0.00"]);
    expect([6.071, -0.0494, 0.0012, -1e-13].map(signed)).toEqual(["+6.07", "−0.049", "+0.0012", "0.00"]);
  });
  it("totals add up the columns", () => {
    const r = simulateOrder(base), t = totals(r);
    expect(t.paid).toBeCloseTo(25, 12);
    expect(t.got).toBeCloseTo(sum(r.rows.map((x) => x.got)), 12);
    expect(t.text).toBe("25.00 → 24.38");
    expect(t.pnl).toBe("−0.62");
  });
  it("bars point right for gains and left for losses, longest = 50%", () => {
    const r = simulateOrder(base), b = r.rows.map((x) => bar(r, x));
    r.rows.forEach((x, i) => { expect(b[i].side).toBe(x.pnl > 0 ? "left" : "right"); expect(b[i].width).toBeCloseTo((Math.abs(x.pnl) / Math.max(...r.rows.map((y) => Math.abs(y.pnl)))) * 50, 10); });
    expect(Math.max(...b.map((x) => x.width))).toBeCloseTo(50, 10);
    expect(new Set(b.map((x) => x.side)).size).toBe(2);
  });
  it("first-buy sentence appears only when there is a first buy", () => {
    expect(devShareNote(simulateOrder(base))).toBe("创建者首买占总量的 15.2%。");
    const none = simulateOrder({ ...base, dev: 0 });
    expect(none.devShare).toBe(0);
    expect(devShareNote(none)).toBe("");
    expect(footNote(none)).toMatch(/^上表按买入先后排列。/);
    expect(footNote(simulateOrder(base))).toBe("创建者首买占总量的 15.2%。上表按买入先后排列。手续费按曲线上的 1.25% 算，买卖各收一次；其中约 0.15 SOL 是创建者分成，归创建者，没有计入上表。“未卖”的人，到手一栏是假设其他人都卖完后再排队卖的结果。人物和金额都是虚构的。");
  });
});

describe("unsold bags", () => {
  it("random order with holders: sellers are shuffled among themselves, holders still leave last in buying order", () => {
    const orders = new Set<string>();
    for (const run of [1, 2, 3, 4, 5, 6]) {
      const r = simulateOrder({ ...base, order: "random", hold: 4, run }), held = r.rows.filter((x) => x.held), sold = r.rows.filter((x) => !x.held);
      expect(held.map((x) => x.rank)).toEqual([8, 9, 10, 11]);
      expect(held.map((x) => x.name)).toEqual(["买家 7", "买家 8", "买家 9", "买家 10"]);
      expect(sold.map((x) => x.rank).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      orders.add(sold.map((x) => x.rank).join());
      expect(r.total).toBeCloseTo(-r.fees, 9);
    }
    expect(orders.size).toBeGreaterThan(3);
  });
  it("holders are the last buyers and leave last; realized statistics look better than the truth", () => {
    const r = simulateOrder({ ...base, hold: 4 });
    expect(r.rows.filter((x) => x.held).map((x) => x.name)).toEqual(["买家 7", "买家 8", "买家 9", "买家 10"]);
    for (const x of r.rows) expect(x.held).toBe(x.rank > 7);
    expect(r.realizedWinRate).toBeGreaterThan(r.winRate);
    expect(r.sellers).toBe(7);
  });
  it("win rates count strictly positive P&L", () => {
    for (const p of grid) {
      const r = simulateOrder(p);
      expect(r.winRate).toBeCloseTo(r.rows.filter((x) => x.pnl > 0).length / r.rows.length, 12);
      const s = r.rows.filter((x) => !x.held);
      expect(r.realizedWinRate).toBeCloseTo(s.filter((x) => x.pnl > 0).length / s.length, 12);
    }
  });
});

describe("validation", () => {
  it("full Chinese messages", () => {
    expect(validateOrder(DEFAULT_ORDER)).toBeNull();
    expect(validateOrder({ ...base, dev: 60, n: 20, each: 2 })).toBe("所有人一共要付 100.00 SOL，超过了曲线能收下的约 86.07 SOL（含手续费）。请减少人数或金额。");
    expect(validateOrder({ ...base, n: 0 })).toBe("买家人数要是 1 到 30 之间的整数。");
    expect(validateOrder({ ...base, n: 2.5 })).toBe("买家人数要是 1 到 30 之间的整数。");
    expect(validateOrder({ ...base, n: 31, each: 0.1 })).toBe("买家人数要是 1 到 30 之间的整数。");
    expect(validateOrder({ ...base, hold: 11 })).toBe("没卖的人数要是 0 到 10 之间的整数。");
    expect(validateOrder({ ...base, hold: 10, dev: 0 })).toBe("至少要有一个人卖出，才谈得上“已实现”的盈亏。");
    expect(validateOrder({ ...base, hold: 10 })).toBeNull();
    expect(validateOrder({ ...base, each: 0 })).toBe("每人买入金额要大于 0。");
    expect(validateOrder({ ...base, each: 0.0009 })).toBe("每人买入金额至少填 0.001 SOL。");
    expect(validateOrder({ ...base, each: 0.001 })).toBeNull();
    expect(validateOrder({ ...base, dev: -1 })).toBe("创建者首买不能是负数。");
    expect(maxBudget).toBeCloseTo(85.005359 * 1.0125, 4);
  });
});

describe("sentences match the numbers", () => {
  it("default, developer first", () => {
    const r = simulateOrder(base);
    const w = r.rows.filter((x) => x.pnl > 0), best = r.rows.reduce((a, b) => (b.pnl > a.pnl ? b : a)), worst = r.rows.reduce((a, b) => (b.pnl < a.pnl ? b : a));
    expect(best.name).toBe("创建者");
    expect(worst.name).toBe("买家 10");
    expect(resultNote(r)).toBe(`${w.length} 人赚、${11 - w.length} 人亏。赚得最多的是创建者（+${best.pnl.toFixed(2)} SOL），亏得最多的是买家 10（−${(-worst.pnl).toFixed(2)} SOL）。赢家一共赚 ${r.gain.toFixed(2)}，输家一共亏 ${r.loss.toFixed(2)}，两者相差约 ${r.fees.toFixed(2)} SOL，就是手续费。`);
  });
  it("last in first out", () => {
    const r = simulateOrder({ ...base, order: "lifo" });
    expect(resultNote(r)).toBe(`没有人赚钱，也没有人被别人赚走钱：每人都只亏了自己那两次手续费（付出金额的约 2.47%），合计 ${r.fees.toFixed(2)} SOL。`);
  });
  it("wording follows the outcome over the grid", () => {
    let lose = 0, win = 0;
    for (const p of grid) {
      const r = simulateOrder(p), t = resultNote(r);
      if (r.rows.some((x) => x.pnl > 0)) { win++; expect(t).toMatch(/赚得最多的是/); expect(t.startsWith(`${r.rows.filter((x) => x.pnl > 0).length} 人赚、`)).toBe(true); }
      else { lose++; expect(t).toMatch(/^没有人赚钱/); }
      if (p.order === "fifo" && p.dev > 0 && r.rows[0].pnl > 0 && p.hold === 0) expect(t).toContain(r.rows[0].pnl >= r.rows[1].pnl ? "赚得最多的是创建者" : "赚得最多的是买家 1");
    }
    expect(lose).toBeGreaterThan(20);
    expect(win).toBeGreaterThan(50);
  });
  it("realized note", () => {
    expect(realizedNote(simulateOrder(base))).toBeNull();
    const r = simulateOrder({ ...base, hold: 4 });
    const s = Math.round(r.realizedWinRate * 7), a = Math.round(r.winRate * 11);
    expect(realizedNote(r)).toBe(`只统计已经卖出的 7 人，${(s / 7 * 100).toFixed(0)}% 赚钱；把还没卖的 4 人也算上（按现在排队卖出能拿到的钱），只有 ${(a / 11 * 100).toFixed(0)}% 赚钱。`);
    expect(s / 7).toBeGreaterThan(a / 11);
  });
  it("realized note: “只有” only when the full count really looks worse", () => {
    const same = simulateOrder({ dev: 0, n: 4, each: 0.1, order: "fifo", hold: 1, run: 1 }); // 金额太小，谁都赚不过手续费
    expect([same.realizedWinRate, same.winRate]).toEqual([0, 0]);
    expect(realizedNote(same)).toBe("只统计已经卖出的 3 人，0% 赚钱；把还没卖的 1 人也算上（按现在排队卖出能拿到的钱），也是 0% 赚钱。");
    // 数值不同、显示出来却一样：也不能写“只有”
    // 模拟里几乎不会出现“算上没卖的反而更高”，用手填的比例检查措辞
    expect(realizedNote({ ...same, realizedWinRate: 0.2, winRate: 0.5 })).toMatch(/，是 50% 赚钱。$/);
    expect(realizedNote({ ...same, realizedWinRate: 0.0349, winRate: 0.0331 })).toMatch(/3% 赚钱；.*，也是 3% 赚钱。$/);
    let only = 0;
    for (const p of grid.filter((g) => g.hold > 0)) {
      const q = simulateOrder(p), n = realizedNote(q)!, [x, y] = [...n.matchAll(/(\d+)% 赚钱/g)].map((m) => +m[1]);
      expect(n.includes("只有")).toBe(x > y);
      if (x > y) only++;
    }
    expect(only).toBeGreaterThan(20);
  });
  it("prices too close to beat the fee: full sentence, even for tiny amounts", () => {
    const r = simulateOrder({ dev: 0, n: 3, each: 0.1, order: "fifo", hold: 0, run: 1 });
    expect(r.rows.every((x) => x.pnl < 0)).toBe(true);
    expect(r.rows[0].pnl).toBeGreaterThan(r.rows[2].pnl);
    expect(resultNote(r)).toBe("没有人赚钱：价格的差距还盖不过手续费，所有人合计亏 0.0074 SOL，正好是手续费。");
    // 金额极小时先买先卖仍有先后差别，不能误判成“每人都只亏自己的手续费”
    expect(resultNote(simulateOrder({ dev: 0, n: 3, each: 0.001, order: "fifo", hold: 0, run: 1 }))).toMatch(/^没有人赚钱：价格的差距/);
    expect(resultNote(simulateOrder({ dev: 0, n: 3, each: 0.001, order: "lifo", hold: 0, run: 1 }))).toMatch(/^没有人赚钱，也没有人被别人赚走钱/);
  });
});
