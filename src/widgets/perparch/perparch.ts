// 三种链上永续架构的“同一笔开仓”对比（纯逻辑，全部为虚构参数）。
// 交易者开一个 qty 个 ETH 的多单，指数价（外部现货价）为 index。
//   订单簿：吃卖单阶梯。第 i 档价格 = index × (1 + 半价差 + i × 档距)，每档挂 levelUsd 美元。对手方是挂单的做市商。
//   预言机定价池（GMX / Jupiter 式）：按预言机价成交，另收“价格冲击费” = (名义价值)² / impactScale（费率与仓位大小成正比）；
//     单边持仓不得超过 OI 上限。对手方是 LP 池。
//   vAMM（Perpetual Protocol v1 式）：虚拟的 x·y = k 池，没有真钱，只用来定价；成交公式直接用第 20 章 amm.ts 的 swap（手续费 0）。
//     对手方是之后在 vAMM 里反向交易的其他人，钱都放在同一个金库里。
// 三种架构都另收同样的交易手续费 fee（按成交额），便于比较。
// 盈亏按之后的价格 p1 计（不计平仓成本）：交易者 = qty(p1 − 均价) − 手续费；对手方 = −qty(p1 − 均价)；手续费归协议或 LP。三者相加恒为 0。
import { swap, spot, makePool, arbitrage, type AmmPool } from "../amm/amm";

export type Venue = "book" | "pool" | "vamm";

export type ArchConfig = {
  index: number;
  fee: number;
  book: { halfSpread: number; step: number; levelUsd: number; levels: number };
  pool: { impactScale: number; oiCapUsd: number };
  vamm: { baseQty: number }; // 虚拟池里的 ETH 数量（USDC = baseQty × index）
};

export const DEFAULT_ARCH: ArchConfig = {
  index: 1_500,
  fee: 0.0005,
  book: { halfSpread: 0.0001, step: 0.0002, levelUsd: 100_000, levels: 400 },
  pool: { impactScale: 3e9, oiCapUsd: 20e6 },
  vamm: { baseQty: 200_000 },
};

export type Fill = {
  venue: Venue;
  qty: number;
  avg: number; // 平均成交价
  cost: number; // qty × 均价（不含手续费）
  impactFee: number; // 价格冲击费（只有预言机定价池有）
  priceAfter: number; // 这笔单之后，这个市场自己的价格
  worst: number; // 最后一笔成交价
  slippage: number; // 均价相对指数价的偏离
  levelsUsed?: number;
};
export type FillOrError = Fill | { error: string };

export function fillBook(index: number, qty: number, cfg: ArchConfig = DEFAULT_ARCH): FillOrError {
  const { halfSpread, step, levelUsd, levels } = cfg.book;
  let left = qty;
  let cost = 0;
  let worst = index * (1 + halfSpread);
  let used = 0;
  for (let i = 0; i < levels && left > 1e-12; i++) {
    const px = index * (1 + halfSpread + i * step);
    const size = levelUsd / px;
    const take = Math.min(size, left);
    cost += take * px;
    left -= take;
    worst = px;
    used = i + 1;
  }
  if (left > 1e-9) {
    let total = 0;
    for (let i = 0; i < levels; i++) total += levelUsd / (index * (1 + halfSpread + i * step));
    return { error: `订单簿深度不够：卖单一共只有约 ${Math.floor(total).toLocaleString("en-US")} 个 ETH（${levels} 档，最远到指数价上方 ${((halfSpread + (levels - 1) * step) * 100).toFixed(1)}%）。现实中要拆单，或者等做市商补单。` };
  }
  const avg = cost / qty;
  return { venue: "book", qty, avg, cost, impactFee: 0, priceAfter: worst, worst, slippage: avg / index - 1, levelsUsed: used };
}

export function fillPool(index: number, qty: number, cfg: ArchConfig = DEFAULT_ARCH): FillOrError {
  const notional = qty * index;
  if (notional > cfg.pool.oiCapUsd) {
    return { error: `超过池子的多头持仓上限（OI 上限 ${(cfg.pool.oiCapUsd / 1e4).toLocaleString("en-US", { maximumFractionDigits: 0 })} 万美元，约 ${Math.floor(cfg.pool.oiCapUsd / index).toLocaleString("en-US")} 个 ETH）。上限是为了让 LP 不至于一次赔光、也防止有人操纵价格。` };
  }
  const impactFee = (notional * notional) / cfg.pool.impactScale;
  return { venue: "pool", qty, avg: index, cost: notional, impactFee, priceAfter: index, worst: index, slippage: 0 };
}

export const vammPool = (cfg: ArchConfig = DEFAULT_ARCH): AmmPool => makePool(cfg.vamm.baseQty, cfg.index, 0);

export function fillVamm(index: number, qty: number, cfg: ArchConfig = DEFAULT_ARCH): FillOrError {
  const pool = makePool(cfg.vamm.baseQty, index, 0);
  if (qty >= pool.y * 0.9) return { error: `单子太大：虚拟池里只有 ${pool.y.toLocaleString("en-US")} 个虚拟 ETH，买走九成以上价格会被推到离谱的地步。` };
  const cost = (pool.x * qty) / (pool.y - qty); // 与 amm.ts 的 swap 一致：投入 cost 正好换出 qty
  const r = swap(pool, "buy", cost);
  return { venue: "vamm", qty, avg: cost / qty, cost, impactFee: 0, priceAfter: r.spotAfter, worst: r.spotAfter, slippage: cost / qty / index - 1 };
}

export function compareAll(index: number, qty: number, cfg: ArchConfig = DEFAULT_ARCH): Record<Venue, FillOrError> {
  return { book: fillBook(index, qty, cfg), pool: fillPool(index, qty, cfg), vamm: fillVamm(index, qty, cfg) };
}

export type Settlement = { trader: number; counterparty: number; fees: number; tradeFee: number; pricePnl: number };

/** 价格变到 p1 后（多单）：交易者、对手方、手续费三方的盈亏。 */
export function settle(f: Fill, p1: number, fee: number): Settlement {
  const pricePnl = f.qty * (p1 - f.avg);
  const tradeFee = fee * f.cost;
  const fees = tradeFee + f.impactFee;
  return { trader: pricePnl - fees, counterparty: -pricePnl, fees, tradeFee, pricePnl };
}

export type RoundTrip = { traderPnl: number; arbPnl: number; restored: boolean; exitAvg: number; arbDir: "buy" | "sell" | null };

/**
 * vAMM 的往返演示（不计手续费）：交易者买入 qty → 套利者把 vAMM 价格推到 p1（第 20 章 amm.ts 的 arbitrage，手续费 0 时正好到 p1）
 * → 交易者卖出 qty 平仓 → 套利者反向平仓。最后虚拟池回到原状，两人的盈亏正好相反：vAMM 自己不出钱，赢家的钱来自输家。
 */
export function vammRoundTrip(index: number, qty: number, p1: number, cfg: ArchConfig = DEFAULT_ARCH): RoundTrip {
  const p0 = makePool(cfg.vamm.baseQty, index, 0);
  const cost = (p0.x * qty) / (p0.y - qty);
  const open = swap(p0, "buy", cost);
  const arb = arbitrage(open.pool, p1);
  const afterArb = arb.pool;
  const close = swap(afterArb, "sell", qty);
  const traderPnl = close.out - cost;
  let arbPnl = 0;
  let pool = close.pool;
  if (arb.dir === "buy") {
    const back = swap(pool, "sell", arb.out);
    arbPnl = back.out - arb.amountIn;
    pool = back.pool;
  } else if (arb.dir === "sell") {
    const need = (pool.x * arb.amountIn) / (pool.y - arb.amountIn);
    const back = swap(pool, "buy", need);
    arbPnl = arb.out - need;
    pool = back.pool;
  }
  const restored = Math.abs(pool.y - p0.y) / p0.y < 1e-9 && Math.abs(pool.x - p0.x) / p0.x < 1e-9;
  return { traderPnl, arbPnl, restored, exitAvg: close.out / qty, arbDir: arb.dir };
}

export { spot };
