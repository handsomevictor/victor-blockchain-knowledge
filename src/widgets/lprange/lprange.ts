// 无常损失与 LP 收益计算器的纯逻辑。
// 一个两币池：风险币（如 ETH，数量 x）和 USDC（数量 y），价格 p = 每个风险币值多少 USDC。
// v2 全区间：LP 价值 = 2L√p；v3 区间 [pa, pb]：
//   pa < p < pb：x = L(1/√p − 1/√pb)，y = L(√p − √pa)
//   p ≤ pa：全是风险币 x = L(1/√pa − 1/√pb)，y = 0
//   p ≥ pb：全是 USDC  x = 0，y = L(√pb − √pa)
// “只拿着”（HODL）= 开仓时的两种币原样拿着不动。无常损失 = LP 价值 / HODL 价值 − 1。

/** v2 全区间的无常损失：r = 新价格 / 开仓价格。 */
export const ilV2 = (r: number) => (2 * Math.sqrt(r)) / (1 + r) - 1;

export type V2Result = { hodl: number; lpNoFee: number; fees: number; lp: number; il: number; vsHodl: number };

/**
 * v2：开仓价值 V0（一半风险币一半 USDC），价格从 p0 变到 p1，手续费年化 apr，持有 days 天。
 * 手续费按“开仓价值 × 年化 × 天数/365”的单利粗算。
 */
export function v2Position(V0: number, p0: number, p1: number, apr: number, days: number): V2Result {
  const r = p1 / p0;
  const hodl = (V0 * (1 + r)) / 2;
  const lpNoFee = V0 * Math.sqrt(r);
  const fees = (V0 * apr * days) / 365;
  const lp = lpNoFee + fees;
  return { hodl, lpNoFee, fees, lp, il: ilV2(r), vsHodl: lp / hodl - 1 };
}

/** 区间 [pa, pb]、流动性 L、价格 p 时的持仓。 */
export function rangeAmounts(L: number, p: number, pa: number, pb: number): { x: number; y: number } {
  if (p <= pa) return { x: L * (1 / Math.sqrt(pa) - 1 / Math.sqrt(pb)), y: 0 };
  if (p >= pb) return { x: 0, y: L * (Math.sqrt(pb) - Math.sqrt(pa)) };
  return { x: L * (1 / Math.sqrt(p) - 1 / Math.sqrt(pb)), y: L * (Math.sqrt(p) - Math.sqrt(pa)) };
}

/** 价格 p0 时，价值 V0 能在 [pa, pb] 里提供多少流动性 L（要求 pa < p0 < pb）。 */
export function liquidityForValue(V0: number, p0: number, pa: number, pb: number): number {
  return V0 / (2 * Math.sqrt(p0) - p0 / Math.sqrt(pb) - Math.sqrt(pa));
}

/**
 * 资本效率：同样的钱，在 [pa, pb] 里提供的流动性是全区间的几倍。
 * = 2√p0 / (2√p0 − p0/√pb − √pa)；p0 在区间的几何中点时化简为 1 / (1 − (pa/pb)^¼)。
 */
export function efficiency(p0: number, pa: number, pb: number): number {
  return (2 * Math.sqrt(p0)) / (2 * Math.sqrt(p0) - p0 / Math.sqrt(pb) - Math.sqrt(pa));
}

/**
 * 假设价格在对数刻度上从 p0 匀速走到 p1，其中有多大比例的时间在 [pa, pb] 内。
 * （只是为了算手续费的粗略假设：真实价格会来回走。）
 */
export function inRangeFraction(p0: number, p1: number, pa: number, pb: number): number {
  const a = Math.log(p0), b = Math.log(p1), lo = Math.log(pa), hi = Math.log(pb);
  if (a === b) return a >= lo && a <= hi ? 1 : 0;
  const s = Math.min(a, b), e = Math.max(a, b);
  const inside = Math.max(0, Math.min(e, hi) - Math.max(s, lo));
  return inside / (e - s);
}

export type V3Result = {
  L: number;
  eff: number;
  x0: number; y0: number; // 开仓时的风险币、USDC
  x1: number; y1: number; // 结束时
  hodl: number; lpNoFee: number; il: number;
  frac: number; fees: number; lp: number; vsHodl: number;
  outOfRange: "below" | "above" | null;
};

/**
 * v3 区间头寸。手续费：全区间 LP 的年化 apr × 资本效率 × 在区间内的时间比例
 * （同样的钱流动性是全区间的 eff 倍，所以在区间内时分到 eff 倍手续费；出了区间一分不拿）。
 */
export function v3Position(V0: number, p0: number, p1: number, pa: number, pb: number, apr: number, days: number): V3Result {
  const L = liquidityForValue(V0, p0, pa, pb);
  const a0 = rangeAmounts(L, p0, pa, pb);
  const a1 = rangeAmounts(L, p1, pa, pb);
  const hodl = a0.x * p1 + a0.y;
  const lpNoFee = a1.x * p1 + a1.y;
  const eff = efficiency(p0, pa, pb);
  const frac = inRangeFraction(p0, p1, pa, pb);
  const fees = (V0 * apr * days * eff * frac) / 365;
  const lp = lpNoFee + fees;
  return {
    L, eff, x0: a0.x, y0: a0.y, x1: a1.x, y1: a1.y,
    hodl, lpNoFee, il: lpNoFee / hodl - 1,
    frac, fees, lp, vsHodl: lp / hodl - 1,
    outOfRange: p1 < pa ? "below" : p1 > pb ? "above" : null,
  };
}
