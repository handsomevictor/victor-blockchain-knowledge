// 赛道浪潮图的纯逻辑：每个赛道都除以自己的最高点，只比形状，不比大小。
import data from "../../data/sector-waves.json";

export type Sector = { id: string; name: string; what: string; from: string; flow: boolean; values: (number | null)[]; src: string[] };
export const MONTHS: string[] = data.months;
export const LAST = MONTHS.length - 1;
export const READ_AT: string = data.readAt;

export function peakOf(s: Sector): { i: number; v: number } {
  let i = -1, v = -1;
  s.values.forEach((x, k) => { if (x !== null && x > v) { v = x; i = k; } });
  return { i, v };
}
export const SECTORS: Sector[] = [...(data.sectors as Sector[])].sort((a, b) => peakOf(a).i - peakOf(b).i);
const sectorOf = (id: string) => SECTORS.find((s) => s.id === id)!;

/** 输入单位：百万美元 */
export function usd(m: number): string {
  if (m === 0) return "0";
  if (m >= 100) {
    const yi = m / 100;
    return `${yi >= 100 ? Math.round(yi).toLocaleString("en-US") : yi.toFixed(yi >= 10 ? 1 : 2)} 亿美元`;
  }
  const wan = m * 100;
  if (wan >= 1) return `${wan >= 10 ? Math.round(wan).toLocaleString("en-US") : wan.toFixed(1)} 万美元`;
  return `约 ${Math.round(m * 1e6)} 美元`;
}
export function pct(r: number): string {
  if (r === 0) return "0%";
  if (r < 0.001) return "不到 0.1%";
  if (r < 0.0995) return `${(r * 100).toFixed(1)}%`;
  return `${r === 1 ? 100 : Math.min(99, Math.round(r * 100))}%`;
}
export const shareText = (r: number) => (r > 0 && r < 0.001 ? "不到最高点的 0.1%" : `相当于最高点的 ${pct(r)}`);

export function norm(s: Sector): (number | null)[] {
  const { v } = peakOf(s);
  return s.values.map((x) => (x === null ? null : x / v));
}
export function firstBelowHalf(s: Sector): number | null {
  const p = peakOf(s);
  const k = s.values.findIndex((x, i) => i > p.i && x !== null && x < p.v / 2);
  return k < 0 ? null : k;
}

/** 英文开头或结尾的名字与汉字之间留一个空格 */
const gap = (name: string) => (/[A-Za-z]$/.test(name) ? `${name} ` : name);

export function story(s: Sector): string {
  const p = peakOf(s), now = s.values[LAST] ?? 0, r = now / p.v, half = firstBelowHalf(s);
  const head = `${gap(s.name)}在 ${MONTHS[p.i]} 到顶，当月${s.flow ? "" : " 1 日"} ${usd(p.v)}。`;
  const end = `${MONTHS[LAST]} 是${usd(now).startsWith("约") ? "" : " "}${usd(now)}，${shareText(r)}。`;
  if (p.i === LAST) return `${gap(s.name)}到 ${MONTHS[LAST]} 还在创新高，当月 ${usd(p.v)}。这只是到目前为止的最高点，以后怎样，图上看不出来。`;
  if (half === null) return `${head}之后回落，但没有一个月跌破一半；${end}`;
  if (r >= 0.5) return `${head}之后曾跌破一半（${MONTHS[half]}），又回升；${end}`;
  return `${head}${half - p.i} 个月后（${MONTHS[half]}）第一次跌破最高点的一半；${end}`;
}

export function readout(s: Sector, i: number): string {
  const v = s.values[i];
  return v === null ? "还没开始" : `${usd(v)}（${pct(v / peakOf(s).v)}）`;
}
export function aboveHalfText(ids: string[], i: number): string {
  if (!ids.length) return "";
  const names = SECTORS.filter((s) => ids.includes(s.id) && s.values[i] !== null && s.values[i]! >= peakOf(s).v / 2).map((s) => s.name);
  const head = `${MONTHS[i]}，选中的 ${ids.length} 个赛道`;
  return names.length ? `${head}里有 ${names.length} 个在自己最高点的一半以上：${names.join("、")}。` : `${head}没有一个在自己最高点的一半以上。`;
}
export function orderText(ids: string[]): string {
  if (ids.length < 2) return "";
  return `最高点的先后：${SECTORS.filter((s) => ids.includes(s.id)).map((s) => `${s.name}（${MONTHS[peakOf(s).i]}）`).join("→ ")}。`;
}
export const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
export const tableRows = () => SECTORS.map((s) => {
  const p = peakOf(s), now = s.values[LAST] ?? 0;
  return { id: s.id, name: s.name, what: s.what, peak: `${MONTHS[p.i]}，${usd(p.v)}`, now: usd(now), share: pct(now / p.v) };
});

// ───── 几何：x 轴是月份，y 轴 0 在下、最高点在上 ─────
export const xOf = (i: number, w: number) => (i / LAST) * w;
export const monthAt = (x: number, w: number) => Math.max(0, Math.min(LAST, Math.round((x / w) * LAST)));
export function segments(v: (number | null)[]): [number, number][] {
  const out: [number, number][] = [];
  v.forEach((x, i) => {
    if (x === null) return;
    if (i > 0 && v[i - 1] !== null) out[out.length - 1][1] = i; else out.push([i, i]);
  });
  return out;
}
const pts = (v: (number | null)[], a: number, b: number, w: number, h: number) =>
  Array.from({ length: b - a + 1 }, (_, k) => `${+xOf(a + k, w).toFixed(2)},${+((1 - v[a + k]!) * h).toFixed(2)}`);
export const linePath = (v: (number | null)[], w: number, h: number) =>
  segments(v).map(([a, b]) => `M${pts(v, a, b, w, h).join("L")}`).join("");
export const areaPath = (v: (number | null)[], w: number, h: number) =>
  segments(v).map(([a, b]) => `M${+xOf(a, w).toFixed(2)},${h}L${pts(v, a, b, w, h).join("L")}L${+xOf(b, w).toFixed(2)},${h}Z`).join("");
export const yearTicks = (w: number) => MONTHS.flatMap((m, i) => (m.endsWith("-01") ? [{ x: xOf(i, w), label: m.slice(0, 4) }] : []));

/** 叠加图上方的编号圆点：离得太近就放到上一层，互不遮挡 */
export function badges(ids: string[], w: number): { id: string; n: number; x: number; level: number }[] {
  const out: { id: string; n: number; x: number; level: number }[] = [];
  SECTORS.forEach((s, k) => {
    if (!ids.includes(s.id)) return;
    const x = Math.max(10, Math.min(w - 10, xOf(peakOf(s).i, w)));
    let level = 0;
    while (out.some((b) => b.level === level && Math.abs(b.x - x) < 22)) level++;
    out.push({ id: s.id, n: k + 1, x, level });
  });
  return out;
}
export { sectorOf };
