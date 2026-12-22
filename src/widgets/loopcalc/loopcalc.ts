// 循环借贷（loop）的纯逻辑。
// 本金 A；每一轮按比例 t（= 每次借到的 LTV）借出、换回同一种抵押品、再存进去：
//   存入：A, A·t, A·t², …, A·tⁿ（第 0 轮是本金，之后 n 轮循环）
//   借款：A·t + A·t² + … + A·tⁿ
//   总存入 = A·(1 − tⁿ⁺¹)/(1 − t)，杠杆 L = 总存入 / A → 1/(1 − t)（n → ∞）
// 净年化（按自己的本金算）= L × 存款利率 − (L − 1) × 借款利率。
// 清算：抵押品相对债务资产的价格比为 k 时，HF = L·k·LT / (L − 1)；HF = 1 ⇒ k = (L − 1)/(L·LT)。
//   “存 SOL 借 USDC 再买 SOL”时 k 就是 SOL 价格的相对变化；“存 jitoSOL 借 SOL”时 k 是 jitoSOL/SOL 的兑换比。
// 利息本身也会推动 HF：抵押按存款利率、债务按借款利率连续复利，HF(t) = HF₀·e^{(s − b)t}。

export type Round = { round: number; deposit: number; borrow: number; totalDeposit: number; totalDebt: number };

export function loopRounds(principal: number, t: number, loops: number): Round[] {
  const out: Round[] = [];
  let dep = principal, totDep = principal, totDebt = 0;
  out.push({ round: 0, deposit: principal, borrow: 0, totalDeposit: totDep, totalDebt: 0 });
  for (let i = 1; i <= loops; i++) {
    const b = dep * t;
    dep = b;
    totDep += b;
    totDebt += b;
    out.push({ round: i, deposit: b, borrow: b, totalDeposit: totDep, totalDebt: totDebt });
  }
  return out;
}

export const leverageAfter = (t: number, loops: number) => (1 - t ** (loops + 1)) / (1 - t);
export const maxLeverage = (t: number) => 1 / (1 - t);
export const netApy = (L: number, supply: number, borrow: number) => L * supply - (L - 1) * borrow;

/** HF = 1 时抵押品/债务资产的价格比（相对开仓时）；L ≤ 1 时没有借款，返回 null。 */
export function liqRatio(L: number, lt: number): number | null {
  if (L <= 1 + 1e-12 || lt <= 0) return null;
  return (L - 1) / (L * lt);
}

/** 价格不动时，利息让 HF 降到 1 需要的天数；借款利率不高于存款利率时返回 null。 */
export function daysToLiq(L: number, lt: number, supply: number, borrow: number): number | null {
  if (L <= 1 + 1e-12 || borrow <= supply) return null;
  const hf0 = (L * lt) / (L - 1);
  if (hf0 <= 1) return 0;
  return (365 * Math.log(hf0)) / (borrow - supply);
}

/** 用闪电贷一步做到杠杆 L：闪电借 (L − 1)A，连本金一起存入 L·A，再借 (L − 1)A 还闪电贷。 */
export function flashPlan(principal: number, L: number) {
  return { flash: (L - 1) * principal, deposit: L * principal, borrow: (L - 1) * principal };
}

export function validateLoop(x: { ltv: number; lt: number; loops: number }): string | null {
  if (![x.ltv, x.lt, x.loops].every(Number.isFinite)) return "参数要是数字。";
  if (x.ltv < 0 || x.lt < 0) return "比例不能是负数。";
  if (x.ltv >= 1) return "每轮借款比例不能达到 100%：那意味着不用本金也能无限借，协议不会允许。";
  if (x.lt > 1) return "清算阈值不能超过 100%。";
  if (x.ltv >= x.lt) return "每轮借款比例（LTV）必须小于清算阈值，否则一借出来就能被清算。";
  if (!Number.isInteger(x.loops) || x.loops < 0 || x.loops > 40) return "循环次数要是 0 到 40 之间的整数。";
  return null;
}
