// LST 为什么会折价：退出队列 + 无套利区间的纯逻辑。
// 一级市场：把 LST 交给协议申请提款，排完以太坊的退出队列（加上固定的等待）后拿回 1 − 赎回费 个 ETH。
//   铸造（存 ETH 拿 LST）是即时的，所以上沿就是 1 + 铸造费（一般为 0）。
// 无套利区间的下沿与第 23.6 节完全相同，直接调用 pegarb.ts 的 arbTarget：
//   low = (1 − f) / (1 + (c + ρ)·d / 365)，c = 资金成本，ρ = 风险溢价（排队期间承担罚没、合约等风险要多要的年化回报）。
// 等待天数 d = 退出队列里的 ETH ÷ 每天能退出的 ETH + 固定等待（退出后约 27 小时可提款等）。
//   每天能退出的 ETH（第 11.7 节）：Electra 规则 min(256, max(128, S/65536)) × 225；
//   EIP-8061（随 Glamsterdam，暂定 2027-01-26）退出部分改为 max(128, S/32768) × 225，不封顶。
// 恐慌模拟：二级市场是一个 StableSwap 的 LST/ETH 池子（第 20.5 节，经 pegarb.ts 复用），每一轮代表一天：
//   ① 过了一天，队列减少一天的退出额度；② 恐慌持有人卖出；③ 按当前队列算 d，套利者用 pegarb.arbStep 做最优套利；
//   ④ 套利者交去赎回的 LST 排进退出队列（简化：协议没有缓冲金，全部要靠退出验证者兑付）。
import { arbTarget, arbStep, poolAtPrice, priceS, sellS, DEFAULT_PEG, type PegPool } from "../pegarb/pegarb";

export type ChurnRule = "electra" | "eip8061";

export function churnPerDay(totalStake: number, rule: ChurnRule): number {
  const perEpoch = rule === "electra"
    ? Math.min(256, Math.max(128, totalStake / 65_536))
    : Math.max(128, totalStake / 32_768);
  return perEpoch * 225;
}

export const queueDays = (queueEth: number, churn: number, extra: number) => Math.max(0, queueEth) / churn + extra;

export type BandIn = { fee: number; days: number; capital: number; risk: number };

export function lstBand(b: BandIn) {
  const t = arbTarget({ redeemFee: b.fee, mintFee: 0, delayDays: b.days, capitalRate: b.capital + b.risk });
  return { low: t.low, high: 1, h: t.h };
}

/** 在价格 p 买入、排队 d 天赎回，年化回报（单利）。 */
export const arbAnnualReturn = (p: number, fee: number, days: number) => ((1 - fee) / p - 1) * (365 / days);

/** 价格 p、要求年化 r 时，最多能接受等多少天；不打折返回 0，r = 0 时返回 Infinity。 */
export function breakEvenDays(p: number, fee: number, r: number): number {
  const gain = (1 - fee) / p - 1;
  if (gain <= 0) return 0;
  if (r <= 0) return Infinity;
  return (gain * 365) / r;
}

export type LstDiscParams = {
  depth: number; // 池子平衡时每边多少 ETH
  A: number;
  startPrice: number;
  totalStake: number; // 全网质押 ETH（决定每天能退出多少）
  rule: ChurnRule;
  queueEth: number; // 起始退出队列
  extraDays: number; // 排到之后的固定等待
  capital: number; // 资金成本（年化）
  risk: number; // 风险溢价（年化）
  fee: number; // 赎回费
  cap: number; // 套利者每天最多能投入多少（按 LST 个数计）
  sellPerRound: number; // 每天恐慌卖出多少 LST
  rounds: number; // 模拟多少天
  withdrawalsOpen: boolean; // false = 2023 年 4 月之前，质押的 ETH 还取不出来
};

/** 默认：池子每边 20 万 ETH、A = 50；从 0.97 开始；全网质押 4,460 万、Electra 规则；
 *  队列 137.6 万 ETH（第 11.7 节 2026-12-21 的读数）；固定等待 1 天；资金成本 4%、风险溢价 2%；套利资金每天 3 万。 */
export const DEFAULT_LSTD: LstDiscParams = {
  depth: 200_000, A: 50, startPrice: 0.97, totalStake: 44_600_000, rule: "electra",
  queueEth: 1_376_000, extraDays: 1, capital: 0.04, risk: 0.02, fee: 0, cap: 30_000,
  sellPerRound: 0, rounds: 10, withdrawalsOpen: true,
};

export type LstRow = {
  day: number;
  queueBefore: number; // 过了一天之后、套利之前的队列
  days: number; // 此刻排队要等几天
  low: number; // 此刻的下沿
  priceStart: number;
  priceAfterSell: number;
  priceAfter: number;
  redeemed: number;
  profit: number;
  queueAfter: number;
  note?: string;
};

export function simulateLst(p: LstDiscParams) {
  const churn = churnPerDay(p.totalStake, p.rule);
  let pool: PegPool = poolAtPrice(p.depth, p.A, p.startPrice);
  let queue = Math.max(0, p.queueEth);
  const rows: LstRow[] = [];
  let totalRedeemed = 0, totalProfit = 0;
  for (let day = 1; day <= p.rounds; day++) {
    queue = Math.max(0, queue - churn);
    const priceStart = priceS(pool);
    if (p.sellPerRound > 0) pool = sellS(pool, p.sellPerRound).pool;
    const priceAfterSell = priceS(pool);
    const d = queueDays(queue, churn, p.extraDays);
    const { low } = lstBand({ fee: p.fee, days: d, capital: p.capital, risk: p.risk });
    const a = arbStep(pool, {
      ...DEFAULT_PEG, depth: p.depth, A: p.A, startPrice: p.startPrice,
      redeemFee: p.fee, mintFee: 0, delayDays: d, capitalRate: p.capital + p.risk,
      cap: p.cap, minRedeem: 0, paused: !p.withdrawalsOpen, sellPerRound: 0, rounds: 1,
    });
    // 只做赎回一侧：价格高于 1 时（不会出现在本模拟里）不铸造
    const redeemed = a.kind === "redeem" ? a.amountS : 0;
    if (a.kind === "redeem") pool = a.pool;
    const queueBefore = queue;
    queue += redeemed;
    totalRedeemed += redeemed;
    totalProfit += a.kind === "redeem" ? a.profit : 0;
    rows.push({
      day, queueBefore, days: d, low, priceStart, priceAfterSell, priceAfter: priceS(pool),
      redeemed, profit: a.kind === "redeem" ? a.profit : 0, queueAfter: queue,
      note: !p.withdrawalsOpen ? "提款未开放" : a.kind === "redeem" ? undefined : a.note,
    });
  }
  return { rows, churn, totalRedeemed, totalProfit };
}

/** 模拟结束时退出队列比起始时长还是短（决定结果文字怎么说）。 */
export function queueTrend(rows: { queueBefore: number }[]): "grow" | "shrink" | "flat" {
  // 下沿由“当天赎回之前的队列”决定，所以比较 queueBefore，不是 queueAfter。
  const d = rows.length ? rows[rows.length - 1].queueBefore - rows[0].queueBefore : 0;
  return d > 0 ? "grow" : d < 0 ? "shrink" : "flat";
}

/** 参数组合检查（单个输入框的格式由 parseNum 检查）。 */
export function validateLstDisc(p: LstDiscParams): string | null {
  const nums = [p.depth, p.A, p.startPrice, p.totalStake, p.queueEth, p.extraDays, p.capital, p.risk, p.fee, p.cap, p.sellPerRound, p.rounds];
  if (!nums.every(Number.isFinite)) return "参数要是数字。";
  if (!(p.startPrice >= 0.5 && p.startPrice <= 1)) return "起始价格要在 0.5 到 1 之间：LST 随时能按 1:1 新铸，价格不会长期高于 1。";
  if (!(p.fee >= 0 && p.fee < 0.5)) return "赎回费要在 0% 到 50% 之间。";
  if (p.capital < 0 || p.risk < 0) return "资金成本和风险溢价不能是负数。";
  if (p.capital + p.risk > 2) return "资金成本加风险溢价超过 200%/年，不太现实，请调小。";
  if (p.extraDays < 0 || p.queueEth < 0) return "队列和等待天数不能是负数。";
  if (!(p.totalStake >= 1_000_000)) return "全网质押至少填 100 万 ETH。";
  if (!(p.depth > 0) || !(p.cap > 0)) return "池子深度和套利资金都要大于 0。";
  if (p.sellPerRound < 0) return "每天的恐慌抛售不能是负数。";
  if (p.sellPerRound > p.depth * 0.9) return "每天抛售量不能超过池子单边深度的 90%，否则池子会被一边换空。";
  if (!Number.isInteger(p.rounds) || p.rounds < 1 || p.rounds > 60) return "模拟天数要是 1 到 60 之间的整数。";
  return null;
}
