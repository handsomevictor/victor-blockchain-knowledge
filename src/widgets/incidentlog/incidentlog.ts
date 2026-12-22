// 大案图鉴的筛选、排序、合计。数据在 src/data/incidents.ts。合计只算“被盗”，崩盘、挪用、冻结不混进来。
import { LAYERS, type Incident, type LayerId } from "../../data/incidents";

export type Query = { layer: LayerId | "all"; year: string; q: string };
export type SortKey = "new" | "old" | "usd";

const layerLabel = (id: LayerId) => LAYERS.find((l) => l.id === id)!.label;
const text = (x: Incident) => [x.name, x.amount, x.step, x.result, layerLabel(x.layer)].join(" ").toLowerCase();

export function filterIncidents(all: Incident[], { layer, year, q }: Query): Incident[] {
  const k = q.trim().toLowerCase();
  return all.filter((x) => (layer === "all" || x.layer === layer) && (year === "all" || x.date.startsWith(year)) && (!k || text(x).includes(k)));
}

export function sortIncidents(all: Incident[], key: SortKey): Incident[] {
  const a = [...all];
  if (key === "usd") return a.sort((x, y) => (y.usd ?? -1) - (x.usd ?? -1));
  return a.sort((x, y) => (key === "new" ? -1 : 1) * (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

export const years = (all: Incident[]) => [...new Set(all.map((x) => x.date.slice(0, 4)))].sort().reverse();

/** 万美元 → “2,375 万”“63.4 亿”；最多两位小数，去掉末尾的 0。 */
export function fmtWan(w: number | null): string {
  if (w === null) return "未公布";
  return w < 10_000 ? `${w.toLocaleString("en-US")} 万` : `${Number((w / 10_000).toFixed(2)).toLocaleString("en-US")} 亿`;
}

const stolen = (a: Incident[]) => a.filter((x) => x.kind === "stolen");
const total = (a: Incident[]) => a.reduce((s, x) => s + (x.usd ?? 0), 0);

export function countLine(all: number, hit: number): string {
  if (hit === 0) return `${all} 起里没有符合条件的。换个词，或者把筛选改回“全部”。`;
  return hit === all ? `共 ${all} 起。` : `${all} 起里，符合条件的有 ${hit} 起。`;
}

export function sumLine(a: Incident[]): string {
  if (!a.length) return "";
  const s = stolen(a), unknown = s.filter((x) => x.usd === null).length, other = a.length - s.length;
  if (!s.length) return "这几起都不是直接被盗（崩盘、挪用或冻结），所以没有合计。";
  const head = `其中直接被盗的 ${s.length} 起，`;
  const mid = unknown === s.length ? "都没有公布金额。" : `合计约 ${fmtWan(total(s))}美元${unknown ? `（${unknown} 起没有公布金额，没算进去）` : ""}。`;
  return head + mid + (other ? `另有 ${other} 起是崩盘、挪用或冻结，不是被盗，也没有算进合计。` : "");
}

/** 至少两起有金额的被盗案才值得比较。 */
export function topLine(a: Incident[]): string {
  const s = sortIncidents(stolen(a).filter((x) => x.usd !== null), "usd");
  if (s.length < 2) return "";
  const p = Math.round((s[0].usd! / total(s)) * 100);
  return `被盗金额最大的一起是 ${s[0].name}，约占合计的 ${p >= 100 ? "99% 以上" : `${p}%`}。`;
}

export const layerRows = (a: Incident[]) =>
  LAYERS.map((l) => { const g = a.filter((x) => x.layer === l.id); return { ...l, n: g.length, usd: total(stolen(g)) }; });
