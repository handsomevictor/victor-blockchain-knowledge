// 大事年表与价格图的纯逻辑。数据在 src/data/events.ts 与 src/data/btc-closes.ts。
import { CATS, type CatId, type Ev, type Weight } from "../../data/events";

/** month 可以是 "all"、"2025"（全年）或 "2025-02"（单月） */
export type Query = { month: string; cat: CatId | "all"; min: Weight; q: string };
export type Order = "old" | "new";

const label = Object.fromEntries(CATS.map((c) => [c.id, c.label])) as Record<CatId, string>;
/** 全角字母数字先转成半角，再不分大小写地比较 */
const norm = (s: string) => s.normalize("NFKC").toLowerCase();
const hay = (x: Ev) => norm([x.title, x.why, label[x.cat], ...x.see].join(" "));
const words = (q: string) => norm(q).split(/\s+/).filter(Boolean);
const inScope = (x: Ev, { month, cat }: Query) => (month === "all" || x.date.startsWith(month)) && (cat === "all" || x.cat === cat);

/** 有搜索词时查全部条目，不受重要程度限制。 */
export function filterEvents(all: Ev[], query: Query, order: Order = "old"): Ev[] {
  const k = words(query.q);
  const hit = all.filter((x) => inScope(x, query) && (k.length ? k.every((t) => hay(x).includes(t)) : x.w >= query.min));
  const sign = order === "old" ? 1 : -1;
  return hit.sort((a, b) => sign * (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export const months = (all: Ev[]) => [...new Set(all.map((x) => x.date.slice(0, 7)))].sort();
export const monthLabel = (m: string) => `${m.slice(0, 4)} 年 ${Number(m.slice(5, 7))} 月`;
export const whenText = (x: Ev) => x.when ?? `${Number(x.date.slice(5, 7))} 月 ${Number(x.date.slice(8, 10))} 日`;

export function groupByMonth(list: Ev[]): { month: string; items: Ev[] }[] {
  const out: { month: string; items: Ev[] }[] = [];
  for (const x of list) {
    const m = x.date.slice(0, 7), last = out.at(-1);
    if (last?.month === m) last.items.push(x);
    else out.push({ month: m, items: [x] });
  }
  return out;
}

export function countLine(all: Ev[], query: Query): string {
  const n = filterEvents(all, query).length, scoped = query.month !== "all" || query.cat !== "all", q = query.q.trim();
  if (q) {
    const where = scoped ? "在选定的月份和类别里" : `在全部 ${all.length} 条里`;
    if (n) return `${where}搜索“${q}”，找到 ${n} 条。`;
    return `${where}搜索“${q}”，没有找到。${scoped ? "可以把月份和类别改回“全部”。" : "换个词试试，比如“稳定币”或“起诉”。"}`;
  }
  if (n === all.length) return `共 ${n} 条，全部符合条件。`;
  if (!scoped) return `共 ${all.length} 条，现在显示${query.min === 3 ? "最重要的" : "重要的"} ${n} 条。`;
  if (n) return `共 ${all.length} 条，符合条件的有 ${n} 条。`;
  return hidden(all, query) ? `共 ${all.length} 条，符合条件的都是较小的事，暂时没有显示。` : `共 ${all.length} 条，没有符合条件的。把月份或类别改回“全部”试试。`;
}

const hidden = (all: Ev[], query: Query) => (words(query.q).length ? 0 : all.filter((x) => inScope(x, query) && x.w < query.min).length);
export function hiddenLine(all: Ev[], query: Query): string {
  const n = hidden(all, query);
  return n ? `这个范围里还有 ${n} 条较小的事没有显示。` : "";
}

export const catCounts = (all: Ev[]) => Object.fromEntries(CATS.map((c) => [c.id, all.filter((x) => x.cat === c.id).length])) as Record<CatId, number>;

// ── 价格图 ──
export type Point = [string, number];
export type Box = { w: number; h: number; l: number; r: number; t: number; b: number };
export const TOP = 140_000;
/** side：数字圈放在线的上方还是下方；date 是标在图上的那天（02-05 是 UTC 收盘最低的一天） */
export type Mark = { id: string; date: string; label: string; side: 1 | -1 };
export const MARKS: Mark[] = [
  { id: "election", date: "2024-11-05", label: "特朗普胜选", side: -1 },
  { id: "btc-100k", date: "2024-12-05", label: "首次突破 10 万", side: 1 },
  { id: "inauguration", date: "2025-01-20", label: "特朗普就职", side: 1 },
  { id: "tariff-2", date: "2025-04-08", label: "关税暴跌后的收盘低点", side: -1 },
  { id: "btc-may-high", date: "2025-05-22", label: "再创新高", side: 1 },
  { id: "btc-ath", date: "2025-10-06", label: "历史最高的那天", side: 1 },
  { id: "1010", date: "2025-10-10", label: "“10-10”大清算", side: -1 },
  { id: "btc-80k", date: "2025-11-21", label: "盘中跌到 8 万附近", side: -1 },
  { id: "feb-crash", date: "2026-02-05", label: "当晚触及 6 万", side: -1 },
  { id: "btc-may26", date: "2026-05-06", label: "上半年反弹的盘中高点", side: 1 },
  { id: "btc-sep", date: "2026-09-21", label: "下半年最高", side: 1 },
  { id: "binance-hack", date: "2026-10-29", label: "Binance 被盗", side: 1 },
  { id: "dec-crash", date: "2026-12-05", label: "三天跌三成", side: -1 },
];
export type MarkRow = Mark & { n: number; close: number };
export const markRows = (data: Point[]): MarkRow[] => MARKS.map((m, i) => ({ ...m, n: i + 1, close: data.find((p) => p[0] === m.date)![1] }));

export function layout(data: Point[], { w, h, l, r, t, b }: Box) {
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
  const a = day(data[0][0]), z = day(data.at(-1)![0]);
  const x = (d: string) => l + ((day(d) - a) / (z - a)) * (w - l - r);
  const y = (v: number) => h - b - (v / TOP) * (h - t - b);
  const path = data.map(([d, c], i) => `${i ? "L" : "M"}${x(d).toFixed(1)},${y(c).toFixed(1)}`).join("");
  const badge = (m: MarkRow) => ({ x: x(m.date) + (m.id === "election" ? 8 : 0), y: y(m.close) - m.side * 24 });
  return { x, y, path, badge };
}
export function nearest(data: Point[], L: { x: (d: string) => number }, px: number): Point {
  return data.reduce((best, p) => (Math.abs(L.x(p[0]) - px) < Math.abs(L.x(best[0]) - px) ? p : best));
}
export const usd = (v: number) => v.toLocaleString("en-US");
export const readout = ([d, c]: Point) => `${d} 收盘 ${usd(c)} 美元`;
