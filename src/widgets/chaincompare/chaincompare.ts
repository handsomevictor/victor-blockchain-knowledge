// 公链对比表的数据快照与纯逻辑。
// 每条链的每个维度：要么是一个正数 v（可排序、可画条），要么 v = null 并写明 “N/A” 与原因。
// 每个格子都带来源 src（见 SOURCES），数据截至 2026-12-21。这些数字会变，页面上会提示读者去来源复查。

export type Kind = "s" | "count" | "tps" | "usd";
export type Metric = { id: string; name: string; short: string; kind: Kind; better: "low" | "high"; log: boolean; explain: string };
export type Cell = { v: number | null; text?: string; note?: string; src: string };
export type Chain = { id: string; name: string; values: Record<string, Cell> };
export type Source = { name: string; asOf: string; url: string };

export const MIN_SELECT = 2;
export const MAX_SELECT = 4;

export const METRICS: Metric[] = [
  { id: "finality", name: "最终性时间", short: "最终性", kind: "s", better: "low", log: true, explain: "交易被确认到“不会再被推翻”要多久。比特币是概率性的，按惯例 6 个确认。" },
  { id: "validators", name: "验证者数量", short: "验证者", kind: "count", better: "high", log: true, explain: "参与出块/投票的节点个数。注意口径：以太坊数的是“验证者密钥”，一家机构可以有成千上万个。" },
  { id: "nakamoto", name: "中本聪系数", short: "中本聪系数", kind: "count", better: "high", log: true, explain: "最少几个最大的验证者联手就能凑够 1/3（BFT 链能让链停下的门槛；比特币按算力过半）。越大越分散。" },
  { id: "tps", name: "实测 TPS", short: "实测 TPS", kind: "tps", better: "high", log: true, explain: "最近一段时间实际每秒处理的交易数（不含投票交易）。反映的是“有多少人在用”，不是上限。" },
  { id: "peak", name: "历史峰值 TPS", short: "峰值 TPS", kind: "tps", better: "high", log: true, explain: "主网上任意连续 100 个块里出现过的最高 TPS（Chainspect 口径）。" },
  { id: "claimed", name: "理论/宣称 TPS", short: "宣称 TPS", kind: "tps", better: "high", log: true, explain: "官方宣传或按区块容量算出的理论上限。和实测差几个数量级很常见（16.8 节）。" },
  { id: "tvl", name: "DeFi 锁仓（TVL）", short: "TVL", kind: "usd", better: "high", log: true, explain: "这条链上 DeFi 协议里锁着的资产总值（DeFiLlama 默认口径，不含流动性质押的重复计算）。" },
  { id: "stable", name: "稳定币规模", short: "稳定币", kind: "usd", better: "high", log: true, explain: "这条链上发行/流通的美元稳定币总额，最能反映“有多少真钱在这条链上”。" },
];

export const SOURCES: Record<string, Source> = {
  chainspect: { name: "Chainspect 各链页面（中本聪系数按 ≥33% 质押、比特币按 >50% 算力；TPS 不含投票）", asOf: "2026-12-21", url: "https://chainspect.app/dashboard" },
  defillama: { name: "DeFiLlama 公开接口 /v2/chains、stablecoinchains（本书 2026-12-21 17:36 UTC 读取）", asOf: "2026-12-21", url: "https://defillama.com/chains" },
  stake: { name: "本书抽样：各链公开接口的验证者质押列表（2026-12-21 约 17:38 UTC），中本聪系数按“严格超过 1/3”计算，方法见 16.8 节组件", asOf: "2026-12-21", url: "https://chainspect.app/dashboard/decentralization" },
  btc: { name: "本书抽样：mempool.space 接口最近 144 个区块的交易数 ÷ 时间跨度（2026-12-21，约 25 小时）", asOf: "2026-12-21", url: "https://mempool.space" },
  monad: { name: "本书抽样：Monad 公共 RPC 最近 2,000 个区块的交易数 ÷ 时间跨度（2026-12-21，约 10 分钟，平均 0.30 秒一块）；最终性见 Monad 博客“300ms block times”", asOf: "2026-12-21", url: "https://monad.xyz/blog/300ms-block-times" },
  monaddocs: { name: "Monad 文档首页（“10,000 tps、300ms 出块、600ms 最终性”）", asOf: "2026-12", url: "https://docs.monad.xyz/" },
  monadup: { name: "Monad 博客“Behind Monad's 100% Uptime”（2026-08-31：约 200 个验证者参与共识）", asOf: "2026-08", url: "https://monad.xyz/blog/monad-network-uptime" },
  ch14: { name: "本书抽样（第 14 章）：Solana 公共 RPC getRecentPerformanceSamples，连续 60 个一分钟样本（2026-12-21）", asOf: "2026-12-21", url: "https://solanacompass.com/statistics/tps" },
  ch11: { name: "第 11 章：validatorqueue.com（2026-12-21 读取，活跃验证者约 61.6 万）", asOf: "2026-12-21", url: "https://www.validatorqueue.com/" },
  hl: { name: "Hyperliquid 文档“HyperCore Overview”（就近部署的客户端，端到端延迟中位数）", asOf: "2026-12", url: "https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/overview" },
  bnb: { name: "BNB Chain 博客“How BSC achieved sub-second finality”（2026-06-16）与验证者文档", asOf: "2026-06", url: "https://www.bnbchain.org/en/blog/how-bsc-achieved-sub-second-finality-a-70x-leap-from-45s-to-0-65s" },
  sui: { name: "Sui 博客“Mysticeti v2”（2025-11-06，实测延迟：欧洲约 0.40 秒、亚洲约 0.65 秒）", asOf: "2026-12", url: "https://www.sui.io/blog/mysticeti-v2-sui-consensus" },
  cosmos: { name: "Cosmos Hub 每周更新（2026-08-21，约 6 秒一块，出块即最终）", asOf: "2026-08", url: "https://forum.cosmos.network/t/hub-weekly-update-13-august-21-2026/17255" },
  nakaflow: { name: "Nakaflow（按控制实体合并质押）", asOf: "2026-12-21", url: "https://nakaflow.io/" },
  na: { name: "无可靠来源（标 N/A 的原因见格子说明）", asOf: "2026-12-21", url: "https://chainspect.app/dashboard" },
};

const C = (v: number | null, src: string, note?: string, text?: string): Cell => ({ v, src, note, text });
const NA = (src: string, note: string): Cell => ({ v: null, text: "N/A", note, src });

export const CHAINS: Chain[] = [
  {
    id: "btc", name: "比特币",
    values: {
      finality: C(3600, "chainspect", "概率性：按惯例等 6 个确认，约 1 小时"),
      validators: NA("chainspect", "PoW 没有验证者名单；Chainspect 统计近期出块的矿池/矿工约 181 个"),
      nakamoto: C(3, "chainspect", "按算力过半（>50%）算，最大的 3 个矿池"),
      tps: C(8.1, "btc"),
      peak: C(13.5, "chainspect"),
      claimed: C(7, "chainspect", "经典估算：1 MB ÷ 250 字节 ÷ 600 秒 ≈ 6.7"),
      tvl: C(519.9e6, "defillama"),
      stable: NA("defillama", "DeFiLlama 未单列比特币主链上的稳定币"),
    },
  },
  {
    id: "eth", name: "以太坊",
    values: {
      finality: C(768, "chainspect", "最短值：2 个 epoch，约 12.8 分钟；一笔交易实际约 13–19 分钟，平均约 16 分钟（11.3 节）"),
      validators: C(616000, "ch11", "活跃验证者数（每个是一个签名密钥），不是运营者数；一家机构可以跑成千上万个", "约 61.6 万"),
      nakamoto: C(6, "chainspect", "按质押实体合并（如 Lido 等）"),
      tps: C(22.1, "chainspect"),
      peak: C(81.3, "chainspect"),
      claimed: C(238, "chainspect"),
      tvl: C(32051.7e6, "defillama"),
      stable: C(129535.8e6, "defillama"),
    },
  },
  {
    id: "sol", name: "Solana",
    values: {
      finality: C(0.4, "chainspect", "第三方抽样中位数约 400 毫秒；协议目标约 150 毫秒（第 14 章）"),
      validators: C(640, "stake", "在线投票的验证者（另有 48 个掉线、质押极少）"),
      nakamoto: C(18, "stake", "Chainspect 同为 18；Solana 的安全门槛其实是 20%，按 20% 算是 8"),
      tps: C(1940, "ch14", "含失败交易；Chainspect 同日 1 小时均值约 1,233，口径不同"),
      peak: C(11015, "chainspect"),
      claimed: C(65000, "chainspect"),
      tvl: C(3991.3e6, "defillama"),
      stable: C(12455.3e6, "defillama"),
    },
  },
  {
    id: "hl", name: "Hyperliquid",
    values: {
      finality: C(0.2, "hl", "就近部署的客户端从下单到提交的中位数；一轮投票即最终（第 15 章）"),
      validators: C(27, "stake", "活跃验证者（共登记 35 个）"),
      nakamoto: C(3, "stake", "按单个验证者；基金会的 5 个合并为一家则是 1"),
      tps: NA("na", "HyperCore 的订单、撤单不是普通交易，Chainspect 未跟踪，口径不可比"),
      peak: NA("na", "同上，未被 Chainspect 跟踪"),
      claimed: C(200000, "hl", "官方：主网约每秒 20 万笔订单（订单，不是转账）"),
      tvl: C(2240.2e6, "defillama"),
      stable: C(5644.2e6, "defillama"),
    },
  },
  {
    id: "bnb", name: "BNB Chain",
    values: {
      finality: C(0.65, "bnb", "约 0.65 秒（2026-04 Osaka/Mendel 之后）"),
      validators: C(45, "bnb", "45 个活跃验证者，每轮由其中 21 个轮流出块"),
      nakamoto: C(7, "chainspect", "Chainspect 按 ≥33% 算；若按“严格超过 1/3”且 21 个出块者等权，是 8"),
      tps: C(258, "chainspect"),
      peak: C(3252, "chainspect"),
      claimed: C(6349, "chainspect"),
      tvl: C(3444.7e6, "defillama"),
      stable: C(12978.9e6, "defillama"),
    },
  },
  {
    id: "trx", name: "TRON",
    values: {
      finality: C(57, "chainspect", "19 个超级代表先后出块确认后“固化”，约 1 分钟"),
      validators: C(27, "chainspect", "27 个超级代表轮流出块"),
      nakamoto: C(14, "chainspect", "Chainspect 按投票权算；按出块看 27 个等权，9 个就能卡住固化"),
      tps: C(178, "chainspect"),
      peak: C(439, "chainspect"),
      claimed: C(2516, "chainspect"),
      tvl: C(3930.0e6, "defillama"),
      stable: C(90299.3e6, "defillama"),
    },
  },
  {
    id: "sui", name: "Sui",
    values: {
      finality: C(0.5, "sui", "Mysticeti v2 实测约 0.4–0.65 秒（视地区）", "约 0.4–0.65 秒"),
      validators: C(121, "stake"),
      nakamoto: C(17, "stake", "Chainspect 同为 17"),
      tps: C(179, "chainspect"),
      peak: C(1272, "chainspect"),
      claimed: C(120000, "chainspect", "2023 年受控测试曾报 29.7 万"),
      tvl: C(333.0e6, "defillama"),
      stable: C(550.7e6, "defillama"),
    },
  },
  {
    id: "apt", name: "Aptos",
    values: {
      finality: NA("na", "官方未公布统一口径；第三方基准约 0.2–0.6 秒，属亚秒级"),
      validators: C(77, "stake"),
      nakamoto: C(13, "stake", "Chainspect 同为 13"),
      tps: C(89, "chainspect"),
      peak: C(12933, "chainspect"),
      claimed: C(160000, "chainspect", "实验室数字"),
      tvl: C(26.7e6, "defillama", "2025-11 约 5.4 亿美元，一年降到不足 3000 万"),
      stable: C(670.2e6, "defillama"),
    },
  },
  {
    id: "mon", name: "Monad",
    values: {
      finality: C(0.6, "monad", "2 个块（每块 0.3 秒，2026-07-23 起；此前 0.4 秒 / 0.8 秒）"),
      validators: C(200, "monadup", "Monad 博客 2026-08 的数字", "约 200"),
      nakamoto: C(17, "nakaflow"),
      tps: C(58, "monad"),
      peak: NA("na", "Chainspect 未跟踪"),
      claimed: C(10000, "monaddocs", "官方文档：每秒 1 万笔"),
      tvl: C(632.6e6, "defillama"),
      stable: C(444.8e6, "defillama"),
    },
  },
  {
    id: "avax", name: "Avalanche C 链",
    values: {
      finality: C(2, "chainspect", "官方称 C 链不到 1 秒；第三方测约 1–2 秒"),
      validators: C(611, "stake", "主网验证者（2024 年前后曾有 1,200 个以上）"),
      nakamoto: C(29, "stake", "按质押+委托；Chainspect 为 28。共识是随机抽样，不是凑 2/3 票，只作粗略参考"),
      tps: C(2.3, "chainspect"),
      peak: C(241, "chainspect"),
      claimed: C(1191, "chainspect"),
      tvl: C(404.8e6, "defillama"),
      stable: C(916.2e6, "defillama"),
    },
  },
  {
    id: "ton", name: "TON",
    values: {
      finality: C(0.8, "chainspect", "2026-04 Catchain 2.0 后官方称约 1 秒"),
      validators: C(390, "chainspect"),
      nakamoto: C(84, "chainspect"),
      tps: C(71, "chainspect"),
      peak: C(1542, "chainspect"),
      claimed: C(104715, "chainspect"),
      tvl: C(30.2e6, "defillama"),
      stable: C(537.3e6, "defillama"),
    },
  },
  {
    id: "ada", name: "Cardano",
    values: {
      finality: C(120, "chainspect", "概率性；完全不可逆要 2160 个块（约 12 小时）"),
      validators: C(2059, "chainspect", "质押池（stake pool）；注册约 2,880 个、近期出过块的约 1,230 个，口径不同"),
      nakamoto: C(14, "chainspect", "按实体合并的口径从 16 到 23 不等"),
      tps: C(0.28, "chainspect"),
      peak: C(11.8, "chainspect"),
      claimed: C(18, "chainspect"),
      tvl: C(35.5e6, "defillama"),
      stable: C(55.5e6, "defillama"),
    },
  },
  {
    id: "near", name: "NEAR",
    values: {
      finality: C(1.2, "chainspect", "官方口径；NEAR 2025-12-11 基准：乐观最终约 2.35 秒、硬最终约 3.5 秒"),
      validators: C(324, "stake"),
      nakamoto: C(9, "stake", "Chainspect 同为 9"),
      tps: C(6.3, "chainspect"),
      peak: C(4135, "chainspect"),
      claimed: C(1000000, "chainspect", "按分片无限扩展的宣传值"),
      tvl: C(104.4e6, "defillama"),
      stable: C(130.5e6, "defillama"),
    },
  },
  {
    id: "atom", name: "Cosmos Hub",
    values: {
      finality: C(6, "cosmos", "一个块即最终，约 6 秒一块"),
      validators: C(180, "stake"),
      nakamoto: C(3, "stake", "最大的一个约占 19%"),
      tps: NA("na", "Chainspect 未跟踪"),
      peak: NA("na", "Chainspect 未跟踪"),
      claimed: NA("na", "无官方统一数字"),
      tvl: C(0.1e6, "defillama", "Hub 本身几乎不跑 DeFi，应用在各自的应用链上"),
      stable: NA("defillama", "DeFiLlama 未单列"),
    },
  },
];

/** 按数值排序；N/A 永远排在最后；不改动输入。 */
export function sortRows<T extends { v: number | null }>(rows: T[], dir: "asc" | "desc"): T[] {
  const withV = rows.filter((r) => r.v !== null);
  const without = rows.filter((r) => r.v === null);
  withV.sort((a, b) => (dir === "asc" ? a.v! - b.v! : b.v! - a.v!));
  return [...withV, ...without];
}

/** 勾选/取消一条链；保持 2–4 条。 */
export function toggleSelect(selected: string[], id: string): { selected: string[]; error: string | null } {
  if (selected.includes(id)) {
    if (selected.length <= MIN_SELECT) return { selected, error: `至少要选 ${MIN_SELECT} 条链才能对比。` };
    return { selected: selected.filter((x) => x !== id), error: null };
  }
  if (selected.length >= MAX_SELECT) return { selected, error: `最多同时对比 ${MAX_SELECT} 条链，先取消一条。` };
  return { selected: [...selected, id], error: null };
}

/** 条形长度（0–1]。对数刻度下最小值也留一点长度，便于看见。 */
export function barFraction(v: number, all: number[], log: boolean): number {
  const max = Math.max(...all);
  if (!log) return v / max;
  const min = Math.min(...all);
  if (max === min) return 1;
  const lo = Math.log10(min) - 0.3; // 让最小值也有约 0.3 个数量级的长度
  return (Math.log10(v) - lo) / (Math.log10(max) - lo);
}

const trim = (x: number, d: number) => String(Number(x.toFixed(d)));

export function formatValue(v: number, kind: Kind): string {
  switch (kind) {
    case "s":
      if (v < 60) return `${trim(v, 2)} 秒`;
      return `${trim(v / 60, 1)} 分钟`;
    case "count":
      return Math.round(v).toLocaleString("en-US");
    case "tps":
      return v < 100 ? trim(v, 1) : Math.round(v).toLocaleString("en-US");
    case "usd": {
      const yi = v / 1e8;
      if (yi < 0.01) return `${trim(v / 1e4, 0)} 万美元`;
      if (yi < 1) return `${trim(yi, 2)} 亿美元`;
      return `${trim(yi, 1)} 亿美元`;
    }
  }
}

export function cellText(c: Cell, m: Metric): string {
  if (c.v === null) return c.text ?? "N/A";
  return c.text ?? formatValue(c.v, m.kind);
}
