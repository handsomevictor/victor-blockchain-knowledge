// 项目墓地的筛选、排序、合计。数据在 src/data/graveyard.ts。
import { CATS, CAUSES, FUNDS, STATES, type CatId, type CauseId, type FundsId, type Grave, type StateId } from "../../data/graveyard";

export type Query = { cause: CauseId | "all"; cat: CatId | "all"; year: string; state: StateId | "all"; q: string };
export type SortKey = "new" | "old" | "peak";

export const causeLabel = Object.fromEntries(CAUSES.map((c) => [c.id, c.label])) as Record<CauseId, string>;
const text = (x: Grave) =>
  [x.name, x.chain, x.peak, x.now, x.why, x.story, x.funds, x.lesson, x.dispute ?? "", CATS[x.cat], STATES[x.state], causeLabel[x.cause], ...x.also.map((c) => causeLabel[c])].join(" ").toLowerCase();

export function filterGraves(all: Grave[], { cause, cat, year, state, q }: Query): Grave[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((x) => (cause === "all" || x.cause === cause) && (cat === "all" || x.cat === cat) && (year === "all" || x.died.startsWith(year)) && (state === "all" || x.state === state)
    && (!words.length || words.every((w) => text(x).includes(w))));
}

const byDate = (x: Grave, y: Grave) => (x.died < y.died ? -1 : x.died > y.died ? 1 : 0);
export function sortGraves(all: Grave[], key: SortKey): Grave[] {
  const a = [...all];
  if (key === "old") return a.sort(byDate);
  if (key === "new") return a.sort((x, y) => byDate(y, x));
  return a.sort((x, y) => (y.peakYi ?? -1) - (x.peakYi ?? -1) || byDate(y, x));
}

export const years = (all: Grave[]) => [...new Set(all.map((x) => x.died.slice(0, 4)))].sort().reverse();

/** 亿美元 → “234.9 亿”“2,010 万”。 */
export function fmtYi(v: number | null): string {
  if (v === null) return "没有可比数字";
  return v < 1 ? `${Math.round(v * 10_000).toLocaleString("en-US")} 万` : `${v} 亿`;
}

export function countLine(all: number, hit: number): string {
  if (hit === 0) return `${all} 个里没有符合条件的。换个词，或者把筛选改回“全部”。`;
  return hit === all ? `共 ${all} 个项目。` : `${all} 个里，符合条件的有 ${hit} 个。`;
}

export const causeRows = (a: Grave[]) =>
  CAUSES.map((c) => ({ ...c, main: a.filter((x) => x.cause === c.id).length, any: a.filter((x) => x.cause === c.id || x.also.includes(c.id)).length }));

export function causeLine(a: Grave[]): string {
  const r = causeRows(a).filter((x) => x.main).sort((x, y) => y.main - x.main);
  if (!r.length) return "";
  if (r.length === 1) return `主因都是“${r[0].label}”。`;
  return `按主因数：${r.map((x) => `${x.label} ${x.main} 个`).join("；")}。`;
}

export function fundsLine(a: Grave[]): string {
  const r = (Object.keys(FUNDS) as FundsId[]).map((k) => [FUNDS[k], a.filter((x) => x.fundsKind === k).length] as const).filter(([, n]) => n);
  return r.length ? `用户的钱：${r.map(([l, n]) => `${l} ${n} 个`).join("；")}。` : "";
}

export function sortNote(a: Grave[], key: SortKey): string {
  const n = a.filter((x) => x.peakYi !== null).length;
  if (key !== "peak" || !a.length || n === a.length) return "";
  if (!n) return "这些项目都没有可比的规模数字，按时间从新到旧排。";
  return `${n} 个有可比的规模（存款、锁仓或流通量），排在前面；其余 ${a.length - n} 个没有，按时间排在后面。`;
}
