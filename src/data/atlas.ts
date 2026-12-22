// 第 27 章《项目图鉴》的手写说明：每个协议一句话、代币用途、去哪一章细看。
// 数字不写在这里（见 atlas-snapshot.json）；事实核实截至 2026-12，来源在 atlas-sources.ts，显示在 27.5 节。
import type { Entry, MetricKey } from "../widgets/atlas/logic.ts";
import { LLAMA } from "./atlas-refs.ts";

export type CatDef = { id: string; label: string; metric: MetricKey };
export const CATS: CatDef[] = [
  { id: "lending", label: "借贷", metric: "tvl" },
  { id: "dex", label: "DEX", metric: "vol" },
  { id: "agg", label: "聚合器", metric: "vol" },
  { id: "perp", label: "永续", metric: "oi" },
  { id: "lst", label: "流动性质押", metric: "tvl" },
  { id: "restake", label: "再质押", metric: "tvl" },
  { id: "stable", label: "稳定币", metric: "supply" },
  { id: "yield", label: "收益与金库", metric: "tvl" },
  { id: "predict", label: "预测市场", metric: "vol" },
  { id: "launch", label: "发射台", metric: "fees" },
  { id: "bridge", label: "跨链", metric: "tvl" },
  { id: "rwa", label: "现实资产（RWA）", metric: "fees" },
  { id: "oracle", label: "预言机", metric: "fees" },
];
export const METRIC_LABEL: Record<MetricKey, string> = { tvl: "TVL", vol: "30 天成交", oi: "持仓量", supply: "流通量", fees: "30 天费用" };

/** 代币用途。一个代币可以有几种。 */
export type UseKey = "gov" | "burn" | "buy" | "share" | "stake" | "ve" | "gas" | "perk" | "idle" | "none";
export const USES: Record<UseKey, { short: string; label: string; plain: string }> = {
  gov: { short: "投票", label: "治理投票", plain: "对参数、国库、升级投票" },
  burn: { short: "回购销毁", label: "用收入回购并销毁", plain: "协议拿收入买币，买到的永久销毁，总量变少" },
  buy: { short: "回购留存", label: "用收入回购，放进国库或储备", plain: "买到的币还在，只是换了口袋，将来可能再用" },
  share: { short: "质押分钱", label: "质押或锁仓后分到收入", plain: "协议收入直接发给质押者，或先买成代币再发给他们" },
  stake: { short: "质押拿奖励", label: "质押拿奖励（主要不是来自收入）", plain: "奖励多半是新发的币或早就留好的份额，也可能要承担兜底损失" },
  ve: { short: "长期锁仓", label: "锁得久、权力大（ve 及其变体）", plain: "锁仓换投票权，决定代币奖励投给哪个池子" },
  gas: { short: "付费与安全", label: "付 gas、付服务费或保证网络安全", plain: "用这个网络就得花它，或验证者必须押它" },
  perk: { short: "折扣门票", label: "手续费折扣、参与资格", plain: "持有或质押后，费率更低，或能参加某些活动" },
  idle: { short: "用途不明或退场", label: "用途闲置、正在退场，或官方还没公布", plain: "代币还在，但现在基本没有可用的功能" },
  none: { short: "无", label: "没有代币，或没有查到", plain: "赚的钱归公司；你只能用，不能“持有它的一部分”" },
};

type See = { label: string; path: string };
export type Protocol = Entry & { uses: UseKey[]; tokenNote: string; see: See[]; site: string; note?: string };

const C = "chains/", P = "protocols/";
const S = {
  l2: { label: "13.7 L2 地图", path: `${C}13-scaling-l2/07-l2-map/` },
  hl: { label: "第 15 章 Hyperliquid", path: `${C}15-hyperliquid/` },
  hype: { label: "15.8 HYPE", path: `${C}15-hyperliquid/08-hype/` },
  hips: { label: "15.7 HIP", path: `${C}15-hyperliquid/07-hyperevm-hips/` },
  cosmos: { label: "16.4 Cosmos", path: `${C}16-other-chains/04-cosmos-modular/` },
  btc: { label: "16.7 比特币生态", path: `${C}16-other-chains/07-bitcoin-ecosystem/` },
  asset: { label: "17.2 资产怎样过桥", path: `${C}17-bridges-oracles/02-asset-transfer/` },
  msg: { label: "17.3 跨链消息", path: `${C}17-bridges-oracles/03-messaging/` },
  oracle: { label: "17.5 预言机", path: `${C}17-bridges-oracles/05-oracles/` },
  bridgeUse: { label: "17.8 跨链清单", path: `${C}17-bridges-oracles/08-user-checklist/` },
  revenue: { label: "18.6 协议怎么赚钱", path: `${P}18-chains-and-protocols/06-revenue/` },
  value: { label: "19.5 代币价值", path: `${P}19-tokens-tokenomics/05-value-accrual/` },
  ve: { label: "19.6 ve 模型", path: `${P}19-tokens-tokenomics/06-ve-model/` },
  cl: { label: "20.4 集中流动性", path: `${P}20-dex/04-concentrated-liquidity/` },
  ss: { label: "20.5 StableSwap", path: `${P}20-dex/05-stableswap/` },
  v4: { label: "20.6 v4 与 Ekubo", path: `${P}20-dex/06-v4-ekubo/` },
  agg: { label: "20.7 聚合器与 Solana", path: `${P}20-dex/07-aggregators-solana/` },
  intent: { label: "20.8 意图与 MEV", path: `${P}20-dex/08-intents-mev/` },
  dexmap: { label: "20.9 DEX 现状", path: `${P}20-dex/09-landscape/` },
  perpArch: { label: "21.4 永续的三种架构", path: `${P}21-perpetuals/04-architectures/` },
  perpLp: { label: "21.6 LP 当对手方", path: `${P}21-perpetuals/06-lp-counterparty/` },
  perpMap: { label: "21.8 永续现状", path: `${P}21-perpetuals/08-landscape-risks/` },
  pools: { label: "22.5 资金池与隔离市场", path: `${P}22-lending/05-pools-vs-markets/` },
  kamino: { label: "22.6 Kamino", path: `${P}22-lending/06-kamino/` },
  lendMap: { label: "22.8 借贷现状", path: `${P}22-lending/08-landscape-risks/` },
  fiat: { label: "23.2 法币储备型", path: `${P}23-stablecoins/02-fiat-backed/` },
  cdp: { label: "23.3 超额抵押型", path: `${P}23-stablecoins/03-cdp/` },
  synth: { label: "23.4 对冲型", path: `${P}23-stablecoins/04-synthetic/` },
  yieldS: { label: "23.7 收益从哪来", path: `${P}23-stablecoins/07-yield/` },
  lido: { label: "24.4 Lido 与 ETH LST", path: `${P}24-staking-restaking/04-lido-eth-lst/` },
  lstOther: { label: "24.5 Solana 与其他 LST", path: `${P}24-staking-restaking/05-solana-other-lst/` },
  restake: { label: "24.6 再质押", path: `${P}24-staking-restaking/06-restaking/` },
  lrt: { label: "24.7 LRT 与积分", path: `${P}24-staking-restaking/07-lrt-points/` },
  pmBook: { label: "25.3 订单簿", path: `${P}25-prediction-markets/03-order-book/` },
  pmRes: { label: "25.5 谁来判定", path: `${P}25-prediction-markets/05-resolution/` },
  pmMap: { label: "25.7 平台与规模", path: `${P}25-prediction-markets/07-platforms/` },
  curve: { label: "26.2 联合曲线", path: `${P}26-meme-launchpads/02-bonding-curve/` },
  launchMap: { label: "26.7 发射台现状", path: `${P}26-meme-launchpads/07-landscape/` },
} satisfies Record<string, See>;

type In = Omit<Protocol, "llama" | "metric" | "alias" | "token"> & { alias?: string[]; token?: string; metric?: MetricKey };
const RAW: In[] = [
  // ---------- 借贷 ----------
  { id: "aave", name: "Aave", cat: "lending", chains: ["ethereum", "base", "arbitrum", "monad"], what: "最大的链上借贷。大家把钱存进同一个池子，借款人押上更值钱的东西来借。", token: "AAVE", uses: ["gov", "stake"], tokenNote: "投票；也可以质押进安全模块拿奖励，并承担兜底责任。用收入回购 AAVE 的计划 2026-04-19 起暂停。2026-06 有媒体报道新的自动回购已上线，但治理论坛里没有恢复的记录，2026-12-22 的报道仍写暂停。", see: [S.pools, S.lendMap, S.revenue], site: "aave.com" },
  { id: "morpho", name: "Morpho", cat: "lending", chains: ["ethereum", "base", "robinhood", "arbitrum", "monad"], what: "一个抵押品配一个借出币，各自独立成市场；上面再由策展人把存款分配到各个市场。", token: "MORPHO", uses: ["gov"], tokenNote: "只有投票。协议抽成的开关一直关着，所以协议收入是 0；2026-12 联合创始人说会发起讨论，还没有正式提案。", see: [S.pools, S.lendMap], site: "morpho.org" },
  { id: "spark", name: "Spark", alias: ["SparkLend"], cat: "lending", chains: ["ethereum"], what: "Sky（原 Maker）体系里的借贷市场，另有储蓄产品，还替 Sky 把资金分配到别的协议。", token: "SPK", uses: ["gov", "stake", "buy"], tokenNote: "投票；质押后领 SPK。协议用收入回购 SPK。新规则刚通过：官方文档写明，每月把上个月回购的 70% 发给质押者；据报道其余 30% 销毁，2026-12-10 投票通过，第一次按新规则发放要等 12 月的活动结束。", see: [S.lendMap, S.cdp], site: "spark.finance", note: "只算借贷市场 SparkLend，不含储蓄和资金分配（这两块另有约 27 亿）。" },
  { id: "justlend", name: "JustLend", cat: "lending", chains: ["tron"], what: "TRON 上最大的借贷协议，TRON 上的 USDT、TRX 存借大多在这里。", token: "JST", uses: ["gov"], tokenNote: "锁定后投票。协议净收入曾按季度回购 JST 并销毁，共五轮；2026-10 第五轮结束后第一阶段完成，新规则待公布，所以现在不算“正在运行”。", see: [S.lendMap], site: "justlend.org", note: "只算借贷，不含同一团队的 TRX 质押（约 27.6 亿）。" },
  { id: "kamino", name: "Kamino", cat: "lending", chains: ["solana"], what: "Solana 上的主要借贷协议之一，还有自动管理的流动性金库，常被用来循环放大质押收益。", token: "KMNO", uses: ["stake"], tokenNote: "质押后拿奖励和积分加成。没有回购、销毁或分红；基金会 2026-11 声明，收入归基金会，持币人对收入没有请求权。持币人能否真正投票，各方说法不一。", see: [S.kamino, S.lendMap], site: "kamino.com" },
  { id: "compound", name: "Compound", cat: "lending", chains: ["ethereum", "arbitrum", "base", "optimism"], what: "老牌借贷，2020 年靠“存借就发币”带火了 DeFi。第三版改成一个市场只借出一种币，各市场互相隔开。", token: "COMP", uses: ["gov"], tokenNote: "只有投票，可以委托给别人。2024 年提出过把每年新增储备的三成分给质押者的方案（stCOMP），本书没有查到已经上线。", see: [S.pools, S.lendMap], site: "compound.xyz" },
  { id: "venus", name: "Venus", cat: "lending", chains: ["bnb"], what: "BNB Chain 上的主要借贷协议，设计接近 Aave 的共用资金池。", token: "XVS", uses: ["gov", "stake", "perk"], tokenNote: "投票；质押拿 XVS 奖励。2026-07 起质押金库不再分到 BNB Chain 上的协议收入，改为补贴 Prime：质押排在前列的用户才能拿。", see: [S.lendMap], site: "venus.io" },

  // ---------- DEX ----------
  { id: "uniswap", name: "Uniswap", cat: "dex", chains: ["ethereum", "base", "robinhood", "arbitrum", "bnb", "polygon", "monad"], what: "成交最多的 DEX。谁都能建池子，价格由公式定；v3 把钱集中在一段价格里，v4 允许给池子加插件。", token: "UNI", uses: ["gov", "burn"], tokenNote: "投票。2025-12 底起打开费用开关，协议抽到的那部分手续费只用来销毁 UNI。", see: [S.cl, S.v4, S.revenue], site: "uniswap.org" },
  { id: "aero", name: "Aero", alias: ["Aerodrome", "Velodrome"], cat: "dex", chains: ["base", "ethereum", "optimism", "robinhood"], what: "Base 上最大的 DEX。2026-10 由 Aerodrome 和 Velodrome 合并而成。", token: "AERO", uses: ["ve", "share"], tokenNote: "质押成 sAERO（取代旧的 veAERO），由你决定代币奖励投给哪些池子，并只分到这些池子的手续费。", see: [S.ve, S.dexmap], site: "aero.xyz" },
  { id: "pancakeswap", name: "PancakeSwap", alias: ["Pancake", "薄饼"], cat: "dex", chains: ["bnb", "ethereum", "base", "robinhood", "arbitrum"], what: "BNB Chain 上最大的 DEX，也做彩票、预测等小产品。2026-11-18 品牌改名为 Pancake。", token: "CAKE", uses: ["burn", "perk"], tokenNote: "现货手续费的 15%–23% 拿去买 CAKE 销毁，总量上限 4 亿枚。持有 CAKE 可以参加新币发售。原来的锁仓 veCAKE 2025-04 已停用。", see: [S.dexmap], site: "pancake.xyz" },
  { id: "curve", name: "Curve", cat: "dex", chains: ["ethereum", "arbitrum"], what: "专做价格接近的币（稳定币之间、ETH 和它的质押凭证之间），大额也几乎不滑点。", token: "CRV", uses: ["gov", "ve", "share"], tokenNote: "锁成 veCRV（最长 4 年）：投票决定 CRV 奖励投给哪些池子，并每周分到以 crvUSD 支付的手续费。", see: [S.ss, S.ve], site: "curve.finance" },
  { id: "orca", name: "Orca", cat: "dex", chains: ["solana"], what: "Solana 上成交最多的公开 DEX，主打集中流动性。2026-10 宣布与借贷协议 Loopscale 合并。", token: "ORCA", uses: ["gov", "share"], tokenNote: "质押得 xORCA，协议用一部分手续费买 ORCA 放进去，兑换率慢慢上升。据报道，这部分 2026-10-30 起从 40% 降到 10%。", see: [S.agg, S.dexmap], site: "orca.so" },
  { id: "raydium", name: "Raydium", cat: "dex", chains: ["solana"], what: "Solana 的老牌 DEX，池子种类最全；它的 LaunchLab 还给别人当发射台的底座。", token: "RAY", uses: ["buy", "stake"], tokenNote: "交易手续费的 12% 用来回购 RAY，买到的由协议地址持有。质押可以拿 RAY 奖励。", see: [S.agg, S.launchMap], site: "raydium.io" },
  { id: "meteora", name: "Meteora", cat: "dex", chains: ["solana"], what: "Solana 的 DEX，把价格切成一格一格放钱，波动大时自动提高手续费；很多新币在这里开池。", token: "MET", uses: ["share"], tokenNote: "2026-07 起试点：按月把一部分池子协议费（以 USDC 支付）分给质押者；但据报道，第 4 期起还要求当期新开的 DLMM 仓位赚到至少 10 美元手续费，只质押、不做市的人分不到。团队也不定期回购。能否投票，说法不一。", see: [S.agg], site: "meteora.ag" },
  { id: "ekubo", name: "Ekubo", cat: "dex", chains: ["starknet", "ethereum", "arbitrum", "robinhood"], what: "Starknet 上的主导 DEX，也部署到以太坊等 EVM 链。价格档切得极细，核心合约把所有池子放在一起。", token: "EKUBO", uses: ["gov", "buy"], tokenNote: "质押后投票，没有收益，也不锁定。协议收入用来回购 EKUBO，归 DAO 所有。", see: [S.v4, S.dexmap], site: "ekubo.org" },

  // ---------- 聚合器 ----------
  { id: "jupiter", name: "Jupiter", alias: ["朱庇特", "JupSOL", "Jupiter Lend"], cat: "agg", chains: ["solana"], what: "Solana 上的兑换总入口：替你在所有池子里比价、拆单。现在也做借贷、永续、质押和稳定币。", token: "JUP", uses: ["gov", "stake", "buy"], tokenNote: "质押后才能投票，每季度从预留份额里分 5,000 万 JUP（不是协议收入）。链上收入的一半用来回购 JUP，长期持有。", see: [S.agg, S.perpLp, S.lendMap], site: "jup.ag", note: "TVL 是旗下借贷、永续、JupSOL 等相加，JupSOL 又常被存进它自己的借贷，会算两遍。" },
  { id: "cowswap", name: "CoW Swap", alias: ["CoW Protocol"], cat: "agg", chains: ["ethereum", "base", "arbitrum", "bnb", "solana"], what: "你只签“我想换多少”，由一群求解者竞价替你成交，撮合得上就直接对换，不容易被夹。", token: "COW", uses: ["gov", "buy"], tokenNote: "投票。DAO 会定期回购 COW，据公开资料用来给求解者发奖励。", see: [S.intent], site: "cow.fi" },
  { id: "zerox", name: "0x", alias: ["Matcha", "0x Protocol"], cat: "agg", chains: ["ethereum", "base", "arbitrum", "bnb", "polygon"], what: "给钱包和应用用的兑换接口：很多应用里的“兑换”按钮，背后就是它。自家网页叫 Matcha。", token: "ZRX", uses: ["idle"], tokenNote: "官方说治理处于休眠状态，旧的质押计划也已退役，只能取回。", see: [S.agg], site: "0x.org" },
  { id: "oneinch", name: "1inch", cat: "agg", chains: ["ethereum", "bnb", "base", "arbitrum", "polygon"], what: "以太坊系最早出名的聚合器：拆单找最优价，也有免 gas 的意图模式（Fusion）。", token: "1INCH", uses: ["gov"], tokenNote: "锁仓换投票权，锁得越久越多，提前退出要罚。把票委托给求解者赚奖励的功能 2026-11-11 已停用。", see: [S.agg, S.intent], site: "1inch.com" },

  // ---------- 永续 ----------
  { id: "hyperliquid", name: "Hyperliquid", alias: ["HL", "HyperCore"], cat: "perp", chains: ["hyperliquid"], what: "最大的链上永续交易所，自己建了一条链来跑订单簿；也有现货、借贷和结果市场。", token: "HYPE", uses: ["burn", "stake", "gas", "perk"], tokenNote: "手续费的绝大部分自动买 HYPE，视同销毁。质押 HYPE 保证链的安全、拿增发奖励，还能减手续费（最多 40%）；HyperEVM 上付 gas 也用它。", see: [S.hl, S.hype, S.perpMap], site: "hyperliquid.xyz", note: "TVL 是用户存进来的 USDC 等，DeFiLlama 记在“Hyperliquid 桥”名下；Earn 和 HLP 里的钱来自这笔存款，不再重复加。持仓量只算主市场。" },
  { id: "tradexyz", name: "trade[XYZ]", alias: ["XYZ", "HIP-3"], cat: "perp", chains: ["hyperliquid"], what: "在 Hyperliquid 上开设美股、指数、商品等永续市场的团队：引擎是 Hyperliquid 的，市场是它的。", uses: ["none"], tokenNote: "没有代币，也没有公布积分计划（第三方说法，2026-10）。", see: [S.hips, S.perpMap], site: "trade.xyz" },
  { id: "aster", name: "Aster", cat: "perp", chains: ["bnb", "ethereum", "arbitrum", "solana"], what: "BNB Chain 阵营的永续交易所，订单簿和高杠杆的预言机池两种模式都有。", token: "ASTER", uses: ["share", "ve", "stake"], tokenNote: "官方文档：2026-06 起平台费的 99% 每天买 ASTER，分给锁仓者（最长 208 周）；同时从储备里等量销毁。锁仓者另有增发奖励。", see: [S.perpArch, S.perpMap], site: "asterdex.com" },
  { id: "variational", name: "Variational", alias: ["Omni"], cat: "perp", chains: ["arbitrum"], what: "询价式永续：你要价，它的金库报价当对手方，再去别的交易所对冲。不收手续费，赚的是价差。", uses: ["none"], tokenNote: "计划中的代币 VAR 还没发行：官方路线图上这一项仍未完成。", see: [S.perpArch, S.perpMap], site: "variational.io" },
  { id: "lighter", name: "Lighter", cat: "perp", chains: ["ethereum", "robinhood"], what: "以太坊上的 ZK rollup 永续交易所：每批撮合和清算都附数学证明，普通账户手续费为 0。", token: "LIT", uses: ["burn", "share", "stake", "perk"], tokenNote: "质押拿约 6% 的奖励和一部分费用收入，还能减手续费、换取存进做市金库的额度。用手续费回购 LIT；据报道，2026 年三季度起买到的全部销毁。", see: [S.perpArch, S.perpMap], site: "lighter.xyz", note: "TVL 不再重复加做市金库 LLP，它的钱已在存款桥里。" },
  { id: "gmx", name: "GMX", cat: "perp", chains: ["arbitrum", "solana"], what: "预言机定价的永续：交易者和一池子资金对赌，存钱的人赚手续费，也承担对手方风险。", token: "GMX", uses: ["gov", "buy"], tokenNote: "投票。协议费的 27% 用来回购 GMX，但 2026-03 起不再发给质押者，先堆在国库，等币价到 90 美元再分。2026-10 起解除质押要等 180 天。", see: [S.perpArch, S.perpLp], site: "gmx.io" },
  { id: "dydx", name: "dYdX", cat: "perp", chains: ["own"], what: "老牌订单簿永续，2023 年搬到自己的 Cosmos 链上。规模这两年一直在缩小。", token: "DYDX", uses: ["gov", "share", "gas"], tokenNote: "投票；质押保证链的安全，并分到一小部分手续费。2025-11 起收入的 75% 用于回购（买回后拿去质押，不销毁），但 2026-10-29 起暂停。", see: [S.cosmos, S.perpArch], site: "dydx.xyz" },

  // ---------- 流动性质押 ----------
  { id: "lido", name: "Lido", alias: ["stETH", "wstETH"], cat: "lst", chains: ["ethereum"], what: "最大的流动性质押：存 ETH 拿 stETH，照样吃质押收益，同时还能拿 stETH 去别处用。", token: "LDO", uses: ["gov"], tokenNote: "投票；stETH 持有人另有否决权。质押收益不分给 LDO。2026-08 上线自动回购：年收入超过 4,000 万美元的部分才拿一半去买，买回进国库；截至 2026-12 还没达到门槛。", see: [S.lido, S.restake], site: "lido.fi" },
  { id: "wbeth", name: "币安质押 ETH", alias: ["WBETH", "wBETH", "Binance"], cat: "lst", chains: ["ethereum", "bnb"], what: "币安替你质押 ETH，给你凭证 WBETH。方便，但钱和验证者都由币安管。", uses: ["none"], tokenNote: "WBETH 是存款凭证，不是治理代币：它的价值就是里面的 ETH 加上攒下的质押收益。", see: [S.lido], site: "www.binance.com" },
  { id: "etherfi", name: "ether.fi", alias: ["eETH", "weETH"], cat: "lst", chains: ["ethereum", "base", "arbitrum"], what: "存 ETH 拿 weETH。靠再质押起家，2026 年已把再质押从 weETH 里拆出去；还做了一张加密支付卡。", token: "ETHFI", uses: ["gov"], tokenNote: "投票。官方文档写提款费和部分收入用来回购、分给质押者；2026-09 又通过一套新规则，改为部分留在国库、部分当返现。实际执行到哪一步，本书没能核实：DeFiLlama 记录最近 30 天给持有人的回购是 0。", see: [S.lrt, S.lido], site: "www.ether.fi", note: "TVL、费用、收入都只算质押部分，不含借贷、金库和支付卡。" },
  { id: "rocketpool", name: "Rocket Pool", alias: ["rETH"], cat: "lst", chains: ["ethereum"], what: "人人都能当节点的质押池：运营者自己也要押 ETH，出错先扣他的。凭证叫 rETH。", token: "RPL", uses: ["gov", "share", "stake"], tokenNote: "主要给节点运营者用：质押 RPL 才有投票权，并分走 9% 的 ETH 收入，另有增发奖励。不跑节点的普通持有人拿不到。", see: [S.lido], site: "rocketpool.net" },
  { id: "sanctum", name: "Sanctum", alias: ["CLOUD", "INF"], cat: "lst", chains: ["solana"], what: "让 Solana 上几百种小质押凭证互相兑换、随时换回 SOL 的底层，也帮别人发自己的凭证。", token: "SANC", uses: ["gov"], tokenNote: "2026-09 由 CLOUD 改名。用决策市场（押注哪个方案更好）代替一币一票。质押已永久停止；2026 年销毁过两次，官方明说没有固定的回购计划。", see: [S.lstOther], site: "www.sanctum.so" },
  { id: "jito", name: "Jito", alias: ["jitoSOL"], cat: "lst", chains: ["solana"], what: "Solana 最大的质押凭证 jitoSOL，把 MEV 小费也分给持有人；验证者用的出块软件也是它做的。", token: "JTO", uses: ["gov", "buy", "share"], tokenNote: "投票；质押分到小费里极小的一份（0.15%）。2026-07 投票决定：新交易平台 JTX 归 DAO 的收入全部用来回购销毁；据 DeFiLlama 的说明，买回的 JTO 目前还放在 DAO 钱包里，没有销毁，金额也很小。", see: [S.lstOther], site: "www.jito.network", note: "TVL 只算 jitoSOL；费用含 MEV 小费。" },
  { id: "kinetiq", name: "Kinetiq", alias: ["kHYPE"], cat: "lst", chains: ["hyperliquid"], what: "Hyperliquid 上最大的质押凭证：存 HYPE 拿 kHYPE。也做 HIP-3 市场和自己的二层网络。", token: "KNTQ", uses: ["burn", "perk"], tokenNote: "官方文档：协议收入的 70% 用来回购 KNTQ，并送进不能再动的援助基金。质押可得邀请返佣和铸造额度；投票是否已启用，说法不一。", see: [S.lstOther], site: "kinetiq.xyz", note: "TVL 只算质押凭证，不含它的二层桥和理财。" },

  // ---------- 再质押 ----------
  { id: "eigencloud", name: "EigenCloud", alias: ["EigenLayer", "EigenDA"], cat: "restake", chains: ["ethereum"], what: "原名 EigenLayer：让质押过的 ETH 再给别的服务当保证金，多拿一份报酬。2026-12 宣布收缩、转向 AI。", token: "EIGEN", uses: ["stake"], tokenNote: "质押给服务作担保，拿增发奖励，2026-03 起奖励减了 75%。2026-12 的草案提议停止增发，还没有通过。", see: [S.restake], site: "www.eigencloud.xyz" },
  { id: "kelp", name: "Kelp", alias: ["rsETH", "KernelDAO", "Kelp DAO"], cat: "restake", chains: ["ethereum"], what: "把再质押做成可转让的凭证 rsETH。2026-04 跨链配置被攻破，被盗约 2.9 亿美元，支撑后来补足。", token: "KERNEL", uses: ["idle"], tokenNote: "KernelDAO 旗下各产品共用 KERNEL。白皮书写了投票和作担保，官网投票入口仍标“即将上线”，本书没查到已启用的用途。", see: [S.lrt], site: "kerneldao.com" },
  { id: "symbiotic", name: "Symbiotic", cat: "restake", chains: ["ethereum"], what: "和 EigenLayer 同类，接受更多种抵押品。2026-07 正式改称“抵押市场”，不再以再质押为主。", uses: ["none"], tokenNote: "没有查到已发行的代币。", see: [S.restake], site: "symbiotic.fi", note: "DeFiLlama 把它归在“抵押市场”。" },
  { id: "babylon", name: "Babylon", cat: "restake", chains: ["bitcoin"], what: "让比特币留在自己的脚本里，替别的链当保证金。2026-11 团队提议停掉这项业务，转做比特币抵押。", token: "BABY", uses: ["gov", "gas", "stake"], tokenNote: "在它自己的链上投票、付 gas、质押拿增发奖励。停止比特币质押的升级截至 2026-12 还没有上链投票。", see: [S.btc, S.lstOther], site: "babylonlabs.io" },

  // ---------- 稳定币 ----------
  { id: "tether", name: "Tether", alias: ["USDT", "泰达"], cat: "stable", chains: ["ethereum", "tron", "bnb", "solana"], what: "发行 USDT，最大的稳定币。你给它美元，它拿去买短期美债，利息归公司。", uses: ["none"], tokenNote: "没有平台代币。USDT 是产品，不是股份：持有人不分利息，也没有投票权。", see: [S.fiat, S.revenue], site: "tether.to" },
  { id: "circle", name: "Circle", alias: ["USDC", "Arc", "CCTP"], cat: "stable", chains: ["ethereum", "solana", "hyperliquid", "base", "arbitrum", "polygon"], what: "发行 USDC，第二大稳定币，每月公布储备。美国上市公司；自己的链 Arc 2026-09 上线。", uses: ["none"], tokenNote: "没有公开发行的代币，公司股票代码 CRCL。Arc 链的 ARC 代币已经铸造并预售过，但公众还拿不到；Arc 上付 gas 用的是 USDC。", see: [S.fiat, S.asset], site: "circle.com" },
  { id: "sky", name: "Sky", alias: ["MakerDAO", "Maker", "DAI", "USDS"], cat: "stable", chains: ["ethereum"], what: "原名 MakerDAO。押上抵押品铸出 USDS 和 DAI，是最老的去中心化稳定币。", token: "SKY", uses: ["gov", "share", "burn"], tokenNote: "投票；质押可以领 USDS 和 SKY。按 2026-08 起的规则，分给持有人的那部分收入，九成给质押者，一成回购销毁。", see: [S.cdp, S.yieldS], site: "sky.money" },
  { id: "ethena", name: "Ethena", alias: ["USDe", "sUSDe"], cat: "stable", chains: ["ethereum"], what: "发行 USDe：拿着加密资产，同时做空等量的永续，涨跌抵消，赚资金费。", token: "ENA", uses: ["gov"], tokenNote: "投票；质押成 sENA。用收入回购 ENA 的提案 2026-09 已通过，但要 USDe 达到 75 亿美元才启动，现在还没触发。", see: [S.synth, S.yieldS], site: "ethena.fi" },
  { id: "liquity", name: "Liquity", alias: ["LUSD", "BOLD"], cat: "stable", chains: ["ethereum"], what: "只收 ETH 类抵押品铸稳定币，合约几乎没有管理员能改：v1 发 LUSD，v2 发 BOLD。", token: "LQTY", uses: ["share", "gov"], tokenNote: "质押后分到 v1 的费用（LUSD 和 ETH），并投票决定 v2 收入的 25% 补贴哪些流动性。", see: [S.cdp], site: "liquity.org" },

  // ---------- 收益与金库 ----------
  { id: "pendle", name: "Pendle", cat: "yield", chains: ["ethereum", "monad", "arbitrum", "bnb", "base", "hyperliquid"], what: "把生息资产拆成“本金”和“未来收益”两半分开卖：买本金锁定固定利率，买收益押利率上涨。", token: "PENDLE", uses: ["gov", "share"], tokenNote: "质押成 sPENDLE（退出等 14 天，或付 5% 马上走）。协议费的 80% 用来回购 PENDLE，发给参与投票的质押者。旧的锁仓 vePENDLE 2026-01 起停止新锁。", see: [S.yieldS, S.lrt], site: "pendle.finance" },
  { id: "convex", name: "Convex", cat: "yield", chains: ["ethereum"], what: "把大家的 CRV 集中起来永久锁仓，让小户也能拿到 Curve 的加成奖励。约占 veCRV 的一半以上。", token: "CVX", uses: ["ve", "gov", "share"], tokenNote: "锁 16 周后投票，决定 Convex 手里那一大把 veCRV 投给谁；质押可以分到一部分抽成。", see: [S.ve], site: "convexfinance.com" },
  { id: "yearn", name: "Yearn", alias: ["yVault"], cat: "yield", chains: ["ethereum", "base", "arbitrum"], what: "最早的自动收益金库：你存币，策略合约替你在各处找利息。", token: "YFI", uses: ["gov", "share"], tokenNote: "质押成 stYFI 后分到协议收入的约 90%（以生息的 USDC 份额支付；治理可以改这个比例），并保留投票权。旧的 veYFI 已弃用。", see: [S.pools, S.yieldS], site: "yearn.fi" },
  { id: "steakhouse", name: "Steakhouse", alias: ["Steakhouse Financial", "策展人"], cat: "yield", chains: ["base", "ethereum", "robinhood", "arbitrum", "solana"], what: "金库策展人：自己不做借贷，而是替存款人决定钱放进 Morpho 等协议的哪些市场。", uses: ["none"], tokenNote: "没有查到平台代币。你存款拿到的“份额”只是存款凭证。", see: [S.pools], site: "steakhouse.financial", note: "这些钱实际存在 Morpho、Kamino 里，和它们的 TVL 是同一笔，不能相加。" },

  // ---------- 预测市场 ----------
  { id: "polymarket", name: "Polymarket", cat: "predict", chains: ["polygon"], what: "押注一件事会不会发生，“是”的价格就是市场认为的概率。国际站在 Polygon 上结算。", uses: ["none"], tokenNote: "没有查到已发行的代币；官方帮助页（2026-06-24 更新）写明没有宣布过空投或发币计划。高管 2025-10 说过将来会有；市面上叫 POLY 的都不是它发的。", see: [S.pmBook, S.pmRes, S.pmMap], site: "polymarket.com", note: "只算链上的国际站；受美国监管的 Polymarket US 是另一套账，30 天成交约 37 亿，不含在内。" },
  { id: "kalshi", name: "Kalshi", cat: "predict", chains: ["offchain", "solana"], what: "美国持牌的预测市场交易所，成交最大，靠体育合约起量。撮合和资金都在公司内部，不在链上。", uses: ["none"], tokenNote: "没有查到平台代币，据报道也从未宣布过。它把一部分合约做成了 Solana 上的凭证，那是合约，不是平台币。", see: [S.pmMap], site: "kalshi.com" },
  { id: "predictfun", name: "Predict.fun", cat: "predict", chains: ["bnb"], what: "BNB Chain 上最大的预测市场，押着的钱在等结果期间还能生息。", token: "PREDICT", uses: ["idle"], tokenNote: "据报道 2026-12-11 刚发行。官方文档还没写它有什么用，第三方文章说法互相矛盾。", see: [S.pmMap], site: "predict.fun" },

  // ---------- 发射台 ----------
  { id: "pump", name: "pump.fun", alias: ["PumpSwap"], cat: "launch", chains: ["solana"], what: "一键发 meme 币，按曲线定价；卖满后搬进自家的 DEX PumpSwap。", token: "PUMP", uses: ["burn"], tokenNote: "2026-04 起，净收入的 50% 由锁定一年的合约自动回购并销毁。没有投票，没有分红，对公司收入没有法律上的请求权。", see: [S.curve, S.launchMap], site: "pump.fun" },
  { id: "flap", name: "Flap", cat: "launch", chains: ["bnb", "robinhood", "base", "monad"], what: "BNB Chain 上的发射台，流行“税币”：创建者自己设定买卖要扣多少税。", uses: ["none"], tokenNote: "官方文档里没有平台代币。市面上叫 FLAP 的币没有官方认领。", see: [S.launchMap], site: "flap.sh" },
  { id: "pons", name: "Pons", cat: "launch", chains: ["robinhood"], what: "Robinhood Chain 上的发射台，2026-09 一度逼近 pump.fun，随后迅速降温。与 Robinhood 公司无关。", token: "PONS", uses: ["burn"], tokenNote: "官方文档：协议费的 80% 用来买 PONS 并打进没人能动的地址，20% 进国库。回购合约可以升级，由单个钱包控制。", see: [S.launchMap], site: "ponsfamily.com" },

  // ---------- 跨链 ----------
  { id: "layerzero", name: "LayerZero", alias: ["Stargate", "OFT"], cat: "bridge", chains: ["ethereum", "arbitrum", "base", "solana", "bnb"], what: "跨链传消息的底层，很多代币靠它“一币通多链”。2026-12 自己的链 Zero 也上线了。", token: "ZRO", uses: ["gov", "stake", "gas", "burn"], tokenNote: "投票；质押拿增发奖励；在它自己的链上付 gas（销毁）。旗下交易引擎的一部分净费用用来回购销毁。但“每条消息收费”的开关投票多次没通过，至今没开。", see: [S.msg, S.asset], site: "layerzero.network", note: "TVL 是用它的标准跨链的代币，锁在原链合约里的数额。" },
  { id: "wormhole", name: "Wormhole", alias: ["Portal"], cat: "bridge", chains: ["ethereum", "solana", "bnb", "polygon", "sui", "base"], what: "由 19 个守护者签名作证的跨链消息网络；Portal 是它的代币桥。", token: "W", uses: ["gov"], tokenNote: "质押后投票。2025-09 宣布过要用收入积累 W 的储备和约 4% 的基础收益，执行情况本书没能核实。", see: [S.msg, S.asset], site: "wormhole.com", note: "只算 Portal 代币桥。" },
  { id: "across", name: "Across", cat: "bridge", chains: ["ethereum", "arbitrum", "base"], what: "意图桥：做市的人先在目标链垫钱给你，几秒到账，他再慢慢去原链报销。", token: "ACX", uses: ["idle"], tokenNote: "正在退场。协议已转给公司 AcrossCo，持有人可在 2027-01-08 前把 ACX 换成股权（有门槛）或按 0.04375 美元换 USDC；此后 ACX 不再有任何功能。", see: [S.asset], site: "across.to", note: "TVL 很小不等于用得少：垫款做市的人，钱大多不放在合约里。" },
  { id: "lifi", name: "LI.FI", alias: ["Jumper"], cat: "bridge", metric: "vol", chains: ["ethereum", "base", "arbitrum", "bnb", "solana"], what: "桥和 DEX 的聚合器：替你挑哪座桥、哪家兑换最划算，很多钱包的跨链按钮用它。", uses: ["none"], tokenNote: "没有查到代币。从它内部分拆出来的 Jumper 做过 JUMP 代币公售，截至 2026-12-18 还没有发行。", see: [S.bridgeUse], site: "li.fi", note: "成交只算它的同链兑换部分；跨链部分 DeFiLlama 另列（30 天约 12.8 亿）。" },

  // ---------- RWA ----------
  { id: "securitize", name: "Securitize", alias: ["BUIDL", "贝莱德", "BlackRock"], cat: "rwa", chains: ["ethereum", "solana", "bnb"], what: "把传统基金搬上链的发行平台，最有名的是贝莱德的美债基金 BUIDL。只对合格投资者开放。", uses: ["none"], tokenNote: "没有平台代币。公司 2026-07 在纽交所上市，代码 SECZ。", see: [S.yieldS], site: "securitize.io", note: "DeFiLlama 的免费接口没给这类产品的 TVL。据 rwa.xyz，BUIDL 约 23 亿美元（2026-12-22 读取）。" },
  { id: "ondo", name: "Ondo", alias: ["USDY", "OUSG"], cat: "rwa", chains: ["ethereum", "bnb", "solana"], what: "代币化的美债（USDY、OUSG）和美股、ETF，非美国用户为主。", token: "ONDO", uses: ["gov"], tokenNote: "只有投票，产品费用归公司。没有查到已生效的费用分成。", see: [S.yieldS], site: "ondo.finance", note: "DeFiLlama 的免费接口没给 TVL。据 rwa.xyz，全平台约 42 亿美元（2026-12-22 读取）。" },
  { id: "maple", name: "Maple", alias: ["syrupUSDC"], cat: "rwa", metric: "tvl", chains: ["ethereum", "bitcoin"], what: "把存款借给经过审核的机构，机构押比特币等资产；存款人拿 syrupUSDC 这类生息凭证。", token: "SYRUP", uses: ["gov", "buy"], tokenNote: "投票。按月收入高低，拿 10%–30% 回购 SYRUP 放进国库，不销毁；目前只批准到 2026-12 的收入。质押奖励 2025-11 已停。", see: [S.lendMap], site: "maple.finance", note: "DeFiLlama 把它归在“借贷”。" },

  // ---------- 预言机 ----------
  { id: "chainlink", name: "Chainlink", alias: ["CCIP"], cat: "oracle", chains: ["ethereum", "arbitrum", "base", "solana", "bnb", "polygon"], what: "把链外价格搬上链的最大预言机，Aave 等借贷靠它判断该不该清算；也做跨链（CCIP）。", token: "LINK", uses: ["gas", "stake", "buy"], tokenNote: "支付服务费；质押给喂价作担保，年化约 4.3%，目前主要靠增发。2025-08 起把一部分收入换成 LINK 存进储备，不销毁，也不分给持有人。", see: [S.oracle, S.msg], site: "chain.link", note: "它保护着多少钱（TVS）和它自己锁了多少钱是两回事，所以这里不列 TVL。" },
  { id: "pyth", name: "Pyth", cat: "oracle", chains: ["solana", "ethereum", "base", "arbitrum", "bnb"], what: "报价来自交易所和做市商，谁要用谁就把最新价带上链（拉取式），更新很快。", token: "PYTH", uses: ["gov", "buy"], tokenNote: "质押后投票，没有收益（给喂价担保的奖励 2026-04 起降为 0）。DAO 从产品收到的钱 2026-09 起全部用来买 PYTH 放进储备。", see: [S.oracle], site: "pyth.network" },
];

const metricOf = Object.fromEntries(CATS.map((c) => [c.id, c.metric]));
export const ATLAS: Protocol[] = CATS.flatMap((c) => RAW.filter((p) => p.cat === c.id)).map((p) => ({ ...p, alias: p.alias ?? [], token: p.token ?? null, metric: p.metric ?? metricOf[p.cat], llama: LLAMA[p.id] }));
export const byId = Object.fromEntries(ATLAS.map((p) => [p.id, p])) as Record<string, Protocol>;
