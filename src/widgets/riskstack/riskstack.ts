// 风险叠加计算器的纯逻辑。
// 每一层 i 在一年里出事的概率 pᵢ，出事时这一层让你的资产（按 ETH 计）损失比例 ℓᵢ。几层同时出事时损失相乘：
//   剩下的价值 V = Π(1 − ℓᵢ·Xᵢ)，Xᵢ = 1 表示第 i 层出事。
// “至少一层出事”的概率：
//   相互独立：1 − Π(1 − pᵢ)；完全相关（同一个冲击按严重程度依次击穿各层）：max pᵢ；
//   不管怎样相关，都落在 Fréchet 界 max pᵢ ≤ P ≤ min(1, Σpᵢ) 之内。
// 相关性 ρ：把“独立”和“完全相关”两种情形按 (1 − ρ) : ρ 混合（混合模型，结果对 ρ 是线性的）。
// 循环杠杆（第 22.7 节）：本金 1、杠杆 L、债务 L − 1（以 ETH 计，与抵押品同向）：
//   权益 = L·V − (L − 1) = 1 − L·(1 − V)；跌幅超过清算线 1 − (L − 1)/(L·LT)（loopcalc.liqRatio）时，
//   再扣一笔清算罚金 = 罚金率 × 债务（简化：假设整笔被清算）；权益最低为 0。
// 收益：净年化 = L × 抵押品收益 − (L − 1) × 借款利率（loopcalc.netApy）；风险调整后 = 净年化 − 期望年损失。
import { netApy, liqRatio } from "../loopcalc/loopcalc";

export type Layer = { id: string; name: string; p: number; loss: number; on: boolean };

/** 默认值是示意假设，不是任何协议的真实概率。 */
export const DEFAULT_LAYERS: Layer[] = [
  { id: "val", name: "验证者罚没", p: 0.005, loss: 0.01, on: true },
  { id: "lst", name: "LST 合约漏洞", p: 0.005, loss: 0.5, on: true },
  { id: "avs", name: "再质押罚没（AVS）", p: 0.01, loss: 0.1, on: true },
  { id: "lrt", name: "LRT 合约 / 跨链 / 脱锚", p: 0.02, loss: 0.3, on: true },
  { id: "lend", name: "借贷协议坏账 / 预言机出错", p: 0.01, loss: 0.2, on: true },
];

const prod = (xs: number[]) => xs.reduce((a, b) => a * b, 1);

export const anyIndependent = (ps: number[]) => (ps.length === 0 ? 0 : 1 - prod(ps.map((p) => 1 - p)));
export const anyComonotonic = (ps: number[]) => (ps.length === 0 ? 0 : Math.max(...ps));
export const allIndependent = (ps: number[]) => (ps.length === 0 ? 0 : prod(ps));
export const allComonotonic = (ps: number[]) => (ps.length === 0 ? 0 : Math.min(...ps));
export const frechet = (ps: number[]) => ({ low: anyComonotonic(ps), high: Math.min(1, ps.reduce((a, b) => a + b, 0)) });

/** 一组出事的层（各自的损失比例）之后，按本金 1 计的权益。 */
export function equityAfter(losses: number[], leverage: number, lt: number, penalty: number): number {
  const V = prod(losses.map((l) => 1 - l));
  const drop = 1 - V;
  let eq = 1 - leverage * drop;
  if (leverage > 1) {
    const k = liqRatio(leverage, lt);
    if (k !== null && drop > 1 - k + 1e-15) eq -= penalty * (leverage - 1);
  }
  return Math.max(0, eq);
}

/** 抵押品跌多少本金归零：没杠杆是 100%；跌破清算线要多扣罚金 × (L − 1)，所以是 (1 − 罚金·(L − 1))/L，但不早于清算线。 */
export function wipeDrop(leverage: number, lt: number, penalty: number): number {
  if (leverage <= 1 + 1e-12) return 1;
  const plain = 1 / leverage;
  const k = liqRatio(leverage, lt);
  if (k === null) return plain;
  const liq = 1 - k;
  if (plain <= liq) return plain;
  return Math.max(liq, (1 - penalty * (leverage - 1)) / leverage);
}

export type RiskOpts = { leverage: number; lt: number; penalty: number; rho: number };

function expIndependent(ls: Layer[], o: RiskOpts): number {
  const n = ls.length;
  let eq = 0;
  for (let mask = 0; mask < 1 << n; mask++) {
    let pr = 1;
    const hit: number[] = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) { pr *= ls[i].p; hit.push(ls[i].loss); } else pr *= 1 - ls[i].p;
    }
    if (pr > 0) eq += pr * equityAfter(hit, o.leverage, o.lt, o.penalty);
  }
  return 1 - eq;
}

/** 完全相关：一个均匀随机数 U，第 i 层在 U < pᵢ 时出事。按 p 从大到小排，U 落在哪一段就击穿前几层。 */
function expComonotonic(ls: Layer[], o: RiskOpts): number {
  const s = [...ls].sort((a, b) => b.p - a.p);
  let eq = 0;
  for (let k = 0; k <= s.length; k++) {
    const upper = k === 0 ? 1 : s[k - 1].p;
    const lower = k === s.length ? 0 : s[k].p;
    const w = upper - lower;
    if (w > 0) eq += w * equityAfter(s.slice(0, k).map((x) => x.loss), o.leverage, o.lt, o.penalty);
  }
  return 1 - eq;
}

export function expectedLoss(layers: Layer[], o: RiskOpts): number {
  const ls = layers.filter((x) => x.on);
  if (ls.length === 0) return 0;
  const a = o.rho < 1 ? expIndependent(ls, o) : 0;
  const b = o.rho > 0 ? expComonotonic(ls, o) : 0;
  const v = (1 - o.rho) * a + o.rho * b;
  return Math.min(1, Math.max(0, v));
}

export type Summary = {
  pAny: number; pAnyCorr: number; pAnyMix: number; bounds: { low: number; high: number };
  pAll: number; pAllCorr: number;
  expLoss: number; expLossUnlev: number; sumPL: number;
  netYield: number; riskAdjusted: number; liqDrop: number | null; worst: number;
};

export function summarize(layers: Layer[], o: RiskOpts & { collYield: number; borrow: number }): Summary {
  const on = layers.filter((x) => x.on);
  const ps = on.map((x) => x.p);
  const pAny = anyIndependent(ps), pAnyCorr = anyComonotonic(ps);
  const expLoss = expectedLoss(layers, o);
  const expLossUnlev = expectedLoss(layers, { ...o, leverage: 1 });
  const netYield = netApy(o.leverage, o.collYield, o.borrow);
  const k = o.leverage > 1 ? liqRatio(o.leverage, o.lt) : null;
  return {
    pAny, pAnyCorr, pAnyMix: (1 - o.rho) * pAny + o.rho * pAnyCorr, bounds: frechet(ps),
    pAll: allIndependent(ps), pAllCorr: allComonotonic(ps),
    expLoss, expLossUnlev, sumPL: on.reduce((a, x) => a + x.p * x.loss, 0),
    netYield, riskAdjusted: netYield - expLoss,
    liqDrop: k === null ? null : 1 - k,
    worst: 1 - equityAfter(on.map((x) => x.loss), o.leverage, o.lt, o.penalty),
  };
}

/** 检查各层参数与杠杆，返回中文提示或 null。 */
export function validateLayers(layers: Layer[], leverage: number): string | null {
  for (const x of layers) {
    if (!Number.isFinite(x.p) || !Number.isFinite(x.loss)) return `“${x.name}”的参数要是数字。`;
    if (x.p < 0 || x.p > 1) return `“${x.name}”的年化概率要在 0% 到 100% 之间。`;
    if (x.loss < 0 || x.loss > 1) return `“${x.name}”的损失比例要在 0% 到 100% 之间。`;
  }
  if (!Number.isFinite(leverage) || leverage < 1) return "杠杆不能小于 1 倍（1 倍 = 不借钱）。";
  if (leverage > 20) return "杠杆超过 20 倍：常见的 e-mode 也只到 10 倍左右，请调小。";
  return null;
}
