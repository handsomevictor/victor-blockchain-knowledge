// 被盗金额的分布：平均数、中位数、最大的几起占多少。
// 数据 src/data/hack-amounts.json：2026-12-22 从 DeFiLlama 公开接口读取，只留“年份、类别、金额”，没有名字和地址。
import data from "../../data/hack-amounts.json";

const YEARS = data.years as Record<string, number[][]>;
export const GROUPS = data.groups;
export const PERIODS = ["all", ...Object.keys(YEARS).sort().reverse()];
const groupsOf = (period: string): number[][] =>
  period === "all" ? GROUPS.map((_, g) => Object.values(YEARS).flatMap((y) => y[g])) : YEARS[period];

/** 从大到小排好，去掉最大的 k 起（至少留 1 起）。 */
export function amounts(period: string, drop: number): number[] {
  const a = groupsOf(period).flat().sort((x, y) => y - x);
  return a.slice(Math.min(drop, a.length - 1));
}

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
export type Stats = { n: number; total: number; mean: number; median: number; max: number; ratio: number; bottomHalf: number };
export function stats(input: number[]): Stats {
  const a = [...input].sort((x, y) => y - x), n = a.length, total = sum(a), h = Math.floor(n / 2);
  const median = n % 2 ? a[h] : (a[h - 1] + a[h]) / 2, mean = total / n;
  return { n, total, mean, median, max: a[0], ratio: mean / median, bottomHalf: sum(a.slice(h)) / total };
}

/** 最大的几起加起来，才到总额的 share？ */
export function need(input: number[], share: number): number {
  const a = [...input].sort((x, y) => y - x), goal = sum(a) * share * (1 - 1e-12);
  let c = 0;
  for (let i = 0; i < a.length; i++) if ((c += a[i]) >= goal) return i + 1;
  return a.length;
}

/** 累计曲线：横轴是“最大的前百分之几起”，纵轴是它们占总额的比例。 */
export function curve(input: number[]): [number, number][] {
  const a = [...input].sort((x, y) => y - x), t = sum(a), out: [number, number][] = [[0, 0]];
  let c = 0;
  a.forEach((x, i) => { c += x; out.push([(i + 1) / a.length, i === a.length - 1 ? 1 : c / t]); });
  return out;
}

const EDGES: [number, string][] = [[0, "不到 10 万"], [1e5, "10 万–100 万"], [1e6, "100 万–1,000 万"], [1e7, "1,000 万–1 亿"], [1e8, "1 亿–10 亿"], [1e9, "10 亿以上"]];
export const bins = (a: number[]) => EDGES.map(([lo, label], i) => ({ label, count: a.filter((x) => x >= lo && x < (EDGES[i + 1]?.[0] ?? Infinity)).length }));

/** 金额（美元）写成万或亿。 */
export function usd(x: number): string {
  if (x < 1e4) return Math.round(x).toLocaleString("en-US");
  if (x >= 1e8) return `${(x / 1e8).toFixed(1)} 亿`;
  const w = x / 1e4;
  return `${w < 10 ? w.toFixed(1) : Math.round(w).toLocaleString("en-US")} 万`;
}

export function groupRows(period: string) {
  const g = groupsOf(period), n = g.flat().length, t = sum(g.flat());
  return GROUPS.map((label, i) => ({ label, n: g[i].length, usd: sum(g[i]), nShare: g[i].length / n, usdShare: sum(g[i]) / t }));
}

const int = (x: number) => x.toLocaleString("en-US");
const p0 = (x: number) => `${Math.round(x * 100)}%`;
export const noteMean = (s: Stats) =>
  `${int(s.n)} 起合计约 ${usd(s.total)}美元。平均每起约 ${usd(s.mean)}，中位数只有约 ${usd(s.median)}，相差约 ${Math.round(s.ratio)} 倍。`;
export function noteTop(a: number[]): string {
  const k = need(a, 0.5), s = stats(a);
  return `最大的 ${k} 起就占了一半${k === 1 ? "以上" : ""}，最大的 ${need(a, 0.8)} 起占了八成；金额较小的那一半（${int(s.n - Math.floor(s.n / 2))} 起）加在一起只占 ${(s.bottomHalf * 100).toFixed(1)}%。`;
}
export function noteGroups(period: string): string {
  const r = groupRows(period), a = [...r].sort((x, y) => y.n - x.n)[0], b = [...r].sort((x, y) => y.usd - x.usd)[0];
  return `起数最多的是“${a.label}”（${int(a.n)} 起，占 ${p0(a.nShare)}），金额最大的${a === b ? "也是它" : `是“${b.label}”`}（约 ${usd(b.usd)}美元，占 ${p0(b.usdShare)}）。`;
}
