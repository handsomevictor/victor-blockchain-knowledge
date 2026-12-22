// 资金费套利（现货多 + 永续空）的纯逻辑。
// 记号：起始价 p0，买入 q 个币的现货，同时开 q 个币的永续空单；空单用杠杆 L，保证金 M = q·p0 / L。
//   资本 C = 现货 q·p0 + 保证金 M  ⇒  q = C / (p0 · (1 + 1/L))。
//   第 t 天价格 p_t：现货盈亏 = q(p_t − p0)，空单盈亏 = q(p0 − p_t)，两者相加恒为 0（delta 中性）。
//   资金费：第 t 天按当天名义价值 q·p_t × 当天费率（年化 / 365）结算，费率为正时空头收钱；记进空单的保证金账户。
//   空单账户价值 = M + q(p0 − p_t) + 已收资金费；低于维持保证金 l·q·p_t 就被强平（本组件保守地按“剩余保证金全部亏掉”算），
//   之后现货没有了对冲，组合跟着价格涨跌。
//   成本：开仓、平仓各两笔成交（现货、永续）按成交额收手续费；资本的机会成本按年化单利计。
// 简化：忽略永续价与现货价之间的小差（基差本身的变化）；资金费按天合并（Binance 每 8 小时、Hyperliquid 每小时，合起来差不多）。
import { parseNum as parsePositive } from "../margin/margin";
export { parsePositive };

export type PathKind = "flat" | "up" | "down" | "dip" | "spike";

export const PATH_LABELS: Record<PathKind, string> = {
  flat: "横盘",
  up: "一路涨 50%",
  down: "一路跌 50%",
  dip: "先跌 40% 再涨回",
  spike: "先涨 60% 再跌回",
};

/** 确定性的价格路径（不含随机数），长度 days + 1，第 0 天 = p0。 */
export function pricePath(kind: PathKind, p0: number, days: number): number[] {
  const out: number[] = [];
  for (let t = 0; t <= days; t++) {
    const u = days > 0 ? t / days : 0;
    let m = 1;
    if (kind === "up") m = 1 + 0.5 * u;
    else if (kind === "down") m = 1 - 0.5 * u;
    else if (kind === "dip") m = 1 - 0.4 * (u <= 0.5 ? u / 0.5 : (1 - u) / 0.5);
    else if (kind === "spike") m = 1 + 0.6 * (u <= 1 / 3 ? u * 3 : (1 - u) * 1.5);
    out.push(t === 0 ? p0 : p0 * m);
  }
  return out;
}

/** 每天的资金费率（日费率 = 年化 / 365），从 start 线性变到 end，共 days 个。 */
export function fundingSchedule(startAnn: number, endAnn: number, days: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < days; i++) {
    const a = days > 1 ? startAnn + ((endAnn - startAnn) * i) / (days - 1) : startAnn;
    out.push(a / 365);
  }
  return out;
}

export type BasisInput = {
  p0: number;
  capital: number;
  days: number;
  shortLev: number; // 空单杠杆
  fundStartAnn: number; // 年化资金费（小数），开始时
  fundEndAnn: number; // 年化资金费（小数），结束时
  feeRate: number; // 每笔成交的手续费率
  capitalCostAnn: number; // 资金的机会成本（年化，小数）
  maintRate: number; // 维持保证金率
  path?: number[]; // 价格路径，缺省为横盘
};

/** 默认参数：BTC 45,100 美元（2026-12-21 快照），10 万美元资本，90 天，空单 2 倍。 */
export const DEFAULT_BASIS: BasisInput = {
  p0: 45_100,
  capital: 100_000,
  days: 90,
  shortLev: 2,
  fundStartAnn: 0.1,
  fundEndAnn: 0.1,
  feeRate: 0.0005,
  capitalCostAnn: 0.04,
  maintRate: 0.0125,
};

export type DayRow = {
  day: number;
  price: number;
  rateAnn: number; // 当天年化费率（第 0 天为 0）
  fundingDay: number; // 当天收到的资金费（负数表示付出）
  fundingCum: number;
  spotPnl: number;
  perpPnl: number; // 空单的价格盈亏（强平后为 0）
  perpEquity: number; // 空单账户价值（强平后为 0）
  maint: number;
  value: number; // 组合价值 = 现货市值 + 空单账户价值（未扣手续费和资本成本）
  hedged: boolean;
};

export type BasisResult = {
  q: number;
  spotCost: number;
  margin: number;
  notional0: number;
  liqPrice: number; // 不计资金费时空单的强平价
  rows: DayRow[];
  liquidatedDay: number | null;
  funding: number; // 累计资金费（强平后为 0：随保证金一起亏掉）
  fundingCollected: number; // 强平前一共收到（或付出）的资金费
  fees: number;
  capitalCost: number;
  net: number; // 期末净收益（已扣手续费、资本成本）
  netAnnual: number; // 净收益 ÷ 资本，按天数年化（单利）
  hedgedPnl: number; // 价格对组合的影响（未强平时恒为 0）
};

export function simulate(inp: BasisInput): BasisResult {
  const { p0, capital, days, shortLev: L, feeRate, capitalCostAnn, maintRate: l } = inp;
  const path = inp.path ?? pricePath("flat", p0, days);
  const q = capital / (p0 * (1 + 1 / L));
  const spotCost = q * p0;
  const margin = spotCost / L;
  const sched = fundingSchedule(inp.fundStartAnn, inp.fundEndAnn, days);
  const liq = (p0 + margin / q) / (1 + l);

  const rows: DayRow[] = [];
  let cum = 0;
  let liquidatedDay: number | null = null;
  for (let t = 0; t <= days; t++) {
    const p = path[t];
    const hedgedBefore = liquidatedDay === null;
    let fundingDay = 0;
    let rateAnn = 0;
    if (t > 0 && hedgedBefore) {
      rateAnn = sched[t - 1] * 365;
      fundingDay = q * p * sched[t - 1];
      cum += fundingDay;
    }
    const spotPnl = q * (p - p0);
    let perpPnl = q * (p0 - p);
    let perpEquity = margin + perpPnl + cum;
    const maint = l * q * p;
    if (hedgedBefore && perpEquity < maint) {
      liquidatedDay = t; // 当天被强平：剩余保证金按亏光算
    }
    const hedged = liquidatedDay === null;
    if (!hedged) {
      perpPnl = liquidatedDay === t ? q * (p0 - p) : 0;
      perpEquity = 0;
    }
    rows.push({ day: t, price: p, rateAnn, fundingDay, fundingCum: cum, spotPnl, perpPnl, perpEquity, maint, value: q * p + perpEquity, hedged });
  }

  const pEnd = path[days];
  const openFees = feeRate * spotCost * 2;
  const closeFees = liquidatedDay === null ? feeRate * q * pEnd * 2 : feeRate * q * pEnd; // 强平后只剩现货要卖
  const fees = openFees + closeFees;
  const capitalCost = (capital * capitalCostAnn * days) / 365;
  const endValue = rows[days].value;
  const net = endValue - capital - fees - capitalCost;
  return {
    q, spotCost, margin, notional0: spotCost, liqPrice: liq, rows, liquidatedDay,
    funding: liquidatedDay === null ? cum : 0, // 强平后，记在保证金账户里的资金费也一起亏掉
    fundingCollected: cum,
    fees, capitalCost, net,
    netAnnual: days > 0 ? (net / capital) * (365 / days) : 0,
    hedgedPnl: endValue - capital - (liquidatedDay === null ? cum : 0),
  };
}

/** 横盘时让净收益刚好为 0 的年化资金费：（手续费 + 资本成本）÷（名义价值 × 天数 / 365）。 */
export function breakevenAnnual(inp: BasisInput): number {
  const q = inp.capital / (inp.p0 * (1 + 1 / inp.shortLev));
  const notional = q * inp.p0;
  const fees = inp.feeRate * notional * 4;
  const capCost = (inp.capital * inp.capitalCostAnn * inp.days) / 365;
  return (fees + capCost) / ((notional * inp.days) / 365);
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 可以为负的数（如年化资金费 %）：允许首尾空格，不接受科学计数法。 */
export function parseSigned(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim().replace(/[,，_]/g, "").replace(/^−/, "-");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个普通数字，例如 10 或 -5。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min} 到 ${max} 之间。` };
  return { ok: true, value: v };
}
