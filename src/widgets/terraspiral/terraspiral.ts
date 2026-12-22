// Terra 死亡螺旋的示意模型（不是历史回放）。
// 铸烧规则（Terra 的链上兑换模块）：任何人可以烧掉 1 UST，按当时价格换到价值 1 美元的新 LUNA。
// 每一轮：
//   1. 赎回：烧掉 R = r × U 个 UST（r = 每轮赎回比例，U = 本轮开始时的 UST 供应）；
//   2. 增发：铸出 m = R / P 个 LUNA（P = 本轮开始时的 LUNA 价格），LUNA 供应 N → N + m；
//   3. 卖出：赎回者把新 LUNA 卖掉，价格按“供应每增加 1%，价格下跌 e%”的规则下跌：
//        P' = P × (N / (N + m))^e，e 叫价格弹性。
//      e = 1：LUNA 总市值不变（只是被稀释）；e > 1：卖压让总市值也缩水（恐慌）；e < 1：有买盘接住。
// 覆盖率 c = LUNA 总市值 / UST 供应：理论上所有 UST 都靠“能换到多少 LUNA”撑着。
// 赎回者真正能换到的美元：新 LUNA 是边卖边跌的，按价格路径积分
//   到手 = ∫_N^{N+m} P·(N/n)^e dn，除以 R 就是“赎回 1 UST 实际卖出多少美元”（ustValue）。
//   它小于 1，正是二级市场上 UST 跌破 1 美元的原因之一。
// 一轮之后覆盖率不下降的条件：(1 + r/c)^(−(e−1)) ≥ 1 − r。e = 2 时化简为 c ≥ 1 − r。

export type SpiralParams = {
  ust: number; // UST 供应（美元）
  lunaSupply: number; // LUNA 供应（枚）
  lunaPrice: number; // LUNA 价格（美元）
  redeemFrac: number; // 每轮赎回比例（0–1）
  elasticity: number; // 价格弹性 e
  rounds: number;
};

export type SpiralRow = {
  round: number;
  burned: number; // 本轮烧掉的 UST
  minted: number; // 本轮新铸的 LUNA
  ust: number; // 本轮之后的 UST 供应
  lunaSupply: number;
  lunaPrice: number;
  lunaMcap: number;
  coverage: number; // LUNA 市值 / UST 供应
  ustValue: number; // 本轮赎回 1 UST 实际卖出的美元
};

/** halted：模型在第几轮“停链”（LUNA 供应超过 10¹⁵ 枚或价格接近 0），没有就是 null。 */
export type SpiralResult = { start: { coverage: number; lunaMcap: number }; rows: SpiralRow[]; halted: number | null };

/** 超过这个供应（或价格低于 MIN_PRICE）就停止模拟：真实的 Terra 在 LUNA 约 6.5 万亿枚时停链。 */
export const MAX_SUPPLY = 1e15;
export const MIN_PRICE = 1e-12;

/** 把 m 个新 LUNA 从供应 N、价格 P 开始一路卖出，能拿到多少美元。 */
/** 到手 ÷ R（R = m·P）。记 x = (N + m)/N，则 = (x^(1−e) − 1) / ((1 − e)(x − 1))；e = 1 时 = ln x / (x − 1)。 */
function valuePerUst(N: number, m: number, e: number): number {
  if (m <= 0) return 1;
  const lx = Math.log1p(m / N); // ln x
  const xm1 = Math.expm1(lx); // x − 1
  if (e === 0) return 1;
  if (Math.abs(e - 1) < 1e-12) return lx / xm1;
  return Math.expm1((1 - e) * lx) / ((1 - e) * xm1);
}

export function spiral(p: SpiralParams): SpiralResult {
  let U = p.ust, N = p.lunaSupply, P = p.lunaPrice;
  const rows: SpiralRow[] = [];
  let halted: number | null = null;
  for (let k = 1; k <= p.rounds; k++) {
    const R = p.redeemFrac * U;
    const m = R / P;
    const N1 = N + m;
    const P1 = P * Math.exp(-p.elasticity * Math.log1p(m / N)); // P × (N/N1)^e
    const ustValue = valuePerUst(N, m, p.elasticity);
    U -= R;
    N = N1;
    P = P1;
    rows.push({ round: k, burned: R, minted: m, ust: U, lunaSupply: N, lunaPrice: P, lunaMcap: N * P, coverage: U > 0 ? (N * P) / U : Infinity, ustValue });
    if (N > MAX_SUPPLY || P < MIN_PRICE) {
      halted = k;
      break;
    }
  }
  return { start: { coverage: (p.lunaSupply * p.lunaPrice) / p.ust, lunaMcap: p.lunaSupply * p.lunaPrice }, rows, halted };
}

/**
 * 覆盖率的分界线 c*：c > c* 时一轮之后覆盖率上升，c < c* 时下降。
 * 解 (1 + r/c)^(−(e−1)) = 1 − r：c* = r / ((1 − r)^(−1/(e−1)) − 1)。e ≤ 1 时不会螺旋，返回 0。
 */
export function stableThreshold(r: number, e: number): number {
  if (e <= 1) return 0;
  return r / ((1 - r) ** (-1 / (e - 1)) - 1);
}

export const PRESETS: { id: string; label: string; params: SpiralParams }[] = [
  { id: "big", label: "LUNA 市值是 UST 的 5 倍", params: { ust: 10e9, lunaSupply: 1e9, lunaPrice: 50, redeemFrac: 0.1, elasticity: 2, rounds: 15 } },
  { id: "small", label: "LUNA 市值只有 UST 的一半", params: { ust: 10e9, lunaSupply: 1e8, lunaPrice: 50, redeemFrac: 0.1, elasticity: 2, rounds: 15 } },
  { id: "panic", label: "市值够大，但恐慌（大赎回 + 高弹性）", params: { ust: 18e9, lunaSupply: 3.5e8, lunaPrice: 80, redeemFrac: 0.3, elasticity: 4, rounds: 15 } },
];

export function validateSpiral(p: SpiralParams): string | null {
  if (!(p.ust > 0)) return "UST 供应要大于 0。";
  if (!(p.lunaSupply > 0)) return "LUNA 供应要大于 0。";
  if (!(p.lunaPrice > 0)) return "LUNA 价格要大于 0。";
  if (!(p.redeemFrac > 0 && p.redeemFrac < 1)) return "每轮赎回比例要在 0% 到 100% 之间（不含端点）。";
  if (!(p.elasticity >= 0 && p.elasticity <= 10)) return "价格弹性要在 0 到 10 之间。";
  if (!(Number.isInteger(p.rounds) && p.rounds >= 1 && p.rounds <= 40)) return "轮数要是 1 到 40 之间的整数。";
  return null;
}
