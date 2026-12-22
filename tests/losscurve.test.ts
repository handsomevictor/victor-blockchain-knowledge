import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import data from "../src/data/hack-amounts.json";
import { amounts, stats, need, curve, bins, groupRows, noteMean, noteTop, noteGroups, usd, PERIODS } from "../src/widgets/losscurve/losscurve";

describe("sample file", () => {
  const Y = data.years as Record<string, number[][]>;
  it("six years, six groups, positive integers, no names or addresses", () => {
    expect(Object.keys(Y)).toEqual(["2021", "2022", "2023", "2024", "2025", "2026"]);
    for (const g of Object.values(Y)) { expect(g).toHaveLength(data.groups.length); for (const a of g.flat()) expect(Number.isInteger(a) && a > 0).toBe(true); }
    expect(readFileSync("src/data/hack-amounts.json", "utf8")).not.toMatch(/0x/);
  });
  it("counts and totals locked to the 2026-12-22 reading (computed separately in Python)", () => {
    const by = Object.fromEntries(Object.entries(Y).map(([y, g]) => [y, [g.flat().length, Math.round(g.flat().reduce((s, x) => s + x, 0) / 1e7) / 10]]));
    expect(by).toEqual({ 2021: [123, 28.7], 2022: [175, 36.3], 2023: [196, 16.3], 2024: [206, 16.7], 2025: [146, 27.2], 2026: [386, 89.3] });
    expect(data.skippedNoAmount).toBe(68);
    const exact = Object.fromEntries(Object.entries(Y).map(([y, g]) => [y, g.map((x) => x.reduce((s, v) => s + v, 0))]));
    expect(exact).toEqual({ // 每年每类的精确合计（美元），Python 另算
      2021: [1531005845, 248650000, 537655483, 383482444, 23726000, 143730000], 2022: [1032084543, 592109600, 780677243, 447921883, 760013836, 20849000],
      2023: [478868381, 562316628, 466969034, 52956326, 5980000, 59163000], 2024: [650728292, 710629000, 237508523, 63172000, 1070000, 6589400],
      2025: [433451613, 1656817693, 470050350, 134487363, 15900000, 4314600], 2026: [1147147540, 6548785352, 373775460, 136358292, 708229822, 19475093],
    });
  });
});

describe("statistics on a toy set", () => {
  const a = [50, 20, 10, 10, 5, 5]; // 合计 100
  it("mean, median, shares", () => {
    expect(stats(a)).toEqual({ n: 6, total: 100, mean: 100 / 6, median: 10, max: 50, ratio: 100 / 6 / 10, bottomHalf: 0.2 });
    expect(stats([7, 1, 3]).median).toBe(3); // 奇数个、未排序
    expect(stats([7, 1, 3]).bottomHalf).toBeCloseTo(4 / 11); // 3 个时，较小的一半取 ⌈3/2⌉ = 2 个
    expect(stats([9]).ratio).toBe(1);
  });
  it("need: how many of the largest reach a share (boundary counts as reached)", () => {
    expect(need(a, 0.5)).toBe(1);
    expect(need(a, 0.51)).toBe(2);
    expect(need(a, 0.8)).toBe(3);
    expect(need(a, 1)).toBe(6);
  });
  it("curve starts at the origin, ends at (1,1), never falls, stays on or above the diagonal", () => {
    const c = curve(a);
    expect(c[0]).toEqual([0, 0]);
    expect(c.at(-1)).toEqual([1, 1]);
    expect(c[1]).toEqual([1 / 6, 0.5]);
    for (let i = 1; i < c.length; i++) { expect(c[i][1]).toBeGreaterThanOrEqual(c[i - 1][1]); expect(c[i][1]).toBeGreaterThanOrEqual(c[i][0] - 1e-12); }
  });
  it("bins use [lo, hi) and add up", () => {
    const b = bins([99_999, 100_000, 999_999, 1_000_000, 9_999_999, 10_000_000, 100_000_000, 1_000_000_000]);
    expect(b.map((x) => x.count)).toEqual([1, 2, 2, 1, 1, 1]);
    expect(b.map((x) => x.label)).toEqual(["不到 10 万", "10 万–100 万", "100 万–1,000 万", "1,000 万–1 亿", "1 亿–10 亿", "10 亿以上"]);
  });
  it("usd text", () => expect([500, 82_000, 820_000, 17_407_995, 640_000_000, 6_360_000_000].map(usd)).toEqual(["500", "8.2 万", "82 万", "1,741 万", "6.4 亿", "63.6 亿"]));
});

describe("what the reader sees", () => {
  it("all years", () => {
    const a = amounts("all", 0), s = stats(a);
    expect(s.n).toBe(1232);
    expect(noteMean(s)).toBe("1,232 起合计约 214.5 亿美元。平均每起约 1,741 万，中位数只有约 82 万，相差约 21 倍。");
    expect(noteTop(a)).toBe("最大的 8 起就占了一半，最大的 57 起占了八成；金额较小的那一半（616 起）加在一起只占 0.7%。");
  });
  it("dropping the largest one changes the mean a lot and the median hardly at all", () => {
    const a = amounts("all", 1);
    expect(a).toHaveLength(1231);
    expect(noteMean(stats(a))).toBe("1,231 起合计约 150.9 亿美元。平均每起约 1,226 万，中位数只有约 82 万，相差约 15 倍。");
  });
  it("2026: one incident is already more than half", () => {
    expect(noteTop(amounts("2026", 0))).toBe("最大的 1 起就占了一半以上，最大的 4 起占了八成；金额较小的那一半（193 起）加在一起只占 0.3%。");
  });
  it("amounts drops the largest k, sorted, and clamps", () => {
    const a = amounts("2025", 0), b = amounts("2025", 3);
    expect(b).toEqual(a.slice(3));
    expect(a).toEqual([...a].sort((x, y) => y - x));
    expect(amounts("2025", 1e9)).toHaveLength(1);
    expect(PERIODS).toEqual(["all", "2026", "2025", "2024", "2023", "2022", "2021"]);
  });
  it("group shares add to 1, and the sentence names the real leaders", () => {
    const r = groupRows("all");
    expect(r.reduce((s, x) => s + x.n, 0)).toBe(1232);
    expect(r.reduce((s, x) => s + x.nShare, 0)).toBeCloseTo(1);
    expect(r.reduce((s, x) => s + x.usdShare, 0)).toBeCloseTo(1);
    expect(Object.fromEntries(r.map((x) => [x.label, [x.n, Math.round(x.usdShare * 1000) / 10]]))).toEqual({ 密钥与权限: [346, 24.6], 人和网页: [142, 48.1], 合约代码: [458, 13.4], 价格与治理: [187, 5.7], 跨链验证: [54, 7.1], 卷款与未分类: [45, 1.2] });
    expect(noteGroups("all")).toBe("起数最多的是“合约代码”（458 起，占 37%），金额最大的是“人和网页”（约 103.2 亿美元，占 48%）。");
    expect(noteGroups("2023")).toMatch(/^起数最多的是“.+”（\d+ 起，占 \d+%），金额最大的(也是它|是“.+”)（约 [\d.]+ 亿美元，占 \d+%）。$/);
  });
});

describe("29.1 quotes the computed numbers", () => {
  const t = readFileSync("src/content/docs/protocols/29-security-lessons/01-where-money-is-lost.mdx", "utf8");
  it("sample size, mean, median, concentration, groups", () => {
    const s = stats(amounts("all", 0)), s1 = stats(amounts("all", 1));
    expect(t).toContain(`${s.n.toLocaleString("en-US")} 起，最大的 ${need(amounts("all", 0), 0.5)} 起占了一半`);
    expect(t).toContain(`平均每起约 ${usd(s.mean)}，中位数只有约 ${usd(s.median)}`);
    expect(Math.round((1 - s1.mean / s.mean) * 10)).toBe(3); // “平均数掉了三成”
    expect(Math.round((s.total - s1.total) / 1e8)).toBe(64);
    expect(t).toContain("起数最多的是合约代码（37%），金额最大的是人和网页（48%）");
  });
  it("2025 vs 2026", () => {
    const a = stats(amounts("2025", 0)), b = stats(amounts("2026", 0)), c = stats(amounts("2026", 1));
    expect([a.n, b.n, Math.round((b.n / a.n) * 10) / 10]).toEqual([146, 386, 2.6]);
    expect([usd(a.median), usd(b.median)]).toEqual(["87 万", "50 万"]);
    expect([usd(b.mean), usd(a.mean)]).toEqual(["2,314 万", "1,860 万"]);
    expect(Math.round(c.total / 1e8)).toBe(26);
    expect(c.mean).toBeLessThan(a.mean);
  });
  it("fair comparison: both years without their largest case", () => {
    const a = stats(amounts("2025", 1)), b = stats(amounts("2026", 1));
    expect([Math.round(b.total / 1e8), Math.round(a.total / 1e8)]).toEqual([26, 13]);
    expect(t).toContain("去掉它，2026 年按 DeFiLlama 还剩约 26 亿。要公平比较，2025 年也得去掉最大的 Bybit，剩约 13 亿：2026 年仍约是两倍");
    expect(t).toContain(`平均是约 ${usd(b.mean)}对 ${usd(a.mean)}，2026 年仍更低`);
    expect([usd(b.mean), usd(a.mean)]).toEqual(["669 万", "907 万"]);
  });
  it("without Binance the largest group is keys, not people and pages", () => {
    const r = groupRows("all"), max = Math.max(...amounts("all", 0)), rest = r.reduce((s, x) => s + x.usd, 0) - max;
    const share = (l: string) => Math.round(((r.find((x) => x.label === l)!.usd - (l === "人和网页" ? max : 0)) / rest) * 100);
    expect([share("密钥与权限"), share("人和网页"), share("合约代码")]).toEqual([35, 26, 19]);
    expect(t).toContain("最大的变成“密钥与权限”（约 35%），“人和网页”退到约 26%");
  });
  it("the table of sources", () => {
    const y = (k: string) => stats(amounts(k, 0));
    expect(t).toContain(`2026 年 ${y("2026").n} 起有金额，约 ${(y("2026").total / 1e8).toFixed(1)} 亿；2025 年约 ${(y("2025").total / 1e8).toFixed(1)} 亿`);
    expect(t).toContain(`约占 Chainalysis 年度总数的 65%`);
  });
});
