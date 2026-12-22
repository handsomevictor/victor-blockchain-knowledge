import { describe, it, expect } from "vitest";
import { simulateCoins, stats, theoryMean, basketLossRate, viewNote, basketNote, top1Note, fromInputs, barWidth, histogram, meanRange, rangeNote, validateTail, DEFAULT_TAIL, BINS, type TailParams } from "../src/widgets/longtail/longtail";

const P: TailParams = { n: 1000, run: 1, alive: 0.02, alpha: 1.5, basket: 10 };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe("simulated outcomes", () => {
  it("is reproducible; dead coins keep 0–10%, living ones at least 1×", () => {
    const a = simulateCoins(P);
    expect(a).toEqual(simulateCoins(P));
    expect(a).not.toEqual(simulateCoins({ ...P, run: 2 }));
    expect(a.length).toBe(1000);
    for (const c of a) c.alive ? expect(c.v).toBeGreaterThanOrEqual(1) : (expect(c.v).toBeGreaterThanOrEqual(0), expect(c.v).toBeLessThan(0.1));
  });
  it("has the promised survival rate and Pareto tail", () => {
    const a = simulateCoins({ ...P, n: 20_000, alive: 0.3, alpha: 2 });
    const s = a.filter((c) => c.alive).map((c) => c.v);
    expect(Math.abs(s.length / 20_000 - 0.3)).toBeLessThan(4 * Math.sqrt((0.3 * 0.7) / 20_000));
    for (const x of [2, 3, 5]) { // P(V > x) = x^−α
      const q = x ** -2;
      expect(Math.abs(s.filter((v) => v > x).length / s.length - q)).toBeLessThan(4 * Math.sqrt((q * (1 - q)) / s.length));
    }
  });
  it("changing alpha keeps the same coins alive", () => {
    const a = simulateCoins(P), b = simulateCoins({ ...P, alpha: 3 });
    expect(a.map((c) => c.alive)).toEqual(b.map((c) => c.alive));
    a.forEach((c, i) => c.alive && expect(b[i].v).toBeCloseTo(c.v ** (1.5 / 3), 8));
  });
  it("theoretical mean", () => {
    expect(theoryMean(P)).toBeCloseTo(0.98 * 0.05 + 0.02 * 3, 12);
    expect(theoryMean({ ...P, alive: 0.5, alpha: 3 })).toBeCloseTo(0.5 * 0.05 + 0.5 * 1.5, 12);
    const m = mean(simulateCoins({ ...P, n: 20_000, alive: 0.5, alpha: 3 }).map((c) => c.v));
    expect(Math.abs(m - theoryMean({ ...P, alive: 0.5, alpha: 3 }))).toBeLessThan(0.03);
  });
});

describe("statistics", () => {
  const toy = [0.01, 0.02, 0.03, 0.04, 9.9].map((v) => ({ v, alive: v >= 1 }));
  it("hand-checked on five coins", () => {
    const s = stats(toy);
    expect(s.mean).toBeCloseTo(2, 12);
    expect(s.median).toBeCloseTo(0.03, 12);
    expect(s.aliveMean).toBeCloseTo(9.9, 12);
    expect(s.aliveCount).toBe(1);
    expect(s.above).toBeCloseTo(0.2, 12);
    expect(s.top1Share).toBeCloseTo(9.9 / 10, 12); // 1% 向上取整 = 1 个
    expect(s.topMean).toBeCloseTo(2, 12); // 不足 10 个就取全部
    expect(stats(toy.slice(0, 4)).median).toBeCloseTo(0.025, 12);
  });
  it("top 1% and above-1 shares on 300 hand-made coins", () => {
    const v = [30, 20, 10, ...Array(297).fill(0.5)].map((x) => ({ v: x, alive: x >= 1 })), s = stats(v); // 最好的 1% = 3 个
    expect(s.top1Share).toBeCloseTo(60 / (60 + 148.5), 12);
    expect(s.above).toBeCloseTo(3 / 300, 12);
  });
  it("no survivors: alive mean is null, not NaN", () => {
    const s = stats(toy.slice(0, 4));
    expect(s.aliveMean).toBeNull();
    expect(s.above).toBe(0);
  });
  it("every filter inflates the average: all ≤ alive, all ≤ top 10", () => {
    for (const run of [1, 2, 3, 4, 5, 6]) for (const alpha of [1.1, 1.5, 3]) for (const alive of [0.01, 0.1, 0.5]) {
      const s = stats(simulateCoins({ ...P, run, alpha, alive }));
      if (s.aliveMean !== null) expect(s.aliveMean).toBeGreaterThan(s.mean);
      expect(s.topMean).toBeGreaterThan(s.mean);
      if (alive < 0.4) expect(s.median).toBeLessThan(0.1);
    }
  });
  it("histogram counts every coin once, right bins", () => {
    const h = histogram(simulateCoins(P));
    expect(h.length).toBe(BINS.length);
    expect(h.reduce((a, b) => a + b.count, 0)).toBe(1000);
    const t = histogram([0, 0.049, 0.05, 0.0999, 1, 1.99, 2, 5, 10, 100, 5000].map((v) => ({ v, alive: v >= 1 })));
    expect(t.map((b) => b.count)).toEqual([2, 2, 2, 1, 1, 1, 2]);
  });
});

describe("baskets and wobble", () => {
  it("basket loss rate: certain when nothing survives, zero when all do", () => {
    expect(basketLossRate({ ...P, alive: 0 })).toBe(1);
    expect(basketLossRate({ ...P, alive: 1 })).toBe(0);
  });
  it("with one coin the loss rate is the share of dead coins", () => {
    const p = { ...P, basket: 1, alive: 0.2 };
    const dead = simulateCoins(p).filter((c) => !c.alive).length / 1000;
    expect(Math.abs(basketLossRate(p) - dead)).toBeLessThan(0.04);
  });
  it("spreading over more coins does not rescue a losing average", () => {
    expect(basketLossRate({ ...P, basket: 10 })).toBeGreaterThan(0.85);
    expect(basketLossRate({ ...P, basket: 100, alpha: 3, n: 5000 })).toBeGreaterThan(0.99);
  });
  it("mean range over 20 numbers is wider for heavier tails", () => {
    const a = meanRange({ ...P, alpha: 1.1 }), b = meanRange({ ...P, alpha: 3 });
    expect(a.hi / a.lo).toBeGreaterThan(b.hi / b.lo);
    expect(a.lo).toBeLessThanOrEqual(a.hi);
    const all = Array.from({ length: 20 }, (_, i) => mean(simulateCoins({ ...P, alpha: 3, run: 1 + i }).map((c) => c.v)));
    expect(b.lo).toBeCloseTo(Math.min(...all), 12);
    expect(b.hi).toBeCloseTo(Math.max(...all), 12);
  });
});

describe("sentences", () => {
  it("full view note, computed on the toy set", () => {
    const s = stats([0.01, 0.02, 0.032, 0.04, 0.4, 1.5].map((v) => ({ v, alive: v >= 1 })));
    expect(viewNote(s)).toBe("看全部的币：每投 1 元，平均剩 0.33 元，亏 67%；正中间的那个币只剩 0.04 元。只看还活着的 1 个：平均变成 1.50 元，看起来在赚。");
  });
  it("says so when nobody survived", () => {
    expect(viewNote(stats([{ v: 0.02, alive: false }, { v: 0.04, alive: false }]))).toBe("看全部的币：每投 1 元，平均剩 0.03 元，亏 97%；正中间的那个币只剩 0.03 元。这一批没有一个活下来，“只看活着的”就没有数据了。");
  });
  it("does not claim a survivor premium when every coin is alive", () => {
    const t = viewNote(stats([1.2, 2, 4].map((v) => ({ v, alive: true }))));
    expect(t).toBe("看全部的币：每投 1 元，平均变成 2.40 元，赚 140%；正中间的那个币变成 2.00 元。这一批全都活着，“只看活着的”和看全部是一回事。");
  });
  it("winning and break-even averages get their own wording", () => {
    expect(viewNote(stats([0.02, 3, 4].map((v) => ({ v, alive: v >= 1 }))))).toBe("看全部的币：每投 1 元，平均变成 2.34 元，赚 134%；正中间的那个币变成 3.00 元。只看还活着的 2 个：平均变成 3.50 元，看起来赚得更多。");
    expect(viewNote(stats([0.1, 1.9].map((v) => ({ v, alive: v >= 1 }))))).toMatch(/平均还是 1\.00 元，不赚不亏；/);
  });
  it("switches to a gain when the average is above 1", () => {
    let up = 0, down = 0;
    for (const run of [1, 2, 3]) for (const alive of [0.01, 0.1, 0.5, 0.9]) for (const alpha of [1.2, 2, 3]) {
      const s = stats(simulateCoins({ ...P, run, alive, alpha })), t = viewNote(s);
      if (s.mean >= 1.005) { up++; expect(t).toMatch(/平均变成 [\d.,]+ 元，赚 [\d,]+%；/); } else if (s.mean < 0.995) { down++; expect(t).toMatch(/平均剩 [\d.]+ 元，亏 \d+%；/); }
    }
    expect(up).toBeGreaterThan(3);
    expect(down).toBeGreaterThan(10);
  });
  it("form values become parameters: percent → share", () => {
    expect(fromInputs({ n: 1000, alivePct: 2, basket: 10, run: 7, alpha: 1.5 })).toEqual({ n: 1000, alive: 0.02, basket: 10, run: 7, alpha: 1.5 });
    expect(validateTail(fromInputs({ n: 1000, alivePct: 101, basket: 10, run: 7, alpha: 1.5 }))).toBe("存活率要在 0% 到 100% 之间。");
  });
  it("top-1% caption uses the top-1% field", () => {
    const s = stats([30, 20, 10, ...Array(297).fill(0.5)].map((x) => ({ v: x, alive: x >= 1 })));
    expect(top1Note(s)).toBe("最好的 1% 的币，占了全部剩余价值的 29%。");
  });
  it("histogram bars: log scale, zero is really zero, the tallest is full width", () => {
    expect(barWidth(0, 500)).toBe(0);
    expect(barWidth(500, 500)).toBeCloseTo(100, 10);
    expect(barWidth(1, 500)).toBeCloseTo(6, 10);
    expect(barWidth(10, 1000)).toBeCloseTo(6 + 94 / 3, 10);
    expect(barWidth(1, 1)).toBeLessThanOrEqual(100);
  });
  it("basket and range notes", () => {
    expect(basketNote(10, 0.8764)).toBe("随机挑 10 个、每个投一样多，重复 2,000 次：87.6% 的次数是亏的。");
    expect(rangeNote({ lo: 0.071, hi: 0.352 }, 0.109)).toBe("换 20 个随机编号重做，平均数在 0.07 到 0.35 之间跳，理论值是 0.11。");
  });
  it("validation", () => {
    expect(validateTail(DEFAULT_TAIL)).toBeNull();
    expect(validateTail({ ...P, n: 99 })).toBe("币的数量要是 100 到 20,000 之间的整数。");
    expect(validateTail({ ...P, n: 100.5 })).toBe("币的数量要是 100 到 20,000 之间的整数。");
    expect(validateTail({ ...P, n: 20_001 })).toBe("币的数量要是 100 到 20,000 之间的整数。");
    expect(validateTail({ ...P, run: -1 })).toBe("随机编号要是 0 到 1,000,000 之间的整数。");
    expect(validateTail({ ...P, alpha: 1 })).toBe("尾部指数 α 要在 1.1 到 3 之间。");
    expect(validateTail({ ...P, alive: 1.2 })).toBe("存活率要在 0% 到 100% 之间。");
    expect(validateTail({ ...P, basket: 0 })).toBe("每次买几个币，要是 1 到 100 之间的整数。");
  });
});
