// 中本聪系数（Nakamoto coefficient）计算器的纯逻辑。
// 定义：把验证者按质押从大到小排好，最少要几个“最大的”加在一起，合计份额才能**严格超过**某个门槛。
// 门槛可选 1/3（BFT 链能让链停下）、1/2、2/3（BFT 链能单方面确认）、1/5（Solana Alpenglow 的安全门槛）。
// 贪心取最大的总是最优：任意 k 个验证者的合计，不可能超过最大的 k 个的合计。
// 比较用整数精确计算（把小数按最多 6 位放大成 BigInt），避免 0.1 × 27 这类浮点误差卡在门槛上。

import { HYPERLIQUID, HYPERLIQUID_ENTITY, COSMOSHUB, APTOS, SUI, NEAR, SOLANA, AVALANCHE } from "./nakamoto-data";

export type Threshold = { id: string; label: string; num: number; den: number; meaning: string };

export const THRESHOLDS: Threshold[] = [
  { id: "fifth", label: "1/5", num: 1, den: 5, meaning: "Solana Alpenglow 的安全门槛：作恶质押不到 20% 才安全" },
  { id: "third", label: "1/3", num: 1, den: 3, meaning: "BFT 链：超过 1/3 不投票，链就停下（最常用的口径）" },
  { id: "half", label: "1/2", num: 1, den: 2, meaning: "过半：最长链类协议里能控制分叉选择" },
  { id: "twothirds", label: "2/3", num: 2, den: 3, meaning: "BFT 链：超过 2/3 能自己凑够法定人数，单方面确认" },
];

export const MAX_ENTRIES = 3000;
const MAX_DECIMALS = 6;

export type Parsed = { ok: true; stakes: number[] } | { ok: false; error: string };

/** 把用户输入的一串数字解析成质押列表。分隔符：英文/中文逗号、空格、换行、分号。 */
export function parseStakes(text: string): Parsed {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, error: "请输入至少一个质押数量，用逗号、空格或换行隔开。" };
  const parts = trimmed.split(/\s*[,，;；\s]\s*/);
  if (parts.some((p) => p === "")) return { ok: false, error: "有两个分隔符连在一起，中间少了一个数字。" };
  if (parts.length > MAX_ENTRIES) return { ok: false, error: `最多输入 ${MAX_ENTRIES} 个验证者。` };
  const stakes: number[] = [];
  for (const p of parts) {
    if (!/^\d+(\.\d+)?([eE][+-]?\d+)?$/.test(p)) return { ok: false, error: `“${p.slice(0, 12)}”不是一个非负数。质押数量只能是 0 或正数。` };
    const x = Number(p);
    if (!Number.isFinite(x)) return { ok: false, error: `“${p.slice(0, 12)}”太大了。` };
    if (x > 0) stakes.push(x);
  }
  if (stakes.length === 0) return { ok: false, error: "所有质押都是 0：总质押为 0，算不出份额。" };
  return { ok: true, stakes };
}

/** 把数值放大成整数（最多保留 6 位小数），用于精确比较。 */
function toScaled(xs: number[]): bigint[] {
  let d = 0;
  for (const x of xs) {
    const s = String(x);
    if (s.includes("e") || s.includes("E")) { d = MAX_DECIMALS; break; }
    const dot = s.indexOf(".");
    if (dot >= 0) d = Math.max(d, Math.min(MAX_DECIMALS, s.length - dot - 1));
  }
  const f = 10 ** d;
  return xs.map((x) => BigInt(Math.round(x * f)));
}

export type Result = { count: number; share: number; total: number; n: number };

/** 中本聪系数：最少几个最大的验证者合计严格超过 num/den。门槛 < 1 时总能达到（全部加起来是 100%）。 */
export function nakamoto(stakes: number[], t: { num: number; den: number }): Result {
  const sorted = [...stakes].sort((a, b) => b - a);
  const scaled = toScaled(sorted);
  const totalS = scaled.reduce((a, b) => a + b, 0n);
  const total = sorted.reduce((a, b) => a + b, 0);
  const num = BigInt(t.num), den = BigInt(t.den);
  let acc = 0n, accF = 0;
  for (let i = 0; i < scaled.length; i++) {
    acc += scaled[i];
    accF += sorted[i];
    if (acc * den > totalS * num) return { count: i + 1, share: accF / total, total, n: sorted.length };
  }
  return { count: sorted.length, share: 1, total, n: sorted.length };
}

/** 累计份额曲线：第 k 个点 = 最大的 k 个验证者合计占比。 */
export function cumulativeShares(stakes: number[]): number[] {
  const sorted = [...stakes].sort((a, b) => b - a);
  const total = sorted.reduce((a, b) => a + b, 0);
  let acc = 0;
  return sorted.map((x) => (acc += x) / total);
}

export type Preset = { id: string; name: string; unit: string; asOf: string; method: string; note: string; stakes: number[] };

const SAMPLE = "2026-12-21 约 17:38 UTC";

export const PRESETS: Preset[] = [
  {
    id: "hyperliquid", name: "Hyperliquid（27 个活跃验证者）", unit: "HYPE", asOf: "2026-12-21",
    method: `本书抽样：官方 info 接口 validatorSummaries，${SAMPLE}，只取活跃验证者的质押（含委托）。`,
    note: "按单个验证者算。基金会运营其中 5 个，见下一个预设。",
    stakes: HYPERLIQUID,
  },
  {
    id: "hyperliquid-entity", name: "Hyperliquid（基金会 5 个合并为一家）", unit: "HYPE", asOf: "2026-12-21",
    method: `同上一个预设；把名称为 Hyper Foundation 1–5 的 5 个验证者合并成一个运营者，其余不变。`,
    note: "同一家运营多个验证者时，按“运营者”算的系数更接近真实控制力。",
    stakes: HYPERLIQUID_ENTITY,
  },
  {
    id: "cosmoshub", name: "Cosmos Hub（180 个活跃验证者）", unit: "ATOM", asOf: "2026-12-21",
    method: `本书抽样：公共 REST 节点 /cosmos/staking/v1beta1/validators（状态 BONDED），${SAMPLE}，字段 tokens。`,
    note: "最大的一个验证者约占 19%。",
    stakes: COSMOSHUB,
  },
  {
    id: "aptos", name: "Aptos（77 个活跃验证者）", unit: "APT", asOf: "2026-12-21",
    method: `本书抽样：官方 REST 接口读取 stake 模块的 ValidatorSet 资源里的 active_validators，${SAMPLE}，字段 voting_power。`,
    note: "",
    stakes: APTOS,
  },
  {
    id: "sui", name: "Sui（121 个活跃验证者）", unit: "投票权（总和 10000）", asOf: "2026-12-21",
    method: `本书抽样：官方 GraphQL 接口当前 epoch 的 activeValidators，${SAMPLE}，字段 voting_power（协议把质押换算成总和 10000 的投票权，单个上限 10%）。`,
    note: "",
    stakes: SUI,
  },
  {
    id: "near", name: "NEAR（324 个当前验证者）", unit: "NEAR", asOf: "2026-12-21",
    method: `本书抽样：官方 RPC 方法 validators 的 current_validators，${SAMPLE}，字段 stake。`,
    note: "",
    stakes: NEAR,
  },
  {
    id: "solana", name: "Solana（687 个有质押的投票验证者）", unit: "SOL", asOf: "2026-12-21",
    method: `本书抽样：公共 RPC 方法 getVoteAccounts（current + delinquent），${SAMPLE}，字段 activatedStake，换算成整数 SOL。`,
    note: "Solana 的安全门槛是 20%（Alpenglow），可以切到 1/5 看看。",
    stakes: SOLANA,
  },
  {
    id: "avalanche", name: "Avalanche 主网（611 个验证者）", unit: "AVAX", asOf: "2026-12-21",
    method: `本书抽样：官方 P 链接口 platform.getCurrentValidators，${SAMPLE}，字段 weight + delegatorWeight。`,
    note: "Avalanche 共识按质押加权随机抽样，不是“凑 2/3 票”，系数只作粗略参考。",
    stakes: AVALANCHE,
  },
  {
    id: "bnb21", name: "BNB Chain：每轮 21 个出块验证者（按人头）", unit: "个", asOf: "2026-12-21",
    method: "按 BNB Chain 验证者文档：45 个活跃验证者中每个 epoch 选 21 个轮流出块，出块和快速最终性投票都按人头算，所以这里每个记 1。",
    note: "Chainspect 按“≥33%”算得 7（7/21 正好 1/3）；按本工具“严格超过 1/3”是 8。口径差一点，数字就差 1。",
    stakes: Array(21).fill(1),
  },
  {
    id: "tron27", name: "TRON：27 个超级代表（按人头）", unit: "个", asOf: "2026-12-21",
    method: "按 TRON 开发者文档：27 个超级代表轮流出块，每个记 1。",
    note: "TRON 的区块要 19 个超级代表先后确认才“固化”，所以恰好 9 个（= 1/3）不配合就能卡住最终确认，比“严格超过”的口径少 1。",
    stakes: Array(27).fill(1),
  },
];
