// 排名变迁：三个时间点的榜单并排，看谁留下、谁掉出、谁新进。数据由 data.ts 在构建时裁好。
import { money } from "../thennow/thennow";

/** r：名次，null = 当时没有它，-1 = 在榜外、名次没有收录。v：百万美元，null = 没有收录。part：那一栏的 30 天里只有几天有数据（0 = 数据完整或没有它）。 */
export type Row = { n: string; r: (number | null)[]; v: (number | null)[]; part?: number[]; note?: string };
export type List = { id: string; label: string; unit: string; n: number; dates: string[]; rows: Row[]; note?: string };
export type Status = "stay" | "in" | "out" | "none";

const on = (l: List, r: Row, k: number) => r.r[k] !== null && r.r[k]! > 0 && r.r[k]! <= l.n;
export const column = (l: List, k: number): Row[] => l.rows.filter((r) => on(l, r, k)).sort((a, b) => a.r[k]! - b.r[k]!);
export function status(l: List, r: Row): Status {
  const a = on(l, r, 0), c = on(l, r, 2);
  return a && c ? "stay" : a ? "out" : c ? "in" : "none";
}
/** 第 k 栏到第 k+1 栏的连线（两边都在榜上才画）。 */
export const links = (l: List, k: number) => column(l, k).filter((r) => on(l, r, k + 1)).map((r) => ({ n: r.n, a: r.r[k]!, b: r.r[k + 1]! }));

export function summary(l: List): string {
  const s = l.rows.map((r) => status(l, r)), c = (x: Status) => s.filter((y) => y === x).length;
  return `两年前的前 ${l.n} 名里，${c("stay")} 个还在，${c("out")} 个掉出去了，换进来 ${c("in")} 个新名字。`;
}

export function sentence(l: List, name: string): string {
  const r = l.rows.find((x) => x.n === name);
  if (!r) return "";
  const bad = (k: number) => (r.part?.[k] ?? 0) > 0;
  const rank = [0, 1, 2].map((k) => (bad(k) ? "数据不全" : r.r[k] === null ? "无" : r.r[k] === -1 ? `${l.n} 名外` : `第 ${r.r[k]} 名`)).join(" → ");
  const val = [0, 1, 2].map((k) => (bad(k) ? "数据不全" : r.v[k] === null ? "没有收录" : money(r.v[k]!))).join(" → ");
  const s = status(l, r), step = r.r[0]! - r.r[2]!;
  const move = bad(0) ? "" : s === "out" ? `，已掉出前 ${l.n}` : s === "in" ? `，两年前不在前 ${l.n}` : s === "none" ? `，两头都不在前 ${l.n}` : step > 0 ? `，升了 ${step} 名` : step < 0 ? `，退了 ${-step} 名` : "，名次没变";
  const gaps = [0, 1, 2].filter(bad).map((k) => `${l.dates[k]} 那一栏的 30 天里只有 ${r.part![k]} 天有数据，不能拿来比。`).join("");
  return `${r.n}：${rank}${move}。${l.unit}（美元）${val}。${gaps}${r.note ?? ""}`;
}
