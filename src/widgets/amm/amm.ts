// x·y = k 交易器的纯逻辑（Uniswap v2 式恒定乘积池）。
// 记号：x = 池里的 USDC，y = 池里的 ETH，手续费 f 从输入里扣、留在池子里，γ = 1 − f。
// 成交公式与第 12 章三明治组件完全相同（直接复用 sandwich.ts 的 getOut）：
//   用 in 换出：out = γ·in·R_out / (R_in + γ·in)
import { getOut, DEFAULT_POOL, parseNum } from "../sandwich/sandwich";
export { parseNum };

export type AmmPool = { x: number; y: number; fee: number };
export type Dir = "buy" | "sell"; // buy：付 USDC 买 ETH；sell：付 ETH 换 USDC

/** 与 12.2 节相同的虚构池子：1,000 ETH + 3,000,000 USDC，手续费 0.3%。 */
export const DEFAULT_AMM: AmmPool = { x: DEFAULT_POOL.usdc, y: DEFAULT_POOL.eth, fee: DEFAULT_POOL.fee };

/** 按 ETH 数量和价格建一个池子。 */
export const makePool = (eth: number, price: number, fee: number): AmmPool => ({ x: eth * price, y: eth, fee });

/** 池内价格（USDC/ETH）= x / y。 */
export const spot = (p: AmmPool) => p.x / p.y;

/** 已经投入 a 之后，再投入一单位能多换出多少（买：ETH/USDC；卖：USDC/ETH）。 */
export function marginalOut(p: AmmPool, dir: Dir, a: number): number {
  const g = 1 - p.fee;
  const [rin, rout] = dir === "buy" ? [p.x, p.y] : [p.y, p.x];
  return (g * rin * rout) / (rin + g * a) ** 2;
}

export type SwapResult = {
  dir: Dir;
  amountIn: number;
  out: number;
  avgPrice: number; // 平均成交价（USDC/ETH，含手续费）
  spotBefore: number;
  spotAfter: number;
  impact: number; // 价格冲击：按交易前池价、扣掉手续费后本该拿到的，实际少拿的比例 = γ·in / (R_in + γ·in)
  feePaid: number; // 付给池子的手续费（以输入币计）
  pool: AmmPool; // 交易后的池子
  kBefore: number;
  kAfter: number;
};

export function swap(p: AmmPool, dir: Dir, amountIn: number): SwapResult {
  const g = 1 - p.fee;
  const a = Number.isFinite(amountIn) && amountIn > 0 ? amountIn : 0;
  const [rin, rout] = dir === "buy" ? [p.x, p.y] : [p.y, p.x];
  const out = getOut(a, rin, rout, p.fee);
  const pool: AmmPool = dir === "buy" ? { x: p.x + a, y: p.y - out, fee: p.fee } : { x: p.x - out, y: p.y + a, fee: p.fee };
  const avgPrice = a > 0 && out > 0 ? (dir === "buy" ? a / out : out / a) : spot(p);
  return {
    dir, amountIn: a, out, avgPrice,
    spotBefore: spot(p), spotAfter: spot(pool),
    impact: a > 0 ? (g * a) / (rin + g * a) : 0,
    feePaid: p.fee * a,
    pool, kBefore: p.x * p.y, kAfter: pool.x * pool.y,
  };
}

export type ArbResult = {
  dir: Dir | null; // null：外部价在手续费带内，套利无利可图
  amountIn: number;
  out: number;
  profit: number; // 按外部价折成 USDC（未扣 gas）
  pool: AmmPool;
  spotAfter: number;
};

/**
 * 套利者的最优单笔交易：一直做到“最后一单位刚好不赚钱”为止。
 * 买（池价低于外部价 P）：每投 1 USDC 边际换到 γxy/(x+γa)² ETH，令它 × P = 1，
 *   得 a = (√(γ·x·y·P) − x) / γ。
 * 卖（池价高于外部价）：每投 1 ETH 边际换到 γxy/(y+γa)² USDC，令它 = P，
 *   得 a = (√(γ·x·y / P) − y) / γ。
 * 手续费为 0 时，池价正好回到 P，利润 = (√(P·y) − √x)²。
 */
export function arbitrage(p: AmmPool, ext: number): ArbResult {
  const g = 1 - p.fee;
  const none: ArbResult = { dir: null, amountIn: 0, out: 0, profit: 0, pool: p, spotAfter: spot(p) };
  if (!(ext > 0)) return none;
  if (marginalOut(p, "buy", 0) * ext > 1) {
    const a = (Math.sqrt(g * p.x * p.y * ext) - p.x) / g;
    const r = swap(p, "buy", a);
    return { dir: "buy", amountIn: a, out: r.out, profit: Math.max(0, r.out * ext - a), pool: r.pool, spotAfter: r.spotAfter };
  }
  if (marginalOut(p, "sell", 0) > ext) {
    const a = (Math.sqrt((g * p.x * p.y) / ext) - p.y) / g;
    const r = swap(p, "sell", a);
    return { dir: "sell", amountIn: a, out: r.out, profit: Math.max(0, r.out - a * ext), pool: r.pool, spotAfter: r.spotAfter };
  }
  return none;
}

export type AmountParsed = { ok: true; value: number } | { ok: false; error: string };

/** 交易数量的输入校验：必须是正数，且不超过池子里同种币的 5 倍。0 和负数统一提示“要大于 0”。 */
export function parseAmount(text: string, p: AmmPool, dir: Dir): AmountParsed {
  const name = dir === "buy" ? "买入金额" : "卖出数量";
  const r = parseNum(text, -Infinity, Infinity, name);
  if (!r.ok) return r;
  if (r.value <= 0) return { ok: false, error: `${name}要大于 0。` };
  const max = dir === "buy" ? p.x * 5 : p.y * 5;
  if (r.value > max) {
    const s = max.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return { ok: false, error: `单子太大：最多填池子里${dir === "buy" ? " USDC" : " ETH"} 的 5 倍（${s}）。再大的单子会把价格推到离谱的地步，现实中会拆单或走更深的池子。` };
  }
  return { ok: true, value: r.value };
}
