import { describe, it, expect } from "vitest";
import snap from "../src/data/overview-snapshot.json";
import { at, half, kaplanMeier, lastMonth, rows, sentence, warn, type Curve } from "../src/widgets/survcurve/survcurve";
import { survData } from "../src/widgets/survcurve/data";

const G = survData(), g = (id: string) => G.find((x) => x.id === id)!, c = (id: string, k: string) => g(id).curves.find((x) => x.id === k)!;

describe("Kaplan–Meier by hand (the five-project example in 31.4)", () => {
  const five = [{ t: 6, dead: true }, { t: 12, dead: false }, { t: 18, dead: true }, { t: 24, dead: false }, { t: 30, dead: false }];
  it("multiplies the survival of each death, using only those still observed", () => {
    expect(kaplanMeier(five)).toEqual([{ t: 6, risk: 5, dead: 1, s: 0.8 }, { t: 18, risk: 3, dead: 1, s: expect.closeTo(8 / 15, 12) }]);
  });
  it("without censoring it is the plain fraction; a tie counts deaths before censoring", () => {
    expect(kaplanMeier([1, 2, 3, 4].map((t) => ({ t, dead: true }))).map((x) => x.s)).toEqual([0.75, 0.5, 0.25, 0].map((x) => expect.closeTo(x, 12)));
    expect(kaplanMeier([{ t: 5, dead: true }, { t: 5, dead: false }])).toEqual([{ t: 5, risk: 2, dead: 1, s: 0.5 }]);
    expect(kaplanMeier([{ t: 5, dead: false }])).toEqual([]);
  });
});

describe("real curves", () => {
  it("three groups, small payload", () => {
    expect(G.map((x) => [x.id, x.curves.length])).toEqual([["def", 4], ["year", 6], ["cat", 6]]);
    expect(JSON.stringify(G).length).toBeLessThan(12_000);
    expect(c("def", "all").n).toBe(3842);
  });
  it("reads a month; past the end it stops at the last observed month", () => {
    expect(at(c("def", "all"), 24)).toEqual({ month: 24, s: 0.654, risk: 1759, ci: 0.016 });
    expect(at(c("def", "all"), 25)).toEqual({ month: 24, s: 0.654, risk: 1759, ci: 0.016 });
    expect(at(c("year", "2025"), 60).month).toBe(18);
    expect(lastMonth(c("year", "2025"))).toBe(18);
  });
  it("sentences", () => {
    expect(sentence(c("def", "all"), 24)).toBe("“跌破 10 万美元（基准）”：3,842 个协议，满 24 个月时估计还有 65% 活着（误差约 ±1.6 个百分点），这时还在观察的有 1,759 个。约 41 个月时只剩一半。");
    expect(sentence(c("year", "2025"), 36)).toBe("“2025 年进入”：694 个协议，曲线只画到第 18 个月（再往后，还在观察的不到 30 个），那时估计还有 62% 活着（误差约 ±4.3 个百分点），还在观察的有 133 个。观察期内还没有跌到一半。");
    expect(sentence(c("def", "all"), 0)).toBe("“跌破 10 万美元（基准）”：3,842 个协议，起点时全部活着。约 41 个月时只剩一半。");
  });
  it("small risk sets get a warning, large ones do not", () => {
    expect(warn(c("def", "all"), 60)).toBe("");
    expect(warn(c("year", "2023"), 42)).toBe("还在观察的只有 52 个，这一段曲线不稳，别细读。");
  });
  it("half: the median in the data agrees with the curve", () => {
    for (const x of G.flatMap((y) => y.curves)) {
      const cross = x.pts.find((p) => p[1] <= 0.5);
      if (x.median === null) { expect(cross, x.label).toBeUndefined(); expect(half(x)).toBe("观察期内还没有跌到一半。"); }
      else { expect(Math.abs((cross?.[0] ?? lastMonth(x) + 3) - x.median), x.label).toBeLessThanOrEqual(6); expect(half(x)).toBe(`约 ${x.median} 个月时只剩一半。`); }
    }
  });
  it("every curve and month: no broken text, percentages match", () => {
    for (const x of G.flatMap((y) => y.curves)) for (let m = 0; m <= 60; m += 3) {
      const t = sentence(x as Curve, m), p = at(x, m);
      expect(t).not.toMatch(/NaN|undefined|null/);
      if (p.month > 0) { expect(t).toContain(`${Math.round(p.s * 100)}% 活着`); expect(t).toContain(`${p.risk.toLocaleString("en-US")} 个`); }
      if (m > lastMonth(x)) expect(t).toContain("曲线只画到第");
    }
  });
  it("comparison rows are the same month for all, sorted as given", () => {
    const r = rows(g("cat"), 36);
    expect(r.map((x) => [x.label, x.pct])).toEqual([["借贷", "57%"], ["DEX", "54%"], ["收益与金库", "50%"], ["流动性质押", "74%"], ["永续与衍生品", "49%"], ["桥与包装币", "67%"]]);
    expect(rows(g("year"), 36).find((x) => x.id === "2025")!.pct).toBe("—");
  });
  it("comes from the snapshot unchanged", () => expect(c("def", "relative99").pts).toEqual(snap.survival.km.relative99.curve));
});
