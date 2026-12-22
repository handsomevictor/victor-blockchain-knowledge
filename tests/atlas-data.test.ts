import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { ATLAS, CATS, USES, METRIC_LABEL } from "../src/data/atlas";
import { LLAMA, CHAINS, catZh, chainZh } from "../src/data/atlas-refs";
import { SOURCES } from "../src/data/atlas-sources";
import { topBy, usd, withUse, inCat } from "../src/widgets/atlas/facts";
import snap from "../src/data/atlas-snapshot.json";

const rows = snap.rows as Record<string, Record<string, unknown>>;
const FIELDS = ["tvl", "fees", "revenue", "holders", "vol", "oi", "supply"];
const dup = (a: string[]) => a.filter((x, i) => a.indexOf(x) !== i);

describe("handwritten atlas", () => {
  it("61 protocols in 13 categories, ids and names unique, nothing lost by the category ordering", () => {
    expect(ATLAS).toHaveLength(61); // 改数量时，27 章正文里的“61 个”也要一起改
    expect(CATS).toHaveLength(13);
    expect(dup(ATLAS.map((p) => p.id))).toEqual([]);
    expect(dup(ATLAS.map((p) => p.name))).toEqual([]);
    expect(ATLAS.map((p) => p.id).sort()).toEqual(Object.keys(LLAMA).sort());
  });
  it("includes everything the reader asked for by name", () => {
    for (const id of ["kamino", "jupiter", "uniswap", "ekubo", "polymarket", "pump", "hyperliquid"]) expect(ATLAS.some((p) => p.id === id), id).toBe(true);
  });
  it("the prose says how many protocols there are, and says it right", () => {
    const dir = "src/content/docs/protocols/27-protocol-atlas/";
    const all = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("");
    const said = [...all.matchAll(/(\d+) 个(?:头部)?协议/g)].map((m) => Number(m[1])).filter((n) => n > 20);
    expect(said.length).toBeGreaterThan(5);
    expect([...new Set(said)]).toEqual([ATLAS.length]);
  });
  it("every category has 2+ entries; every focus chain is represented", () => {
    for (const c of CATS) expect(ATLAS.filter((p) => p.cat === c.id).length, c.id).toBeGreaterThanOrEqual(2);
    for (const c of ["ethereum", "solana", "hyperliquid", "base", "arbitrum", "bnb", "starknet", "tron", "polygon"]) expect(ATLAS.some((p) => p.chains.includes(c)), c).toBe(true);
  });
  it.each(ATLAS.map((p) => [p.id, p] as const))("%s: all fields are filled in and legal", (_, p) => {
    expect(CATS.some((c) => c.id === p.cat)).toBe(true);
    expect(p.metric in METRIC_LABEL).toBe(true);
    expect(p.chains.length).toBeGreaterThan(0);
    for (const c of p.chains) expect(CHAINS[c], c).toBeDefined();
    expect(dup(p.chains)).toEqual([]);
    expect(p.what.length).toBeGreaterThan(15);
    expect(p.what.length).toBeLessThanOrEqual(75);
    expect(p.what.endsWith("。")).toBe(true);
    expect(p.tokenNote.endsWith("。") || p.tokenNote.endsWith("）。")).toBe(true);
    expect(p.uses.length).toBeGreaterThan(0);
    for (const u of p.uses) expect(USES[u], u).toBeDefined();
    expect(dup(p.uses)).toEqual([]);
    // “没有代币”和代币代号互斥
    expect(p.uses.includes("none")).toBe(p.token === null);
    if (p.uses.includes("none") || p.uses.includes("idle")) expect(p.uses).toHaveLength(1);
    expect(p.site).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/); // 只有域名：没有路径、邀请码、参数
    expect(p.see.length).toBeGreaterThan(0);
  });
  it("chapter links point to pages that exist, and the label number matches the file", () => {
    for (const p of ATLAS) for (const s of p.see) {
      const base = `src/content/docs/${s.path.replace(/\/$/, "")}`;
      expect(existsSync(`${base}.mdx`) || existsSync(`${base}/index.mdx`), s.path).toBe(true);
      const m = s.label.match(/^(\d+)\.(\d+) /);
      if (m) { expect(s.path).toContain(`/${m[1]}-`); expect(s.path).toContain(`/0${m[2]}-`); }
      else expect(s.path).toContain(`/${s.label.match(/第 (\d+) 章/)![1]}-`);
    }
  });
  it("no advice, no hype", () => {
    const all = ATLAS.map((p) => p.what + p.tokenNote + (p.note ?? "")).join("");
    for (const w of ["推荐", "值得买", "潜力", "建议买", "最安全", "稳赚", "\""]) expect(all, w).not.toContain(w);
  });
});

// 钓鱼站风险：域名逐个写死。换域名时必须重新用两个来源核对，再改这里。
const SITES: Record<string, string> = {
  aave: "aave.com", morpho: "morpho.org", spark: "spark.finance", justlend: "justlend.org", kamino: "kamino.com", venus: "venus.io", compound: "compound.xyz",
  uniswap: "uniswap.org", aero: "aero.xyz", pancakeswap: "pancake.xyz", curve: "curve.finance", orca: "orca.so", raydium: "raydium.io", meteora: "meteora.ag", ekubo: "ekubo.org",
  jupiter: "jup.ag", cowswap: "cow.fi", zerox: "0x.org", oneinch: "1inch.com",
  hyperliquid: "hyperliquid.xyz", tradexyz: "trade.xyz", aster: "asterdex.com", variational: "variational.io", lighter: "lighter.xyz", gmx: "gmx.io", dydx: "dydx.xyz",
  lido: "lido.fi", wbeth: "www.binance.com", etherfi: "www.ether.fi", rocketpool: "rocketpool.net", sanctum: "www.sanctum.so", jito: "www.jito.network", kinetiq: "kinetiq.xyz",
  eigencloud: "www.eigencloud.xyz", kelp: "kerneldao.com", symbiotic: "symbiotic.fi", babylon: "babylonlabs.io",
  tether: "tether.to", circle: "circle.com", sky: "sky.money", ethena: "ethena.fi", liquity: "liquity.org",
  pendle: "pendle.finance", convex: "convexfinance.com", yearn: "yearn.fi", steakhouse: "steakhouse.financial",
  polymarket: "polymarket.com", kalshi: "kalshi.com", predictfun: "predict.fun",
  pump: "pump.fun", flap: "flap.sh", pons: "ponsfamily.com",
  layerzero: "layerzero.network", wormhole: "wormhole.com", across: "across.to", lifi: "li.fi",
  securitize: "securitize.io", ondo: "ondo.finance", maple: "maple.finance",
  chainlink: "chain.link", pyth: "pyth.network",
};
describe("facts that must not drift", () => {
  it("official domains are exactly the verified ones", () => expect(Object.fromEntries(ATLAS.map((p) => [p.id, p.site]))).toEqual(SITES));
  it("chapter links of the protocols the reader asked for by name", () => {
    const see = (id: string) => ATLAS.find((p) => p.id === id)!.see.map((s) => s.label.split(" ")[0] + (s.label.startsWith("第") ? s.label.split(" ")[1] : ""));
    expect(Object.fromEntries(["kamino", "jupiter", "uniswap", "ekubo", "polymarket", "pump", "hyperliquid"].map((id) => [id, see(id)]))).toEqual({
      kamino: ["22.6", "22.8"], jupiter: ["20.7", "21.6", "22.8"], uniswap: ["20.4", "20.6", "18.6"], ekubo: ["20.6", "20.9"],
      polymarket: ["25.3", "25.5", "25.7"], pump: ["26.2", "26.7"], hyperliquid: ["第15", "15.8", "21.8"],
    });
  });
  it("snapshot slug is the DeFiLlama parent, or the first slug", () => {
    for (const [id, r] of Object.entries(LLAMA)) expect(rows[id].slug, id).toBe(r.parent ? r.parent.replace("parent#", "") : r.slugs![0]);
  });
  it("USDT, USDC, Sky and Ethena use the right stablecoin ids; Hyperliquid's TVL is the bridge only", () => {
    expect(LLAMA.tether.stables).toEqual(["1"]);
    expect(LLAMA.circle.stables).toEqual(["2"]);
    expect(LLAMA.sky.stables).toEqual(["209", "5"]);
    expect(LLAMA.ethena.stables).toEqual(["146"]);
    expect(LLAMA.hyperliquid.tvl).toEqual(["hyperliquid-bridge"]);
    expect((rows.tether.supply as number) / (rows.circle.supply as number)).toBeGreaterThan(1.5); // 弄反或弄错编号会在这里失败
    expect((rows.hyperliquid.tvl as number) / 1e8).toBeGreaterThan(20);
    expect((rows.hyperliquid.tvl as number)).toBeLessThan((snap.mixes.hyperliquid.tops[0].tvl)); // 小于“全家相加”
  });
});

describe("token uses: only what is already running", () => {
  it("withUse finds a token under every use it has, not just the first", () => {
    for (const u of Object.keys(USES) as (keyof typeof USES)[]) expect(withUse(u).map((p) => p.id), u).toEqual(ATLAS.filter((p) => p.uses.some((x) => x === u)).map((p) => p.id));
    expect(withUse("perk").map((p) => p.id)).toContain("hyperliquid"); // 折扣是 HYPE 的最后一项用途
    expect(ATLAS.reduce((s, p) => s + p.uses.length, 0)).toBe((Object.keys(USES) as (keyof typeof USES)[]).reduce((s, u) => s + withUse(u).length, 0));
  });
  it("burn / buy-back / fee-sharing lists", () => {
    expect(withUse("burn").map((p) => p.id)).toEqual(["uniswap", "pancakeswap", "hyperliquid", "lighter", "kinetiq", "sky", "pump", "pons", "layerzero"]);
    expect(withUse("buy").map((p) => p.id)).toEqual(["spark", "raydium", "ekubo", "jupiter", "cowswap", "gmx", "jito", "maple", "chainlink", "pyth"]);
    expect(withUse("share").map((p) => p.id)).toEqual(["aero", "curve", "orca", "meteora", "aster", "lighter", "dydx", "rocketpool", "jito", "sky", "liquity", "pendle", "convex", "yearn"]);
  });
  it("approved-but-not-started or paused programmes are not listed as running", () => {
    for (const id of ["lido", "ethena", "aave", "etherfi", "justlend", "compound"]) {
      const p = ATLAS.find((x) => x.id === id)!;
      for (const u of ["burn", "buy", "share"] as const) expect(p.uses, `${id} ${u}`).not.toContain(u);
    }
  });
  it("if DeFiLlama records 0 to holders over 30 days, we may not claim money flows — except where it simply is not tracked", () => {
    const untracked = ["cowswap"]; // CoW 官方论坛记录每周回购，DeFiLlama 未计入
    for (const p of ATLAS) if (p.uses.some((u) => u === "burn" || u === "buy" || u === "share") && !untracked.includes(p.id)) expect(rows[p.id].holders, p.id).not.toBe(0);
  });
  it("Polymarket: we say “not found”, because the help page only says nothing was announced", () => {
    const t = ATLAS.find((p) => p.id === "polymarket")!.tokenNote;
    expect(t.startsWith("没有查到已发行的代币；官方帮助页（2026-06-24 更新）写明没有宣布过空投或发币计划。")).toBe(true);
  });
});

describe("names from the API", () => {
  it("known ones are translated, unknown ones shown as they are", () => {
    expect(chainZh("Binance")).toBe("BNB Chain");
    expect(chainZh("Ethereum")).toBe("以太坊");
    expect(chainZh("Ink")).toBe("Ink");
    expect(catZh("Lending")).toBe("借贷");
    expect(catZh("Brand New Thing")).toBe("Brand New Thing");
  });
});

describe("snapshot", () => {
  it("has a date and a row for every protocol, and nothing else", () => {
    expect(snap.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(snap.fetchedAt.startsWith(snap.date)).toBe(true);
    expect(Object.keys(rows).sort()).toEqual(ATLAS.map((p) => p.id).sort());
    expect(dup(Object.values(rows).map((r) => String(r.slug)))).toEqual([]);
  });
  it("every number is null or finite and ≥ 0; no missing fields; no all-null rows", () => {
    for (const [id, r] of Object.entries(rows)) {
      for (const f of FIELDS) {
        expect(f in r, `${id}.${f}`).toBe(true);
        const v = r[f];
        if (v !== null) expect(typeof v === "number" && Number.isFinite(v) && v >= 0, `${id}.${f}=${v}`).toBe(true);
      }
      expect(FIELDS.some((f) => r[f] !== null), id).toBe(true);
    }
  });
  it("each protocol has data for its own headline metric", () => {
    for (const p of ATLAS) expect(rows[p.id][p.metric], `${p.id}.${p.metric}`).not.toBeNull();
  });
  it("revenue never exceeds fees, holders revenue only where revenue data makes sense", () => {
    for (const [id, r] of Object.entries(rows)) if (r.fees !== null && r.revenue !== null) expect(r.revenue as number, id).toBeLessThanOrEqual((r.fees as number) * 1.001 + 1);
  });
  it("the first handwritten chain is the protocol's biggest chain by TVL", () => {
    const id2key = Object.fromEntries(Object.entries(CHAINS).map(([k, c]) => [k, c.tvlKey]));
    for (const p of ATLAS) {
      const top = (rows[p.id].chains as { chain: string }[])[0]?.chain;
      if (!top || p.id === "dydx") continue; // dYdX 的链是它自己，归为“自己的链”
      expect(id2key[p.chains[0]], `${p.id}: ${top}`).toBe(top);
    }
  });
  it("chain mixes: categories add up to the total, tops are sorted and inside the total", () => {
    for (const [k, c] of Object.entries(CHAINS)) if (c.inMix) {
      const m = (snap.mixes as Record<string, any>)[k];
      const s = m.cats.reduce((a: number, x: { tvl: number }) => a + x.tvl, 0);
      expect(Math.abs(s - m.sum) / m.sum, k).toBeLessThan(1e-3);
      expect(m.tops).toHaveLength(8);
      for (let i = 1; i < 8; i++) expect(m.tops[i].tvl).toBeLessThanOrEqual(m.tops[i - 1].tvl);
      for (const t of m.tops) if (t.id) expect(ATLAS.find((p) => p.id === t.id)?.name).toBe(t.name);
      expect(m.defi).toBeGreaterThan(0);
      expect(m.cats.some((x: { cat: string }) => x.cat === "CEX")).toBe(false);
    }
  });
  it("carries no addresses, logos, token ids or anything that looks like a secret", () => {
    const raw = readFileSync("src/data/atlas-snapshot.json", "utf8");
    expect(raw).not.toMatch(/0x[0-9a-fA-F]{16,}/);
    expect(raw).not.toMatch(/"[1-9A-HJ-NP-Za-km-z]{32,}"/);
    expect(raw).not.toMatch(/gecko|cmcId|logo|address|twitter|referral|audit/i);
  });
});

describe("sources", () => {
  it("every protocol has at least one https source; no referral codes, no hashes in links", () => {
    expect(Object.keys(SOURCES).sort()).toEqual(ATLAS.map((p) => p.id).sort());
    for (const [id, l] of Object.entries(SOURCES)) {
      expect(l.length, id).toBeGreaterThan(0);
      for (const [label, url] of l) {
        expect(label.length).toBeGreaterThan(1);
        expect(url).toMatch(/^https:\/\//);
        expect(url).not.toMatch(/[?&](ref|code|invite|utm_)/i);
        expect(url).not.toMatch(/0x[0-9a-f]{16,}/i);
      }
    }
  });
});

// 正文里写死的结论。刷新快照后若这里失败，说明 27.x 节的文字也要跟着改。
describe("claims made in the prose still match the snapshot", () => {
  const mix = (snap.mixes as Record<string, { defi: number; sum: number; tops: { id?: string; tvl: number }[]; cats: { cat: string; tvl: number }[] }>);
  it("27.1: no protocol is in the top three on all four rulers; Morpho earns 0; Tether keeps everything", () => {
    const tops = (["tvl", "vol", "fees", "holders"] as const).map((k) => topBy(k, 3).map((x) => x.p.id));
    for (const p of ATLAS) expect(tops.every((t) => t.includes(p.id)), p.id).toBe(false);
    expect(usd("morpho", "revenue")).toBe("0");
    expect(rows.tether.revenue).toBe(rows.tether.fees);
  });
  it("27.2 / 27.4: Uniswap leads DEXs, Aero is far lower by TVL, Hyperliquid leads perps, Kalshi leads prediction markets", () => {
    expect(inCat("dex")[0].id).toBe("uniswap");
    expect(inCat("dex")[1].id).toBe("aero");
    expect(rows.aero.tvl as number).toBeLessThan(rows.raydium.tvl as number);
    expect(inCat("perp").slice(0, 2).map((p) => p.id)).toEqual(["hyperliquid", "tradexyz"]);
    expect(inCat("predict")[0].id).toBe("kalshi");
  });
  it("27.3: Ethereum, Solana, Hyperliquid, Polygon, Starknet", () => {
    expect(mix.ethereum.sum / mix.ethereum.defi).toBeGreaterThan(3);
    expect(mix.ethereum.sum / mix.ethereum.defi).toBeLessThan(4);
    expect(mix.ethereum.defi / mix.solana.defi).toBeGreaterThan(7);
    expect(mix.ethereum.defi / mix.solana.defi).toBeLessThan(9);
    expect(rows.pump.fees as number).toBeGreaterThan(rows.uniswap.fees as number);
    expect(mix.hyperliquid.cats[0].cat).toBe("Bridge");
    expect(mix.hyperliquid.cats[0].tvl / mix.hyperliquid.sum).toBeGreaterThan(0.6);
    expect(mix.starknet.tops[1].id).toBe("ekubo");
    const pm = mix.polygon.cats[0].tvl / mix.polygon.defi;
    expect(pm).toBeGreaterThan(0.4);
    expect(pm).toBeLessThan(0.6);
  });
  it("27.5: Hyperliquid pays holders more than numbers 2–10 together; more than ten protocols have no token", () => {
    const [first, ...rest] = topBy("holders", 10);
    expect(first.p.id).toBe("hyperliquid");
    expect(first.v).toBeGreaterThan(rest.reduce((s, x) => s + x.v, 0));
    expect(withUse("none").length).toBeGreaterThan(10);
    expect(topBy("holders", 10).every((x) => x.p.token)).toBe(true);
  });
});
