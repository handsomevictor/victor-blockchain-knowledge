import { describe, it, expect } from "vitest";
import { readFileSync, statSync } from "node:fs";
import snap from "../src/data/overview-snapshot.json";

type N = number | null;
type Step = { from: number; to: number; price: number; qty: number; noPrice: number; rest: number };
type Decomp = { cover: N[]; y1: Step; y2: Step; all: Step };
type Row = { name: string; cat: string; at: number[]; rank: N[]; first?: string; days?: number[]; peak?: { m: number; date: string }; decomp?: Decomp };
type Km = { n: number; events: number; medianMonths: N; curve: number[][] };
const DATE = /^20\d\d-\d\d-\d\d$/;
const near = (a: number, b: number, tol: number) => expect(Math.abs(a - b), `${a} 与 ${b}`).toBeLessThanOrEqual(tol);
const dup = (a: string[]) => a.filter((x, i) => a.indexOf(x) !== i);
const tops: [string, Row[], number][] = [["topTvl", snap.topTvl as Row[], 30], ["topFees", snap.topFees as Row[], 15], ["topDex", snap.topDex as Row[], 15], ["topOi", snap.topOi as Row[], 10]];
const chain = (n: string) => snap.chains.find((c) => c.name === n)!;
const top = (n: string) => (snap.topTvl as Row[]).find((r) => r.name === n)!;

describe("overview snapshot: shape", () => {
  it("three dates, small file, fetched on the last date", () => {
    expect(snap.dates).toEqual(["2024-12-24", "2025-12-24", "2026-12-24"]);
    expect(snap.fetchedAt.slice(0, 10) >= snap.dates[2]).toBe(true);
    expect(statSync("src/data/overview-snapshot.json").size).toBeLessThan(400 * 1024);
  });
  it("no NaN, no addresses, no transaction hashes, no long hex", () => {
    const raw = readFileSync("src/data/overview-snapshot.json", "utf8");
    expect(raw).not.toMatch(/NaN|Infinity|undefined|0x[0-9a-fA-F]{10,}/);
  });
  it("monthly series: 72 months without gaps, all of equal length, non-negative", () => {
    const { months, ...rest } = snap.macro.monthly;
    expect(months).toHaveLength(72);
    expect([months[0], months.at(-1)]).toEqual(["2021-01", "2026-12"]);
    expect(dup(months)).toEqual([]);
    for (const [k, v] of Object.entries(rest) as [string, N[]][]) {
      expect(v, k).toHaveLength(72);
      const from = k === "hype" ? months.indexOf("2024-12") : 0; // HYPE 2024-11-29 才发币
      v.forEach((x, i) => { if (i >= from) { expect(x, `${k} ${months[i]}`).not.toBeNull(); expect(x!, `${k} ${months[i]}`).toBeGreaterThanOrEqual(0); } else expect(x).toBeNull(); });
    }
  });
});

describe("overview snapshot: chains", () => {
  it("50+ chains, unique, three points each, peak not below any point", () => {
    expect(snap.chains.length).toBeGreaterThanOrEqual(50);
    expect(dup(snap.chains.map((c) => c.name))).toEqual([]);
    for (const c of snap.chains) {
      for (const a of [c.tvl, c.rank, c.stables, c.dex30!, c.appFees30!]) expect(a, c.name).toHaveLength(3);
      for (const x of [...c.tvl, ...c.stables, ...c.dex30!, ...c.appFees30!]) expect(x, c.name).toBeGreaterThanOrEqual(0);
      expect(c.peak.m + 0.1, c.name).toBeGreaterThanOrEqual(Math.max(...c.tvl));
      expect(c.peak.date).toMatch(DATE);
      c.tvl.forEach((v, k) => { if (v > 0) expect(c.rank[k], c.name).toBeGreaterThan(0); });
    }
  });
  it("includes the ones that faded or died, not only today's winners", () => {
    for (const n of ["Blast", "Fantom", "Sonic", "Terra Classic", "Scroll", "Mode", "Celo", "Starknet", "ZKsync Era", "Linea", "Mantle", "Berachain", "Heco", "Harmony", "Waves"]) expect(chain(n), n).toBeDefined();
  });
  it("top-30 lists are sorted, agree with the detailed rows, and sum to no more than the total", () => {
    snap.chainTop.forEach((list, k) => {
      const v = list.map((x) => x[1] as number);
      expect(list).toHaveLength(30);
      expect([...v].sort((a, b) => b - a)).toEqual(v);
      list.forEach(([n, x], i) => { const c = chain(n as string); if (c) { expect(c.rank[k], String(n)).toBe(i + 1); expect(c.tvl[k]).toBe(x); } });
      const s = v.reduce((a, b) => a + b, 0), t = snap.macro.tvl.at[k];
      expect(s).toBeLessThanOrEqual(t * 1.001);
      expect(s).toBeGreaterThan(t * 0.95);
    });
  });
  it("native units × price gives back the TVL", () => {
    for (const c of snap.chains) if (c.native) c.native.units.forEach((u, k) => { if (u !== null) near(u * c.native!.price[k]!, c.tvl[k] * 1e6, c.tvl[k] * 1e6 * 0.005 + 1e5); });
  });
});

describe("overview snapshot: rankings", () => {
  it.each(tops)("%s: contains every rank 1..n for each date, order matches values", (_, rows, n) => {
    expect(dup(rows.map((r) => r.name))).toEqual([]);
    for (let k = 0; k < 3; k++) {
      const by = new Map(rows.filter((r) => r.rank[k] !== null).map((r) => [r.rank[k]!, r]));
      for (let i = 1; i <= n; i++) expect(by.get(i), `${k} 第 ${i} 名`).toBeDefined();
      const v = [...by].sort((a, b) => a[0] - b[0]).map(([, r]) => r.at[k]);
      expect([...v].sort((a, b) => b - a)).toEqual(v);
    }
    for (const r of rows) { expect(Math.min(...(r.rank.filter((x) => x !== null) as number[])), r.name).toBeLessThanOrEqual(n); for (const x of r.at) expect(x).toBeGreaterThanOrEqual(0); }
  });
  it("keeps protocols that were on the 2024 list and have since collapsed", () => {
    for (const n of ["Babylon", "Symbiotic", "Zircuit Staking", "Pendle"]) { const r = top(n); expect(r.rank[0]!, n).toBeLessThanOrEqual(30); expect(r.rank[2]!, n).toBeGreaterThan(30); expect(r.at[2] / r.at[0], n).toBeLessThan(0.1); }
  });
  it("no exchanges, chains, bridges or curators; perp venues are counted once through their own bridge", () => {
    for (const r of snap.topTvl) expect(["CEX", "Chain", "Bridge", "Canonical Bridge", "Risk Curators", "Onchain Capital Allocator"]).not.toContain(r.cat);
    expect(top("Hyperliquid").cat).toBe("Derivatives");
    expect(snap.topTvl.some((r) => /LayerZero/.test(r.name))).toBe(false);
  });
  it("flow rows say how many days of data each window has; Hyperliquid's 2024 fees are visibly incomplete", () => {
    for (const r of [...snap.topFees, ...snap.topDex]) { expect(r.first).toMatch(DATE); r.days.forEach((d) => { expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThanOrEqual(30); }); }
    const h = snap.topFees.find((r) => r.name === "Hyperliquid")!;
    expect(h.first).toBe("2024-12-23");
    expect(h.days[0]).toBe(1);
  });
});

describe("overview snapshot: price / quantity split", () => {
  const all: [string, Decomp][] = [["total", snap.decomp.total as Decomp], ...Object.entries(snap.decomp.chains as unknown as Record<string, Decomp>), ...(snap.topTvl as Row[]).filter((r) => r.decomp).map((r): [string, Decomp] => [r.name, r.decomp!])];
  it.each(all)("%s: price + quantity = change of the covered part; with the rest it equals the TVL change", (name, d) => {
    const tvl = name === "total" ? snap.macro.tvl.at : (chain(name)?.tvl ?? top(name).at);
    for (const [s, a, b] of [[d.y1, 0, 1], [d.y2, 1, 2], [d.all, 0, 2]] as const) {
      near(s.price + s.qty, s.to - s.from, 0.3);
      near(s.price + s.qty + s.rest, tvl[b] - tvl[a], 0.3);
      expect(Math.abs(s.price), name).toBeLessThan(Math.max(...tvl) * 2); // 曾被错误的代币价格炸到万亿
    }
    for (const c of d.cover) if (c !== null) { expect(c).toBeGreaterThanOrEqual(0.6); expect(c).toBeLessThanOrEqual(1.05); }
  });
  it("total coverage is above 80%, and price explains most of the two-year fall", () => {
    const t = snap.decomp.total;
    for (const c of t.cover) expect(c).toBeGreaterThan(0.8);
    expect(t.all.price / (snap.macro.tvl.at[2] - snap.macro.tvl.at[0])).toBeGreaterThan(0.6);
  });
});

describe("overview snapshot: sectors and survival", () => {
  it("sectors: RWA is null on purpose, everything else has numbers", () => {
    for (const s of snap.sectors) for (const v of s.tvl) if (s.name === "RWA") expect(v).toBeNull(); else expect(v, s.name).toBeGreaterThanOrEqual(0);
  });
  it("DEX sector volume equals the macro number; issuer fees equal the macro number", () => {
    expect(snap.sectors.find((s) => s.name === "DEX")!.vol30).toEqual(snap.macro.dex30);
    expect(snap.sectors.find((s) => s.name === "稳定币发行方")!.fees30).toEqual(snap.macro.issuerFees30);
  });
  it("cohorts are nested and add up", () => {
    const g = Object.values(snap.survival.byListed);
    for (const k of ["n", "deadUrl", "withTvl", "down90", "down99", "zero"] as const) expect(g.reduce((s, x) => s + x[k], 0), k).toBe(snap.survival.total[k]);
    for (const x of [...g, ...Object.values(snap.survival.byFirstTvl)]) { expect(x.down99).toBeLessThanOrEqual(x.down90); expect(x.down90).toBeLessThanOrEqual(x.withTvl); expect(x.withTvl).toBeLessThanOrEqual(x.n); expect(x.deadUrl).toBeLessThanOrEqual(x.n); }
  });
  it("survival curves start at 1, never rise, and the risk set shrinks", () => {
    const { byEntry, byCat, ...rest } = snap.survival.km;
    for (const k of [...Object.values(rest), ...Object.values(byEntry), ...Object.values(byCat)] as Km[]) {
      expect(k.curve[0][1]).toBe(1);
      expect(k.events).toBeLessThanOrEqual(k.n);
      k.curve.forEach((c, i) => { if (i) { expect(c[1]).toBeLessThanOrEqual(k.curve[i - 1][1]); expect(c[2]).toBeLessThanOrEqual(k.curve[i - 1][2]); } });
    }
  });
  it("fate of past leaders: counts are nested", () => {
    for (const f of snap.fate) { expect(f.down99).toBeLessThanOrEqual(f.down90); expect(f.down90).toBeLessThanOrEqual(f.down50); expect(f.down50 + f.up).toBeLessThanOrEqual(f.top); }
  });
});

describe("overview snapshot: medians of an even count are the average of the middle two", () => {
  it("top 30: recomputed from the ranking rows", () => {
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
      const r = snap.topTvl.filter((x) => x.rank[a] !== null && x.rank[a]! <= 30).map((x) => x.at[b] / x.at[a]).sort((x, y) => x - y);
      expect(r).toHaveLength(30);
      near(snap.fate.find((f) => f.top === 30 && f.from === snap.dates[a] && f.to === snap.dates[b])!.median, (r[14] + r[15]) / 2, 0.0006);
    }
  });
  it("two years, top 30 / 100 / 500", () => {
    // 由缓存的原始数据取出中间两个，手算平均：(0.37972+0.40925)/2、(0.18106+0.20625)/2、(0.07068+0.07113)/2
    expect(snap.fate.filter((f) => f.from === "2024-12-24" && f.to === "2026-12-24").map((f) => f.median)).toEqual([0.394, 0.194, 0.0709]);
  });
});

describe("overview snapshot: key figures (checked against other sources, see the chapter's data notes)", () => {
  it("prices, totals, stablecoins", () => {
    expect(snap.macro.price.btc).toEqual([94725, 87418, 47005]);
    near(snap.macro.tvl.at[0], 116850, 50);
    near(snap.macro.tvl.at[2], 60820, 50);
    expect(snap.macro.tvl.peak.date).toBe("2021-11-09");
    near(snap.macro.stables.at[2], 278200, 100);
    near(snap.stableTop[0].at[0], 139391, 700); // CoinMarketCap 存档页同日 139,644
  });
  it("Lido holds about the same ETH as two years ago; Babylon and Blast are really gone", () => {
    near(top("Lido").decomp!.all.qty, 0, 400);
    expect(top("Babylon").at[2]).toBeLessThan(100);
    expect(chain("Blast").tvl[2]).toBe(0);
  });
  it("Bitcoin fees match blockchain.com (42.4 and 7.6 million)", () => {
    near(chain("Bitcoin").gas30![0], 42.4, 1);
    near(chain("Bitcoin").gas30![1], 7.6, 0.5);
  });
  it("manual figures all carry a source link", () => {
    const m = snap.manual;
    for (const p of [...m.marketCap.points, ...m.etf.btc, ...m.etf.eth, ...m.vc.years, m.nft, m.deadTokens]) expect(p.url).toMatch(/^https:\/\//);
    near(Object.values(m.deadTokens.years).reduce((a, b) => a + b, 0), m.deadTokens.failed, 0.1e6);
  });
});
