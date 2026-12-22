// 协议图鉴的纯逻辑：筛选、排序、写数字、实时刷新（fetch 由外面传入，方便测试）、合并快照。
import { extractRow, topUnlisted, num, belongs, type LlamaRef, type Row, type Sources, type RawProtocol, type Unlisted, type CatTvl } from "./extract.ts";

export type MetricKey = "tvl" | "vol" | "oi" | "supply" | "fees";
export type Entry = {
  id: string; name: string; alias: string[]; cat: string; chains: string[];
  what: string; token: string | null; metric: MetricKey; llama: LlamaRef; tokenNote?: string;
};
export type Rows = Record<string, Row>;

// ---------- 写数字 ----------
const comma = (x: number, d: number) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
/** 美元金额写成“亿 / 万”。没有数据写“无数据”，和 0 分开。 */
export function fmtUsd(v: number | null): string {
  if (v === null) return "无数据";
  if (v === 0) return "0";
  if (v < 9_999.5) return "不足 1 万";
  if (v < 99_995_000) return `${comma(Math.min(9_999, Math.round(v / 1e4)), 0)} 万`;
  const y = v / 1e8;
  return `${y >= 999.95 ? comma(y, 0) : y >= 9.995 ? comma(y, 1) : comma(y, 2)} 亿`;
}

/** 英文结尾的名字后面接中文时，补一个空格。 */
const gap = (s: string) => (/[A-Za-z0-9]$/.test(s) ? `${s} ` : s);

// ---------- 筛选与排序 ----------
export type Filter = { cat: string; chain: string; q: string };
export type Labels = { cat: Record<string, string>; chain: Record<string, string> };
const norm = (s: string) => s.normalize("NFKC").toLowerCase();

export function filterAtlas<T extends Entry>(list: T[], f: Filter, labels: Labels): T[] {
  const words = norm(f.q).split(/\s+/).filter(Boolean);
  return list.filter((p) => {
    if (f.cat !== "all" && p.cat !== f.cat) return false;
    if (f.chain !== "all" && !p.chains.includes(f.chain)) return false;
    const hay = norm([p.name, ...p.alias, p.token ?? "", p.what, p.tokenNote ?? "", labels.cat[p.cat] ?? "", ...p.chains.map((c) => labels.chain[c] ?? c)].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

export type SortKey = "tvl" | "fees" | "revenue" | "metric" | "name";
export function sortAtlas<T extends Entry>(list: T[], rows: Rows, key: SortKey): T[] {
  if (key === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, "en"));
  const val = (p: T) => rows[p.id]?.[key === "metric" ? p.metric : key] ?? null;
  return [...list].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // 没有数据的永远排最后
    return y - x;
  });
}

export function countText(total: number, hit: number, shown: number): string {
  if (hit === 0) return "没有符合条件的协议。换个词，或把类别和链改回“全部”。";
  if (hit === total) return shown < hit ? `共 ${total} 个协议，先显示前 ${shown} 个。` : `共 ${total} 个协议，已全部显示。`;
  return `${total} 个协议里有 ${hit} 个符合条件${shown < hit ? `，先显示前 ${shown} 个` : ""}。`;
}

const SORT_NAME: Record<string, string> = { tvl: "TVL", fees: "30 天费用", revenue: "30 天收入" };
export function sortNote(cat: string, key: SortKey): string {
  if (cat !== "all" || key === "name") return "";
  if (key === "metric") return "“主要指标”每类不同（有的是成交量，有的是流通量），混在一起排没有意义。请先选一个类别。";
  const why = key === "tvl" ? "谁锁的钱多，不说明谁更好、更忙" : "谁收的钱多，不说明谁更好、更安全";
  return `现在把不同类别放在一起按 ${SORT_NAME[key]} 排：这只说明${why}。要比较，请先选一个类别。`;
}

// ---------- 实时刷新 ----------
const Q = "?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true";
export type EndKey = "tvl" | "fees" | "revenue" | "dexs" | "aggregators" | "oi" | "stables";
/** 都是 DeFiLlama 的公开只读接口，不需要密钥。mb：压缩后的下载大小（2026-12-22 实测）。 */
export const ENDPOINTS: Record<EndKey, { url: string; mb: number; label: string }> = {
  tvl: { url: "https://api.llama.fi/protocols", mb: 2.56, label: "TVL" },
  fees: { url: `https://api.llama.fi/overview/fees${Q}`, mb: 1.36, label: "30 天费用" },
  revenue: { url: `https://api.llama.fi/overview/fees${Q}&dataType=dailyRevenue`, mb: 1.25, label: "30 天收入" },
  dexs: { url: `https://api.llama.fi/overview/dexs${Q}`, mb: 0.53, label: "30 天成交量" },
  aggregators: { url: `https://api.llama.fi/overview/aggregators${Q}`, mb: 0.09, label: "聚合器的 30 天成交量" },
  oi: { url: `https://api.llama.fi/overview/open-interest${Q}`, mb: 0.04, label: "持仓量" },
  stables: { url: "https://stablecoins.llama.fi/stablecoins", mb: 0.1, label: "稳定币流通量" },
};
export const QUICK: EndKey[] = ["tvl"];
export const FULL: EndKey[] = ["tvl", "fees", "revenue", "dexs", "aggregators", "oi", "stables"];
export const mb = (keys: EndKey[]) => keys.reduce((s, k) => s + ENDPOINTS[k].mb, 0).toFixed(1);

export type FailKind = "offline" | "timeout" | "network" | "http" | "json" | "shape" | "cancelled";
export type Fail = { kind: FailKind; status?: number };
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** 取一个 JSON。不带 cookie、不带来源页面；超时会真正中断下载。 */
export async function fetchJson(f: FetchLike, url: string, o: { timeoutMs: number; online: boolean; signal?: AbortSignal }): Promise<{ ok: true; data: unknown } | ({ ok: false } & Fail)> {
  if (o.signal?.aborted) return { ok: false, kind: "cancelled" };
  if (!o.online) return { ok: false, kind: "offline" };
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, o.timeoutMs);
  const onCancel = () => ctl.abort();
  o.signal?.addEventListener("abort", onCancel);
  try {
    const r = await f(url, { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) return { ok: false, kind: "http", status: r.status };
    return { ok: true, data: await r.json() };
  } catch (e) {
    if (timedOut) return { ok: false, kind: "timeout" };
    if (o.signal?.aborted) return { ok: false, kind: "cancelled" };
    return { ok: false, kind: e instanceof SyntaxError ? "json" : "network" };
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", onCancel);
  }
}

export function errText(e: Fail): string {
  switch (e.kind) {
    case "offline": return "你的设备现在没有联网";
    case "timeout": return "等了太久没有下载完，已停止";
    case "network": return "连不上 DeFiLlama（可能是网络不通，或被浏览器插件、公司网络拦住了）";
    case "json": return "返回的内容不是正常的数据，可能是被中间页面替换了";
    case "shape": return "返回的数据格式变了，本页认不出来";
    case "cancelled": return "你取消了这次刷新";
  }
  const s = e.status ?? 0;
  const why = s === 429 ? "请求太频繁，DeFiLlama 让我们稍后再试" : s === 404 ? "这个接口已经不在了" : s === 402 ? "这个接口现在不免费开放了" : s >= 500 ? "DeFiLlama 的服务器出错了" : "DeFiLlama 拒绝了请求";
  return `${why}（代码 ${s}）`;
}

// 返回格式检查：宁可说“格式变了”，也不要把认不出来的数据显示成一片“无数据”。
const isRow = (x: unknown): x is RawProtocol => typeof x === "object" && x !== null && typeof (x as RawProtocol).slug === "string";
const listOf = (d: unknown, k: string): unknown[] => { const l = (d as Record<string, unknown> | null)?.[k]; return Array.isArray(l) ? l : []; };
type Good = Partial<Sources>;
function readShape(key: EndKey, d: unknown, list: Entry[], minItems: number): Good | null {
  if (key === "tvl") {
    if (!Array.isArray(d) || d.length < minItems) return null;
    const rows = d.filter(isRow);
    return rows.some((x) => num(x.tvl) !== null && list.some((e) => belongs(x, e.llama))) ? { protocols: rows } : null;
  }
  if (key === "stables") {
    const l = listOf(d, "peggedAssets") as NonNullable<Sources["stables"]>;
    return l.some((x) => num(x?.circulating?.peggedUSD) !== null) ? { stables: l.filter((x) => x && typeof x.id === "string") } : null;
  }
  const l = listOf(d, "protocols").filter(isRow) as NonNullable<Sources["fees"]>;
  const field = key === "oi" ? "total24h" : "total30d";
  return l.some((x) => num(x[field]) !== null) ? { [key]: l } : null;
}

export type LiveRow = Partial<Row>;
/** 刷新结束后页面显示什么：取消了就保持原来的数字，不混用下载到一半的结果。 */
export const settle = (prev: Live | null, next: Live, aborted: boolean): { live: Live | null; cancelled: boolean } => (aborted ? { live: prev, cancelled: true } : { live: next, cancelled: false });
export type Live = {
  time: Date; rows: Record<string, LiveRow>; ok: EndKey[];
  failed: ({ key: EndKey } & Fail)[]; top: Unlisted[] | null;
  missing: string[]; // 快照里有 TVL、这次接口却没有给出数字的协议名
};

export async function liveRefresh(f: FetchLike, list: Entry[], o: { full: boolean; timeoutMs: number; online: boolean; now?: () => Date; signal?: AbortSignal; minItems?: number; topN?: number; snap?: Rows }): Promise<Live> {
  const keys = o.full ? FULL : QUICK;
  const src: Good = {};
  const failed: Live["failed"] = [];
  const ok: EndKey[] = [];
  const got = await Promise.all(keys.map((k) => fetchJson(f, ENDPOINTS[k].url, o)));
  keys.forEach((key, i) => {
    const r = got[i];
    if (!r.ok) { const { ok: _, ...e } = r; failed.push({ key, ...e }); return; }
    const good = readShape(key, r.data, list, o.minItems ?? 1000);
    if (!good) { failed.push({ key, kind: "shape" }); return; }
    Object.assign(src, good);
    ok.push(key);
  });
  const has = (k: EndKey) => ok.includes(k);
  const rows: Live["rows"] = {};
  const missing: string[] = [];
  for (const e of list) {
    const all = extractRow(e.llama, { ...src, protocols: src.protocols ?? [] });
    const r: LiveRow = {};
    if (has("tvl")) { r.tvl = all.tvl; if (all.tvl === null && e.llama.tvl?.length !== 0 && o.snap?.[e.id]?.tvl !== null) missing.push(e.name); }
    if (has("fees")) r.fees = all.fees;
    if (has("revenue")) r.revenue = all.revenue;
    if (has(e.llama.volFrom ?? "dexs")) r.vol = all.vol;
    if (has("oi")) r.oi = all.oi;
    if (has("stables")) r.supply = all.supply;
    rows[e.id] = r;
  }
  return { time: (o.now ?? (() => new Date()))(), rows, ok, failed, top: src.protocols ? topUnlisted(src.protocols, list.map((e) => e.llama), o.topN ?? 30) : null, missing };
}

// ---------- 合并快照与实时 ----------
export type Merged = { value: number | null; live: boolean; change: number | null };
export function mergeField(snap: number | null, live: number | null | undefined): Merged {
  if (live === null || live === undefined) return { value: snap, live: false, change: null };
  return { value: live, live: true, change: snap ? live / snap - 1 : null };
}
export function changeText(c: number | null): string {
  if (c === null) return "";
  if (Math.abs(c) < 0.0005) return "几乎没变";
  if (c >= 9) return `变成 ${comma(c + 1, 0)} 倍`;
  return `${c > 0 ? "↑" : "↓"} ${(Math.abs(c) * 100).toFixed(1)}%`;
}

export const fmtTime = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
export type Status = { tone: "ok" | "part" | "bad"; head: string; lines: string[] };
export function statusLines(r: Live, snapDate: string): Status {
  const vs = `实时（${fmtTime(r.time)}）对比快照（${snapDate}）。`;
  const lines: string[] = [];
  if (r.ok.length === 0) {
    const reasons = [...new Set(r.failed.map((x) => errText(x)))];
    if (reasons.length > 1) for (const x of r.failed) lines.push(`${ENDPOINTS[x.key].label}：${errText(x)}。`);
    lines.push(`下面显示的仍是 ${snapDate} 的快照，可以照常使用。`);
    return { tone: "bad", head: reasons.length === 1 ? `没有刷新成功：${reasons[0]}。` : "没有刷新成功。", lines };
  }
  for (const x of r.failed) lines.push(`${gap(ENDPOINTS[x.key].label)}没有更新：${errText(x)}。这一项仍显示快照。`);
  if (r.failed.length === 0 && r.ok.length === 1) lines.push("这次只更新了 TVL；其他数字仍是快照。");
  if (r.missing.length) lines.push(`接口这次没有给出 ${r.missing.length} 个协议的 TVL（${r.missing.join("、")}），它们仍显示快照。`);
  return { tone: r.failed.length ? "part" : "ok", head: `${r.failed.length ? "部分刷新成功" : "刷新成功"}：${vs}`, lines };
}

// ---------- 一条链的构成 ----------
export type Mix = { sum: number; defi: number | null; stables: number | null; cats: CatTvl[] };
export function mixRows(m: Pick<Mix, "sum" | "cats">, n: number): (CatTvl & { share: number })[] {
  if (m.sum <= 0) return [];
  const head = m.cats.length <= n ? m.cats : m.cats.slice(0, n);
  const rest = m.sum - head.reduce((s, x) => s + x.tvl, 0);
  const all = m.cats.length <= n ? head : [...head, { cat: "其他", tvl: rest }];
  return all.map((x) => ({ ...x, share: x.tvl / m.sum }));
}
export function mixText(chain: string, m: Mix): string {
  const head = `${gap(chain)}上各协议的 TVL 直接相加是 ${fmtUsd(m.sum)}美元`;
  if (!m.defi) return `${head}（其中可能有重复计算）。`;
  const k = m.sum / m.defi;
  const cut = "DeFiLlama 去掉重复计算、流动性质押和桥之后";
  return k < 1.1 ? `${head}，${cut}算 ${fmtUsd(m.defi)}，两个数差不多。` : `${head}，${cut}只算 ${fmtUsd(m.defi)}，前者是后者的 ${k.toFixed(1)} 倍。`;
}
