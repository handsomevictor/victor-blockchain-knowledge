// 借贷利率曲线的纯逻辑。
// 利用率 U = 借出 / 存入（0 到 1）。
// 分段线性（“拐点”模型，Aave、Compound、Spark 都用这种）：
//   U ≤ U*：借款利率 = 基础 + 斜率1 × U / U*
//   U > U*：借款利率 = 基础 + 斜率1 + 斜率2 × (U − U*) / (1 − U*)
// 多点曲线（Kamino 用这种）：给出若干个 (U, 利率) 点，中间按直线连起来。拐点模型就是 3 个点的特例。
// 存款利率 = 借款利率 × U × (1 − 储备因子)：借款人付的利息，按“借出去的那部分”摊到所有存款上，再扣掉协议抽成。
import { parseNum } from "../margin/margin";
export { parseNum };

export type Kink = { base: number; slope1: number; slope2: number; kink: number };
export type Point = { u: number; r: number };

const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);

export function borrowRate(k: Kink, u: number): number {
  const x = clamp01(u);
  if (x <= k.kink) return k.base + (k.slope1 * x) / k.kink;
  return k.base + k.slope1 + (k.slope2 * (x - k.kink)) / (1 - k.kink);
}

export function supplyRate(borrow: number, u: number, reserveFactor: number): number {
  return borrow * clamp01(u) * (1 - reserveFactor);
}

export function kinkPoints(k: Kink): Point[] {
  const pts: Point[] = [{ u: 0, r: k.base }, { u: k.kink, r: k.base + k.slope1 }];
  if (k.kink < 1) pts.push({ u: 1, r: k.base + k.slope1 + k.slope2 });
  return pts;
}

/** 多点曲线：在相邻两点之间线性插值。要求 points 已通过 validatePoints。 */
export function rateFromPoints(points: Point[], u: number): number {
  const x = clamp01(u);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (x <= b.u) return a.r + ((b.r - a.r) * (x - a.u)) / (b.u - a.u);
  }
  return points[points.length - 1].r;
}

export function validatePoints(points: Point[]): string | null {
  if (points.length < 2) return "曲线至少要两个点。";
  if (points[0].u !== 0) return "第一个点的利用率要是 0%。";
  if (points[points.length - 1].u !== 1) return "最后一个点的利用率要是 100%。";
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.u) || !Number.isFinite(p.r)) return "曲线上的点要是数字。";
    if (p.r < 0) return "利率不能是负数。";
    if (i > 0 && p.u <= points[i - 1].u) return "利用率要从小到大排列，且不能重复。";
    if (i > 0 && p.r < points[i - 1].r) return "利率不能随利用率上升而下降。";
  }
  return null;
}

export function validateKink(k: Kink): string | null {
  for (const v of [k.base, k.slope1, k.slope2, k.kink]) if (!Number.isFinite(v)) return "参数要是数字。";
  if (k.base < 0 || k.slope1 < 0 || k.slope2 < 0) return "利率和斜率不能是负数。";
  if (k.kink <= 0 || k.kink > 1) return "拐点利用率要大于 0%、不超过 100%。";
  return null;
}

/** 利率按 n 期复利累计一年后的指数（期初 = 1）。n = 1 即单利。 */
export function accrue(rate: number, n: number): number {
  return (1 + rate / n) ** n;
}

export type Preset = { id: string; label: string; points: Point[]; reserveFactor: number; kink?: Kink; source: string; asOf: string };

// 真实参数：数值以小数表示（0.04 = 4%）。出处见 source，截至 asOf。
const aaveUsdc: Kink = { base: 0.01, slope1: 0.037, slope2: 0.1, kink: 0.9 };
const aaveWeth: Kink = { base: 0, slope1: 0.021, slope2: 0.1, kink: 0.92 };
export const PRESETS: Preset[] = [
  { id: "aave-usdc", label: "Aave v3 以太坊核心市场 USDC", kink: aaveUsdc, points: kinkPoints(aaveUsdc), reserveFactor: 0.1, source: "Aave 官方 API（api.v3.aave.com，市场 AaveV3Ethereum），本书 2026-12-22 读取", asOf: "2026-12-22" },
  { id: "aave-weth", label: "Aave v3 以太坊核心市场 WETH", kink: aaveWeth, points: kinkPoints(aaveWeth), reserveFactor: 0.15, source: "Aave 官方 API（api.v3.aave.com，市场 AaveV3Ethereum），本书 2026-12-22 读取", asOf: "2026-12-22" },
  {
    id: "kamino-usdg",
    label: "Kamino SOL/BTC 市场 USDG（多点曲线）",
    points: [{ u: 0, r: 0 }, { u: 0.95, r: 0.0551 }, { u: 1, r: 0.3634 }],
    reserveFactor: 0.1,
    source: "Kamino 文档“Calculate interest rate curve”示例中的曲线点；储备因子 10% 是本书用该页的实时读数（利用率 90.61%、借款 APY 5.92%、存款 APY 4.38%）反推的；借款人另付约 0.5% 的固定“主机利息”，本组件未计入",
    asOf: "2026-10",
  },
];
