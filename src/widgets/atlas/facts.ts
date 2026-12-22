// 给正文页面用的小工具：正文里的数字直接取自快照，刷新快照后不会和表格对不上。
import { ATLAS, byId, USES, CATS, METRIC_LABEL, type Protocol, type UseKey } from "../../data/atlas.ts";
import snapshot from "../../data/atlas-snapshot.json" with { type: "json" };
import type { Row } from "./extract.ts";
import { fmtUsd, sortAtlas, type MetricKey, type Rows } from "./logic.ts";

export const snap = snapshot;
export const rows = snapshot.rows as unknown as Rows;
export const usd = (id: string, field: keyof Row) => {
  const r = rows[id];
  if (!r) throw new Error(`快照里没有 ${id}`);
  return fmtUsd(r[field]);
};
/** 某条链的数字：defi 去重后的 TVL、sum 直接相加、stables 稳定币。 */
export const chainUsd = (id: string, field: "defi" | "sum" | "stables") => fmtUsd((snapshot.mixes as Record<string, { defi: number | null; sum: number; stables: number | null }>)[id][field]);
/** 按某个数字从大到小，取前 n 个有数据的协议。 */
export const topBy = (field: MetricKey | "revenue" | "holders", n: number): { p: Protocol; v: number }[] =>
  ATLAS.map((p) => ({ p, v: rows[p.id][field] })).filter((x): x is { p: Protocol; v: number } => x.v !== null && x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
export const inCat = (cat: string) => sortAtlas(ATLAS.filter((p) => p.cat === cat), rows, "metric");
export const withUse = (u: UseKey) => ATLAS.filter((p) => p.uses.includes(u));
export { ATLAS, byId, USES, CATS, METRIC_LABEL, fmtUsd };
