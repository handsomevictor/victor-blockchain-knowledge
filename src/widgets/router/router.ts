// 聚合器拆单的纯逻辑：几个同一交易对（USDC → ETH）的恒定乘积池，深度和手续费不同，
// 把一笔 X USDC 的买单分给它们，让换到的 ETH 最多。
// 每个池子的产出 out_i(a) = γ_i·a·y_i / (x_i + γ_i·a) 是凹函数（买得越多越贵），
// 所以最优解满足：用到的池子“最后一块钱”的边际产出相等（= λ），没用到的池子第一块钱的边际产出 ≤ λ。
// 给定 λ，每个池子该分 a_i(λ) = max(0, (√(γ_i·x_i·y_i/λ) − x_i)/γ_i)；对 λ 二分，让 Σa_i = X。
// 每多用一个池子要多付一份 gas：枚举用哪几个池子（最多 3 个，7 种组合），取净产出最大的。
import { getOut } from "../sandwich/sandwich";

export type RPool = { name: string; x: number; y: number; fee: number }; // x = USDC 储备，y = ETH 储备

/** 已经投入 a USDC 之后，再投入 1 USDC 多换到多少 ETH。 */
export const marginal = (p: RPool, a: number) => {
  const g = 1 - p.fee;
  return (g * p.x * p.y) / (p.x + g * a) ** 2;
};

const allocAt = (p: RPool, lambda: number) => {
  const g = 1 - p.fee;
  return Math.max(0, (Math.sqrt((g * p.x * p.y) / lambda) - p.x) / g);
};

export const outFor = (pools: RPool[], alloc: number[]) => pools.reduce((s, p, i) => s + getOut(alloc[i] ?? 0, p.x, p.y, p.fee), 0);

/** 只在给定的几个池子之间分配（不计 gas），返回分配和边际产出 λ。 */
function splitAmong(pools: RPool[], idx: number[], X: number): { alloc: number[]; lambda: number } {
  const alloc = pools.map(() => 0);
  if (idx.length === 1) { alloc[idx[0]] = X; return { alloc, lambda: marginal(pools[idx[0]], X) }; }
  // λ 越大，分得越少。上界：所有池子第一块钱的边际产出的最大值（此时 Σa = 0）。
  let hi = Math.max(...idx.map((i) => marginal(pools[i], 0)));
  let lo = hi;
  const total = (l: number) => idx.reduce((s, i) => s + allocAt(pools[i], l), 0);
  while (total(lo) < X) lo /= 2;
  for (let k = 0; k < 200; k++) {
    const mid = Math.sqrt(lo * hi); // 在对数刻度上二分
    if (total(mid) > X) lo = mid; else hi = mid;
    if (hi / lo - 1 < 1e-15) break;
  }
  const lambda = Math.sqrt(lo * hi);
  let sum = 0;
  for (const i of idx) { alloc[i] = allocAt(pools[i], lambda); sum += alloc[i]; }
  // 把二分剩下的极小误差按比例摊回去，保证 Σa = X
  if (sum > 0) for (const i of idx) alloc[i] *= X / sum;
  return { alloc, lambda };
}

export type Split = {
  alloc: number[]; // 每个池子分到的 USDC
  out: number; // 换到的 ETH（未扣 gas）
  net: number; // 扣掉 gas（按 ethPrice 折成 ETH）之后
  used: number; // 用了几个池子
  lambda: number; // 用到的池子共同的边际产出（ETH/USDC）
};

/** 最优拆单。gasPerPool：每用一个池子的 gas（美元）；ethPrice：把 gas 折成 ETH 用的价格。 */
export function bestSplit(pools: RPool[], X: number, gasPerPool: number, ethPrice: number): Split {
  let best: Split | null = null;
  const n = pools.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const idx = [...Array(n).keys()].filter((i) => mask & (1 << i));
    const { alloc, lambda } = splitAmong(pools, idx, X);
    // 内部解可能把某个池子分到 0：那它其实没被用到，不算 gas
    const used = alloc.filter((a) => a > 0).length;
    const out = outFor(pools, alloc);
    const net = out - (gasPerPool * used) / ethPrice;
    if (!best || net > best.net + 1e-15) best = { alloc, out, net, used, lambda };
  }
  return best!;
}
