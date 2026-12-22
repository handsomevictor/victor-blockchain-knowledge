// LMSR：Hanson 的对数市场评分规则做市商。
//   成本函数 C(q) = b · ln Σ e^{qᵢ/b}；价格 pᵢ = ∂C/∂qᵢ = softmax(q/b)ᵢ；买 s 份付 C(q′) − C(q)。
//   从 q = 0 起步，做市商最多亏 C(0) = b · ln n；若结果 i 发生，亏损恰好是 b · ln(n · pᵢ)。
// 数值稳定：log-sum-exp 先减去最大值；|s/b| 小时用 log1p/expm1，避免两个大数相减丢精度。

export function logSumExp(x: number[]): number {
  const m = Math.max(...x);
  return m + Math.log(x.reduce((s, v) => s + Math.exp(v - m), 0));
}

export const cost = (q: number[], b: number) => b * logSumExp(q.map((v) => v / b));

export function prices(q: number[], b: number): number[] {
  const x = q.map((v) => v / b);
  const m = Math.max(...x);
  const e = x.map((v) => Math.exp(v - m));
  const s = e.reduce((a, v) => a + v, 0);
  return e.map((v) => v / s);
}

/** 买（s > 0）或卖（s < 0）s 份结果 i 要付的钱；负数表示收到。 */
export function tradeCost(q: number[], i: number, s: number, b: number): number {
  const r = s / b;
  if (Math.abs(r) <= 1) return b * Math.log1p(prices(q, b)[i] * Math.expm1(r));
  return cost(q.map((v, j) => (j === i ? v + s : v)), b) - cost(q, b);
}

export const maxLoss = (b: number, n: number) => b * Math.log(n);

/** 若结果 i 发生，做市商亏多少（负数 = 赚）：付出 qᵢ，收进 C(q) − C(0)。 */
export const makerLossIf = (q: number[], i: number, b: number) => q[i] - (cost(q, b) - maxLoss(b, q.length));

/** 把结果 i 的价格推到 target 需要买多少份（负数 = 卖）。 */
export function sharesToReach(q: number[], i: number, target: number, b: number): number {
  const logitNow = q[i] / b - logSumExp(q.filter((_, j) => j !== i).map((v) => v / b));
  return b * (Math.log(target / (1 - target)) - logitNow);
}

/** 画图用：从现在起买到 s 份，沿途的价格。 */
export function pathPrices(q: number[], i: number, s: number, b: number, points: number): { s: number; p: number }[] {
  return Array.from({ length: points }, (_, k) => {
    const x = (s * k) / (points - 1);
    return { s: x, p: prices(q.map((v, j) => (j === i ? v + x : v)), b)[i] };
  });
}

/** 价格变化的一句话；方向按显示的数字（保留 1 位小数的百分数）判断。 */
export function impactNote(p0: number, p1: number): string {
  const a = (p0 * 100).toFixed(1), c = (p1 * 100).toFixed(1);
  if (a === c) return `这笔单子让价格几乎不动（${a}%）。`;
  return p1 > p0 ? `这笔单子把价格从 ${a}% 推高到 ${c}%。` : `这笔单子把价格从 ${a}% 压低到 ${c}%。`;
}

/** “推到目标价要买多少”的一句话；成比例只在起始价格相同时成立（换 b 会重新开市）。 */
export function reachNote(need: number, target: number): string {
  const t = `${Math.round(target * 100)}%`;
  if (need <= 0.5) return `它已经在 ${t} 或更高。`;
  return `想把它推到 ${t}，要买约 ${Math.round(need).toLocaleString("en-US")} 份。从同一个价格出发，b 翻倍，要买的份数也翻倍。`;
}

export function validateLmsr(v: { b: number; shares: number }): string | null {
  if (!(v.b >= 1 && v.b <= 100_000)) return "流动性参数 b 要在 1 到 100,000 之间。";
  if (!(Math.abs(v.shares) <= 1_000_000)) return "每次买卖的份数要在 −1,000,000 到 1,000,000 之间。";
  return null;
}

/** 只能卖回已经卖出去的份额；总份数设一个演示用的上限。 */
export function validateTrade(q: number[], i: number, s: number): string | null {
  if (q[i] + s < 0) return `大家手里只有 ${q[i].toLocaleString("en-US")} 份，最多卖回这么多。`;
  if (q[i] + s > 2_000_000) return "单个结果的总份数到了演示上限 2,000,000。";
  return null;
}
