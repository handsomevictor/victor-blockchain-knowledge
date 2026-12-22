import { describe, it, expect, vi } from "vitest";
import { CHAINS, PRESETS, success, simulate, notes, parseMinutes, fmtTime, shares, view, runSim, presetText, isPreset, SIM_N, type Params } from "../src/widgets/spendrace/spendrace";

const P = (o: Partial<Params> = {}): Params => ({ chain: "btc", seconds: 540, blocks: 1, ...o });

describe("success = P(block arrives later than the break)", () => {
  // 期望值抄自论文，不由本程序算出
  it("matches Google’s March 2026 paper (9 minutes): ~41%, < 3%, < 1/8000", () => {
    expect(success(P())).toBeCloseTo(0.4066, 4);
    expect(success(P({ chain: "ltc" }))).toBeCloseTo(0.0273, 4);
    expect(success(P({ chain: "doge" }))).toBeLessThan(1 / 8000);
    expect(success(P({ chain: "doge" }))).toBeGreaterThan(1 / 8200);
  });
  it("matches Table I of arXiv 2612.13694 (292 s and 21 s)", () => {
    const t = (chain: Params["chain"], seconds: number) => Math.round(success(P({ chain, seconds })) * 1000) / 10;
    // 292 s 是论文四舍五入后的时间，所以 LTC 会差到 0.1 个百分点
    expect(t("btc", 292)).toBeCloseTo(61.4, 0);
    expect(Math.abs(t("ltc", 292) - 14.2)).toBeLessThanOrEqual(0.11);
    expect(t("doge", 292)).toBe(0.8);
    expect([t("btc", 21), t("doge", 21)]).toEqual([96.6, 70.5]);
    expect(Math.abs(t("ltc", 21) - 87)).toBeLessThanOrEqual(0.11);
  });
  it("waiting for several blocks: sum of independent exponentials (numerical convolution)", () => {
    const x = 0.9, steps = 20000, h = x / steps;
    let inner = 0; // P(两块都在 x 之前) = ∫ f(s) F(x−s) ds
    for (let i = 0; i < steps; i++) { const s = (i + 0.5) * h; inner += Math.exp(-s) * (1 - Math.exp(-(x - s))) * h; }
    expect(success(P({ blocks: 2 }))).toBeCloseTo(1 - inner, 6);
    expect(success(P({ blocks: 2 }))).toBeCloseTo(0.7725, 4);
    expect(success(P({ blocks: 3 }))).toBeCloseTo(0.9371, 4);
  });
  it("edges and direction: 0 seconds always wins; slower break is worse; longer queue is better for the attacker", () => {
    expect(success(P({ seconds: 0 }))).toBe(1);
    for (const chain of ["btc", "ltc", "doge"] as const) for (const blocks of [1, 2, 6]) {
      let last = 1.0001;
      for (const seconds of [0, 1, 21, 292, 540, 2100, 36000]) { const v = success(P({ chain, seconds, blocks })); expect(v).toBeLessThanOrEqual(last); if (seconds >= 292) expect(v).toBeLessThan(last); expect(v).toBeGreaterThanOrEqual(0); last = v; }
    }
    for (const seconds of [21, 540, 2100]) for (let b = 1; b < 6; b++) expect(success(P({ seconds, blocks: b + 1 }))).toBeGreaterThan(success(P({ seconds, blocks: b })));
  });
});

describe("simulation", () => {
  it("agrees with the formula within 4 standard errors (seeded)", () => {
    let s = 12345; const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; };
    for (const p of [P(), P({ blocks: 3, seconds: 1500 }), P({ chain: "ltc", seconds: 100 })]) {
      const n = 20000, got = simulate(p, n, rng) / n, q = success(p);
      expect(Math.abs(got - q)).toBeLessThan(4 * Math.sqrt((q * (1 - q)) / n));
    }
  });
  it("counts only blocks strictly later than the break", () => {
    // rng 恒为 e^-1：每块恰好等 1 个平均间隔 = 600 秒
    const one = () => Math.exp(-1);
    expect(simulate(P({ seconds: 599 }), 10, one)).toBe(10);
    expect(simulate(P({ seconds: 601 }), 10, one)).toBe(0);
    expect(simulate(P({ seconds: 1199, blocks: 2 }), 10, one)).toBe(10);
    expect(simulate(P({ seconds: 1201, blocks: 2 }), 10, one)).toBe(0);
  });
});

describe("data and sentences", () => {
  it("chains and presets", () => {
    expect(CHAINS.map((c) => [c.id, c.label, c.mean])).toEqual([["btc", "比特币", 600], ["ltc", "莱特币", 150], ["doge", "狗狗币", 60]]);
    expect(PRESETS.map((p) => [p.label, p.seconds])).toEqual([["2026-03 估计：约 9 分钟", 540], ["2026 下半年：约 5 分钟", 292], ["2026-12，多台并行：约 21 秒", 21], ["慢速机器，多台并行：35 分钟", 2100]]);
  });
  it("default", () => {
    expect(notes(P())).toEqual([
      "比特币平均 10 分钟出一块。破解要 9 分钟，这笔交易等下一块就被打包。",
      "区块比破解来得更晚的机会是 40.7%：这时假交易才有机会抢在前面。",
      "反过来，有 59.3% 的机会你的交易先进块，这一次抢跑失败。",
    ]);
  });
  it("queue of 3 on Litecoin", () => {
    expect(notes(P({ chain: "ltc", seconds: 21, blocks: 3 }))).toEqual([
      "莱特币平均 2.5 分钟出一块。破解要 21 秒，这笔交易要等到第 3 块才被打包。",
      "区块比破解来得更晚的机会是 >99.9%：这时假交易才有机会抢在前面。",
      "反过来，有 <0.1% 的机会你的交易先进块，这一次抢跑失败。",
    ]);
  });
  it("zero time: already prepared", () => {
    expect(notes(P({ seconds: 0 }))[1]).toBe("破解不花时间时，每一次都赶得上：机会是 100%。");
    expect(notes(P({ seconds: 0 }))).toHaveLength(2);
  });
  it("the two percentages always add up to what is shown", () => {
    for (const seconds of [1, 21, 292, 540, 2100, 6000]) for (const blocks of [1, 2, 4]) {
      const t = notes(P({ seconds, blocks })), a = t[1].match(/机会是 ([\d.]+)%/), b = t[2].match(/有 ([\d.]+)%/);
      if (a && b) expect(Number(a[1]) + Number(b[1])).toBeCloseTo(100, 6);
    }
  });
  it("time and percent formats", () => {
    expect([fmtTime(0), fmtTime(21), fmtTime(60), fmtTime(90), fmtTime(292), fmtTime(540), fmtTime(2100), fmtTime(5400)]).toEqual(["0 秒", "21 秒", "1 分钟", "1.5 分钟", "4.9 分钟", "9 分钟", "35 分钟", "1.5 小时"]);
    expect(shares(P())).toEqual({ attack: "40.7%", block: "59.3%" });
    expect(shares(P({ seconds: 0 }))).toEqual({ attack: "100%", block: "0%" });
  });
});

describe("input", () => {
  it("minutes to seconds", () => {
    expect(parseMinutes("9")).toEqual({ ok: true, seconds: 540 });
    expect(parseMinutes(" 0.35 ")).toEqual({ ok: true, seconds: 21 });
    expect(parseMinutes("0")).toEqual({ ok: true, seconds: 0 });
    expect(parseMinutes("1440")).toEqual({ ok: true, seconds: 86400 });
  });
  it("a non-zero time never rounds down to zero", () => {
    for (const t of ["0.001", "0.0000001", "0.008"]) expect(parseMinutes(t)).toEqual({ ok: true, seconds: 1 });
    expect(parseMinutes("0.0")).toEqual({ ok: true, seconds: 0 });
  });
  it.each(["", "abc", "-1", "1440.1", "NaN", "Infinity", "1e2", "9 分"])("%s is refused in Chinese", (s) => {
    expect(parseMinutes(s)).toEqual({ ok: false, error: "破解时间请填 0 到 1440 之间的分钟数。" });
  });
});

describe("nothing uncertain is shown as 0% or 100%", () => {
  it("1440 minutes: tiny on one side, nearly certain on the other", () => {
    expect(notes(P({ seconds: 86400 })).slice(1)).toEqual([
      "区块比破解来得更晚的机会是 <0.1%：这时假交易才有机会抢在前面。",
      "反过来，有 >99.9% 的机会你的交易先进块，这一次抢跑失败。",
    ]);
  });
  it("whole range, also where floating point underflows to 0 or rounds to 1", () => {
    for (const chain of ["btc", "ltc", "doge"] as const) for (const blocks of [1, 3, 6]) for (const seconds of [1, 2, 21, 540, 6000, 86400]) {
      const s = shares(P({ chain, blocks, seconds })), t = notes(P({ chain, blocks, seconds })).join("");
      for (const v of [s.attack, s.block]) { expect(v).not.toBe("0%"); expect(v).not.toBe("100%"); expect(v).not.toBe("100.0%"); expect(v).not.toBe("0.0%"); }
      expect(s.attack === "<0.1%").toBe(s.block === ">99.9%");
      expect(s.attack === ">99.9%").toBe(s.block === "<0.1%");
      expect(t).not.toMatch(/ 100%| 0%/);
    }
  });
});

describe("what the picture shows", () => {
  it("red is the attacker’s share, blue is the owner’s", () => {
    const v = view(P());
    expect(v.redWidth).toBeCloseTo(40.657, 3);
    expect([v.red, v.blue, v.aria]).toEqual(["红：破解先完成 40.7%", "蓝：交易先进块 59.3%", "破解先完成的机会 40.7%，交易先进块的机会 59.3%"]);
    expect(view(P({ seconds: 21 })).redWidth).toBeGreaterThan(96);
    expect(view(P({ seconds: 0 })).redWidth).toBe(100);
  });
  it("presets fill the box and light up only for their own time", () => {
    expect(PRESETS.map((q) => presetText(q.seconds))).toEqual(["9", "4.8667", "0.35", "35"]);
    for (const q of PRESETS) { const t = parseMinutes(presetText(q.seconds)); expect(t).toEqual({ ok: true, seconds: q.seconds }); expect(PRESETS.filter((r) => isPreset(t, r.seconds))).toEqual([q]); }
    expect(isPreset(parseMinutes("abc"), 540)).toBe(false);
  });
  it("simulation sentence, 1,000 draws from Math.random, safe when it returns 0", () => {
    expect(SIM_N).toBe(1000);
    const spy = vi.spyOn(Math, "random").mockReturnValue(1 - Math.exp(-1)); // 每块恰好等 600 秒
    expect(runSim(P({ seconds: 599 }))).toBe("有 1,000 笔被赶上（100.0%），公式给出 36.8%。");
    expect(runSim(P({ seconds: 601 }))).toBe("有 0 笔被赶上（0.0%），公式给出 36.7%。");
    expect(spy).toHaveBeenCalledTimes(2000);
    spy.mockReturnValue(0); // 等待 0 秒，不是无穷大
    expect(runSim(P({ seconds: 1 }))).toBe("有 0 笔被赶上（0.0%），公式给出 99.8%。");
    spy.mockRestore();
  });
});
