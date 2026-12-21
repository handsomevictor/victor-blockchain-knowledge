// 三种曲线的兑换对比：恒定和 x + y = k、恒定乘积 x·y = k、Curve StableSwap。
// StableSwap 不变量（白皮书，两种币 n = 2，Ann = A·n^n = 4A）：
//   4A·(x + y) + D = 4A·D + D³ / (4xy)
// A → 0：D³/(4xy) = D，即 x·y = (D/2)²（恒定乘积）；A → ∞：x + y = D（恒定和）。
// 注意：Curve 合约里的 A 参数 = 白皮书 A × n^(n−1)，本组件一律用白皮书的 A。
// 为了只比较曲线形状，这里都不收手续费。

const MAX_IT = 255;

/** 不变量残差（相对 D 归一化），用来检查解是否满足方程。 */
export function invariantResidual(x: number, y: number, D: number, A: number): number {
  const ann = 4 * A;
  return (ann * (x + y) + D - ann * D - D ** 3 / (4 * x * y)) / D;
}

/**
 * 已知两种币的数量，用牛顿法解 D：
 *   f(D) = Ann·D + D³/(4xy) − Ann·S − D = 0，f'(D) = Ann + 3D²/(4xy) − 1。
 * 从 D = S = x + y 出发（f(S) ≥ 0 且 f 在根右侧单调递增、下凸），迭代单调下降收敛。
 */
export function getD(x: number, y: number, A: number): { D: number; iters: number; converged: boolean } {
  const S = x + y;
  if (S <= 0) return { D: 0, iters: 0, converged: true };
  const ann = 4 * A;
  const P4 = 4 * x * y;
  let D = S;
  for (let i = 1; i <= MAX_IT; i++) {
    const f = ann * D + D ** 3 / P4 - ann * S - D;
    const fp = ann + (3 * D * D) / P4 - 1;
    const next = D - f / fp;
    if (Math.abs(next - D) <= 1e-12 * D) return { D: next, iters: i, converged: true };
    D = next;
  }
  return { D, iters: MAX_IT, converged: false };
}

/**
 * 已知 D 和新的 x，解 y。把不变量两边乘 y 整理成一元二次方程：
 *   g(y) = 4A·y² + b·y − c = 0，b = 4A·x + D − 4A·D，c = D³/(4x)。
 * g(0) = −c < 0，正根唯一；从 g > 0 的一点出发用牛顿法，单调收敛。A = 0 时 y = D²/(4x)。
 */
export function getY(x: number, D: number, A: number): { y: number; iters: number; converged: boolean } {
  const c = D ** 3 / (4 * x);
  if (A === 0) return { y: (D * D) / (4 * x), iters: 0, converged: true };
  const a = 4 * A;
  const b = a * x + D - a * D;
  const g = (y: number) => a * y * y + b * y - c;
  let y = D;
  while (g(y) < 0) y *= 2;
  for (let i = 1; i <= MAX_IT; i++) {
    const next = y - g(y) / (2 * a * y + b);
    if (Math.abs(next - y) <= 1e-13 * Math.max(y, 1e-300)) return { y: next, iters: i, converged: true };
    y = next;
  }
  return { y, iters: MAX_IT, converged: false };
}

/** 同一个二次方程的求根公式（只用于测试对拍）。用不会相消的写法：y = 2c / (b + √(b² + 4ac))。 */
export function getYClosed(x: number, D: number, A: number): number {
  const a = 4 * A;
  const b = a * x + D - a * D;
  const c = D ** 3 / (4 * x);
  if (A === 0) return (D * D) / (4 * x);
  const disc = Math.sqrt(b * b + 4 * a * c);
  return b >= 0 ? (2 * c) / (b + disc) : (-b + disc) / (2 * a);
}

/** StableSwap：放进 dx 个币 X，换出多少币 Y（不收手续费）。 */
export function outStable(dx: number, x: number, y: number, A: number): number {
  if (!(dx > 0)) return 0;
  const D = getD(x, y, A).D;
  const y1 = getY(x + dx, D, A).y;
  return Math.max(0, y - y1);
}

/** 恒定乘积：放进 dx，换出 y·dx/(x+dx)。 */
export const outProduct = (dx: number, x: number, y: number) => (dx > 0 ? (y * dx) / (x + dx) : 0);

/** 恒定和：1 换 1，直到池子里的 Y 被换光。 */
export const outSum = (dx: number, _x: number, y: number) => (dx > 0 ? Math.min(dx, y) : 0);

/** StableSwap 曲线上的点：给定 x，求 y（画图用）。 */
export const curveY = (x: number, D: number, A: number) => getY(x, D, A).y;

/** 池内边际价格（每放进 1 个 X 换出多少 Y），数值求导。 */
export function marginalStable(x: number, y: number, A: number): number {
  const D = getD(x, y, A).D;
  const h = Math.max(1e-6, x * 1e-7);
  return (getY(x - h, D, A).y - getY(x + h, D, A).y) / (2 * h);
}
