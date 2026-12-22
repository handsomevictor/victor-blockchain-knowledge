import { describe, it, expect, vi } from "vitest";
import { num, extractRow, topChains, chainMix, topUnlisted, prettySlug, type LlamaRef, type RawProtocol } from "../src/widgets/atlas/extract";
import {
  fmtUsd, filterAtlas, sortAtlas, countText, sortNote, fetchJson, errText, liveRefresh, mergeField, changeText, statusLines, mixRows, mixText, fmtTime, ENDPOINTS, FULL, mb, settle,
  type Entry, type Rows, type Live,
} from "../src/widgets/atlas/logic";

const P: RawProtocol[] = [
  { slug: "aa-v2", name: "AA V2", parentProtocol: "parent#aa", parentProtocolSlug: "aa", category: "Lending", tvl: 10e8, chainTvls: { Ethereum: 6e8, Base: 4e8, "Ethereum-borrowed": 9e8, borrowed: 9e8, staking: 5 } },
  { slug: "aa-v3", name: "AA V3", parentProtocol: "parent#aa", parentProtocolSlug: "aa", category: "Lending", tvl: 30e8, chainTvls: { Ethereum: 10e8, Base: 20e8 } },
  { slug: "aa-lst", name: "AA LST", parentProtocol: "parent#aa", parentProtocolSlug: "aa", category: "Liquid Staking", tvl: 5e8, chainTvls: { Solana: 5e8 } },
  { slug: "solo", name: "Solo", category: "Dexs", tvl: 2e8, chainTvls: { Base: 2e8 } },
  { slug: "bad", name: "Bad", category: "Dexs", tvl: "123" as unknown as number, chainTvls: { Base: "7" as unknown as number } },
  { slug: "big-cex", name: "Big CEX", category: "CEX", tvl: 999e8, chainTvls: { Ethereum: 999e8 } },
  { slug: "new-a", name: "New A Vault", parentProtocol: "parent#new-one", parentProtocolSlug: "new-one", category: "Yield", tvl: 7e8, chainTvls: { Base: 1e8, Ethereum: 6e8 } },
  { slug: "new-b", name: "New B", parentProtocol: "parent#new-one", parentProtocolSlug: "new-one", category: "Dexs", tvl: 1e8, chainTvls: { Base: 1e8 } },
  { slug: "nul", name: "Nul", category: "RWA", tvl: null, chainTvls: {} },
];
const dim = (slug: string, total30d: unknown, parent?: string, total24h?: unknown) => ({ slug, name: slug, total30d, total24h, parentProtocol: parent });

describe("num: only finite non-negative numbers count as data", () => {
  it("accepts zero and positives", () => { expect(num(0)).toBe(0); expect(num(1.5)).toBe(1.5); });
  it("rejects strings, negatives, NaN, Infinity, null, undefined", () => {
    for (const x of ["12", "", -1, -0.001, NaN, Infinity, null, undefined, {}, []]) expect(num(x), String(x)).toBeNull();
  });
});

describe("extractRow", () => {
  const src = {
    protocols: P,
    fees: [dim("aa-v2", 1e6, "parent#aa"), dim("aa-v3", 5e6, "parent#aa"), dim("aa-lst", 100e6, "parent#aa"), dim("solo", 3e6)],
    revenue: [dim("aa-v3", 2e6, "parent#aa"), dim("aa-v2", null, "parent#aa")],
    holders: [dim("aa-v3", 0, "parent#aa")],
    dexs: [dim("solo", 8e8), dim("aa-v3", 1, "parent#aa")],
    aggregators: [dim("solo", 9e8)],
    oi: [dim("solo", 777, undefined, 4e8)],
    stables: [{ id: "1", circulating: { peggedUSD: 11e8 } }, { id: "2", circulating: { peggedUSD: 4e8 } }, { id: "3", circulating: { peggedUSD: 9e9 } }],
  };
  it("sums every child of the parent", () => {
    const r = extractRow({ parent: "parent#aa" }, src);
    expect(r).toEqual({ tvl: 45e8, fees: 106e6, revenue: 2e6, holders: 0, vol: 1, oi: null, supply: null });
  });
  it("tvl and fees scopes restrict the children independently", () => {
    const r = extractRow({ parent: "parent#aa", tvl: ["aa-v2", "aa-v3"], fees: ["aa-v2"] }, src);
    expect(r.tvl).toBe(40e8);
    expect(r.fees).toBe(1e6);
    expect(r.revenue).toBeNull(); // aa-v2 的收入是 null：没有数据，不是 0
    expect(extractRow({ parent: "parent#aa", vol: ["aa-v2"] }, src).vol).toBeNull();
  });
  it("an empty tvl scope means “no meaningful TVL”", () => expect(extractRow({ parent: "parent#aa", tvl: [] }, src).tvl).toBeNull());
  it("slug match, aggregator volume, open interest from total24h, stablecoin supply by id", () => {
    const r = extractRow({ slugs: ["solo"], volFrom: "aggregators", stables: ["1", "2"] }, src);
    expect(r.vol).toBe(9e8);
    expect(r.oi).toBe(4e8); // 持仓量取 total24h，不取 30 天累加
    expect(r.supply).toBe(15e8);
    expect(extractRow({ slugs: ["solo"] }, src).vol).toBe(8e8);
    expect(extractRow({ slugs: ["solo", "aa-v2"], oi: ["aa-v2"] }, src).oi).toBeNull(); // oi 也能单独限定范围
  });
  it("string values and missing sources give null, never 0", () => {
    expect(extractRow({ slugs: ["bad"] }, src).tvl).toBeNull();
    expect(extractRow({ slugs: ["nul"] }, src).tvl).toBeNull();
    expect(extractRow({ slugs: ["solo"] }, { protocols: P })).toEqual({ tvl: 2e8, fees: null, revenue: null, holders: null, vol: null, oi: null, supply: null });
  });
  it("topChains ignores borrowed / staking keys and sorts by TVL", () => {
    expect(topChains({ parent: "parent#aa" }, P, 2)).toEqual([{ chain: "Base", tvl: 24e8 }, { chain: "Ethereum", tvl: 16e8 }]);
    expect(topChains({ parent: "parent#aa", tvl: ["aa-v2"] }, P, 9)).toEqual([{ chain: "Ethereum", tvl: 6e8 }, { chain: "Base", tvl: 4e8 }]);
  });
});

describe("chainMix", () => {
  const names: Record<string, string> = { "parent#aa": "双A" };
  const m = chainMix(P, "Base", { top: 2, nameOf: (k) => names[k], idOf: (k) => (k === "parent#aa" ? "aa" : undefined) });
  it("adds up one chain by category, excluding exchanges and bad numbers", () => {
    expect(m.cats).toEqual([{ cat: "Lending", tvl: 24e8 }, { cat: "Dexs", tvl: 3e8 }, { cat: "Yield", tvl: 1e8 }]);
    expect(m.sum).toBe(28e8);
    expect(chainMix(P, "Ethereum", { top: 5 }).sum).toBe(22e8); // 不含 CEX 的 999 亿
  });
  it("groups children under the parent and names them", () => {
    expect(m.tops).toEqual([{ name: "双A", cat: "Lending", tvl: 24e8, id: "aa" }, { name: "Solo", cat: "Dexs", tvl: 2e8 }]);
    expect(chainMix(P, "Base", { top: 9 }).tops[2]).toEqual({ name: "New One", cat: "Yield", tvl: 2e8 });
  });
  it("prettySlug", () => { expect(prettySlug("lista-dao")).toBe("Lista Dao"); expect(prettySlug("x")).toBe("X"); });
});

describe("topUnlisted", () => {
  const refs: LlamaRef[] = [{ parent: "parent#aa", tvl: ["aa-v2"] }];
  it("drops listed parents entirely (even children outside the tvl scope), exchanges and null TVL", () => {
    expect(topUnlisted(P, refs, 10)).toEqual([
      { name: "New One", chain: "Ethereum", cat: "Yield", tvl: 8e8 },
      { name: "Solo", chain: "Base", cat: "Dexs", tvl: 2e8 },
    ]);
  });
  it("respects slugs and the limit", () => {
    expect(topUnlisted(P, [{ slugs: ["solo"] }, ...refs], 10).map((x) => x.name)).toEqual(["New One"]);
    expect(topUnlisted(P, [], 1)).toHaveLength(1);
  });
  it("coerces odd names to plain text and keeps markup inert", () => {
    const evil = [{ slug: "e", name: "<img src=x onerror=alert(1)>", category: "Dexs", tvl: 5, chainTvls: {} }, { slug: "f", name: { a: 1 } as unknown as string, category: 3 as unknown as string, tvl: 4, chainTvls: null as unknown as {} }];
    expect(topUnlisted(evil, [], 5)).toEqual([
      { name: "<img src=x onerror=alert(1)>", chain: "未注明", cat: "Dexs", tvl: 5 },
      { name: "f", chain: "未注明", cat: "未注明", tvl: 4 },
    ]);
  });
  it("very long names are cut", () => expect(topUnlisted([{ slug: "l", name: "x".repeat(200), category: "Dexs", tvl: 5, chainTvls: {} }], [], 1)[0].name).toBe("x".repeat(40) + "…"));
});

describe("fmtUsd", () => {
  it.each([
    [null, "无数据"], [0, "0"], [9_999, "不足 1 万"], [10_000, "1 万"], [716_000, "72 万"], [19_340_000, "1,934 万"], [99_994_999, "9,999 万"],
    [99_995_000, "1.00 亿"], [1e8, "1.00 亿"], [856_810_000, "8.57 亿"], [999_499_999, "9.99 亿"], [999_500_000, "10.0 亿"], [14_180_440_585, "141.8 亿"], [99_994_000_000, "999.9 亿"], [99_995_000_000, "1,000 亿"], [169_957_182_490, "1,700 亿"],
  ])("%s → %s", (v, s) => expect(fmtUsd(v as number | null)).toBe(s));
});

const E = (id: string, o: Partial<Entry> = {}): Entry => ({ id, name: id, alias: [], cat: "lending", chains: ["ethereum"], what: "", token: null, metric: "tvl", llama: { slugs: [id] }, ...o });
const LIST: Entry[] = [
  E("aave", { name: "Aave", alias: ["阿维"], what: "池化借贷", token: "AAVE", chains: ["ethereum", "base"] }),
  E("jup", { name: "Jupiter", cat: "agg", chains: ["solana"], what: "先比价再拆单", token: "JUP" }),
  E("ekubo", { name: "Ekubo", cat: "dex", chains: ["starknet"], what: "集中流动性 DEX" }),
  E("usdt", { name: "Tether", cat: "stable", chains: ["tron"], what: "发行 USDT" }),
];
const labels = { cat: { lending: "借贷", agg: "聚合器", dex: "DEX", stable: "稳定币" } as Record<string, string>, chain: { ethereum: "以太坊", base: "Base", solana: "Solana", starknet: "Starknet", tron: "Tron" } as Record<string, string> };
const ids = (l: Entry[]) => l.map((x) => x.id);

describe("filterAtlas", () => {
  const f = (o: object) => ids(filterAtlas(LIST, { cat: "all", chain: "all", q: "", ...o }, labels));
  it("no filter returns everything", () => expect(f({})).toEqual(["aave", "jup", "ekubo", "usdt"]));
  it("category and chain combine with AND", () => {
    expect(f({ cat: "lending" })).toEqual(["aave"]);
    expect(f({ chain: "base" })).toEqual(["aave"]);
    expect(f({ cat: "dex", chain: "base" })).toEqual([]);
  });
  it("searches names, aliases, tokens, descriptions, category and chain labels", () => {
    expect(f({ q: "aave" })).toEqual(["aave"]);
    expect(f({ q: "阿维" })).toEqual(["aave"]);
    expect(f({ q: "jup" })).toEqual(["jup"]);
    expect(f({ q: "拆单" })).toEqual(["jup"]);
    expect(f({ q: "借贷" })).toEqual(["aave"]);
    expect(f({ q: "以太坊" })).toEqual(["aave"]);
  });
  it("also searches the token notes, so “回购” finds protocols whose note mentions it", () => {
    const l = [E("a", { tokenNote: "收入用来回购代币。" }), E("b", { tokenNote: "只有投票。" })];
    expect(ids(filterAtlas(l, { cat: "all", chain: "all", q: "回购" }, labels))).toEqual(["a"]);
  });
  it("ignores case, full-width letters and extra spaces; all words must match", () => {
    expect(f({ q: "  ＪＵＰ  " })).toEqual(["jup"]);
    expect(f({ q: "dex starknet" })).toEqual(["ekubo"]);
    expect(f({ q: "dex 以太坊" })).toEqual([]);
    expect(f({ q: "   " })).toHaveLength(4);
  });
  it("regex characters are plain text", () => expect(f({ q: ".*(" })).toEqual([]));
});

const row = (o: object) => ({ tvl: null, fees: null, revenue: null, holders: null, vol: null, oi: null, supply: null, ...o });
const ROWS: Rows = { aave: row({ tvl: 5, fees: 1 }), jup: row({ tvl: 9, fees: 0 }), ekubo: row({ tvl: null, fees: 7 }), usdt: row({ tvl: 0, fees: null }) };

describe("sortAtlas", () => {
  it("descending, missing data always last, zero is data", () => {
    expect(ids(sortAtlas(LIST, ROWS, "tvl"))).toEqual(["jup", "aave", "usdt", "ekubo"]);
    expect(ids(sortAtlas(LIST, ROWS, "fees"))).toEqual(["ekubo", "aave", "jup", "usdt"]);
  });
  it("by name; does not mutate the input", () => {
    const l = [...LIST];
    expect(ids(sortAtlas(l, ROWS, "name"))).toEqual(["aave", "ekubo", "jup", "usdt"]);
    expect(ids(l)).toEqual(["aave", "jup", "ekubo", "usdt"]);
  });
  it("“metric” sorts by each entry's own headline number", () => {
    const l = [E("a", { metric: "oi" }), E("b", { metric: "oi" })];
    expect(ids(sortAtlas(l, { a: row({ oi: 1, tvl: 99 }), b: row({ oi: 2, tvl: 3 }) }, "metric"))).toEqual(["b", "a"]);
  });
});

describe("sentences around the list", () => {
  it("countText", () => {
    expect(countText(60, 60, 12)).toBe("共 60 个协议，先显示前 12 个。");
    expect(countText(60, 8, 8)).toBe("60 个协议里有 8 个符合条件。");
    expect(countText(60, 20, 12)).toBe("60 个协议里有 20 个符合条件，先显示前 12 个。");
    expect(countText(60, 60, 60)).toBe("共 60 个协议，已全部显示。");
    expect(countText(60, 0, 0)).toBe("没有符合条件的协议。换个词，或把类别和链改回“全部”。");
  });
  it("sortNote warns exactly when categories are mixed", () => {
    expect(sortNote("all", "tvl")).toBe("现在把不同类别放在一起按 TVL 排：这只说明谁锁的钱多，不说明谁更好、更忙。要比较，请先选一个类别。");
    expect(sortNote("all", "fees")).toBe("现在把不同类别放在一起按 30 天费用 排：这只说明谁收的钱多，不说明谁更好、更安全。要比较，请先选一个类别。");
    expect(sortNote("all", "revenue")).toBe("现在把不同类别放在一起按 30 天收入 排：这只说明谁收的钱多，不说明谁更好、更安全。要比较，请先选一个类别。");
    expect(sortNote("all", "metric")).toBe("“主要指标”每类不同（有的是成交量，有的是流通量），混在一起排没有意义。请先选一个类别。");
    expect(sortNote("dex", "tvl")).toBe("");
    expect(sortNote("all", "name")).toBe("");
  });
});

const res = (body: unknown, o: { status?: number; bad?: boolean } = {}) => ({ ok: (o.status ?? 200) < 400, status: o.status ?? 200, json: async () => { if (o.bad) throw new SyntaxError("x"); return body; } }) as unknown as Response;

describe("fetchJson: every failure gets its own kind", () => {
  const opt = { timeoutMs: 1000, online: true };
  it("success; sends no cookies and no referrer", async () => {
    const f = vi.fn(async () => res([1]));
    expect(await fetchJson(f, "u", opt)).toEqual({ ok: true, data: [1] });
    expect(f).toHaveBeenCalledWith("u", expect.objectContaining({ credentials: "omit", referrerPolicy: "no-referrer" }));
    expect(Object.keys((f.mock.calls as unknown as [string, object][])[0][1]).sort()).toEqual(["credentials", "referrerPolicy", "signal"]);
  });
  it("offline: does not even call fetch", async () => {
    const f = vi.fn();
    expect(await fetchJson(f, "u", { ...opt, online: false })).toEqual({ ok: false, kind: "offline" });
    expect(f).not.toHaveBeenCalled();
  });
  it("404 / 429 / 500 / 402", async () => {
    for (const s of [404, 429, 500, 402]) expect(await fetchJson(async () => res({}, { status: s }), "u", opt)).toEqual({ ok: false, kind: "http", status: s });
  });
  it("bad JSON", async () => expect(await fetchJson(async () => res(null, { bad: true }), "u", opt)).toEqual({ ok: false, kind: "json" }));
  it("network error (CORS, DNS, blocked)", async () => expect(await fetchJson(async () => { throw new TypeError("Failed to fetch"); }, "u", opt)).toEqual({ ok: false, kind: "network" }));
  it("timeout aborts the request, also while the body is still downloading", async () => {
    let sig: AbortSignal | undefined;
    const hang = (_: string, i?: RequestInit) => new Promise<Response>((_r, rej) => { sig = i!.signal!; sig.addEventListener("abort", () => rej(new DOMException("a", "AbortError"))); });
    expect(await fetchJson(hang, "u", { timeoutMs: 10, online: true })).toEqual({ ok: false, kind: "timeout" });
    expect(sig!.aborted).toBe(true);
    const slowBody = async (_: string, i?: RequestInit) => ({ ok: true, status: 200, json: () => new Promise((_r, rej) => i!.signal!.addEventListener("abort", () => rej(new DOMException("a", "AbortError")))) }) as unknown as Response;
    expect(await fetchJson(slowBody, "u", { timeoutMs: 10, online: true })).toEqual({ ok: false, kind: "timeout" });
  });
  it("user cancel is reported as cancelled, not as a timeout", async () => {
    const c = new AbortController();
    const hang = (_: string, i?: RequestInit) => new Promise<Response>((_r, rej) => i!.signal!.addEventListener("abort", () => rej(new DOMException("a", "AbortError"))));
    const p = fetchJson(hang, "u", { timeoutMs: 5000, online: true, signal: c.signal });
    c.abort();
    expect(await p).toEqual({ ok: false, kind: "cancelled" });
    const f = vi.fn();
    expect(await fetchJson(f, "u", { timeoutMs: 5000, online: true, signal: c.signal })).toEqual({ ok: false, kind: "cancelled" });
    expect(f).not.toHaveBeenCalled();
  });
  it("messages", () => {
    expect(errText({ kind: "offline" })).toBe("你的设备现在没有联网");
    expect(errText({ kind: "timeout" })).toBe("等了太久没有下载完，已停止");
    expect(errText({ kind: "network" })).toBe("连不上 DeFiLlama（可能是网络不通，或被浏览器插件、公司网络拦住了）");
    expect(errText({ kind: "json" })).toBe("返回的内容不是正常的数据，可能是被中间页面替换了");
    expect(errText({ kind: "shape" })).toBe("返回的数据格式变了，本页认不出来");
    expect(errText({ kind: "cancelled" })).toBe("你取消了这次刷新");
    expect(errText({ kind: "http", status: 429 })).toBe("请求太频繁，DeFiLlama 让我们稍后再试（代码 429）");
    expect(errText({ kind: "http", status: 503 })).toBe("DeFiLlama 的服务器出错了（代码 503）");
    expect(errText({ kind: "http", status: 404 })).toBe("这个接口已经不在了（代码 404）");
    expect(errText({ kind: "http", status: 402 })).toBe("这个接口现在不免费开放了（代码 402）");
    expect(errText({ kind: "http", status: 418 })).toBe("DeFiLlama 拒绝了请求（代码 418）");
  });
});

describe("liveRefresh with an injected fetch", () => {
  const list: Entry[] = [E("aa", { llama: { parent: "parent#aa" } }), E("solo"), E("gone", { name: "Gone 协议" })];
  const now = () => new Date("2026-12-24T03:04:05Z");
  const key = (u: string) => Object.entries(ENDPOINTS).find(([, e]) => e.url === u)![0];
  const good: Record<string, unknown> = {
    tvl: P, fees: { protocols: [dim("solo", 3e6)] }, revenue: { protocols: [dim("solo", 1e6)] },
    dexs: { protocols: [dim("solo", 8e8)] }, aggregators: { protocols: [dim("solo", 1)] }, oi: { protocols: [dim("solo", 1, undefined, 2)] }, stables: { peggedAssets: [{ id: "1", circulating: { peggedUSD: 5 } }] },
  };
  const fake = (over: Record<string, () => Promise<Response>> = {}) => vi.fn(async (u: string) => (over[key(u)] ?? (async () => res(good[key(u)])))());
  const opt = { timeoutMs: 1000, online: true, now, minItems: 3 };

  it("quick mode downloads only the protocol list", async () => {
    const f = fake();
    const r = await liveRefresh(f as unknown as typeof fetch, list, { ...opt, full: false });
    expect(f.mock.calls.map((c) => key(c[0]))).toEqual(["tvl"]);
    expect(r.rows).toEqual({ aa: { tvl: 45e8 }, solo: { tvl: 2e8 }, gone: { tvl: null } });
    expect(r.ok).toEqual(["tvl"]);
    expect(r.failed).toEqual([]);
    expect(r.top!.map((t) => t.name)).toEqual(["New One"]);
    expect(r.time.toISOString()).toBe("2026-12-24T03:04:05.000Z");
    expect(r.missing).toEqual(["Gone 协议"]);
  });
  it("does not nag about entries whose snapshot has no TVL either, or whose scope is empty", async () => {
    const snap = { gone: row({ tvl: null }), aa: row({ tvl: 1 }) } as Rows;
    expect((await liveRefresh(fake() as unknown as typeof fetch, list, { ...opt, full: false, snap })).missing).toEqual([]);
    expect((await liveRefresh(fake() as unknown as typeof fetch, list, { ...opt, full: false, snap: { gone: row({ tvl: 3 }) } as Rows })).missing).toEqual(["Gone 协议"]);
    expect((await liveRefresh(fake() as unknown as typeof fetch, [E("aa", { llama: { parent: "parent#aa", tvl: [] } }), E("solo")], { ...opt, full: false })).missing).toEqual([]);
  });
  it("full mode downloads everything and fills every field but holders", async () => {
    const f = fake();
    const r = await liveRefresh(f as unknown as typeof fetch, list, { ...opt, full: true });
    expect(new Set(f.mock.calls.map((c) => key(c[0])))).toEqual(new Set(["tvl", "fees", "revenue", "dexs", "aggregators", "oi", "stables"]));
    expect(r.rows.solo).toEqual({ tvl: 2e8, fees: 3e6, revenue: 1e6, vol: 8e8, oi: 2, supply: null });
    expect(r.failed).toEqual([]);
  });
  it("partial failure keeps what worked and names what did not", async () => {
    const r = await liveRefresh(fake({ fees: async () => res({}, { status: 500 }), oi: async () => { throw new TypeError("x"); } }) as unknown as typeof fetch, list, { ...opt, full: true });
    expect(r.ok).toEqual(["tvl", "revenue", "dexs", "aggregators", "stables"]);
    expect(r.failed).toEqual([{ key: "fees", kind: "http", status: 500 }, { key: "oi", kind: "network" }]);
    expect(r.rows.solo).toEqual({ tvl: 2e8, revenue: 1e6, vol: 8e8, supply: null }); // 失败的字段不出现，界面沿用快照
  });
  it("volume needs both volume endpoints per entry: a failed one leaves its entries on the snapshot", async () => {
    const l2: Entry[] = [E("solo"), E("aggy", { llama: { slugs: ["solo"], volFrom: "aggregators" } })];
    const r = await liveRefresh(fake({ dexs: async () => res({}, { status: 500 }) }) as unknown as typeof fetch, l2, { ...opt, full: true });
    expect("vol" in r.rows.solo).toBe(false);
    expect(r.rows.aggy.vol).toBe(1);
  });
  it("a wrong shape is a failure, not a page of “no data”", async () => {
    for (const body of [{}, null, "hi", [], [{ a: 1 }], P.map((p) => ({ ...p, tvl: "5" })), P.map((p) => ({ name: p.name, tvl: p.tvl }))]) {
      const r = await liveRefresh(fake({ tvl: async () => res(body) }) as unknown as typeof fetch, list, { ...opt, full: false });
      expect(r.failed, JSON.stringify(body)?.slice(0, 40)).toEqual([{ key: "tvl", kind: "shape" }]);
      expect(r.top).toBeNull();
      expect(r.rows).toEqual({ aa: {}, solo: {}, gone: {} });
    }
    const r = await liveRefresh(fake({ fees: async () => res({ protocols: [{ slug: "solo" }] }), stables: async () => res({ peggedAssets: "x" }) }) as unknown as typeof fetch, list, { ...opt, full: true });
    expect(r.failed.map((x) => x.key + x.kind)).toEqual(["feesshape", "stablesshape"]);
  });
  it("rows without a slug are not recognised, even if the parent matches", async () => {
    const r = await liveRefresh(fake({ fees: async () => res({ protocols: [{ parentProtocol: "parent#aa", total30d: 5 }] }) }) as unknown as typeof fetch, list, { ...opt, full: true });
    expect(r.failed).toEqual([{ key: "fees", kind: "shape" }]);
  });
  it("a shorter list than expected is refused", async () => {
    const r = await liveRefresh(fake() as unknown as typeof fetch, list, { ...opt, minItems: 1000, full: false });
    expect(r.failed).toEqual([{ key: "tvl", kind: "shape" }]);
  });
  it("offline", async () => {
    const f = fake();
    const r = await liveRefresh(f as unknown as typeof fetch, list, { ...opt, online: false, full: true });
    expect(f).not.toHaveBeenCalled();
    expect(r.ok).toEqual([]);
    expect(r.failed).toHaveLength(7);
  });
});

describe("where live requests may go", () => {
  it("only DeFiLlama's two public hosts, over https, without keys", () => {
    for (const k of FULL) {
      const u = new URL(ENDPOINTS[k].url);
      expect(u.protocol).toBe("https:");
      expect(["api.llama.fi", "stablecoins.llama.fi"], k).toContain(u.hostname);
      expect([...u.searchParams.keys()].filter((q) => !["excludeTotalDataChart", "excludeTotalDataChartBreakdown", "dataType"].includes(q)), k).toEqual([]);
    }
    expect([...FULL].sort()).toEqual(Object.keys(ENDPOINTS).sort());
  });
  it("revenue asks for dailyRevenue, fees for the default (daily fees), both from the same path", () => {
    const f = new URL(ENDPOINTS.fees.url), r = new URL(ENDPOINTS.revenue.url);
    expect(r.searchParams.get("dataType")).toBe("dailyRevenue");
    expect(f.searchParams.get("dataType")).toBeNull();
    expect(f.pathname).toBe("/overview/fees");
    expect(r.pathname).toBe("/overview/fees");
  });
});

describe("settle: what the page shows after a refresh ends", () => {
  const old = { ok: ["tvl"] } as unknown as Live, half = { ok: ["fees"] } as unknown as Live;
  it("a cancelled refresh keeps the previous numbers and drops the half-finished ones", () => {
    expect(settle(old, half, true)).toEqual({ live: old, cancelled: true });
    expect(settle(old, half, true).live).toBe(old);
    expect(settle(null, half, true)).toEqual({ live: null, cancelled: true });
  });
  it("a finished refresh replaces the previous one", () => {
    expect(settle(old, half, false).live).toBe(half);
    expect(settle(old, half, false).cancelled).toBe(false);
  });
});

describe("mergeField and changes", () => {
  it("live beats snapshot; missing live falls back and says so", () => {
    expect(mergeField(100, 150)).toEqual({ value: 150, live: true, change: 0.5 });
    expect(mergeField(100, null)).toEqual({ value: 100, live: false, change: null });
    expect(mergeField(100, undefined)).toEqual({ value: 100, live: false, change: null });
    expect(mergeField(null, 5)).toEqual({ value: 5, live: true, change: null });
    expect(mergeField(0, 5)).toEqual({ value: 5, live: true, change: null }); // 不除以 0
    expect(mergeField(100, 0)).toEqual({ value: 0, live: true, change: -1 });
    expect(mergeField(null, null)).toEqual({ value: null, live: false, change: null });
  });
  it.each([[null, ""], [0, "几乎没变"], [0.0004, "几乎没变"], [-0.0004, "几乎没变"], [0.0005, "↑ 0.1%"], [0.1234, "↑ 12.3%"], [-0.056, "↓ 5.6%"], [-1, "↓ 100.0%"], [25, "变成 26 倍"], [9, "变成 10 倍"], [8.99, "↑ 899.0%"]])("%s → %s", (c, s) => expect(changeText(c as number | null)).toBe(s));
});

describe("statusLines: full sentences", () => {
  const base = { time: new Date("2026-12-24T03:04:05Z"), rows: {}, top: [], missing: [] as string[] };
  const snap = "2026-12-22";
  const T = "2026-12-24 03:04 UTC";
  it("fmtTime", () => expect(fmtTime(base.time)).toBe(T));
  it("all good (quick / full)", () => {
    expect(statusLines({ ...base, ok: ["tvl"], failed: [] }, snap)).toEqual({ tone: "ok", head: `刷新成功：实时（${T}）对比快照（${snap}）。`, lines: ["这次只更新了 TVL；其他数字仍是快照。"] });
    expect(statusLines({ ...base, ok: ["tvl", "fees", "revenue", "dexs", "aggregators", "oi", "stables"], failed: [] }, snap).lines).toEqual([]);
  });
  it("partial", () => {
    const s = statusLines({ ...base, ok: ["tvl", "revenue"], failed: [{ key: "fees", kind: "http", status: 500 }] }, snap);
    expect(s.tone).toBe("part");
    expect(s.head).toBe(`部分刷新成功：实时（${T}）对比快照（${snap}）。`);
    expect(s.lines).toEqual(["30 天费用没有更新：DeFiLlama 的服务器出错了（代码 500）。这一项仍显示快照。"]);
  });
  it("a failed TVL is named with a space after the Latin letters", () => {
    expect(statusLines({ ...base, ok: ["fees"], failed: [{ key: "tvl", kind: "timeout" }] }, snap).lines).toEqual(["TVL 没有更新：等了太久没有下载完，已停止。这一项仍显示快照。"]);
  });
  it("all failed: one shared reason is said once; different reasons are listed", () => {
    expect(statusLines({ ...base, top: null, ok: [], failed: [{ key: "tvl", kind: "offline" }, { key: "fees", kind: "offline" }] }, snap)).toEqual({ tone: "bad", head: "没有刷新成功：你的设备现在没有联网。", lines: [`下面显示的仍是 ${snap} 的快照，可以照常使用。`] });
    expect(statusLines({ ...base, top: null, ok: [], failed: [{ key: "tvl", kind: "timeout" }, { key: "oi", kind: "network" }] }, snap)).toEqual({
      tone: "bad", head: "没有刷新成功。",
      lines: ["TVL：等了太久没有下载完，已停止。", "持仓量：连不上 DeFiLlama（可能是网络不通，或被浏览器插件、公司网络拦住了）。", `下面显示的仍是 ${snap} 的快照，可以照常使用。`],
    });
  });
  it("mentions protocols the API no longer returns", () => {
    expect(statusLines({ ...base, ok: ["tvl"], failed: [], missing: ["Aave", "Curve"] }, snap).lines[1]).toBe("接口这次没有给出 2 个协议的 TVL（Aave、Curve），它们仍显示快照。");
  });
});

describe("chain mix for the bar", () => {
  const mix = { sum: 100e8, defi: 40e8, stables: 7e8, cats: [["Lending", 50], ["Dexs", 20], ["Bridge", 10], ["Yield", 8], ["RWA", 6], ["CDP", 4], ["Farm", 2]].map(([cat, v]) => ({ cat: cat as string, tvl: (v as number) * 1e8 })), tops: [] };
  it("keeps the biggest n and folds the rest into “其他”, adding up to 100%", () => {
    const r = mixRows(mix, 5);
    expect(r.map((x) => x.cat)).toEqual(["Lending", "Dexs", "Bridge", "Yield", "RWA", "其他"]);
    expect(r[5].tvl).toBe(6e8);
    expect(r.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 12);
    expect(r[0].share).toBeCloseTo(0.5, 12);
    expect(mixRows(mix, 7)).toHaveLength(7); // 正好放得下就没有“其他”
    expect(mixRows({ ...mix, sum: 0, cats: [] }, 5)).toEqual([]);
  });
  it("mixText explains the gap between the raw sum and the de-duplicated total", () => {
    expect(mixText("以太坊", mix)).toBe("以太坊上各协议的 TVL 直接相加是 100.0 亿美元，DeFiLlama 去掉重复计算、流动性质押和桥之后只算 40.0 亿，前者是后者的 2.5 倍。");
    expect(mixText("甲链", { ...mix, defi: 98e8 })).toBe("甲链上各协议的 TVL 直接相加是 100.0 亿美元，DeFiLlama 去掉重复计算、流动性质押和桥之后算 98.0 亿，两个数差不多。");
    expect(mixText("乙链", { ...mix, defi: null })).toBe("乙链上各协议的 TVL 直接相加是 100.0 亿美元（其中可能有重复计算）。");
  });
  it("puts a space between a Latin chain name and Chinese", () => {
    expect(mixText("Base", { ...mix, defi: null })).toBe("Base 上各协议的 TVL 直接相加是 100.0 亿美元（其中可能有重复计算）。");
  });
  it("mb", () => { expect(mb(["tvl"])).toBe("2.6"); });
});
