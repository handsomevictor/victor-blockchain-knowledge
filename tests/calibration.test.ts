import { describe, it, expect } from "vitest";
import {
  makeRng, simulate, binMarkets, brier, decompose, wilson, biasNote, coverage, validateCalib, REAL_SAMPLE, REAL_GROUPS, realTotals, noiseNote,
  distort, DEFAULT_CALIB, type CalibParams, type Obs,
} from "../src/widgets/calibration/calibration";

const P = (o: Partial<CalibParams> = {}): CalibParams => ({ ...DEFAULT_CALIB, ...o });
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe("pseudo-random generator", () => {
  it("same run number gives the same market batch, different numbers differ", () => {
    expect(simulate(P({ run: 5 }))).toEqual(simulate(P({ run: 5 })));
    expect(simulate(P({ run: 5 }))).not.toEqual(simulate(P({ run: 6 })));
  });
  it("is uniform enough on [0, 1)", () => {
    const r = makeRng(3), xs = Array.from({ length: 20000 }, r);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(mean(xs)).toBeCloseTo(0.5, 1);
    expect(mean(xs.map((x) => x * x))).toBeCloseTo(1 / 3, 1);
  });
});

describe("price distortion", () => {
  it("k = 1 with no noise returns the true probability", () => {
    for (const p of [0.01, 0.2, 0.5, 0.77, 0.99]) expect(distort(p, 1, 0)).toBeCloseTo(p, 12);
  });
  it("k < 1 is a longshot bias: cheap ones too dear, dear ones too cheap", () => {
    expect(distort(0.05, 0.7, 0)).toBeGreaterThan(0.05);
    expect(distort(0.95, 0.7, 0)).toBeLessThan(0.95);
    expect(distort(0.5, 0.7, 0)).toBeCloseTo(0.5, 12);
    expect(distort(0.05, 1.4, 0)).toBeLessThan(0.05);
  });
  it("noise shifts log-odds", () => {
    expect(distort(0.5, 1, 1)).toBeCloseTo(1 / (1 + Math.exp(-1)), 12);
  });
});

describe("bias and noise change only the prices", () => {
  it("true probabilities and outcomes stay the same for a given run number", () => {
    const a = simulate(P({ k: 1, noise: 0, run: 9 })), b = simulate(P({ k: 1, noise: 1, run: 9 })), c = simulate(P({ k: 0.5, noise: 0, run: 9 }));
    for (const other of [b, c]) {
      expect(other.map((x) => [x.p, x.y])).toEqual(a.map((x) => [x.p, x.y]));
      expect(other.map((x) => x.price)).not.toEqual(a.map((x) => x.price));
    }
    // 噪声加在对数赔率上，标准差就是 noise
    const lo = (x: number) => Math.log(x / (1 - x));
    const z = simulate(P({ n: 20000, noise: 0.5, run: 2 })).map((x) => lo(x.price) - lo(x.p));
    expect(mean(z)).toBeCloseTo(0, 1);
    expect(Math.sqrt(mean(z.map((v) => v * v)))).toBeCloseTo(0.5, 1);
  });
});

describe("Brier score", () => {
  it("is the mean squared gap between price and result", () => {
    const o: Obs[] = [{ price: 0.8, p: 0.8, y: 1 }, { price: 0.3, p: 0.3, y: 0 }];
    expect(brier(o)).toBeCloseTo((0.04 + 0.09) / 2, 12);
    expect(brier([{ price: 1, p: 1, y: 1 }])).toBe(0);
    expect(brier([{ price: 1, p: 0, y: 0 }])).toBe(1);
  });
  it("perfect calibration: the average over many batches is E[p(1 − p)]", () => {
    const gaps: number[] = [];
    for (let run = 1; run <= 60; run++) {
      const o = simulate(P({ run, n: 2000, k: 1, noise: 0 }));
      gaps.push(brier(o) - mean(o.map((x) => x.p * (1 - x.p))));
    }
    // 每批差值的标准差约 0.004，60 批平均后约 0.0005
    expect(Math.abs(mean(gaps))).toBeLessThan(0.002);
    const sd = Math.sqrt(mean(gaps.map((g) => g * g)));
    expect(sd).toBeGreaterThan(0.0005); // 单批确实会偏离
    expect(sd).toBeLessThan(0.01);
  });
  it("distorted prices add E[(price − p)²] on top", () => {
    const d = [];
    for (let run = 1; run <= 60; run++) {
      const o = simulate(P({ run, n: 2000, k: 0.5, noise: 0.5 }));
      d.push(brier(o) - mean(o.map((x) => x.p * (1 - x.p) + (x.price - x.p) ** 2)));
    }
    expect(Math.abs(mean(d))).toBeLessThan(0.002);
  });
  it("splits into reliability − resolution + uncertainty when every bin has one price", () => {
    const o: Obs[] = [];
    for (const [price, n, wins] of [[0.15, 40, 10], [0.55, 60, 30], [0.85, 20, 18]] as const)
      for (let i = 0; i < n; i++) o.push({ price, p: price, y: i < wins ? 1 : 0 });
    const d = decompose(o, 10);
    expect(d.reliability - d.resolution + d.uncertainty).toBeCloseTo(brier(o), 12);
    const base = 58 / 120;
    expect(d.base).toBeCloseTo(base, 12);
    expect(d.uncertainty).toBeCloseTo(base * (1 - base), 12);
    expect(d.reliability).toBeCloseTo((40 * 0.1 ** 2 + 60 * 0.05 ** 2 + 20 * 0.05 ** 2) / 120, 12);
    expect(d.resolution).toBeGreaterThan(0);
  });
});

describe("binning", () => {
  it("every market lands in exactly one bin, whatever the parameters", () => {
    for (const bins of [5, 10, 20]) for (const k of [0.4, 1, 2]) for (const noise of [0, 1]) for (const n of [20, 500, 3000]) {
      const o = simulate(P({ n, k, noise, bins }));
      const b = binMarkets(o, bins);
      expect(b.length).toBe(bins);
      expect(b.reduce((s, x) => s + x.n, 0)).toBe(n);
      expect(b.reduce((s, x) => s + x.wins, 0)).toBe(o.reduce((s, x) => s + x.y, 0));
      for (const x of b) if (x.n) { expect(x.meanPrice).toBeGreaterThanOrEqual(x.lo - 1e-12); expect(x.meanPrice).toBeLessThanOrEqual(x.hi + 1e-12); expect(x.freq).toBeCloseTo(x.wins / x.n, 12); }
    }
  });
  it("price exactly 1 goes to the last bin; an edge goes to the upper bin", () => {
    const b = binMarkets([{ price: 1, p: 1, y: 1 }, { price: 0.5, p: 0.5, y: 0 }, { price: 0, p: 0, y: 0 }], 10);
    expect(b[9].n).toBe(1);
    expect(b[5].n).toBe(1);
    expect(b[0].n).toBe(1);
  });
});

describe("error bars (Wilson 95% interval)", () => {
  it("matches textbook values", () => {
    const w = wilson(10, 20);
    expect(w.lo).toBeCloseTo(0.2993, 4);
    expect(w.hi).toBeCloseTo(0.7007, 4);
    const z = wilson(0, 10);
    expect(z.lo).toBeCloseTo(0, 12);
    expect(z.hi).toBeCloseTo(0.2775, 4);
  });
  it("is symmetric and shrinks roughly as 1/√n", () => {
    const a = wilson(3, 17), b = wilson(14, 17);
    expect(a.lo).toBeCloseTo(1 - b.hi, 12);
    const w = (n: number) => { const x = wilson(n / 2, n); return x.hi - x.lo; };
    expect(w(400) / w(1600)).toBeCloseTo(2, 1);
  });
  it("covers the truth about 95% of the time under perfect calibration", () => {
    let hit = 0, tot = 0;
    for (let run = 1; run <= 200; run++) {
      const c = coverage(binMarkets(simulate(P({ run, n: 1000, k: 1, noise: 0 })), 10));
      hit += c.covered; tot += c.used;
    }
    expect(hit / tot).toBeGreaterThan(0.92);
    expect(hit / tot).toBeLessThan(0.98);
  });
  it("coverage checks both ends of the bar", () => {
    const b = (wins: number) => [{ lo: 0.4, hi: 0.5, n: 100, wins, meanPrice: 0.45, freq: wins / 100 }];
    expect(coverage(b(45))).toEqual({ used: 1, covered: 1 });
    expect(coverage(b(80))).toEqual({ used: 1, covered: 0 }); // 整条误差条在对角线上方
    expect(coverage(b(10))).toEqual({ used: 1, covered: 0 }); // 整条在下方
  });
  it("small samples wander further from the diagonal even when calibration is perfect", () => {
    const gap = (n: number) => mean(Array.from({ length: 40 }, (_, i) => {
      const b = binMarkets(simulate(P({ run: i + 1, n, k: 1, noise: 0 })), 10).filter((x) => x.n);
      return mean(b.map((x) => Math.abs(x.freq - x.meanPrice)));
    }));
    expect(gap(50)).toBeGreaterThan(3 * gap(3000));
  });
});

describe("the sentence under the chart agrees with the chart", () => {
  it("over a grid of parameters", () => {
    const seen = new Set<string>();
    for (const k of [0.4, 0.7, 1, 1.5, 2.5]) for (const noise of [0, 0.8]) for (const n of [30, 300, 5000]) for (const run of [1, 2, 3]) {
      const b = binMarkets(simulate(P({ k, noise, n, run })), 10);
      const c = coverage(b);
      const t = biasNote(b);
      seen.add(t.kind);
      const low = b.filter((x) => x.n && x.hi <= 0.5 + 1e-9), high = b.filter((x) => x.n && x.lo >= 0.5 - 1e-9);
      const g = (xs: typeof b) => { const m = xs.reduce((s, x) => s + x.n, 0); return m ? xs.reduce((s, x) => s + x.wins - x.n * x.meanPrice, 0) / m : 0; };
      if (t.kind === "longshot") { expect(g(low)).toBeLessThan(0); expect(g(high)).toBeGreaterThan(0); expect(c.covered).toBeLessThan(c.used); expect(t.text).toMatch(/便宜的那一边卖得太贵/); }
      if (t.kind === "overconfident") { expect(g(low)).toBeGreaterThan(0); expect(g(high)).toBeLessThan(0); expect(t.text).toMatch(/太极端/); }
      if (t.kind === "ok") { expect(t.text).toMatch(/看不出/); expect(c.used - c.covered).toBeLessThan(3); }
      if (t.kind === "mixed") { expect(c.used - c.covered).toBeGreaterThanOrEqual(3); expect(t.text).toMatch(/看不出是哪一种简单的偏差/); }
      expect(t.text).toContain(`${c.covered}`);
      expect(t.text).toContain(`${c.used}`);
    }
    for (const kind of ["longshot", "ok", "overconfident"]) expect(seen.has(kind), kind).toBe(true);
  });
  it("strong bias with many markets is detected, perfect calibration is not flagged", () => {
    expect(biasNote(binMarkets(simulate(P({ k: 0.5, noise: 0, n: 5000, run: 1 })), 10)).kind).toBe("longshot");
    expect(biasNote(binMarkets(simulate(P({ k: 2, noise: 0, n: 5000, run: 1 })), 10)).kind).toBe("overconfident");
    let flagged = 0;
    for (let run = 1; run <= 50; run++) if (biasNote(binMarkets(simulate(P({ k: 1, noise: 0, n: 2000, run })), 10)).kind !== "ok") flagged++;
    expect(flagged).toBeLessThanOrEqual(3);
  });
});

describe("our own Polymarket sample", () => {
  it("adds up: 4,912 markets, 2,127 of them Yes", () => {
    const t = realTotals();
    expect(REAL_SAMPLE.length).toBe(10);
    expect(t.n).toBe(4912);
    expect(t.wins).toBe(2127);
    REAL_SAMPLE.forEach((b, i) => { expect(b.lo).toBeCloseTo(i / 10, 12); expect(b.meanPrice).toBeGreaterThan(b.lo); expect(b.meanPrice).toBeLessThan(b.hi); });
  });
});

describe("whole sentences under the chart", () => {
  const bin = (lo: number, n: number, wins: number, meanPrice: number) => ({ lo, hi: lo + 0.5, n, wins, meanPrice, freq: n ? wins / n : 0 });
  const empty = { lo: 0.45, hi: 0.5, n: 0, wins: 0, meanPrice: 0, freq: 0 };
  it("first number = bins with data, second = bins whose bar covers the diagonal", () => {
    const b = [bin(0, 1000, 300, 0.3), empty, bin(0.5, 1000, 600, 0.7)]; // 2 格有数据，1 格盖住
    expect(coverage(b)).toEqual({ used: 2, covered: 1 });
    expect(biasNote(b).text).toMatch(/^2 个有数据的格子里，1 个的误差条盖住对角线。/);
  });
  it("longshot and overconfident explanations are complete and not swapped", () => {
    expect(biasNote([bin(0, 1000, 100, 0.2), bin(0.5, 1000, 900, 0.8)])).toEqual({ kind: "longshot", text: "2 个有数据的格子里，0 个的误差条盖住对角线。便宜的那一边卖得太贵、贵的那一边卖得太便宜：这就是长尾偏差。" });
    expect(biasNote([bin(0, 1000, 300, 0.2), bin(0.5, 1000, 700, 0.8)])).toEqual({ kind: "overconfident", text: "2 个有数据的格子里，0 个的误差条盖住对角线。价格太极端：标 10% 的事其实更常发生，标 90% 的事其实没那么稳。" });
  });
  it("when both sides miss in the same direction it says so, instead of 'directions disagree'", () => {
    const below = biasNote([bin(0, 1000, 200, 0.3), bin(0.5, 1000, 600, 0.7)]);
    expect(below.kind).toBe("shift");
    expect(below.text).toBe("2 个有数据的格子里，0 个的误差条盖住对角线。点大多偏在对角线下方：价格整体标高了。");
    const above = biasNote([bin(0, 1000, 400, 0.3), bin(0.5, 1000, 800, 0.7)]);
    expect(above.kind).toBe("shift");
    expect(above.text).toMatch(/偏在对角线上方：价格整体标低了。$/);
  });
  it("a clear shift is reported even when only one side has data", () => {
    const t = biasNote([bin(0, 1000, 200, 0.3), { ...empty, lo: 0.5, hi: 1 }]);
    expect(t).toEqual({ kind: "shift", text: "1 个有数据的格子里，0 个的误差条盖住对角线。点大多偏在对角线下方：价格整体标高了。" });
  });
  it("mixed: at least 3 misses without a common direction", () => {
    const b = [bin(0, 400, 100, 0.2), bin(0, 400, 60, 0.2), bin(0, 400, 160, 0.33), bin(0.5, 400, 268, 0.7), bin(0.5, 400, 330, 0.76), bin(0.5, 400, 280, 0.76)];
    const t = biasNote(b);
    expect(coverage(b).used - coverage(b).covered).toBeGreaterThanOrEqual(3);
    expect(t.kind).toBe("mixed");
    expect(t.text).toMatch(/盖不住的偏多，但看不出是哪一种简单的偏差。$/);
  });
  it("explains that noise alone makes prices look too extreme, only when that is what happened", () => {
    expect(noiseNote(P({ k: 1, noise: 1 }), "overconfident")).toBe("这里没有加偏差（k = 1），只加了噪声：噪声把一些价格随机推向两端，本身就会让价格显得太极端。");
    expect(noiseNote(P({ k: 1, noise: 0 }), "overconfident")).toBe("");
    expect(noiseNote(P({ k: 1.8, noise: 1 }), "overconfident")).toBe("");
    expect(noiseNote(P({ k: 1, noise: 1 }), "ok")).toBe("");
  });
});

describe("our sample split by how early the price was really taken", () => {
  const g = (id: string) => REAL_GROUPS.find((x) => x.id === id)!;
  it("groups have the right sizes and add up to the whole sample bin by bin", () => {
    expect(REAL_GROUPS.map((x) => x.id)).toEqual(["all", "early", "kick", "rest"]);
    expect(REAL_GROUPS.map((x) => x.label)).toEqual(["全部", "开赛前约 7 天", "开赛前 24 小时内", "无开赛时间及其余"]);
    expect(realTotals(g("early").bins)).toEqual({ n: 2755, wins: 1094 });
    expect(realTotals(g("kick").bins)).toEqual({ n: 1245, wins: 657 });
    expect(realTotals(g("rest").bins)).toEqual({ n: 912, wins: 376 });
    REAL_SAMPLE.forEach((b, i) => {
      const parts = ["early", "kick", "rest"].map((id) => g(id).bins[i]);
      expect(parts.reduce((s, x) => s + x.n, 0)).toBe(b.n);
      expect(parts.reduce((s, x) => s + x.wins, 0)).toBe(b.wins);
      expect(parts.reduce((s, x) => s + x.n * x.meanPrice, 0) / b.n).toBeCloseTo(b.meanPrice, 3);
    });
    expect(g("all").bins).toBe(REAL_SAMPLE);
  });
  it("the genuinely early games are not as well calibrated as the pooled chart suggests", () => {
    expect(coverage(g("early").bins)).toEqual({ used: 10, covered: 7 });
    expect(coverage(g("kick").bins)).toEqual({ used: 10, covered: 10 });
    expect(biasNote(g("early").bins)).toMatchObject({ kind: "shift", text: expect.stringMatching(/标高了/) });
    expect(biasNote(g("kick").bins).kind).toBe("ok");
  });
});

describe("our sample, read honestly", () => {
  it("9 of 10 bins cover the diagonal; 70–80% just misses, and no systematic bias is claimed", () => {
    expect(coverage(REAL_SAMPLE)).toEqual({ used: 10, covered: 9 });
    const b = REAL_SAMPLE[7], w = wilson(b.wins, b.n);
    expect(b.meanPrice).toBeGreaterThan(w.hi);
    expect(b.meanPrice - w.hi).toBeLessThan(0.001);
    expect(biasNote(REAL_SAMPLE).kind).toBe("ok");
  });
  it("does not talk about missed bins when none was missed", () => {
    const all = [{ lo: 0, hi: 0.5, n: 100, wins: 30, meanPrice: 0.3, freq: 0.3 }, { lo: 0.5, hi: 1, n: 100, wins: 70, meanPrice: 0.7, freq: 0.7 }];
    expect(biasNote(all).text).not.toMatch(/没盖住/);
    expect(biasNote(REAL_SAMPLE).text).toMatch(/没盖住/);
  });
});

describe("validation", () => {
  it("rejects bad input in Chinese", () => {
    expect(validateCalib(P({ n: 9 }))).toMatch(/市场个数/);
    expect(validateCalib(P({ n: 10.5 }))).toMatch(/市场个数/);
    expect(validateCalib(P({ n: 20001 }))).toMatch(/市场个数/);
    expect(validateCalib(P({ run: -1 }))).toMatch(/随机编号/);
    expect(validateCalib(P({ run: 1.5 }))).toMatch(/随机编号/);
    expect(validateCalib(P({ k: 0.1 }))).toMatch(/偏差/);
    expect(validateCalib(P({ k: 4 }))).toMatch(/偏差/);
    expect(validateCalib(P({ noise: -0.1 }))).toMatch(/噪声/);
    expect(validateCalib(P({ noise: 3 }))).toMatch(/噪声/);
    expect(validateCalib(P())).toBeNull();
    expect(validateCalib(P({ n: 10, run: 0, k: 0.2, noise: 2 }))).toBeNull();
  });
});
