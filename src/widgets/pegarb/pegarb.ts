// 锚定套利模拟的纯逻辑。
// 二级市场：一个“稳定币 S / USDC”的 StableSwap 池子，公式全部直接复用第 20 章的 stableswap.ts（不收池子手续费）。
//   S 的池内价格 = 每卖进 1 个 S 能换出多少 USDC = marginalStable(s, u, A)；A = 0 时退化成恒定乘积，价格 = u / s。
// 一级市场：白名单套利者可以找发行方按 1:1 铸造或赎回。
//   赎回：交出 1 个 S，过 d 天拿回 1 − 赎回费 美元；铸造：付 1 + 铸造费 美元，过 d 天拿到 1 个 S。
//   等待的 d 天里资金被占用，按年化资金成本 c 计：持有成本 h = c × d / 365。
// 无套利区间：
//   价格低于 low = (1 − 赎回费) / (1 + h) 时，“池子里买 S → 找发行方赎回”赚钱；
//   价格高于 high = (1 + 铸造费) × (1 + h) 时，“找发行方铸 S → 卖进池子”赚钱；
//   两者之间，套利不赚钱，价格可以一直停在那里。
// 套利者一直做到“最后一单位刚好不赚钱”，也就是把池价推到区间边上（利润最大的那一点）；
//   每轮最多赎回 / 铸造 cap 个；单笔少于最低额 minRedeem 时，要么按最低额做（若仍然赚钱），要么不做。
import { getD, getY, outStable, marginalStable } from "../stableswap/stableswap";

export type PegPool = { s: number; u: number; A: number };

export type PegParams = {
  depth: number; // 平衡时每边的币数（池子平衡时 s = u = depth）
  A: number; // StableSwap 放大系数（白皮书记法，与 20.5 节相同）
  startPrice: number; // 起始的池内价格
  redeemFee: number; // 赎回费（小数）
  mintFee: number; // 铸造费（小数）
  delayDays: number; // 铸造 / 赎回到账要等几天
  capitalRate: number; // 资金成本（年化，小数）
  cap: number; // 每轮最多赎回 / 铸造多少个 S
  minRedeem: number; // 单笔最低额
  paused: boolean; // 一级市场关闭（不能铸也不能赎）
  sellPerRound: number; // 每轮开始时，恐慌持有人继续卖进池子的 S（负数 = 抢购，用 USDC 买 S）
  rounds: number;
};

export const DEFAULT_PEG: PegParams = {
  depth: 1_000_000,
  A: 100,
  startPrice: 0.97,
  redeemFee: 0.001,
  mintFee: 0,
  delayDays: 1,
  capitalRate: 0.05,
  cap: 300_000,
  minRedeem: 100_000,
  paused: false,
  sellPerRound: 0,
  rounds: 8,
};

/** S 的池内价格（USDC / S）。 */
export const priceS = (p: PegPool) => marginalStable(p.s, p.u, p.A);

/** 把 dx 个 S 卖进池子，换出 USDC。 */
export function sellS(p: PegPool, dx: number): { out: number; pool: PegPool } {
  const out = outStable(dx, p.s, p.u, p.A);
  return { out, pool: { s: p.s + Math.max(0, dx), u: p.u - out, A: p.A } };
}

/** 用 du 个 USDC 从池子里买 S。 */
export function buyS(p: PegPool, du: number): { out: number; pool: PegPool } {
  const out = outStable(du, p.u, p.s, p.A);
  return { out, pool: { s: p.s - out, u: p.u + Math.max(0, du), A: p.A } };
}

/** 不变量 D 不变、池子里 S 的数量变成 s1 时的池子（StableSwap 对两种币是对称的，所以直接用 getY）。 */
function poolWithS(D: number, A: number, s1: number): PegPool {
  return { s: s1, u: getY(s1, D, A).y, A };
}

/** 在同一个 D 上找“S 的价格 = target”的池子：S 越多价格越低，对 s 二分。 */
function solveS(D: number, A: number, target: number): PegPool {
  let lo = D * 1e-9, hi = D;
  // 价格随 s 单调下降：s → 0 时很贵；s 可以超过 D（另一边快被换空时），上界不够就加倍
  while (priceS(poolWithS(D, A, hi)) > target && hi < D * 1e6) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (priceS(poolWithS(D, A, mid)) > target) lo = mid;
    else hi = mid;
  }
  return poolWithS(D, A, (lo + hi) / 2);
}

/** 从每边 depth 的平衡池出发，做成价格 = target 的失衡池（D 与平衡池相同）。 */
export function poolAtPrice(depth: number, A: number, target: number): PegPool {
  const D = getD(depth, depth, A).D;
  if (Math.abs(target - 1) < 1e-12) return { s: depth, u: depth, A };
  return solveS(D, A, target);
}

export function arbTarget(p: Pick<PegParams, "redeemFee" | "mintFee" | "delayDays" | "capitalRate">) {
  const h = (p.capitalRate * p.delayDays) / 365;
  return { h, low: (1 - p.redeemFee) / (1 + h), high: (1 + p.mintFee) * (1 + h) };
}

export type ArbKind = "redeem" | "mint" | "none";
export type ArbStep = { kind: ArbKind; amountS: number; usdc: number; profit: number; pool: PegPool; note?: string };

/**
 * 一次套利。redeem：付 usdc 个 USDC 在池子里买到 amountS 个 S，再找发行方赎回；
 *   利润 = amountS × (1 − 赎回费) − usdc × (1 + h)。
 * mint：找发行方铸 amountS 个 S（付 amountS × (1 + 铸造费)），卖进池子换回 usdc 个 USDC；
 *   利润 = usdc − amountS × (1 + 铸造费) × (1 + h)。
 */
export function arbStep(pool: PegPool, p: PegParams): ArbStep {
  const none = (note?: string): ArbStep => ({ kind: "none", amountS: 0, usdc: 0, profit: 0, pool, note });
  if (p.paused) return none("一级市场关闭");
  const { h, low, high } = arbTarget(p);
  const price = priceS(pool);
  const D = getD(pool.s, pool.u, pool.A).D;

  if (price < low) {
    // 买到池价 = low 为止：池子里的 S 从 pool.s 减少到 s1
    const s1 = solveS(D, pool.A, low).s;
    let amt = Math.min(pool.s - s1, p.cap);
    let forced = false;
    if (amt < p.minRedeem) {
      if (p.minRedeem > p.cap || p.minRedeem >= pool.s * 0.999) return none("不够最低赎回额");
      amt = p.minRedeem;
      forced = true;
    }
    const after = poolWithS(D, pool.A, pool.s - amt);
    const usdc = after.u - pool.u;
    const profit = amt * (1 - p.redeemFee) - usdc * (1 + h);
    // 没有被最低额“硬撑大”却仍不赚钱：价格其实已经在区间边上（只差数值误差）
    if (!(profit > 0)) return none(forced ? "不够最低赎回额" : "在无套利区间内");
    return { kind: "redeem", amountS: amt, usdc, profit, pool: after };
  }
  if (price > high) {
    const s1 = solveS(D, pool.A, high).s;
    let amt = Math.min(s1 - pool.s, p.cap);
    let forced = false;
    if (amt < p.minRedeem) {
      if (p.minRedeem > p.cap) return none("不够最低铸造额");
      amt = p.minRedeem;
      forced = true;
    }
    const after = poolWithS(D, pool.A, pool.s + amt);
    const usdc = pool.u - after.u;
    const profit = usdc - amt * (1 + p.mintFee) * (1 + h);
    if (!(profit > 0)) return none(forced ? "不够最低铸造额" : "在无套利区间内");
    return { kind: "mint", amountS: amt, usdc, profit, pool: after };
  }
  return none("在无套利区间内");
}

export type PegRow = {
  round: number;
  priceStart: number; // 本轮开始（恐慌卖出之前）
  priceAfterSell: number;
  priceAfter: number; // 套利之后
  kind: ArbKind;
  amountS: number;
  profit: number;
  note?: string;
};

export type PegSim = {
  rows: PegRow[];
  band: { low: number; high: number };
  startPool: PegPool;
  endPool: PegPool;
  supplyStart: number;
  supplyEnd: number;
  reservesStart: number;
  reservesEnd: number;
  feeIncome: number;
  totalProfit: number;
};

/** 发行方的起始流通量与储备（虚构）：流通 1 亿个，储备 1 亿美元。 */
export const ISSUER_SUPPLY = 100_000_000;

export function simulate(p: PegParams): PegSim {
  const startPool = poolAtPrice(p.depth, p.A, p.startPrice);
  let pool = startPool;
  let supply = ISSUER_SUPPLY, reserves = ISSUER_SUPPLY, fee = 0, totalProfit = 0;
  const rows: PegRow[] = [];
  for (let r = 1; r <= p.rounds; r++) {
    const priceStart = priceS(pool);
    if (p.sellPerRound > 0) pool = sellS(pool, Math.min(p.sellPerRound, ISSUER_SUPPLY)).pool;
    else if (p.sellPerRound < 0) pool = buyS(pool, Math.min(-p.sellPerRound, pool.u * 10)).pool;
    const priceAfterSell = priceS(pool);
    const a = arbStep(pool, p);
    pool = a.pool;
    if (a.kind === "redeem") {
      supply -= a.amountS;
      reserves -= a.amountS * (1 - p.redeemFee);
      fee += a.amountS * p.redeemFee;
    } else if (a.kind === "mint") {
      supply += a.amountS;
      reserves += a.amountS * (1 + p.mintFee);
      fee += a.amountS * p.mintFee;
    }
    totalProfit += a.profit;
    rows.push({ round: r, priceStart, priceAfterSell, priceAfter: priceS(pool), kind: a.kind, amountS: a.amountS, profit: a.profit, note: a.note });
  }
  const { low, high } = arbTarget(p);
  return {
    rows, band: { low, high }, startPool, endPool: pool,
    supplyStart: ISSUER_SUPPLY, supplyEnd: supply,
    reservesStart: ISSUER_SUPPLY, reservesEnd: reserves,
    feeIncome: fee, totalProfit,
  };
}

/** 参数的组合检查（单个输入框的格式由 parseNum 检查）。返回中文提示或 null。 */
export function validatePeg(p: PegParams): string | null {
  if (!(p.startPrice > 0.5 && p.startPrice < 1.5)) return "起始价格要在 0.5 到 1.5 之间（不含端点）。";
  if (!(p.redeemFee >= 0 && p.redeemFee < 0.5)) return "赎回费要在 0% 到 50% 之间。";
  if (!(p.mintFee >= 0 && p.mintFee < 0.5)) return "铸造费要在 0% 到 50% 之间。";
  if (!(p.depth > 0)) return "池子深度要大于 0。";
  if (Math.abs(p.sellPerRound) > p.depth * 0.9) return "每轮抛售量不能超过池子单边深度的 90%，否则池子会被一边换空。";
  return null;
}
