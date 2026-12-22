// 协议图鉴：每个收录协议对应 DeFiLlama 的哪些条目，以及链名、类别名的对照。
// 抓取脚本、实时刷新、测试都读这里。手写的说明在 atlas.ts。
import type { LlamaRef } from "../widgets/atlas/extract.ts";

const parent = (p: string, o: Omit<LlamaRef, "parent"> = {}): LlamaRef => ({ parent: `parent#${p}`, ...o });
const slug = (...s: string[]): LlamaRef => ({ slugs: s });

export const LLAMA: Record<string, LlamaRef> = {
  // 借贷
  aave: parent("aave"),
  morpho: parent("morpho"),
  spark: parent("spark", { tvl: ["sparklend"], fees: ["sparklend"] }), // 只算借贷市场
  justlend: parent("justlend", { tvl: ["justlend-v1", "justlend-v2"], fees: ["justlend-v1", "justlend-v2"] }), // 不含 sTRX 质押
  kamino: parent("kamino-finance"),
  compound: parent("compound-finance"),
  venus: parent("venus-finance"),
  // DEX
  uniswap: parent("uniswap"),
  aero: parent("aero-protocol"),
  pancakeswap: parent("pancakeswap"),
  curve: parent("curve-finance"),
  orca: parent("orca"),
  raydium: parent("raydium"),
  meteora: parent("meteora"),
  ekubo: parent("ekubo", { tvl: ["ekubo"] }),
  // 聚合器
  jupiter: parent("jupiter", { volFrom: "aggregators" }),
  cowswap: { slugs: ["cowswap"], volFrom: "aggregators" },
  zerox: parent("0x-protocol", { volFrom: "aggregators" }),
  oneinch: parent("1inch", { volFrom: "aggregators" }),
  // 永续
  hyperliquid: parent("hyperliquid", { tvl: ["hyperliquid-bridge"], vol: ["hyperliquid-spot-orderbook"] }), // 用户存款都记在“桥”名下；Earn、HLP 的钱已含在内
  tradexyz: slug("trade[xyz]"),
  aster: parent("astherus", { tvl: ["aster-bridge", "apx-bridge"] }),
  variational: slug("variational"),
  lighter: parent("lighter", { tvl: ["lighter-bridge", "lighter-robinhood-perps"] }), // LLP 的钱已含在桥里
  gmx: parent("gmx"),
  dydx: parent("dydx"),
  // 流动性质押
  lido: parent("lido"),
  wbeth: slug("binance-staked-eth"),
  etherfi: parent("ether-fi", { tvl: ["ether.fi-stake"], fees: ["ether.fi-stake"], vol: [] }), // 只算质押部分，不含借贷、金库、支付卡
  rocketpool: slug("rocket-pool"),
  sanctum: parent("sanctum"),
  jito: parent("jito", { tvl: ["jito-liquid-staking"] }),
  kinetiq: parent("kinetiq", { tvl: ["kinetiq-khype", "kinetiq-kmhype", "kinetiq-launch"] }),
  // 再质押
  eigencloud: slug("eigencloud"),
  kelp: parent("kelp-dao", { tvl: ["kelp"] }),
  symbiotic: slug("symbiotic"),
  babylon: slug("babylon-protocol"),
  // 稳定币
  tether: { slugs: ["tether"], tvl: [], stables: ["1"] },
  circle: parent("circle", { tvl: [], fees: ["circle-usdc"], stables: ["2"] }),
  sky: parent("maker", { tvl: ["sky-lending"], stables: ["209", "5"] }), // USDS + DAI
  ethena: parent("ethena", { tvl: ["ethena-usde"], stables: ["146"] }),
  liquity: parent("liquity", { stables: ["8", "269"] }), // LUSD + BOLD
  // 收益与金库
  pendle: parent("pendle"),
  convex: slug("convex-finance"),
  yearn: parent("yearn"),
  steakhouse: slug("steakhouse-financial"),
  // 预测市场
  polymarket: parent("polymarket", { tvl: ["polymarket-international"], fees: ["polymarket-international", "polymarket-combos"], vol: ["polymarket-international"], oi: ["polymarket-international"] }), // 只算国际站（链上）
  kalshi: slug("kalshi"),
  predictfun: slug("predict-fun"),
  // 发射台
  pump: parent("pump", { vol: ["pump.fun", "pumpswap"] }),
  flap: slug("flap-sh"),
  pons: parent("pons"),
  // 跨链
  layerzero: parent("layerzero", { tvl: ["layerzero-v2"] }),
  wormhole: slug("portal"),
  across: slug("across"),
  lifi: { slugs: ["li.fi-bridge-aggregator", "li.fi-dex-aggregator"], volFrom: "aggregators" },
  // RWA
  securitize: parent("securitize"),
  ondo: parent("ondo-finance", { fees: ["ondo-yield-assets", "ondo-global-markets"] }),
  maple: parent("maple-finance"),
  // 预言机
  chainlink: parent("chainlink", { tvl: [] }),
  pyth: parent("pyth", { tvl: [] }),
};

/** 链：id → 中文名、DeFiLlama 各接口里的名字。inMix 的链会出现在“一条链的构成”里。 */
export type ChainDef = { label: string; tvlKey?: string; chainsKey?: string; inMix?: boolean };
export const CHAINS: Record<string, ChainDef> = {
  ethereum: { label: "以太坊", tvlKey: "Ethereum", chainsKey: "Ethereum", inMix: true },
  solana: { label: "Solana", tvlKey: "Solana", chainsKey: "Solana", inMix: true },
  base: { label: "Base", tvlKey: "Base", chainsKey: "Base", inMix: true },
  tron: { label: "TRON", tvlKey: "Tron", chainsKey: "Tron", inMix: true },
  bnb: { label: "BNB Chain", tvlKey: "Binance", chainsKey: "BSC", inMix: true },
  hyperliquid: { label: "Hyperliquid", tvlKey: "Hyperliquid L1", chainsKey: "Hyperliquid L1", inMix: true },
  arbitrum: { label: "Arbitrum", tvlKey: "Arbitrum", chainsKey: "Arbitrum", inMix: true },
  robinhood: { label: "Robinhood Chain", tvlKey: "Robinhood Chain", chainsKey: "Robinhood Chain", inMix: true },
  monad: { label: "Monad", tvlKey: "Monad", chainsKey: "Monad", inMix: true },
  polygon: { label: "Polygon", tvlKey: "Polygon", chainsKey: "Polygon", inMix: true },
  sui: { label: "Sui", tvlKey: "Sui", chainsKey: "Sui", inMix: true },
  starknet: { label: "Starknet", tvlKey: "Starknet", chainsKey: "Starknet", inMix: true },
  bitcoin: { label: "比特币", tvlKey: "Bitcoin" },
  optimism: { label: "OP Mainnet" },
  own: { label: "自己的链" },
  offchain: { label: "链下平台" },
};

/** DeFiLlama 的英文类别 → 中文。没列出的照原文显示。 */
export const LLAMA_CATS: Record<string, string> = {
  Lending: "借贷", Dexs: "DEX", "Liquid Staking": "流动性质押", "Liquid Restaking": "流动性再质押", Restaking: "再质押", Bridge: "跨链桥与包装币",
  "Canonical Bridge": "官方桥", "Cross Chain Bridge": "跨链转账", "Staking Pool": "质押服务", "Basis Trading": "对冲型稳定币", CDP: "抵押稳定币（CDP）",
  "CDP Manager": "CDP 管理", "Risk Curators": "金库策展", "Onchain Capital Allocator": "资金配置", Yield: "收益", "Yield Aggregator": "收益聚合",
  RWA: "现实资产（RWA）", Derivatives: "永续与衍生品", "Prediction Market": "预测市场", Launchpad: "发射台", "DEX Aggregator": "聚合器",
  "Stablecoin Issuer": "稳定币发行", "Stablecoin Wrapper": "稳定币包装", "Restaked BTC": "再质押 BTC", "Anchor BTC": "包装 BTC", "Decentralized BTC": "包装 BTC（去中心化）",
  Privacy: "隐私", Chain: "链", Options: "期权", "Options Vault": "期权金库", "Token Locker": "锁仓工具", "Liquidity Manager": "流动性管理", Farm: "挖矿",
  "Crypto Card Issuer": "加密支付卡", Payments: "支付", "Leveraged Farming": "杠杆挖矿", Insurance: "保险", Indexes: "指数", CeDeFi: "中心化理财",
  "Collateral Markets": "抵押市场", "OTC Marketplace": "场外交易", "Uncollateralized Lending": "无抵押借贷", Synthetics: "合成资产", Interface: "前端入口",
  Services: "服务", Oracle: "预言机", "Dual-Token Stablecoin": "双币稳定币", "Algo-Stables": "算法稳定币", Treasury: "国库", "Governance Incentives": "治理激励", DOR: "链上利率", 其他: "其他",
};
export const catZh = (c: string) => LLAMA_CATS[c] ?? c;
/** DeFiLlama 的链名 → 本书的叫法。没列出的照原文显示。 */
export const chainZh = (c: string) => Object.values(CHAINS).find((x) => x.tvlKey === c)?.label ?? c;
