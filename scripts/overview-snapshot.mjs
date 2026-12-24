// 抓取第 31 章《行业全景》的历史对比数据，写入 src/data/overview-snapshot.json。
// 手动运行：node --max-old-space-size=6000 scripts/overview-snapshot.mjs [缓存目录]   （不接入 build，不定时运行）
// 只读公开接口，不需要密钥。请求之间有停顿，失败会退避重试；下载结果存在缓存目录，中断后重跑会接着来。
// 第一次约 2,700 个请求、25 分钟、1 GB 内存以上；想重新取数就换一个空的缓存目录。
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prettySlug } from "../src/widgets/atlas/extract.ts";
import { LLAMA } from "../src/data/atlas-refs.ts";
import { byId as atlasById } from "../src/data/atlas.ts";
import { median } from "./stats.mjs";

const OUT = new URL("../src/data/overview-snapshot.json", import.meta.url);
const CACHE = process.argv[2] ?? join(tmpdir(), "overview-snapshot");
mkdirSync(CACHE, { recursive: true });
const API = "https://api.llama.fi", STABLE = "https://stablecoins.llama.fi", COINS = "https://coins.llama.fi";
const DATES = ["2024-12-24", "2025-12-24", "2026-12-24"];
const DAY = 86400;
const ts = (d) => Date.parse(`${d}T00:00:00Z`) / 1000;
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const T = DATES.map(ts);
const MONTHS = Array.from({ length: 72 }, (_, i) => `${2021 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sum = (a) => a.reduce((s, x) => s + x, 0);

// ───────────── 人工录入：没有免费接口、只有公开报道的数字（金额单位是美元；每条都打开过来源页面，另有说明的除外）─────────────
const MANUAL = {
  marketCap: {
    note: "加密总市值。三个时间点来自三家，收录的币不同，只适合看大概；同口径的长序列没有免费来源。",
    points: [
      { date: "2024-12-24", usd: 3.31e12, by: "CoinMarketCap 首页（Wayback Machine 存档，抓取于 2024-12-23 22:15 UTC）", url: "https://web.archive.org/web/20241223221511/https://coinmarketcap.com/" },
      { date: "2025-12-24", usd: 2.96e12, by: "CoinCodex 每日行情（2025-12-24 06:00 UTC）", url: "https://coincodex.com/article/79064/daily-market-update-for-december-24-2025" },
      { date: "2026-12-24", usd: 1.83e12, by: "CoinGecko 接口 /global（2026-12-24 16:37 UTC，当天盘中 BTC 已比零点高约 6%）", url: "https://api.coingecko.com/api/v3/global" },
    ],
  },
  etf: {
    note: "美国现货 ETF。SoSoValue 数据，经媒体转引；三个时间点取能找到的最近一天，日期不完全对齐。",
    btc: [
      { date: "2024-12-31", netInflow: 35.24e9, assets: 105.4e9, url: "https://www.theblock.co/post/332788" },
      { date: "2025-12-24", netInflow: 56.901e9, assets: 113.833e9, url: "https://www.odaily.news/en/newsflash/462030" },
      { date: "2026-12-18", netInflow: 49.07e9, assets: 52.51e9, url: "https://www.kucoin.com/news/flash/bitcoin-spot-etfs-see-902m-net-outflow-in-week-blackrock-s-ibit-leads" },
    ],
    eth: [
      { date: "2024-12-31", netInflow: 2.6e9, assets: 12.12e9, url: "https://www.theblock.co/post/332788" },
      { date: "2025-12-24", netInflow: 12.381e9, assets: 17.863e9, url: "https://www.chaincatcher.com/en/article/2232570" },
      { date: "2026-12-11", netInflow: 10.54e9, assets: 7.15e9, url: "https://theblock.co/news/markets/2026-12-12-bitcoin-etfs-snap-six-week-outflow-streak-with-571-million-weekly-inflow-despite-friday-losses-455042" },
    ],
  },
  vc: {
    note: "加密风险投资额，Galaxy Research 历年报告。DeFiLlama 的融资接口不免费。Galaxy 会回头修订旧数字（2021 年先报 338 亿，2022 年报告里写 310 亿）。",
    years: [
      { year: 2021, usd: 31e9, deals: null, note: "2022 年报告的说法；2021 年报告写 338 亿", url: "https://galaxy.com/insights/research/2022-crypto-vc-comes-down-to-earth" },
      { year: 2022, usd: 30e9, deals: null, note: "原文“超过 300 亿”", url: "https://galaxy.com/insights/research/2022-crypto-vc-comes-down-to-earth" },
      { year: 2023, usd: null, deals: null, note: "报告正文没给数字，只说约为前两年各自的 1/3", url: "https://www.galaxy.com/insights/research/2023-crypto-vc-seeks-a-bottom" },
      { year: 2024, usd: 11.5e9, deals: 2153, url: "https://www.galaxy.com/insights/research/crypto-blockchain-venture-capital-q4-2024" },
      { year: 2025, usd: 20e9, deals: 1660, url: "https://www.galaxy.com/insights/research/crypto-blockchain-venture-capital-q4-2025" },
      { year: 2026, usd: 14.537e9, deals: 1040, partial: "1–9 月", note: "Galaxy 三季度报告，经 HedgeCo 转述，未打开报告原文", url: "https://hedgeco.net/news/10/2026/crypto-venture-investment-fell-20-to-4-5-billion-in-the-third-quarter-and-only-three-new-funds-closed-galaxy-said.html" },
    ],
  },
  nft: {
    note: "NFT 年销售额，CryptoSlam 数据，经 Cointelegraph 报道。2026 年没有找到全年数字。",
    years: [{ year: 2024, usd: 8.9e9 }, { year: 2025, usd: 5.63e9 }, { year: 2026, usd: null }],
    url: "https://cointelegraph.com/news/nft-supply-growth-sales-decline-2025",
  },
  deadUrlThen: {
    note: "DeFiLlama 的 /protocols 在 Wayback Machine 有 2024-12-23 的存档。当时 5,300 个条目，deadUrl 只有 325 个；其中 58 个编号今天已不在接口里（多为合并、改编号）；剩下的 5,242 个里今天有 2,987 个标了 deadUrl。两年多出两千多个，里面有很大一部分是后来集中补标的，不能当成“两年里死了这么多”。",
    date: "2024-12-23", n: 5300, dead: 325, gone: 58, deadNow: 2987,
  },
  rwa: {
    note: "2024-12-23 存档里 DeFiLlama 的 RWA 类合计（含 Usual 等按当时分类的项目）。今天的接口已不再给 BUIDL、USYC、Ondo、代币化黄金的 TVL，所以没有同口径的后两个点。",
    date: "2024-12-23", usd: 8.067e9,
  },
  deadTokens: {
    note: "CoinGecko 研究：GeckoTerminal 收录过、现已没有活跃交易的代币，按最后一次交易的年份分组（2021-07 至 2025-12）。pump.fun 的币只算“毕业”的。是代币，不是协议，不能和下面的协议存活率直接比。",
    listed: 25.2e6, failed: 13.4e6, share: 0.532,
    years: { 2021: 2584, 2022: 213075, 2023: 245049, 2024: 1382010, 2025: 11564909 },
    url: "https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed",
  },
};

// 读数时容易误会的地方，逐条查过原因
const REMARKS = [
  { about: "Babylon / 比特币链", kind: "真的流失", text: "比特币链 TVL 一年从 65.6 亿降到 4.5 亿美元，几乎全是 Babylon：质押的 BTC 从约 6.16 万枚降到约 1,800 枚。媒体报道的背景是 Kraken 宣布 2026-12-10 停止比特币质押、团队提案停办。" },
  { about: "Blast", kind: "真的关停", text: "2026-10-02 宣布关停，官方界面用到 10-26；TVL 记为 0 不是接口出错。" },
  { about: "Hyperliquid 2024 年的费用", kind: "收录太晚", text: "DeFiLlama 的费用数据从 2024-12-23 才开始，2024 年的 30 天窗口里只有 1 天（约 137 万美元/天），不能说它当时排第 116 名。" },
  { about: "LayerZero V2、JustLend sTRX、SSV", kind: "收录太晚", text: "TVL 分别从 2026-05、2026-09、2026-02 才开始记录，第一天就是几十亿美元；所在赛道（桥、流动性质押、质押服务）2026 年的合计因此偏高。" },
  { about: "RWA", kind: "接口改了口径", text: "BUIDL、USYC、Ondo、代币化黄金等已从 TVL 接口移走，历史也没有了，所以这一赛道的 TVL 写 null。" },
  { about: "2024-12 的 DEX 成交", kind: "接口回头修订", text: "Cointelegraph 2024-12-30 引用的 DeFiLlama 数字是全月 4,620 亿美元、PancakeSwap 近 30 天 964 亿；今天从同一家读到的同期历史低得多（全月约 4,158 亿，PancakeSwap 同期约 265 亿，Raydium、Orca、Aerodrome 则几乎没变）。The Block 口径全月 3,205 亿。" },
  { about: "Anubis", kind: "存疑", text: "TVL 几乎全在一个 DEX 里（报告为 DAI 和 USDT），2026-05 才上线，本书没有独立核实。" },
  { about: "Tydro 等", kind: "明细对不上", text: "接口给的代币明细合计与 TVL 相差超过 10% 的协议、以及按“折成稳定币”上报的协议（Uniswap v2、Raydium、PancakeSwap、ether.fi 等）不参加价格/数量分解。" },
];

// 详细对比的链：名字用 DeFiLlama 的写法；第二项是原生币在 CoinGecko 的 id（没有流通的原生币就写 null）。
const CHAINS = {
  Ethereum: "ethereum", Solana: "solana", BSC: "binancecoin", Bitcoin: "bitcoin", Tron: "tron", Base: "ethereum", Arbitrum: "ethereum", "Hyperliquid L1": "hyperliquid",
  Avalanche: "avalanche-2", Sui: "sui", Polygon: "polygon-ecosystem-token", Aptos: "aptos", "OP Mainnet": "ethereum", Mantle: "mantle", Cronos: "crypto-com-chain", Cardano: "cardano",
  Near: "near", TON: "the-open-network", Starknet: "ethereum", "ZKsync Era": "ethereum", Linea: "ethereum", Scroll: "ethereum", Blast: "ethereum", Mode: "ethereum", Celo: "celo",
  Fantom: "fantom", Sonic: "sonic-3", "Terra Classic": "terra-luna", Berachain: "berachain-bera", Monad: "monad", Plasma: "plasma", MegaETH: "ethereum", "Robinhood Chain": "ethereum",
  Arc: null, Stable: null, Tempo: null, Katana: "ethereum", Ink: "ethereum", Unichain: "ethereum", Sei: "sei-network", CORE: "coredaoorg", PulseChain: "pulsechain", Taiko: "ethereum",
  Movement: "movement", Osmosis: "osmosis", THORChain: "thorchain", Gnosis: null, Stellar: "stellar", Provenance: null, Algorand: "algorand", Harmony: "harmony", Heco: null, Waves: "waves", "X Layer": null,
};
const COINS_MAIN = { btc: "bitcoin", eth: "ethereum", sol: "solana", bnb: "binancecoin", hype: "hyperliquid", xrp: "ripple", trx: "tron", ada: "cardano" };

// ───────────── 下载 ─────────────
let sent = 0, gate = Promise.resolve();
/** 全局限速：任意两次请求至少隔 250 毫秒。 */
const turn = () => (gate = gate.then(() => sleep(250)));
async function get(url, text) {
  for (let i = 0; ; i++) {
    await turn();
    sent++;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (r.ok) return text ? await r.text() : await r.json();
      if (r.status === 400 || r.status === 404) return null; // 没有这一项
      if ([401, 402, 403].includes(r.status)) throw Object.assign(new Error(`${r.status} 不免费开放：${url}`), { stop: true });
      throw new Error(`${r.status} ${url}`);
    } catch (e) {
      if (e.stop || i >= 5) throw e;
      console.warn(`重试 ${i + 1}：${e.message}`);
      await sleep(5000 * 2 ** i);
    }
  }
}
/** 有缓存就读缓存；没有就下载、用 reduce 缩小、落盘。先写临时文件再改名，中断时不会留下半个文件。 */
async function cached(name, url, { text = false, reduce = (x) => x } = {}) {
  const f = join(CACHE, name.replace(/[^\w.\-[\]]+/g, "_"));
  if (existsSync(f)) return text ? readFileSync(f, "utf8") : JSON.parse(readFileSync(f, "utf8"));
  const raw = await get(url, text);
  const v = raw === null ? null : reduce(raw);
  writeFileSync(f + ".tmp", text ? v : JSON.stringify(v));
  renameSync(f + ".tmp", f);
  return v;
}
async function pool(items, n, fn, label) {
  const out = new Array(items.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
      if (++done % 100 === 0) console.log(`${label} ${done}/${items.length}`);
    }
  }));
  return out;
}

const BAD_CHAIN = /-|^(borrowed|staking|pool2|doublecounted|liquidstaking|dcAndLsOverlap|vesting|OwnTokens|treasury|offers)$/;
/** /protocol/<slug> 很大：只留每日 TVL，和三个时间点各链的代币数量、美元值（低于 1,000 美元的略去）。 */
function reduceProtocol(j) {
  const tvl = (j.tvl ?? []).map((x) => [x.date, Math.round(x.totalLiquidityUSD)]);
  const tokens = {};
  DATES.forEach((d, i) => {
    const day = (tokens[d] = {});
    const at = (a) => a?.find((x) => x.date >= T[i] && x.date < T[i] + DAY)?.tokens;
    for (const [chain, c] of Object.entries(j.chainTvls ?? {})) {
      if (BAD_CHAIN.test(chain)) continue;
      const q = at(c.tokens), u = at(c.tokensInUsd);
      if (u) day[chain] = Object.fromEntries(Object.entries(u).filter(([, v]) => v >= 1000).map(([k, v]) => [k, [q?.[k] ?? null, Math.round(v)]]));
    }
  });
  return { name: j.name, tvl, tokens };
}
/** 流量在三个时间点之前 30 个完整日的合计；first 是有数据的第一天，days 是窗口里有数据的天数。 */
function windows(series) {
  const s = series.filter(([, v]) => Number.isFinite(v));
  return {
    first: s.length ? iso(s.find(([, v]) => v > 0)?.[0] ?? s[0][0]) : null,
    sum: T.map((t) => Math.round(sum(s.filter(([d]) => d >= t - 30 * DAY && d < t).map(([, v]) => v)))),
    days: T.map((t) => s.filter(([d]) => d >= t - 30 * DAY && d < t).length),
  };
}
const getProtocol = (p) => cached(`protocol/${p.slug}.json`, `${API}/protocol/${encodeURIComponent(p.slug)}`, { reduce: reduceProtocol });

// ───────────── 每日 TVL 表：每个协议一行，缺的格子是 NaN ─────────────
const D0 = ts("2018-01-01"), N = (T[2] - D0) / DAY + 1;
const idx = (t) => Math.round((t - D0) / DAY);
function parseCsv(text) {
  const rows = new Map();
  let col = null;
  for (let a = 0; a < text.length; ) {
    let b = text.indexOf("\n", a);
    if (b < 0) b = text.length;
    let line = text.slice(a, b);
    a = b + 1;
    let name;
    if (line.startsWith('"')) { const q = line.indexOf('",', 1); name = line.slice(1, q).replaceAll('""', '"'); line = line.slice(q + 2); }
    else { const c = line.indexOf(","); name = line.slice(0, c); line = line.slice(c + 1); }
    const f = line.trimEnd().split(",");
    if (!col) { col = f.map((d) => { const [x, y, z] = d.split("/"); return idx(ts(`${z}-${y}-${x}`)); }); continue; }
    const s = new Float32Array(N).fill(NaN);
    f.forEach((v, i) => { if (v !== "" && col[i] >= 0 && col[i] < N && Number.isFinite(Number(v))) s[col[i]] = Number(v); });
    rows.set(name, s);
  }
  return rows;
}
function fromPoints(points) {
  const s = new Float32Array(N).fill(NaN);
  for (const [t, v] of points) { const i = Math.floor((t - D0) / DAY); if (i >= 0 && i < N && Number.isNaN(s[i])) s[i] = v; } // 同一天有两个点时取 00:00 的
  return s;
}
/** 某天的值；当天缺数就取前后 5 天内最近的一天，但前后两边都要有数据（否则是还没开始或已经结束，记 0）。 */
function at(s, i) {
  if (!s) return 0;
  if (!Number.isNaN(s[i])) return s[i];
  let l = null, r = null;
  for (let k = 1; k <= 5; k++) {
    if (l === null && i - k >= 0 && !Number.isNaN(s[i - k])) l = [k, s[i - k]];
    if (r === null && i + k < N && !Number.isNaN(s[i + k])) r = [k, s[i + k]];
  }
  if (i === N - 1) return l ? l[1] : 0;
  return l && r ? (l[0] <= r[0] ? l[1] : r[1]) : 0;
}
const AT = T.map(idx);

// ───────────── 口径 ─────────────
// 协议排名里剔除的类别：不是“一个协议吸引来的存款”，或者钱本来就在别的协议里。
const NOT_RANKED = new Set(["CEX", "Chain", "Canonical Bridge", "Bridge", "Cross Chain Bridge", "Bridge Aggregator", "Bridge Aggregators", "Risk Curators", "Onchain Capital Allocator", "Staking Pool",
  "Services", "Stablecoin Wrapper", "Stablecoin Issuer", "Treasury Manager", "Foundation", "Developer Tools", "Decentralized BTC", "Crypto Card Issuer", "Wallets", "Interface", "Token Locker"]);
const SECTORS = {
  借贷: ["Lending", "Uncollateralized Lending", "NFT Lending"], DEX: ["Dexs"], 永续与衍生品: ["Derivatives", "Options", "Options Vault", "Synthetics", "Interest Rate Derivatives", "Perps Aggregator"],
  流动性质押: ["Liquid Staking"], 质押服务: ["Staking Pool"], 再质押: ["Restaking", "Liquid Restaking", "Restaked BTC"], 抵押稳定币: ["CDP", "CDP Manager"], 对冲型稳定币: ["Basis Trading"], RWA: ["RWA"],
  桥与包装币: ["Bridge", "Cross Chain Bridge", "Decentralized BTC"], 官方桥: ["Canonical Bridge"], 收益与金库: ["Yield", "Yield Aggregator", "Farm", "Leveraged Farming", "Liquidity Manager", "Onchain Capital Allocator", "Risk Curators"],
  预测市场: ["Prediction Market"], 发射台: ["Launchpad"], 稳定币发行方: ["Stablecoin Issuer"], NFT市场: ["NFT Marketplace"], 交易工具: ["Telegram Bot", "Trading App", "Wallets", "DEX Aggregator", "Interface"],
};
const NAMES = { "Lista Dao": "Lista DAO", Maker: "Sky（原 MakerDAO）", Astherus: "Aster", "Aero Protocol": "Aero（原 Aerodrome）", "Ether Fi": "ether.fi", Pump: "pump.fun", "Near Protocol": "NEAR Intents", Justlend: "JustLend", "Curve Finance": "Curve", "Compound Finance": "Compound", "Venus Finance": "Venus", "Sun": "SUN（SunSwap）", Pancakeswap: "PancakeSwap", "Thorchain": "THORChain", Edgex: "edgeX", Dydx: "dYdX", Gmx: "GMX", Solv: "Solv" };

// ───────────── 主流程 ─────────────
const bd = "excludeTotalDataChart=true&excludeTotalDataChartBreakdown=false";
const protocols = await cached("protocols.json", `${API}/protocols`);
const started = statSync(join(CACHE, "protocols.json")).mtime; // 用缓存重算时，时间仍是当初下载的时间
// 下面两张表是网站“下载 CSV”背后的接口：公开可读，但不在官方接口文档里，可能随时变。失效时可改为逐个请求文档里的 /protocol/<slug>（约多 5,500 个请求）。
const csvAll = await cached("dataset-all.csv", `${API}/simpleChainDataset/All?liquidstaking=true&doublecounted=true`, { text: true });
const csvDefault = await cached("dataset-default.csv", `${API}/simpleChainDataset/All`, { text: true });
const fees = await cached("fees.json", `${API}/overview/fees?${bd}`);
const dexs = await cached("dexs.json", `${API}/overview/dexs?${bd}`);
const oi = await cached("oi.json", `${API}/overview/open-interest?${bd}`);
const chainList = await cached("chains.json", `${API}/v2/chains`);
const chainTotal = await cached("chain-total.json", `${API}/v2/historicalChainTvl`);
const stables = (await cached("stables.json", `${STABLE}/stablecoins?includePrices=true`)).peggedAssets;
const stableTotal = await cached("stable-total.json", `${STABLE}/stablecoincharts/all`);
const chainHist = await pool(chainList, 3, (c) => cached(`chain/${c.name}.json`, `${API}/v2/historicalChainTvl/${encodeURIComponent(c.name)}`), "链");
const allPegs = (o) => sum(Object.values(o ?? {}).map((v) => Number(v) || 0));
const reduceStable = (a) => a.map((x) => [Number(x.date), Math.round(allPegs(x.totalCirculatingUSD))]);
const stableHist = await pool(stables, 3, (s) => cached(`stable/${s.id}.json`, `${STABLE}/stablecoincharts/all?stablecoin=${s.id}`, { reduce: reduceStable }), "稳定币");

console.log("解析每日 TVL 表……");
const series = parseCsv(csvAll);
const inDefault = new Set(parseCsv(csvDefault).keys());
series.delete("Total");
// 上表不含桥、RWA、对冲型稳定币、质押服务等类别：逐个取。没有 TVL 模块（dummy.js）的条目跳过。
const missing = protocols.filter((p) => !series.has(p.name) && p.category !== "CEX" && p.module !== "dummy.js");
const missingHist = await pool(missing, 3, getProtocol, "协议");
missing.forEach((p, i) => { if (missingHist[i]?.tvl.length) series.set(p.name, fromPoints(missingHist[i].tvl)); });
const byName = new Map(protocols.map((p) => [p.name, p]));
const byId = new Map(protocols.map((p) => [p.id, p]));
const val = (p) => AT.map((i) => at(series.get(p.name), i));

// 代币明细：默认口径里任一时间点 TVL ≥ 1,000 万美元的协议（合计约占 98%），加上排名靠前的协议。
const big = protocols.filter((p) => p.category !== "CEX" && series.has(p.name) && Math.max(...val(p)) >= (inDefault.has(p.name) ? 1e7 : 3e8));
const detail = new Map();
(await pool(big, 3, getProtocol, "代币明细")).forEach((d, i) => { if (d) detail.set(big[i].name, d); });
// 表里最后一列是抓取时刻的实时值；有明细的协议改用当天 00:00 的值，和前两个时间点一致。
for (const [name, d] of detail) { const s = series.get(name), v = fromPoints(d.tvl)[N - 1]; if (!Number.isNaN(v)) s[N - 1] = v; }

const flat = (r) => reduceChart(r);
function reduceChart(j) { return windows((j.totalDataChart ?? []).map(([t, v]) => [Number(t), Number(v)])); }
/** 一条链上只算 DEX 类别（总数里还混着预测市场、桥等）。 */
function reduceChainDex(j) {
  const ok = new Set(j.protocols.filter((p) => p.category === "Dexs").map((p) => p.displayName));
  return windows((j.totalDataChartBreakdown ?? []).map(([t, o]) => [t, sum(Object.entries(o).filter(([k]) => ok.has(k)).map(([, v]) => v))]));
}
const chainNames = Object.keys(CHAINS);
const gasSlug = new Map(fees.protocols.filter((p) => p.protocolType === "chain").map((p) => [p.name, p.slug]));
const chainExtra = await pool(chainNames, 2, async (c) => {
  const e = encodeURIComponent(c), slug = gasSlug.get(c);
  return {
    stables: await cached(`chain-stable/${c}.json`, `${STABLE}/stablecoincharts/${e}`, { reduce: reduceStable }),
    dex: await cached(`chain-dex/${c}.json`, `${API}/overview/dexs/${e}?${bd}`, { reduce: reduceChainDex }),
    appFees: await cached(`chain-fees/${c}.json`, `${API}/overview/fees/${e}?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true`, { reduce: flat }),
    gas: slug ? await cached(`chain-gas/${c}.json`, `${API}/summary/fees/${slug}?dataType=dailyFees`, { reduce: flat }) : null,
  };
}, "链明细");

const geckoIds = [...new Set([...Object.values(COINS_MAIN), ...Object.values(CHAINS).filter(Boolean)])];
const priceDates = [...new Set([...MONTHS.map((m) => `${m}-01`), ...DATES])];
const priceRows = await pool(priceDates, 1, (d) => cached(`price/${d}.json`, `${COINS}/prices/historical/${ts(d)}/${geckoIds.map((g) => `coingecko:${g}`).join(",")}?searchWidth=12h`, { reduce: (j) => Object.fromEntries(Object.entries(j.coins).map(([k, v]) => [k.slice(10), v.price])) }), "价格");
const price = Object.fromEntries(priceDates.map((d, i) => [d, priceRows[i]]));
const P = (id) => DATES.map((d) => price[d][id] ?? null);
// 市值：CoinGecko 免费接口只给最近 365 天，用它反推流通量，再乘三个时间点的价格。2024 年的取 CoinMarketCap 存档页。
const cap24 = { btc: 1859060680019, eth: 412080296496, sol: 91153713265, bnb: 99618904251, hype: 7662023888, xrp: 127635067840, trx: 21699129376, ada: 32465434300 };
const caps = {};
for (const [k, id] of Object.entries(COINS_MAIN)) {
  const f = join(CACHE, `cg_${id}.json`);
  if (!existsSync(f)) await sleep(20_000); // CoinGecko 免费档限速很紧
  const r = await cached(`cg_${id}.json`, `https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=365&interval=daily`, { reduce: (j) => {
    const at = (t) => { const i = j.prices.findIndex(([x]) => x / 1000 >= t); return i < 0 ? null : j.market_caps[i][1] / j.prices[i][1]; };
    return { supply25: at(T[1]), supply26: at(T[2]) };
  } });
  const p = P(id);
  caps[k] = [cap24[k], r.supply25 && Math.round(r.supply25 * p[1]), r.supply26 && Math.round(r.supply26 * p[2])];
}

// ───────────── 计算 ─────────────
const R = Math.round;
const M = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : R(v / 1e5) / 10); // 百万美元，一位小数
const sig = (v, n = 4) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toPrecision(n)));
const pointAt = (pts, t) => { let best = null; for (const [d, v] of pts ?? []) { const g = Math.abs(d - t); if (g <= 5 * DAY && (!best || g < best[0])) best = [g, v]; } return best ? best[1] : 0; };

// 1 宏观
const flows = (j, ok) => { // 每日合计 → 三个 30 天窗口 + 每月合计
  const s = j.totalDataChartBreakdown.map(([t, o]) => [t, sum(Object.entries(o).filter(([k, v]) => v > 0 && ok(k)).map(([, v]) => v))]);
  return { win: windows(s).sum, monthly: MONTHS.map((m) => { const a = s.filter(([t]) => iso(t).startsWith(m) && t < T[2]); return a.length ? sum(a.map(([, v]) => v)) : null; }) };
};
const metaOf = (j) => new Map(j.protocols.map((p) => [p.displayName, p]));
const feeMeta = metaOf(fees), dexMeta = metaOf(dexs), oiMeta = metaOf(oi);
const isDex = (k) => dexMeta.get(k)?.category === "Dexs";
const isIssuer = (k) => feeMeta.get(k)?.category === "Stablecoin Issuer";
const isPerp = (k) => oiMeta.get(k)?.category === "Derivatives";
const dexFlow = flows(dexs, isDex), feeFlow = flows(fees, () => true), issuerFlow = flows(fees, isIssuer);
const totalPts = chainTotal.map((x) => [x.date, x.tvl]);
const stablePts = stableTotal.map((x) => [Number(x.date), Number(x.totalCirculatingUSD?.peggedUSD) || 0]);
const oiDaily = new Map(oi.totalDataChartBreakdown);
/** 持仓量是存量：每家取当天的值，缺就往前找 7 天。 */
function oiAt(t) {
  const m = new Map();
  for (let k = 0; k <= 7; k++) for (const [n, v] of Object.entries(oiDaily.get(t - k * DAY) ?? {})) if (!m.has(n) && v > 0) m.set(n, v);
  return m;
}
const oiSum = (t) => sum([...oiAt(t)].filter(([k]) => isPerp(k)).map(([, v]) => v));
const monthStart = MONTHS.map((m) => ts(`${m}-01`));
const peakOf = (pts) => { const p = pts.reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]); return { m: M(p[1]), date: p[0] ? iso(p[0]) : null }; };
const macro = {
  price: Object.fromEntries(Object.entries(COINS_MAIN).map(([k, id]) => [k, P(id).map((v) => sig(v, 5))])),
  cap: Object.fromEntries(Object.entries(caps).map(([k, v]) => [k, v.map(M)])),
  tvl: { at: T.map((t) => M(pointAt(totalPts, t))), peak: peakOf(totalPts) },
  stables: { at: T.map((t) => M(pointAt(stablePts, t))), peak: peakOf(stablePts) },
  dex30: dexFlow.win.map(M), fees30: feeFlow.win.map(M), issuerFees30: issuerFlow.win.map(M), perpOi: T.map((t) => M(oiSum(t))),
  monthly: {
    months: MONTHS,
    ...Object.fromEntries(["btc", "eth", "sol", "bnb", "hype"].map((k) => [k, MONTHS.map((m) => sig(price[`${m}-01`][COINS_MAIN[k]] ?? null, 4))])),
    tvl: monthStart.map((t) => M(pointAt(totalPts, t))), stables: monthStart.map((t) => M(pointAt(stablePts, t))), perpOi: monthStart.map((t) => M(oiSum(t))),
    dex: dexFlow.monthly.map(M), fees: feeFlow.monthly.map(M), issuerFees: issuerFlow.monthly.map(M),
  },
};

// 稳定币排名：遍历全部收录过的币，包括已经归零的
const stableRows = stables.map((s, i) => { const pts = stableHist[i] ?? []; return { name: s.symbol, full: s.name, at: T.map((t) => pointAt(pts, t)), peak: peakOf(pts) }; });
const topBy = (rows, k, n) => [...rows].sort((a, b) => b.at[k] - a.at[k]).slice(0, n).filter((r) => r.at[k] > 0);
const stableTop = [...new Set([...T.flatMap((_, k) => topBy(stableRows, k, 15)), ...[...stableRows].sort((a, b) => b.peak.m - a.peak.m).slice(0, 15)])].sort((a, b) => b.at[2] - a.at[2]).map((r) => ({ name: r.name, full: r.full, at: r.at.map(M), peak: r.peak }));

// 2 链：全部链排名（历史完全相同的是同一条链的两个名字，去掉旧名）
const ALIAS = new Set(["Binance", "Optimism"]);
const chainAll = chainList.map((c, i) => ({ name: c.name, pts: (chainHist[i] ?? []).map((x) => [x.date, x.tvl]) })).filter((c) => !ALIAS.has(c.name) && c.pts.length).map((c) => ({ ...c, at: T.map((t) => pointAt(c.pts, t)) }));
const chainRank = T.map((_, k) => new Map([...chainAll].filter((c) => c.at[k] > 0).sort((a, b) => b.at[k] - a.at[k]).map((c, i) => [c.name, i + 1])));
const chainsOut = chainNames.map((name, i) => {
  const c = chainAll.find((x) => x.name === name), x = chainExtra[i];
  if (!c) throw new Error(`没有这条链：${name}`);
  const p = CHAINS[name] ? P(CHAINS[name]) : null;
  return {
    name, first: iso(c.pts.find(([, v]) => v > 0)[0]), tvl: c.at.map(M), rank: chainRank.map((r) => r.get(name) ?? null), peak: peakOf(c.pts),
    stables: T.map((t) => M(pointAt(x.stables, t))), dex30: x.dex?.sum.map(M) ?? null, dexFrom: x.dex?.first ?? null, appFees30: x.appFees?.sum.map(M) ?? null, appFeesFrom: x.appFees?.first ?? null,
    gas30: x.gas?.sum.map(M) ?? null, gasFrom: x.gas?.first ?? null,
    native: p ? { id: CHAINS[name], price: p.map((v) => sig(v)), units: c.at.map((v, k) => (p[k] && v ? sig(v / p[k]) : null)) } : null,
  };
});
const chainTop = T.map((_, k) => [...chainRank[k]].slice(0, 30).map(([n]) => [n, M(chainAll.find((c) => c.name === n).at[k])]));
const chainCounts = { over1m: T.map((_, k) => chainAll.filter((c) => c.at[k] >= 1e6).length), over100m: T.map((_, k) => chainAll.filter((c) => c.at[k] >= 1e8).length), everOver100m: chainAll.filter((c) => peakOf(c.pts).m >= 100).length, lost90: chainAll.filter((c) => peakOf(c.pts).m >= 100 && c.at[2] < peakOf(c.pts).m * 1e5).length, lost99: chainAll.filter((c) => peakOf(c.pts).m >= 100 && c.at[2] < peakOf(c.pts).m * 1e4).length };

// 3 价格 / 数量分解
/** 能用的明细：不是“折成稳定币上报”的协议，而且每个时间点代币明细的合计和 TVL 相差不到 10%。对不上的整个协议不参加分解，计入“说不清”。 */
const usable = new Set([...detail].filter(([n, x]) => {
  if (byName.get(n).misrepresentedTokens) return false;
  return DATES.every((d, k) => { const v = at(series.get(n), AT[k]), u = sum(Object.values(x.tokens[d] ?? {}).flatMap((t) => Object.values(t).map((y) => y[1]))); return v < 1e6 ? u < 2e6 : Math.abs(u / v - 1) < 0.1; });
}).map(([n]) => n));
/** 每个时间点、每个代币代号的参考价：各处隐含价（美元值 ÷ 数量）按美元值加权的中位数。byChain 的键是“链|代号”。同名不同币会让全局参考价失真，所以只有 3 处以上、且八成金额价格相近时才采用。 */
const refs = DATES.map((d) => {
  const obs = new Map(), add = (k, p, u) => (obs.get(k) ?? obs.set(k, []).get(k)).push([p, u]);
  for (const n of usable) for (const [c, toks] of Object.entries(detail.get(n).tokens[d] ?? {})) for (const [s, [q, u]] of Object.entries(toks)) if (q > 0 && u > 0) { add(s, u / q, u); add(`${c}|${s}`, u / q, u); }
  const out = new Map();
  for (const [k, a] of obs) {
    a.sort((x, y) => x[0] - y[0]);
    const all = sum(a.map((x) => x[1]));
    let c = 0, p = a[0][0];
    for (const [q, u] of a) if ((c += u) >= all / 2) { p = q; break; }
    const agree = sum(a.filter(([q]) => Math.abs(q / p - 1) < 0.1).map((x) => x[1])) / all;
    if (agree >= 0.8 && (k.includes("|") || a.length >= 3)) out.set(k, p);
  }
  return out;
});
const near = (p, ref, lo, hi) => p > 0 && ref > 0 && p >= ref * lo && p <= ref * hi;
function bucket(sym, p, k) {
  const s = sym.toUpperCase(), eth = price[DATES[k]].ethereum, btc = price[DATES[k]].bitcoin, sol = price[DATES[k]].solana;
  if (/USD|DAI|FRAX|GHO|EUR|LUSD|USTB|BUIDL|JAAA|JTRSY|USYC|USDY/.test(s) && p < 200) return "stable";
  if (/BTC/.test(s) && near(p, btc, 0.8, 1.3)) return "btc";
  if (/ETH/.test(s) && near(p, eth, 0.8, 1.6)) return "eth";
  if (/SOL/.test(s) && near(p, sol, 0.8, 2)) return "sol";
  return "other";
}
/** Bennet 分解。同一个“协议 × 链 × 代币”在两个时间点之间的变化 = 价差 × 平均数量 + 数量差 × 平均价格。 */
function decompose(names, chain) {
  const list = names.filter((n) => usable.has(n));
  const inChain = (c) => !chain || c === chain || (c === "Binance" && chain === "BSC") || (c === "Optimism" && chain === "OP Mainnet");
  const hold = DATES.map((d, k) => {
    const m = new Map();
    for (const n of list) for (const [c, toks] of Object.entries(detail.get(n).tokens[d] ?? {})) if (inChain(c)) for (const [s, [q, u]] of Object.entries(toks)) {
      const ref = refs[k].get(`${c}|${s}`) ?? refs[k].get(s);
      if (q > 0 && !(ref && (u / q > ref * 1.5 || u / q < ref / 1.5))) m.set(`${n}|${c}|${s}`, [q, u, s, c]); // 隐含价和参考价差太多：数量或价格有错，不用
    }
    return m;
  });
  const covered = hold.map((m) => sum([...m.values()].map((x) => x[1])));
  const step = (a, b) => {
    let from = 0, to = 0, pe = 0, qe = 0, lone = 0, nowAtOld = 0, oldAtNow = 0;
    for (const key of new Set([...hold[a].keys(), ...hold[b].keys()])) {
      const x = hold[a].get(key), y = hold[b].get(key), [, , s, c] = x ?? y;
      const q0 = x?.[0] ?? 0, q1 = y?.[0] ?? 0, look = (k) => refs[k].get(`${c}|${s}`) ?? refs[k].get(s);
      let p0 = x ? x[1] / x[0] : look(a), p1 = y ? y[1] / y[0] : look(b);
      if (p0 && p1 && (p1 / p0 > 20 || p1 / p0 < 1 / 2000)) { if (x && y) continue; if (x) p1 = undefined; else p0 = undefined; } // 涨 20 倍以上多半是换了币或精度错
      from += x?.[1] ?? 0; to += y?.[1] ?? 0;
      if (!p0 || !p1) { lone += (y?.[1] ?? 0) - (x?.[1] ?? 0); p0 ||= p1; p1 ||= p0; } // 只在一个时间点有价：全部算数量变化
      pe += ((p1 - p0) * (q0 + q1)) / 2;
      qe += ((q1 - q0) * (p0 + p1)) / 2;
      nowAtOld += q1 * p0;
      oldAtNow += q0 * p1;
    }
    return { from: M(from), to: M(to), price: M(pe), qty: M(qe), noPrice: M(lone), nowAtOldPrice: M(nowAtOld), oldAtNowPrice: M(oldAtNow) };
  };
  const mix = hold.map((m, k) => { const o = { stable: 0, eth: 0, btc: 0, sol: 0, other: 0 }; for (const [q, u, s] of m.values()) o[bucket(s, u / q, k)] += u; return Object.fromEntries(Object.entries(o).map(([x, v]) => [x, M(v)])); });
  return { covered, y1: step(0, 1), y2: step(1, 2), all: step(0, 2), mix };
}
/** 分解结果 + 覆盖率（有明细的部分 ÷ TVL）+ 说不清的部分（总变化减去价格、数量两项）。 */
function explain(names, chain, tvl) {
  const { covered, ...d } = decompose(names, chain);
  const rest = (s, a, b) => ({ ...s, rest: M(((tvl[b] ?? 0) - (tvl[a] ?? 0) - s.price - s.qty) * 1e6) });
  return { cover: tvl.map((v, k) => (v >= 1 ? sig(covered[k] / 1e6 / v, 3) : null)), y1: rest(d.y1, 0, 1), y2: rest(d.y2, 1, 2), all: rest(d.all, 0, 2), mix: d.mix };
}
const defaultNames = [...detail.keys()].filter((n) => inDefault.has(n));
const decomp = { total: explain(defaultNames, null, macro.tvl.at), chains: {} };
const okCover = (c) => c.some((x) => x !== null) && c.every((x) => x === null || (x >= 0.6 && x <= 1.05)); // 覆盖不到六成就不给
for (const c of chainsOut) { const d = explain(defaultNames, c.name, c.tvl); if (okCover(d.cover)) decomp.chains[c.name] = d; }

// 4 协议排名
const keyOf = (p) => p.parentProtocol ?? p.slug;
const kids = new Map();
for (const p of protocols) (kids.get(keyOf(p)) ?? kids.set(keyOf(p), []).get(keyOf(p))).push(p);
const atlasId = (key) => Object.entries(LLAMA).find(([, r]) => (r.parent ? r.parent === key : r.slugs?.includes(key)))?.[0];
function nameOf(key) {
  const k = kids.get(key)[0];
  const n = k.parentProtocol ? prettySlug(k.parentProtocolSlug ?? key.replace("parent#", "")) : k.name;
  return NAMES[n] ?? atlasById[atlasId(key)]?.name ?? n;
}
const firstIdx = (s) => (s ? s.findIndex((v) => v > 0) : -1);
/** 数据“半路才开始收”：第一天就已经有历史峰值的 20% 以上、且不少于 2,000 万美元。这种协议在开始日之前不是 0，而是不知道。 */
const lateStart = (s) => { const i = firstIdx(s); if (i < 0) return false; let pk = 0; for (const v of s) if (v > pk) pk = v; const v0 = Math.max(s[i], s[Math.min(i + 2, N - 1)] || 0); return D0 + i * DAY > T[0] && v0 >= 2e7 && v0 >= pk * 0.2; };
const groups = [];
for (const [key, list] of kids) {
  const all = list.filter((p) => series.has(p.name) && !p.excludeTvlFromParent);
  let use = all.filter((p) => !NOT_RANKED.has(p.category));
  // 永续交易所的用户存款常记在它自己的“桥”名下：取桥和其余条目里较大的一边，不相加（借贷、金库里的钱本来就在桥里）。
  const bridge = all.filter((p) => p.category === "Bridge" && / Bridge$/.test(p.name));
  if (bridge.length && list.some((p) => p.category === "Derivatives")) {
    const tot = (a) => Math.max(...AT.map((_, k) => sum(a.map((p) => val(p)[k]))));
    if (tot(bridge) > (use.length ? tot(use) : 0)) use = bridge;
  }
  if (key === "parent#justlend") use = all.filter((p) => LLAMA.justlend.tvl.includes(p.slug)); // 和第 27 章一样不含 sTRX 质押（它 2026-09 才开始收录，算进来会像是突然增长）
  if (!use.length) continue;
  const v = AT.map((_, k) => sum(use.map((p) => val(p)[k])));
  if (Math.max(...v) < 1e6) continue;
  const s = new Float64Array(N);
  for (const p of use) { const x = series.get(p.name); let last = 0; for (let i = 0; i < N; i++) { if (!Number.isNaN(x[i])) last = x[i]; else if (at(x, i) === 0) last = 0; s[i] += last; } }
  let pk = 0; for (let i = 0; i < N; i++) if (s[i] > s[pk]) pk = i;
  const main = [...use].sort((a, b) => Math.max(...val(b)) - Math.max(...val(a)))[0];
  const clean = AT.map((_, k) => sum(use.filter((p) => inDefault.has(p.name)).map((p) => val(p)[k])));
  const late = use.filter((p) => lateStart(series.get(p.name)) && Math.max(...val(p)) >= Math.max(...v) * 0.3);
  groups.push({ key, name: nameOf(key), cat: use === bridge ? "Derivatives" : main.category, at: v, clean, peak: { m: M(s[pk]), date: iso(D0 + pk * DAY) }, first: iso(D0 + Math.min(...use.map((p) => firstIdx(series.get(p.name))).filter((i) => i >= 0)) * DAY), late: late.length ? late.map((p) => [p.name, iso(D0 + firstIdx(series.get(p.name)) * DAY)]) : null, dead: list.every((p) => p.deadUrl), names: use.map((p) => p.name) });
}
function ranking(rows, n, extra) {
  const rk = T.map((_, k) => new Map([...rows].filter((r) => r.at[k] > 0).sort((a, b) => b.at[k] - a.at[k]).map((r, i) => [r.key, i + 1])));
  const keep = rows.filter((r) => rk.some((m) => (m.get(r.key) ?? 1e9) <= n)).sort((a, b) => b.at[2] - a.at[2] || b.at[1] - a.at[1] || b.at[0] - a.at[0]);
  return keep.map((r) => ({ name: r.name, cat: r.cat, at: r.at.map(M), rank: rk.map((m) => m.get(r.key) ?? null), ...extra(r) }));
}
const topTvl = ranking(groups, 30, (r) => {
  const d = explain(r.names, null, r.at.map(M));
  return { clean: r.clean.map(M), peak: r.peak, first: r.first, ...(r.late ? { late: r.late } : {}), ...(r.dead ? { dead: true } : {}), ...(okCover(d.cover) ? { decomp: { cover: d.cover, y1: d.y1, y2: d.y2, all: d.all } } : {}) };
});
function flowGroups(j, meta, ok) {
  const m = new Map();
  for (const [t, o] of j.totalDataChartBreakdown) for (const [n, v] of Object.entries(o)) {
    const x = meta.get(n);
    if (!x || !ok(x) || !Number.isFinite(v) || !v) continue;
    const p = byId.get(x.defillamaId), key = p ? keyOf(p) : x.slug;
    const g = m.get(key) ?? m.set(key, { key, name: p ? nameOf(key) : x.displayName, cats: {}, at: [0, 0, 0], days: [new Set(), new Set(), new Set()], first: t, last: t }).get(key);
    g.last = t;
    T.forEach((e, k) => { if (t >= e - 30 * DAY && t < e) { g.at[k] += v; g.days[k].add(t); g.cats[x.category] = (g.cats[x.category] ?? 0) + v; } });
  }
  return [...m.values()].map((g) => ({ ...g, cat: Object.entries(g.cats).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "" }));
}
const flowExtra = (r) => ({ first: iso(r.first), last: iso(r.last), days: r.days.map((d) => d.size) });
const topFees = ranking(flowGroups(fees, feeMeta, () => true), 15, flowExtra);
const topDex = ranking(flowGroups(dexs, dexMeta, (x) => x.category === "Dexs"), 15, flowExtra);
const oiRows = new Map(), oiFirst = new Map();
for (const [t, o] of oi.totalDataChartBreakdown) for (const [n, v] of Object.entries(o)) if (v > 0 && isPerp(n)) { const p = byId.get(oiMeta.get(n).defillamaId), k = p ? keyOf(p) : n; if (!oiFirst.has(k)) oiFirst.set(k, iso(t)); }
T.forEach((t, i) => { for (const [n, v] of oiAt(t)) if (isPerp(n)) { const p = byId.get(oiMeta.get(n).defillamaId), k = p ? keyOf(p) : n; const r = oiRows.get(k) ?? oiRows.set(k, { key: k, name: p ? nameOf(k) : n, cat: "Derivatives", at: [0, 0, 0] }).get(k); r.at[i] += v; } });
const topOi = ranking([...oiRows.values()], 10, (r) => ({ first: oiFirst.get(r.key) }));
// 当年的前 100 / 前 500，后来怎样（不受“只看今天还在的协议”影响）
const fate = [[0, 1], [0, 2], [1, 2]].flatMap(([a, b]) => [30, 100, 500].map((n) => {
  const top = [...groups].sort((x, y) => y.at[a] - x.at[a]).slice(0, n), r = top.map((g) => g.at[b] / g.at[a]);
  return { from: DATES[a], to: DATES[b], top: n, min: M(top.at(-1).at[a]), median: sig(median(r), 3), up: r.filter((x) => x >= 1).length, down50: r.filter((x) => x <= 0.5).length, down90: r.filter((x) => x <= 0.1).length, down99: r.filter((x) => x <= 0.01).length };
}));

// 5 赛道
const sectorOf = new Map(Object.entries(SECTORS).flatMap(([s, cs]) => cs.map((c) => [c, s])));
const sectors = Object.keys(SECTORS).map((s) => ({ name: s, tvl: [0, 0, 0], live: [0, 0, 0], fees30: [0, 0, 0], vol30: [0, 0, 0], late: [] }));
const sec = Object.fromEntries(sectors.map((s) => [s.name, s]));
for (const p of protocols) {
  const s = sec[sectorOf.get(p.category)];
  if (!s || !series.has(p.name)) continue;
  const v = val(p);
  v.forEach((x, k) => { s.tvl[k] += x; if (x >= 1e6) s.live[k]++; });
  if (Math.max(...v) >= 2e8 && lateStart(series.get(p.name))) s.late.push([p.name, iso(D0 + firstIdx(series.get(p.name)) * DAY), M(Math.max(...v))]);
}
for (const [j, meta, f] of [[fees, feeMeta, "fees30"], [dexs, dexMeta, "vol30"]]) for (const [t, o] of j.totalDataChartBreakdown) T.forEach((e, k) => { if (t >= e - 30 * DAY && t < e) for (const [n, v] of Object.entries(o)) { const s = sec[sectorOf.get(meta.get(n)?.category)]; if (s && Number.isFinite(v)) s[f][k] += v; } });
// RWA：接口已把 BUIDL、USYC、Ondo、代币化黄金等移走，连历史一起没了，剩下的加总没有意义
const sectorsOut = sectors.map((s) => ({ ...s, tvl: s.name === "RWA" ? [null, null, null] : s.tvl.map(M), live: s.name === "RWA" ? [null, null, null] : s.live, fees30: s.fees30.map(M), vol30: s.vol30.map(M), late: s.late.sort((a, b) => b[2] - a[2]).slice(0, 8) }));

// 6 存活
const life = protocols.filter((p) => p.category !== "CEX" && p.category !== "Chain").map((p) => {
  const s = series.get(p.name);
  if (!s) return { p, s: null };
  let pk = 0, first = -1, last = -1;
  for (let i = 0; i < N; i++) { if (s[i] > pk) pk = s[i]; if (s[i] > 0 && first < 0) first = i; if (!Number.isNaN(s[i])) last = i; }
  return { p, s, pk, first, last, now: at(s, N - 1) };
});
const cohort = (rows) => { const w = rows.filter((r) => r.pk >= 1e4); return { n: rows.length, deadUrl: rows.filter((r) => r.p.deadUrl).length, withTvl: w.length, down90: w.filter((r) => r.now <= r.pk * 0.1).length, down99: w.filter((r) => r.now <= r.pk * 0.01).length, zero: w.filter((r) => r.now < 1000).length }; };
const yearOf = (r) => (r.p.listedAt ? String(new Date(r.p.listedAt * 1000).getUTCFullYear()) : "未标");
const groupCohort = (rows, f) => Object.fromEntries([...new Set(rows.map(f))].sort().map((y) => [y, cohort(rows.filter((r) => f(r) === y))]));
/** Kaplan–Meier。起点：TVL 第一次到 100 万美元；事件：跌破 floor 后再没回来；最后 90 天内的一律按删失处理。 */
function km(rows, { floor = () => 1e5, endIsEvent = true } = {}) {
  const END = N - 1 - 90, obs = [];
  for (const { s, pk } of rows) {
    if (!s || pk < 1e6) continue;
    const a = s.findIndex((v) => v >= 1e6);
    if (a >= END) continue;
    let last = a, end = a;
    const f = floor(pk);
    for (let i = a; i < N; i++) if (!Number.isNaN(s[i])) { end = i; if (s[i] >= f) last = i; }
    const stopped = last === end && end < N - 7; // 数据在还没跌破时就断了
    if (last >= END) obs.push([END - a, 0]);
    else obs.push([Math.max(last + 1 - a, 1), stopped && !endIsEvent ? 0 : 1]);
  }
  const by = new Map();
  for (const [t, e] of obs) { const x = by.get(t) ?? by.set(t, [0, 0]).get(t); x[e]++; }
  let risk = obs.length, S = 1, median = null; const curve = [];
  const marks = Array.from({ length: 21 }, (_, i) => R((i * 3 * 365.25) / 12)); let m = 0;
  let v = 0;
  for (const t of [...by.keys()].sort((a, b) => a - b)) {
    while (m < marks.length && marks[m] < t) { curve.push([m * 3, sig(S, 3), risk, sig(1.96 * S * Math.sqrt(v), 2)]); m++; }
    const [c, d] = by.get(t);
    if (d) { S *= 1 - d / risk; if (risk > d) v += d / (risk * (risk - d)); if (median === null && S <= 0.5) median = R(t / 30.44); }
    risk -= c + d;
  }
  return { n: obs.length, events: obs.filter((x) => x[1]).length, medianMonths: median, curve: curve.filter((c) => c[2] >= 30) };
}
const entryYear = (r) => { const a = r.s ? r.s.findIndex((v) => v >= 1e6) : -1; return a < 0 ? null : Number(iso(D0 + a * DAY).slice(0, 4)); };
const survival = {
  byListed: groupCohort(life, yearOf),
  byFirstTvl: groupCohort(life.filter((r) => r.s && r.first >= 0 && r.pk >= 1e4), (r) => iso(D0 + r.first * DAY).slice(0, 4)),
  total: cohort(life), deadFrom: protocols.filter((p) => p.deadFrom).length,
  km: {
    all: km(life), dataEndCensored: km(life, { endIsEvent: false }), relative99: km(life, { floor: (pk) => pk * 0.01 }), over10m: km(life.filter((r) => r.pk >= 1e7)),
    byEntry: Object.fromEntries([2020, 2021, 2022, 2023, 2024, 2025].map((y) => [y, km(life.filter((r) => entryYear(r) === y))])),
    byCat: Object.fromEntries(["借贷", "DEX", "收益与金库", "流动性质押", "永续与衍生品", "桥与包装币"].map((s) => [s, km(life.filter((r) => sectorOf.get(r.p.category) === s))])),
  },
};

const snap = {
  fetchedAt: started.toISOString().slice(0, 16) + "Z", dates: DATES, unit: "百万美元（另注明的除外）；null = 没有数据，不等于 0",
  source: "DeFiLlama 公开接口（api / stablecoins / coins.llama.fi）、CoinGecko 免费接口；manual 一节为公开报道",
  notes: {
    时间点: "存量取当天 00:00 UTC；流量取之前 30 个完整日（不含当天）。没有代币明细的小协议（TVL < 1,000 万美元），2026-12-24 用抓取时刻的实时值",
    "macro.tvl / chains.tvl": "DeFiLlama 默认口径：不含借出的钱、流动性质押、重复计算、桥、RWA",
    "macro.stables": "只算美元稳定币（peggedUSD）；chains.stables 与 stableTop 按各币自己的锚折成美元",
    "macro.fees30": "所有协议的用户付费合计，含稳定币发行方的储备利息（issuerFees30），不含链的 gas（见 chains.gas30）",
    "macro.dex30": "只算 Dexs 类别", "macro.perpOi": "只算 Derivatives 类别；2024 年收录的交易所很少，Hyperliquid 从 2024-12-24 才有数据，2024 年的数偏低，不能算增幅",
    "chains.units": "TVL ÷ 原生币价格；L2 用 ETH", appFees30: "该链上应用的费用，不含链自己的 gas",
    decomp: "Bennet 分解，逐个“协议×链×代币”算：价格效应 = 价差 × 两期平均数量，数量效应 = 数量差 × 两期平均价，两者相加 = to − from。from/to 是有可靠代币明细的部分；rest = TVL 总变化 − 价格 − 数量，是没有明细、说不清的部分；cover = 三个时间点的覆盖率（不到 60% 的不给结果）；noPrice 是只在一个时间点有价、全记入数量效应的部分；nowAtOldPrice = 现在的数量按旧价算，oldAtNowPrice = 旧的数量按现价算；mix = 有明细部分按币种分",
    topTvl: "父协议合并；剔除交易所、链、桥与包装币、策展与配置金库、质押服务等；永续交易所的自有桥算它的存款。含流动性质押与重复计算，clean 是去掉它们后的部分。late = 数据半路才开始收，之前不是 0",
    "topFees / topDex": "first = 该协议最早有数据的日子，days = 三个窗口里有数据的天数；days 不满 30 的不能直接比",
    sectors: "按 DeFiLlama 现在的类别标签回填历史；同一笔钱会在多个赛道重复出现，不要相加。live = TVL ≥ 100 万美元的条目数",
    survival: "deadUrl = DeFiLlama 标记官网失效（这类条目的网址字段一律为空），不等于合约停了，也没有日期；withTvl = 峰值 ≥ 1 万美元；down90/down99 = 现值比峰值低 90%/99% 以上；zero = 现值 < 1,000 美元。km 曲线每项为 [月, 存活率, 还在观察的个数, 95% 误差半宽]",
  },
  macro, stableTop, chains: chainsOut, chainTop, chainCounts, decomp, topTvl, topFees, topDex, topOi, fate, sectors: sectorsOut, survival, remarks: REMARKS, manual: MANUAL,
};
// 每个对象数组一行一项，既省空间又能看 diff
const text = JSON.stringify(snap, null, 1).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_, x) => `[${x.replace(/\s*\n\s*/g, " ")}]`).replace(/\n {4,}/g, " ");
writeFileSync(OUT, text + "\n");
console.log(`已写入，约 ${R(text.length / 1024)} KB；本次请求 ${sent} 个；代币明细 ${detail.size} 个协议`);
