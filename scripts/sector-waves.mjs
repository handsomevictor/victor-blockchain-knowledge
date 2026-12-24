// 抓取 31.9 节“赛道浪潮图”的月度数据，写入 src/data/sector-waves.json。
// 手动运行：node scripts/sector-waves.mjs   （不接入 build，不定时运行）
// 只读 DeFiLlama 公开接口（文档内的免费接口），不需要密钥；DEX 与稳定币直接取自 overview-snapshot.json。
import { readFileSync, writeFileSync } from "node:fs";

const OUT = new URL("../src/data/sector-waves.json", import.meta.url);
const snap = JSON.parse(readFileSync(new URL("../src/data/overview-snapshot.json", import.meta.url), "utf8"));
const FIRST = "2021-01", LAST = "2026-11"; // 只取完整的月份
const months = snap.macro.monthly.months.filter((m) => m >= FIRST && m <= LAST);
const page = (slug) => `https://defillama.com/protocol/${slug}`;

// from：从哪个月开始画。更早没有这种产品，或那时的数和这个赛道无关。
const SECTORS = [
  { id: "game", name: "链游", what: "Axie Infinity 一款游戏的手续费", kind: "fees", slugs: ["axie-infinity"], from: "2021-01" },
  { id: "nft", name: "NFT", what: "OpenSea 与 Blur 两家市场的手续费，含创作者版税", kind: "fees", slugs: ["opensea", "blur"], from: "2021-01" },
  { id: "social", name: "社交代币", what: "friend.tech 一个应用的手续费", kind: "fees", slugs: ["friend.tech-v1"], from: "2023-08" },
  { id: "rune", name: "铭文与符文", what: "比特币全网手续费，含普通转账", kind: "fees", slugs: ["bitcoin"], from: "2023-01" },
  { id: "ai", name: "AI 代理币", what: "Virtuals 一个平台的手续费", kind: "fees", slugs: ["virtuals-protocol"], from: "2024-10" },
  { id: "meme", name: "Meme 发射台", what: "pump.fun 一个平台的手续费", kind: "fees", slugs: ["pump.fun"], from: "2024-03" },
  { id: "rwa", name: "链上国债", what: "BUIDL 与 USYC 两只基金的利息收入", kind: "fees", slugs: ["blackrock-buidl", "circle-usyc"], from: "2023-07" },
  { id: "predict", name: "预测市场", what: "Kalshi 与 Polymarket 的成交额", kind: "dexs", slugs: ["kalshi", "polymarket"], from: "2021-01" },
];

async function daily(kind, slug) {
  const url = `https://api.llama.fi/summary/${kind}/${slug}?dataType=${kind === "fees" ? "dailyFees" : "dailyVolume"}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  const { totalDataChart } = await r.json();
  if (!totalDataChart?.length) throw new Error(`${url} 没有数据`);
  await new Promise((ok) => setTimeout(ok, 600));
  return totalDataChart;
}
const round = (x) => (x === 0 ? 0 : Number(x.toPrecision(4)));

const sectors = [];
for (const { slugs, kind, ...s } of SECTORS) {
  const sum = new Map();
  for (const slug of slugs) for (const [t, v] of await daily(kind, slug)) {
    const m = new Date(t * 1000).toISOString().slice(0, 7);
    sum.set(m, (sum.get(m) ?? 0) + (v ?? 0) / 1e6);
  }
  sectors.push({ ...s, flow: true, values: months.map((m) => (m < s.from ? null : round(sum.get(m) ?? 0))), src: slugs.map((x) => (x === "bitcoin" ? "https://defillama.com/chain/bitcoin" : page(x))) });
}
const own = (key) => months.map((m) => round(snap.macro.monthly[key][snap.macro.monthly.months.indexOf(m)]));
sectors.push({ id: "dex", name: "DEX", what: "全部去中心化交易所的现货成交额", from: FIRST, flow: true, values: own("dex"), src: ["https://defillama.com/dexs"] });
sectors.push({ id: "stable", name: "稳定币", what: "美元稳定币的流通量，每月 1 日", from: FIRST, flow: false, values: own("stables"), src: ["https://defillama.com/stablecoins"] });

writeFileSync(OUT, JSON.stringify({
  readAt: new Date().toISOString().slice(0, 10),
  unit: "百万美元；null = 还没有这种产品，或那时的数和这个赛道无关",
  source: "DeFiLlama 公开接口：summary/fees、summary/dexs 的日数据按 UTC 月相加；DEX 与稳定币取自 overview-snapshot.json",
  months, sectors,
}).replace(/(\{"id")/g, "\n$1") + "\n");
for (const s of sectors) {
  const v = s.values.map((x) => x ?? 0), p = Math.max(...v);
  console.log(s.id, months[v.indexOf(p)], p, "→", v.at(-1));
}
