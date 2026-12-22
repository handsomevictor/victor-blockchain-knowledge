// 抓取第 27 章《项目图鉴》的数据快照，写入 src/data/atlas-snapshot.json。
// 手动运行：node scripts/atlas-snapshot.mjs   （不接入 build，不定时运行）
// 只读 DeFiLlama 的公开接口，不需要密钥。取数规则与网页上的“实时刷新”共用 src/widgets/atlas/extract.ts。
import { writeFileSync } from "node:fs";
import { extractRow, topChains, chainMix, num } from "../src/widgets/atlas/extract.ts";
import { ENDPOINTS, FULL } from "../src/widgets/atlas/logic.ts";
import { LLAMA, CHAINS } from "../src/data/atlas-refs.ts";
import { byId } from "../src/data/atlas.ts";

const OUT = new URL("../src/data/atlas-snapshot.json", import.meta.url);
const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
// 接口只给出父协议的英文短名，这里补几个通行写法。
const NAMES = { "Lista Dao": "Lista DAO", "Suilend Protocol": "Suilend", "Navi Protocol": "NAVI", "Bucket Protocol": "Bucket", Sun: "SUN（SunSwap）", "Near Protocol": "NEAR Intents", "Valantis": "Valantis（stHYPE）", "Hyperlend": "HyperLend", "Binaryx Platform": "Binaryx", Quickswap: "QuickSwap", "Reservoir Protocol": "Reservoir" };
const round = (v) => (v === null ? null : Math.round(v)); // 精确到 1 美元足够
const holdersUrl = ENDPOINTS.revenue.url.replace("dailyRevenue", "dailyHoldersRevenue");

const started = new Date();
const [tvl, fees, revenue, dexs, aggregators, oi, stables] = await Promise.all(FULL.map((k) => get(ENDPOINTS[k].url)));
const [holders, chains, stableChains] = await Promise.all([get(holdersUrl), get("https://api.llama.fi/v2/chains"), get("https://stablecoins.llama.fi/stablecoinchains")]);
const src = { protocols: tvl, fees: fees.protocols, revenue: revenue.protocols, holders: holders.protocols, dexs: dexs.protocols, aggregators: aggregators.protocols, oi: oi.protocols, stables: stables.peggedAssets };

const rows = {};
for (const [id, ref] of Object.entries(LLAMA)) {
  const row = Object.fromEntries(Object.entries(extractRow(ref, src)).map(([k, v]) => [k, round(v)]));
  rows[id] = { slug: ref.parent?.replace("parent#", "") ?? ref.slugs[0], ...row, chains: topChains(ref, tvl, 4).map((c) => ({ chain: c.chain, tvl: Math.round(c.tvl) })) };
  if (Object.values(row).every((v) => v === null)) console.warn("没有任何数字：", id);
}

const idOf = (key) => Object.entries(LLAMA).find(([, r]) => (r.parent ? r.parent === key : r.slugs?.includes(key)))?.[0];
const mixes = {};
for (const [id, c] of Object.entries(CHAINS)) {
  if (!c.inMix) continue;
  const m = chainMix(tvl, c.tvlKey, { top: 8, idOf, nameOf: (key) => byId[idOf(key)]?.name });
  mixes[id] = {
    defi: round(num(chains.find((x) => x.name === c.chainsKey)?.tvl)),
    stables: round(num(stableChains.find((x) => x.name === c.chainsKey)?.totalCirculatingUSD?.peggedUSD)),
    sum: Math.round(m.sum),
    cats: m.cats.map((x) => ({ cat: x.cat, tvl: Math.round(x.tvl) })).filter((x) => x.tvl >= 1e4),
    tops: m.tops.map((x) => ({ ...x, name: NAMES[x.name] ?? x.name, tvl: Math.round(x.tvl) })),
  };
}

const snap = {
  fetchedAt: started.toISOString().slice(0, 16) + "Z",
  date: started.toISOString().slice(0, 10),
  source: "DeFiLlama 公开接口：/protocols、/overview/fees（费用、收入、持有者收入）、/overview/dexs、/overview/aggregators、/overview/open-interest、/v2/chains；stablecoins.llama.fi 的 /stablecoins、/stablecoinchains",
  notes: {
    单位: "美元；null 表示接口没有给出可用数字，不等于 0",
    tvl: "默认 TVL 字段：借贷不含已借出的部分；同一协议的各版本相加，可能含重复计算",
    "fees / revenue / holders": "最近 30 天合计（total30d）：用户付的费用 / 协议留下的收入 / 流向代币持有者的部分",
    vol: "最近 30 天成交合计（total30d）；聚合器取路由成交。永续合约的成交量接口不免费开放，所以没有",
    oi: "持仓量，取最近一天（total24h）",
    supply: "稳定币流通量（美元）",
    "mixes.defi": "/v2/chains 的全链 TVL，DeFiLlama 已去掉重复计算、流动性质押和桥",
    "mixes.sum": "该链上所有协议（不含中心化交易所）的 TVL 直接相加，有重复计算",
  },
  rows, mixes,
};
writeFileSync(OUT, JSON.stringify(snap, null, 1) + "\n");
console.log(`已写入 ${Object.keys(rows).length} 个协议、${Object.keys(mixes).length} 条链，抓取时间 ${snap.fetchedAt}`);
