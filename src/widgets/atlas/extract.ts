// 从 DeFiLlama 公开接口的返回里取出本书要用的数字。
// 抓取脚本（scripts/atlas-snapshot.mjs）和网页上的“实时刷新”用同一份代码，保证两边口径一致。

export type RawProtocol = {
  slug: string; name: string; category?: string; tvl?: number | null;
  parentProtocol?: string; parentProtocolSlug?: string; chainTvls?: Record<string, number>;
};
/** 费用、成交量、持仓量这几个接口里的一行。 */
export type RawDim = { slug: string; parentProtocol?: string; total30d?: unknown; total24h?: unknown };
export type RawStable = { id: string; circulating?: { peggedUSD?: unknown } };

/** 一个收录协议对应 DeFiLlama 的哪些条目。parent 与 slugs 任一命中即属于它；tvl / fees / vol / oi 再缩小各自的统计范围。 */
export type LlamaRef = {
  parent?: string; slugs?: string[];
  tvl?: string[]; fees?: string[]; vol?: string[]; oi?: string[];
  volFrom?: "dexs" | "aggregators"; stables?: string[];
};
export type Row = { tvl: number | null; fees: number | null; revenue: number | null; holders: number | null; vol: number | null; oi: number | null; supply: number | null };
export type Sources = {
  protocols: RawProtocol[]; fees?: RawDim[]; revenue?: RawDim[]; holders?: RawDim[];
  dexs?: RawDim[]; aggregators?: RawDim[]; oi?: RawDim[]; stables?: RawStable[];
};

/** 只有“有限且不为负的数”才算数据；字符串、负数、NaN 一律当作没有数据。 */
export const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

type Keyed = { slug: string; parentProtocol?: string };
export const belongs = (x: Keyed, r: LlamaRef) => (!!r.parent && x.parentProtocol === r.parent) || !!r.slugs?.includes(x.slug);

function sumBy<T extends Keyed>(items: T[] | undefined, r: LlamaRef, scope: string[] | undefined, get: (x: T) => unknown): number | null {
  let total: number | null = null;
  for (const x of items ?? []) {
    if (!belongs(x, r) || (scope && !scope.includes(x.slug))) continue;
    const v = num(get(x));
    if (v !== null) total = (total ?? 0) + v;
  }
  return total;
}

export function extractRow(r: LlamaRef, s: Sources): Row {
  const d30 = (x: RawDim) => x.total30d;
  let supply: number | null = null;
  for (const id of r.stables ?? []) {
    const v = num(s.stables?.find((x) => x.id === id)?.circulating?.peggedUSD);
    if (v !== null) supply = (supply ?? 0) + v;
  }
  return {
    tvl: sumBy(s.protocols, r, r.tvl, (x) => x.tvl),
    fees: sumBy(s.fees, r, r.fees, d30),
    revenue: sumBy(s.revenue, r, r.fees, d30),
    holders: sumBy(s.holders, r, r.fees, d30),
    vol: sumBy(r.volFrom === "aggregators" ? s.aggregators : s.dexs, r, r.vol, d30),
    oi: sumBy(s.oi, r, r.oi, (x) => x.total24h), // 持仓量是存量：取最近一天，不能把 30 天加起来
    supply,
  };
}

// chainTvls 里除了链名，还混着 borrowed、staking、“链名-borrowed”这类附加项。
const NOT_CHAIN = /-|^(borrowed|staking|pool2|doublecounted|liquidstaking|dcAndLsOverlap|vesting|OwnTokens|treasury|offers)$/;

export function topChains(r: LlamaRef, protocols: RawProtocol[], n: number): { chain: string; tvl: number }[] {
  const m = new Map<string, number>();
  for (const p of protocols) {
    if (!belongs(p, r) || (r.tvl && !r.tvl.includes(p.slug))) continue;
    for (const [c, v] of Object.entries(p.chainTvls ?? {})) {
      const x = num(v);
      if (x && !NOT_CHAIN.test(c)) m.set(c, (m.get(c) ?? 0) + x);
    }
  }
  return [...m].map(([chain, tvl]) => ({ chain, tvl })).sort((a, b) => b.tvl - a.tvl).slice(0, n);
}

export const prettySlug = (s: string) => s.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
/** 外部接口给的文字：不是字符串就用备选，太长就截断。界面只按纯文本显示。 */
const text = (x: unknown, fallback: string) => {
  const s = typeof x === "string" && x.trim() ? x.trim() : fallback;
  return s.length > 40 ? s.slice(0, 40) + "…" : s;
};
const SKIP = new Set(["CEX"]);

type Group = { key: string; name: string; tvl: number; best: number; cat: string; chains: Map<string, number> };
/** 把同一父协议的条目合并；只统计 value 给出的数。 */
function group(protocols: RawProtocol[], value: (p: RawProtocol) => number | null): Group[] {
  const m = new Map<string, Group>();
  for (const p of protocols) {
    const v = value(p);
    if (!v || SKIP.has(p.category ?? "")) continue;
    const key = p.parentProtocol ?? p.slug;
    const g = m.get(key) ?? { key, name: p.parentProtocol ? prettySlug(text(p.parentProtocolSlug, p.parentProtocol.replace("parent#", ""))) : text(p.name, p.slug), tvl: 0, best: 0, cat: "", chains: new Map() };
    g.tvl += v;
    if (v > g.best) { g.best = v; g.cat = text(p.category, "未注明"); }
    for (const [c, x] of Object.entries(p.chainTvls ?? {})) if (!NOT_CHAIN.test(c) && num(x)) g.chains.set(c, (g.chains.get(c) ?? 0) + x);
    m.set(key, g);
  }
  return [...m.values()].sort((a, b) => b.tvl - a.tvl);
}

export type CatTvl = { cat: string; tvl: number };
export type TopItem = { name: string; cat: string; tvl: number; id?: string };
export function chainMix(protocols: RawProtocol[], chain: string, o: { top: number; nameOf?: (key: string) => string | undefined; idOf?: (key: string) => string | undefined }) {
  const at = (p: RawProtocol) => num(p.chainTvls?.[chain]);
  const cats = new Map<string, number>();
  let sum = 0;
  for (const p of protocols) {
    const v = at(p);
    if (!v || SKIP.has(p.category ?? "")) continue;
    const c = text(p.category, "未注明");
    cats.set(c, (cats.get(c) ?? 0) + v);
    sum += v;
  }
  const tops: TopItem[] = group(protocols, at).slice(0, o.top).map((g) => {
    const id = o.idOf?.(g.key);
    return { name: o.nameOf?.(g.key) ?? g.name, cat: g.cat, tvl: g.tvl, ...(id ? { id } : {}) };
  });
  return { sum, cats: [...cats].map(([cat, tvl]) => ({ cat, tvl })).sort((a, b) => b.tvl - a.tvl), tops };
}

export type Unlisted = { name: string; chain: string; cat: string; tvl: number };
/** TVL 最高、但本书没有收录的协议。 */
export function topUnlisted(protocols: RawProtocol[], refs: LlamaRef[], n: number): Unlisted[] {
  const rest = protocols.filter((p) => !refs.some((r) => belongs(p, r)));
  return group(rest, (p) => num(p.tvl)).slice(0, n).map((g) => {
    const best = [...g.chains].sort((a, b) => b[1] - a[1])[0];
    return { name: g.name, chain: text(best?.[0], "未注明"), cat: g.cat, tvl: g.tvl };
  });
}
