// 健康因子与清算的纯逻辑（借款统一用 USDC 计价，价格 1）。
//   抵押品价值 C = Σ 数量 × 价格
//   借款上限    = Σ 数量 × 价格 × LTV
//   加权抵押    W = Σ 数量 × 价格 × 清算阈值 LT
//   健康因子 HF = W / 债务 D；HF < 1 时任何人都可以清算。
// 清算一步：清算人替借款人还掉 x 美元债务，按 x × (1 + 罚金) 的价值拿走一种抵押品；
//   罚金里有一份（protocolShare）归协议，其余是清算人的毛利（还没扣 gas 和卖出滑点）。
// 两种规则：
//   fixed（Aave 式）：罚金固定；每次最多还 close factor × 债务。closeRule = "aave" 时按 Aave v3.3
//     （aave-v3-origin LiquidationLogic.sol，按单个资产算）：只有“被拿走的那种抵押品价值 ≥ fullBelow（2,000 美元）
//     且被偿还的那种债务 ≥ fullBelow 且 HF > 0.95”时限 50%，否则 100%；
//     防零头（MustNotLeaveDust）：若清算后这种抵押品和这种债务都没清空，两者剩余都要 ≥ fullBelow / 2（1,000 美元）。
//     上限 100% 时清算人可以清空这种抵押品；上限 50% 时只能少还；少还到 ≤ 0 就换下一种抵押品。
//   ramp（Kamino 式，按 Kamino 文档与 klend 源码简化）：每次最多还 stepFrac × 债务（LTV 高于 fullAboveLtv 时 100%）；
//     罚金 = 超出量（当前 LTV − 加权清算 LTV），夹在 [minBonus, maxBonus] 之间，再不超过 1 − 当前 LTV；
//     当前 LTV ≥ 99%（已接近资不抵债）时改用 max(badDebtBonus, 1 − LTV)。
//   “不超过 1 − LTV”保证 1 + 罚金 ≤ 抵押 ÷ 债务（因为 1/x ≥ 2 − x），清算本身不会把仓位推向资不抵债。
// 每一步之后若抵押品清空而债务还在，剩余债务记为坏账（由协议/存款人承担），债务清零。
// 资金守恒（都按当前价格计）：借款人净值的减少 = 清算人毛利 + 协议分成 − 坏账。

export type Collateral = { id: string; qty: number; price: number; ltv: number; lt: number };
export type Account = { collaterals: Collateral[]; debt: number };

export type Metrics = { collValue: number; weighted: number; borrowLimit: number; hf: number; ltvNow: number; liqLtv: number };

export function metrics(a: Account): Metrics {
  let collValue = 0, weighted = 0, borrowLimit = 0;
  for (const c of a.collaterals) {
    const v = c.qty * c.price;
    collValue += v;
    weighted += v * c.lt;
    borrowLimit += v * c.ltv;
  }
  const hf = a.debt > 0 ? weighted / a.debt : Infinity;
  const ltvNow = collValue > 0 ? a.debt / collValue : a.debt > 0 ? Infinity : 0;
  const liqLtv = collValue > 0 ? weighted / collValue : 0;
  return { collValue, weighted, borrowLimit, hf, ltvNow, liqLtv };
}

/** 只让一种抵押品的价格变、其他不变时，HF 恰好 = 1 的价格；不存在（其余已够或该资产为 0）返回 null。 */
export function liqPriceFor(a: Account, id: string): number | null {
  const c = a.collaterals.find((x) => x.id === id);
  if (!c || c.qty <= 0 || c.lt <= 0 || a.debt <= 0) return null;
  const rest = metrics(a).weighted - c.qty * c.price * c.lt;
  const p = (a.debt - rest) / (c.qty * c.lt);
  return p > 0 ? p : null;
}

/** 所有非稳定币抵押品按同一比例 k 变动时，HF = 1 的 k（例如 0.8 = 一起跌 20%）。 */
export function uniformDropToLiq(a: Account, stable = "USDC"): number | null {
  let vol = 0, fixed = 0;
  for (const c of a.collaterals) {
    const w = c.qty * c.price * c.lt;
    if (c.id === stable) fixed += w;
    else vol += w;
  }
  if (vol <= 0 || a.debt <= 0) return null;
  const k = (a.debt - fixed) / vol;
  return k > 0 ? k : null;
}

export type LiqParams =
  | { mode: "fixed"; bonus: number; closeRule: "aave" | 0.5 | 1; protocolShare: number; order: string[]; fullBelow: number }
  | { mode: "ramp"; minBonus: number; maxBonus: number; stepFrac: number; protocolShare: number; order: string[]; fullBelow: number; badDebtBonus: number; fullAboveLtv: number; lowestLtFirst?: boolean };

export type Step = {
  asset: string;
  hfBefore: number;
  debtBefore: number;
  bonus: number;
  closeFactor: number;
  repaid: number;
  seizedQty: number;
  seizedValue: number;
  hfAfter: number;
  badDebt: number; // 这一步之后记下的坏账（只在抵押品清空时出现）
};

export type LiqResult = {
  steps: Step[];
  final: Account;
  totalRepaid: number;
  liquidatorProfit: number; // 清算人毛利（罚金扣协议分成，未扣 gas、滑点）
  protocolFee: number;
  badDebt: number;
  borrowerLoss: number; // 借款人净值（抵押 − 债务）的减少
};

const EPS = 1e-9;
const MAX_STEPS = 500;

function stepBonus(p: LiqParams, a: Account): number {
  if (p.mode === "fixed") return p.bonus;
  const m = metrics(a);
  if (m.ltvNow >= 0.99) return Math.max(p.badDebtBonus, 1 - m.ltvNow);
  const over = m.ltvNow - m.liqLtv;
  let b = Math.min(p.maxBonus, Math.max(p.minBonus, over));
  b = Math.min(b, 1 - m.ltvNow);
  return Math.max(0, b);
}

function closeFactor(p: LiqParams, a: Account, hf: number, c: Collateral): number {
  const m = metrics(a);
  if (p.mode === "ramp") {
    if (p.fullBelow > 0 && a.debt < p.fullBelow) return 1;
    return m.ltvNow > p.fullAboveLtv ? 1 : p.stepFrac;
  }
  if (p.closeRule === "aave") {
    const small = p.fullBelow > 0 && (c.qty * c.price < p.fullBelow || a.debt < p.fullBelow);
    return small || hf <= 0.95 ? 1 : 0.5;
  }
  return p.closeRule;
}

export function liquidate(start: Account, p: LiqParams): LiqResult {
  let a: Account = { debt: start.debt, collaterals: start.collaterals.map((c) => ({ ...c })) };
  const steps: Step[] = [];
  let liquidatorProfit = 0, protocolFee = 0, badDebt = 0, totalRepaid = 0;
  while (steps.length < MAX_STEPS && a.debt > EPS) {
    const m = metrics(a);
    if (m.hf >= 1) break;
    const order = p.mode === "ramp" && p.lowestLtFirst
      ? [...a.collaterals].sort((x, y) => x.lt - y.lt).map((x) => x.id)
      : [...p.order, ...a.collaterals.map((c) => c.id)];
    const bonus = stepBonus(p, a);
    // 依次尝试各种抵押品，取第一种“这一步允许还款 > 0”的
    let pick: { c: Collateral; cf: number; repaid: number } | null = null;
    for (const id of order) {
      const c = a.collaterals.find((x) => x.id === id);
      if (!c || c.qty * c.price <= EPS) continue;
      const cf = closeFactor(p, a, m.hf, c);
      const assetValue = c.qty * c.price;
      let repaid = Math.min(cf * a.debt, assetValue / (1 + bonus));
      if (p.mode === "fixed" && p.closeRule === "aave" && p.fullBelow > 0) {
        const minLeft = p.fullBelow / 2;
        const debtLeft = a.debt - repaid;
        const collLeft = assetValue - repaid * (1 + bonus);
        if (debtLeft > EPS && collLeft > EPS && (debtLeft < minLeft || collLeft < minLeft)) {
          // 源码先把还款截到上限，截完若留零头就回滚（MustNotLeaveDust）：
          // 上限 100% 时清算人可以清空这种抵押品；上限 50% 时只能少还，让两边都留够 1,000 美元
          repaid = cf >= 1 ? Math.min(a.debt, assetValue / (1 + bonus)) : Math.min(repaid, (assetValue - minLeft) / (1 + bonus), a.debt - minLeft);
        }
      }
      if (repaid > EPS) { pick = { c, cf, repaid }; break; }
    }
    if (!pick) break;
    const { c, cf, repaid } = pick;
    const seizedValue = repaid * (1 + bonus);
    const seizedQty = Math.min(c.qty, seizedValue / c.price);
    const fee = repaid * bonus * p.protocolShare;
    const debtBefore = a.debt;
    c.qty = seizedQty >= c.qty - EPS / Math.max(c.price, 1) ? 0 : c.qty - seizedQty;
    a.debt -= repaid;
    totalRepaid += repaid;
    protocolFee += fee;
    liquidatorProfit += repaid * bonus - fee;
    let bd = 0;
    if (metrics(a).collValue <= EPS && a.debt > EPS) {
      bd = a.debt;
      badDebt += bd;
      a.debt = 0;
    }
    if (a.debt < EPS) a.debt = 0;
    steps.push({ asset: c.id, hfBefore: m.hf, debtBefore, bonus, closeFactor: cf, repaid, seizedQty, seizedValue, hfAfter: metrics(a).hf, badDebt: bd });
  }
  const e0 = metrics(start).collValue - start.debt;
  const e1 = metrics(a).collValue - a.debt;
  return { steps, final: a, totalRepaid, liquidatorProfit, protocolFee, badDebt, borrowerLoss: e0 - e1 };
}

/** 守恒检查：应当为 0。借款人净值减少 − 清算人毛利 − 协议分成 + 坏账。 */
export function checkConservation(start: Account, r: LiqResult): number {
  return r.borrowerLoss - r.liquidatorProfit - r.protocolFee + r.badDebt;
}

// 组件默认情景：价格用 2026-12-21 UTC 中午快照（ETH 约 1,500、SOL 约 58）；参数是虚构的“典型值”。
export const DEFAULT_ACCOUNT: Account = {
  collaterals: [
    { id: "ETH", qty: 2, price: 1500, ltv: 0.8, lt: 0.83 },
    { id: "SOL", qty: 20, price: 58, ltv: 0.7, lt: 0.75 },
    { id: "USDC", qty: 1000, price: 1, ltv: 0.75, lt: 0.78 },
  ],
  debt: 3000,
};
