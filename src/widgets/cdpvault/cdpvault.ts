// CDP 金库与 Liquity 式赎回的纯逻辑（抵押品是 ETH，稳定币按 1 美元计）。
// 金库：押 q 个 ETH（价格 p），欠 debt 个稳定币。
//   抵押率 CR = q·p / debt；最低抵押率 MCR（如 Liquity 110%、Sky 的 ETH 金库常见 150% 左右）。
//   CR < MCR 就会被清算。清算价 = debt·MCR / q。
//   这和第 22 章的清算价 debt / (q × 清算阈值) 是同一个式子：清算阈值 LT = 1 / MCR。
//   稳定费（借款利率）按年复利累计：debt(t) = debt × (1 + r)^(t/365)。
// 赎回：任何人都可以交出 X 个稳定币，按 1 稳定币 = 1 美元换走金库里的 ETH，减去赎回费。
//   顺序：Liquity v1 从抵押率最低的金库开始（低于 MCR 110% 的跳过，它们该被清算）；
//         Liquity v2 从借款利率最低的金库开始（TroveManager 只跳过抵押率低于 100% 的金库）。
//   每个金库被还掉 min(剩余 X, 它的债务) 的债，同时拿走等值的 ETH；金库债务清零就关闭，剩下的 ETH 归借款人。
//   赎回费 f：赎回者实际拿到 X × (1 − f) 美元的 ETH。
//     feeTo = "stakers"（v1）：费用付给 LQTY 质押者；feeTo = "troves"（v2）：费用留在被赎回的金库里，补偿借款人。
// 守恒：烧掉的稳定币 X = 被还掉的债务之和 = 被拿走的 ETH 之和 × p；赎回者 + 费用 = 被拿走的 ETH。

export type VaultInput = { qty: number; price: number; debt: number; mcr: number };
export type VaultMetrics = { collValue: number; cr: number; liqPrice: number | null; maxDebt: number; dropToLiq: number | null };

export function vaultMetrics(v: VaultInput): VaultMetrics {
  const collValue = v.qty * v.price;
  const cr = v.debt > 0 ? collValue / v.debt : Infinity;
  const liqPrice = v.debt > 0 && v.qty > 0 ? (v.debt * v.mcr) / v.qty : null;
  return {
    collValue,
    cr,
    liqPrice,
    maxDebt: collValue / v.mcr,
    dropToLiq: liqPrice === null ? null : 1 - liqPrice / v.price,
  };
}

/** 稳定费按年复利累计 days 天之后的债务。 */
export const accrue = (debt: number, rate: number, days: number) => debt * (1 + rate) ** (days / 365);

export type Trove = { id: string; coll: number; debt: number; rate: number };
export type Mode = "cr" | "rate";

/** 赎回时跳过抵押率低于多少的金库：v1 是 MCR 110%，v2 是 100%（Liquity v2 TroveManager）。 */
export const REDEEM_SKIP_BELOW: Record<Mode, number> = { cr: 1.1, rate: 1.0 };

/** 可被赎回的金库及顺序。 */
export function redemptionOrder(troves: Trove[], price: number, mode: Mode, mcr: number): Trove[] {
  const cr = (t: Trove) => (t.debt > 0 ? (t.coll * price) / t.debt : Infinity);
  return troves
    .filter((t) => t.debt > 0 && cr(t) >= mcr)
    .slice()
    .sort((a, b) => (mode === "cr" ? cr(a) - cr(b) : a.rate - b.rate) || a.id.localeCompare(b.id));
}

export type RedeemOpts = { amount: number; price: number; mode: Mode; fee: number; mcr: number; feeTo: "stakers" | "troves" };
export type RedeemStep = { id: string; debtPaid: number; collTaken: number; closed: boolean; crBefore: number };
export type RedeemResult = {
  steps: RedeemStep[];
  troves: Trove[]; // 赎回之后
  redeemerColl: number; // 赎回者拿到的 ETH
  feeColl: number; // 费用（ETH）
  unfilled: number; // 没能赎回的稳定币（可赎回的债务不够）
};

export function redeem(troves: Trove[], o: RedeemOpts): RedeemResult {
  const order = redemptionOrder(troves, o.price, o.mode, o.mcr);
  const after = new Map(troves.map((t) => [t.id, { ...t }]));
  let left = Math.max(0, o.amount);
  const steps: RedeemStep[] = [];
  let feeColl = 0;
  for (const t of order) {
    if (left <= 0) break;
    const cur = after.get(t.id)!;
    const pay = Math.min(left, cur.debt);
    const coll = pay / o.price;
    const f = coll * o.fee;
    steps.push({ id: t.id, debtPaid: pay, collTaken: coll, closed: pay >= cur.debt - 1e-9, crBefore: (cur.coll * o.price) / cur.debt });
    cur.debt -= pay;
    cur.coll -= coll;
    if (o.feeTo === "troves") cur.coll += f; // 费用留在被赎回的金库里
    feeColl += f;
    left -= pay;
  }
  const taken = steps.reduce((a, s) => a + s.collTaken, 0);
  return { steps, troves: troves.map((t) => after.get(t.id)!), redeemerColl: taken - feeColl, feeColl, unfilled: left };
}

/**
 * Liquity v1 的动态赎回费（简化，不含时间衰减）：
 *   新基础利率 = 旧基础利率 + (本次赎回量 ÷ 总供应) ÷ 2；费率 = 0.5% + 新基础利率，最多 100%。
 */
export function baseRateFee(a: { baseRate: number; amount: number; supply: number }) {
  const newBaseRate = Math.min(1, a.baseRate + (a.supply > 0 ? a.amount / a.supply / 2 : 0));
  return { newBaseRate, fee: Math.min(1, 0.005 + newBaseRate) };
}

/** 示意用的 5 个金库（ETH = 1,500 时抵押率都高于 110%）。 */
export const DEFAULT_TROVES: Trove[] = [
  { id: "甲", coll: 20, debt: 15_000, rate: 0.045 },
  { id: "乙", coll: 6, debt: 7_500, rate: 0.06 },
  { id: "丙", coll: 10, debt: 10_000, rate: 0.03 },
  { id: "丁", coll: 4, debt: 4_800, rate: 0.08 },
  { id: "戊", coll: 30, debt: 12_000, rate: 0.02 },
];

export function validateVault(v: VaultInput): string | null {
  if (!(v.mcr > 1)) return "最低抵押率必须高于 100%：否则抵押品还不够还债。";
  const max = (v.qty * v.price) / v.mcr;
  if (v.debt > max) return `按最低抵押率 ${(v.mcr * 100).toFixed(0)}%，这些 ETH 最多只能借 ${max.toLocaleString("en-US", { maximumFractionDigits: 0 })} 个稳定币。`;
  return null;
}
