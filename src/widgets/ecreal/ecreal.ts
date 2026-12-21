// 实数上的椭圆曲线 y² = x³ + ax + b：画图与几何点加法（浮点数，只用于直观演示）。

export type RP = { x: number; y: number };
/** null 表示无穷远点 O。 */
export type RPoint = RP | null;

export const f = (x: number, a: number, b: number) => x * x * x + a * x + b;

/** 4a³ + 27b² = 0 时曲线有尖点或自交点，不算椭圆曲线。 */
export function isSingular(a: number, b: number): boolean {
  return Math.abs(4 * a * a * a + 27 * b * b) < 1e-9;
}

/** x³ + ax + b = 0 的实根（从小到大，重根只记一次）。 */
export function realRoots(a: number, b: number): number[] {
  const B = 1 + Math.max(Math.abs(a), Math.abs(b)); // 所有根的绝对值都不超过它
  const N = 4000;
  const roots: number[] = [];
  let x0 = -B, f0 = f(x0, a, b);
  for (let i = 1; i <= N; i++) {
    const x1 = -B + (2 * B * i) / N, f1 = f(x1, a, b);
    if (f0 === 0) roots.push(x0);
    else if (f0 * f1 < 0) {
      let lo = x0, hi = x1;
      for (let k = 0; k < 80; k++) {
        const m = (lo + hi) / 2;
        if (f(lo, a, b) * f(m, a, b) <= 0) hi = m; else lo = m;
      }
      roots.push((lo + hi) / 2);
    }
    x0 = x1; f0 = f1;
  }
  return roots.filter((x, i) => i === 0 || x - roots[i - 1] > 1e-9);
}

/** 曲线在实数平面上分成几段：三个实根时是两段（一个“蛋”加一条长尾），否则一段。 */
export function components(a: number, b: number): number {
  return realRoots(a, b).length === 3 ? 2 : 1;
}

/** 横坐标 x、取上半（sign = 1）或下半（sign = −1）的曲线点；该处没有曲线点时返回 null。 */
export function pointAt(x: number, sign: 1 | -1, a: number, b: number): RP | null {
  const v = f(x, a, b);
  if (v < -1e-12) return null;
  const y = v <= 0 ? 0 : sign * Math.sqrt(v);
  return { x, y: y + 0 };
}

/** 画曲线用的折线：每一段曲线一条（下半反向 + 上半，在根处接上）。奇异曲线也能画（用于展示“不合格”的例子）。 */
export function curvePaths(a: number, b: number, xmin: number, xmax: number, samples = 240): RP[][] {
  const r = realRoots(a, b);
  const out: RP[][] = [];
  const piece = (xs: number[], closed: boolean) => {
    const up = xs.map((x) => ({ x, y: Math.sqrt(Math.max(0, f(x, a, b))) }));
    const down = up.map((p) => ({ x: p.x, y: p.y === 0 ? 0 : -p.y }));
    const path = [...down.slice().reverse(), ...up.slice(1)];
    if (closed) path.push(path[0]);
    out.push(path);
  };
  // 相邻两根之间若 f ≥ 0，是一个封闭的“蛋”；最大根右边是一条向右无限延伸的长尾。
  for (let i = 0; i + 1 < r.length; i++) {
    const [L, R] = [r[i], r[i + 1]];
    if (f((L + R) / 2, a, b) > 0) piece(Array.from({ length: samples + 1 }, (_, j) => L + ((R - L) * (1 - Math.cos((Math.PI * j) / samples))) / 2), true);
  }
  const L = Math.max(r[r.length - 1], xmin);
  if (L < xmax) piece(Array.from({ length: samples + 1 }, (_, j) => L + (xmax - L) * (j / samples) ** 2), false);
  return out;
}

/** 把画面上的一点吸附到最近的曲线点。sx、sy 是每单位对应的像素数（横纵比例可以不同）。 */
export function nearestPoint(px: number, py: number, a: number, b: number, xmin: number, xmax: number, sx: number, sy: number): { x: number; sign: 1 | -1 } {
  const xs = [...realRoots(a, b).filter((x) => x >= xmin && x <= xmax)];
  const N = 1500;
  for (let i = 0; i <= N; i++) xs.push(xmin + ((xmax - xmin) * i) / N);
  let best = { x: xs[0], sign: 1 as 1 | -1 }, bestD = Infinity;
  for (const x of xs) {
    for (const sign of [1, -1] as const) {
      const P = pointAt(x, sign, a, b);
      if (!P) continue;
      const d = ((P.x - px) * sx) ** 2 + ((P.y - py) * sy) ** 2;
      if (d < bestD) { bestD = d; best = { x, sign }; }
    }
  }
  return best;
}

export type AddResult = {
  /** identity：有一个是 O；vertical：竖直线（P + (−P)，或 y = 0 处的切线）；chord：割线；tangent：切线 */
  kind: "identity" | "vertical" | "chord" | "tangent";
  lambda?: number;
  /** 直线与曲线的第三个交点，即 −(P + Q) */
  third?: RP;
  sum: RPoint;
};

/** 几何点加法：连线（或切线）交曲线于第三点，再关于 x 轴翻转。 */
export function addReal(P: RPoint, Q: RPoint, a: number, eps = 1e-9): AddResult {
  if (!P) return { kind: "identity", sum: Q };
  if (!Q) return { kind: "identity", sum: P };
  let lambda: number, kind: "chord" | "tangent";
  if (Math.abs(P.x - Q.x) < eps) {
    if (Math.abs(P.y + Q.y) < eps || Math.abs(P.y - Q.y) >= eps) return { kind: "vertical", sum: null };
    lambda = (3 * P.x * P.x + a) / (2 * P.y);
    kind = "tangent";
  } else {
    lambda = (Q.y - P.y) / (Q.x - P.x);
    kind = "chord";
  }
  const x3 = lambda * lambda - P.x - Q.x;
  const y3 = lambda * (P.x - x3) - P.y;
  return { kind, lambda, third: { x: x3, y: -y3 + 0 }, sum: { x: x3, y: y3 + 0 } };
}
