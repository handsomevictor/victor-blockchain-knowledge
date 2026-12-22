// LST 怎样“生息”：rebase（余额变）与汇率累积（余额不变、汇率涨）的纯逻辑。
// 记号：存入 D 个 ETH，毛年化 r（验证者赚到的共识层 + 执行层奖励），协议抽成 f（从奖励里扣），天数 n。
//   每天净增长 r(1 − f)/365，奖励留在池子里继续生息（按天复利）：增长倍数 g = (1 + r(1 − f)/365)ⁿ。
// 两种记账：
//   rebase（如 stETH、eETH）：你持有固定的“份额” s = D / R₀，每份额值 R₀·g 个代币，余额 = s·R₀·g，每个代币约值 1 ETH。
//   汇率（如 wstETH、rETH、cbETH、jitoSOL）：余额固定 = D / R₀，汇率（每个代币值多少 ETH）从 R₀ 涨到 R₀·g。
//   两者价值都是 D·g，与第 22.2 节的“份额 × 指数”是同一个写法。
// 抽成：每天抽走 f × 当天毛奖励，累计 = f/(1 − f) × 净奖励（几何级数求和，证明见 24.2 节）。
// 池子演示（复用第 20 章 amm.ts 的 x·y = k 公式）：
//   ① rebase 代币 + 缓存储备（Uniswap v2 式）：合约里的余额变多，记账的储备不变，多出来的部分谁都能 skim 拿走；
//   ② rebase 代币 + 有人调用 sync：储备跟着变多，池价跌到 1 以下，套利者买走便宜的代币；
//   ③ 包装（汇率）代币：储备不变，公允价从 R₀ 涨到 R₀·g，套利者把池价推上去。
//   没有手续费时 ② 与 ③ 被套利拿走的价值完全相同：rebase 的麻烦在“记账”，不在“价值”。
import { makePool, arbitrage, spot } from "../amm/amm";

export type LstParams = { deposit: number; apr: number; fee: number; days: number; rate0: number };

/** 默认：存 10 ETH，毛年化 2.6%（第 11.5 节口径），抽成 10%，一年，包装代币起始汇率 1.25（接近 2026-12 的 wstETH，示意）。 */
export const DEFAULT_LST: LstParams = { deposit: 10, apr: 0.026, fee: 0.1, days: 365, rate0: 1.25 };

export const netApr = (apr: number, fee: number) => apr * (1 - fee);
export const growth = (apr: number, fee: number, days: number) => (days <= 0 ? 1 : (1 + netApr(apr, fee) / 365) ** days);
export const netApy = (apr: number, fee: number) => growth(apr, fee, 365) - 1;

export function rebaseState(p: LstParams, day: number) {
  const g = growth(p.apr, p.fee, day);
  const shares = p.deposit / p.rate0;
  const balance = shares * p.rate0 * g;
  return { balance, shares, price: 1, value: balance };
}

export function wrappedState(p: LstParams, day: number) {
  const g = growth(p.apr, p.fee, day);
  const balance = p.deposit / p.rate0;
  const rate = p.rate0 * g;
  return { balance, rate, value: balance * rate };
}

/** n 天里的净奖励（归你）、协议抽成、毛奖励。抽成 100% 时池子不增长，毛奖励按单利 D·r·n/365 计。 */
export function rewardSplit(p: LstParams) {
  if (p.fee >= 1) {
    const gross = (p.deposit * p.apr * p.days) / 365;
    return { net: 0, fee: gross, gross };
  }
  const net = p.deposit * (growth(p.apr, p.fee, p.days) - 1);
  const fee = p.fee === 0 ? 0 : (net * p.fee) / (1 - p.fee);
  return { net, fee, gross: net + fee };
}

export type SeriesPoint = { day: number; rebaseBalance: number; wrappedBalance: number; rate: number; value: number };

/** 画图用：0 到 n 天取 steps + 1 个点。 */
export function series(p: LstParams, steps: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  const k = Math.max(1, Math.floor(steps));
  for (let i = 0; i <= k; i++) {
    const day = i === k ? p.days : Math.round((p.days * i) / k);
    const r = rebaseState(p, day), w = wrappedState(p, day);
    out.push({ day, rebaseBalance: r.balance, wrappedBalance: w.balance, rate: w.rate, value: r.value });
  }
  return out;
}

export type PoolIn = { tokens: number; eth: number; fee: number };

/** ① 缓存储备：合约余额 = tokens·g，储备仍记 tokens，多出来的可被 skim。池价 = eth / tokens 不变。 */
export function cachedRebasePool(p: PoolIn, g: number) {
  const actual = p.tokens * g;
  return { actual, reserve: p.tokens, skimmable: Math.max(0, actual - p.tokens), spot: p.eth / p.tokens };
}

/** ② 调用 sync 之后：储备 = tokens·g，池价跌破 1；套利者按外部价 1 ETH 做最优单笔交易（amm.arbitrage）。 */
export function syncedRebasePool(p: PoolIn, g: number) {
  const pool = makePool(p.tokens * g, p.eth / (p.tokens * g), p.fee);
  const a = arbitrage(pool, 1);
  return { spotBefore: spot(pool), spotAfter: a.spotAfter, arbProfit: a.profit, arbIn: a.amountIn, dir: a.dir };
}

/** ③ 包装代币：储备不变，公允价 = rate0·g；套利者买入被低估的包装代币。 */
export function wrappedPool(p: PoolIn, rate0: number, g: number) {
  const pool = makePool(p.tokens, p.eth / p.tokens, p.fee);
  const fair = rate0 * g;
  const a = arbitrage(pool, fair);
  return { fair, spotBefore: spot(pool), spotAfter: a.spotAfter, arbProfit: a.profit, arbIn: a.amountIn, dir: a.dir };
}

/** 参数组合检查，返回中文提示或 null。 */
export function validateLst(p: LstParams): string | null {
  if (![p.deposit, p.apr, p.fee, p.days, p.rate0].every(Number.isFinite)) return "参数要是数字。";
  if (!(p.deposit > 0)) return "存入数量要大于 0。";
  if (p.apr < 0 || p.apr > 1) return "毛年化要在 0% 到 100% 之间。";
  if (p.fee < 0 || p.fee >= 1) return "协议抽成要在 0% 到 100% 之间（不含 100%：全抽走就没有收益可算了）。";
  if (!Number.isInteger(p.days) || p.days < 0 || p.days > 3650) return "天数要是 0 到 3650 之间的整数。";
  if (!(p.rate0 > 0) || p.rate0 > 100) return "包装代币的起始汇率要大于 0（每个包装代币值多少 ETH，例如 1.2）。";
  return null;
}
