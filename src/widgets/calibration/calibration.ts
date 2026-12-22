// 校准实验：造一批“真实概率已知”的市场，看价格与结果对得上多少。
//   真实概率 p ~ 均匀(0.02, 0.98)；价格 = sigmoid(k · logit(p) + 噪声 · z)，z 为标准正态；结果 y 以概率 p 为 1。
//   k = 1 且噪声 0：完美校准；k < 1：价格往 50% 缩，便宜的卖贵了、贵的卖便宜了（长尾偏差）；k > 1 或噪声大：价格太极端。
// Brier 分数 = mean((价格 − y)²)。给定 p：E = p(1 − p) + (价格 − p)²；完美校准时只剩 E[p(1 − p)]。
// “随机编号”只是伪随机数生成器的起点，同一编号每次结果相同，与钱包无关。

export type CalibParams = { n: number; run: number; k: number; noise: number; bins: number };
export type Obs = { price: number; p: number; y: 0 | 1 };
export type Bin = { lo: number; hi: number; n: number; wins: number; meanPrice: number; freq: number };

export const DEFAULT_CALIB: CalibParams = { n: 200, run: 1, k: 1, noise: 0, bins: 10 };

/** mulberry32：32 位伪随机数，只用于演示。 */
export function makeRng(run: number): () => number {
  let a = Math.imul(run + 1, 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 真实概率 → 市场价格；shift 是加在对数赔率上的噪声。 */
export function distort(p: number, k: number, shift: number): number {
  return 1 / (1 + Math.exp(-(k * Math.log(p / (1 - p)) + shift)));
}

/** 每个市场固定消耗 4 个随机数，所以只改 k 或噪声时，真实概率和结果不变，方便对比。 */
export function simulate(c: CalibParams): Obs[] {
  const r = makeRng(c.run);
  return Array.from({ length: c.n }, () => {
    const p = 0.02 + 0.96 * r();
    const u = 1 - r(), v = r();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    return { p, price: distort(p, c.k, c.noise * z), y: r() < p ? 1 : 0 };
  });
}

export const brier = (o: Obs[]) => o.reduce((s, x) => s + (x.price - x.y) ** 2, 0) / o.length;

export function binMarkets(o: Obs[], bins: number): Bin[] {
  const acc = Array.from({ length: bins }, () => ({ n: 0, wins: 0, sum: 0 }));
  for (const x of o) {
    const a = acc[Math.min(bins - 1, Math.floor(x.price * bins + 1e-12))];
    a.n++; a.wins += x.y; a.sum += x.price;
  }
  return acc.map((a, i) => ({ lo: i / bins, hi: (i + 1) / bins, n: a.n, wins: a.wins, meanPrice: a.n ? a.sum / a.n : 0, freq: a.n ? a.wins / a.n : 0 }));
}

/** Murphy 分解：Brier ≈ 可靠度（越小越好）− 分辨度（越大越好）+ 不确定度（事件本身）；每箱只有一种价格时严格相等。 */
export function decompose(o: Obs[], bins: number) {
  const b = binMarkets(o, bins), n = o.length;
  const base = o.reduce((s, x) => s + x.y, 0) / n;
  const w = (f: (x: Bin) => number) => b.reduce((s, x) => s + (x.n ? x.n * f(x) : 0), 0) / n;
  return { base, reliability: w((x) => (x.meanPrice - x.freq) ** 2), resolution: w((x) => (x.freq - base) ** 2), uncertainty: base * (1 - base) };
}

/** 比例的 95% 误差条（Wilson 区间）。 */
export function wilson(wins: number, n: number, z = 1.959964): { lo: number; hi: number } {
  const f = wins / n, d = 1 + (z * z) / n;
  const c = (f + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((f * (1 - f)) / n + (z * z) / (4 * n * n))) / d;
  return { lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
}

/** 有多少个箱子的误差条盖住了对角线（即盖住该箱的平均价格）。 */
export function coverage(b: Bin[]): { used: number; covered: number } {
  const u = b.filter((x) => x.n > 0);
  return { used: u.length, covered: u.filter((x) => { const w = wilson(x.wins, x.n); return w.lo <= x.meanPrice && x.meanPrice <= w.hi; }).length };
}

export type BiasKind = "ok" | "longshot" | "overconfident" | "shift" | "mixed";
/** 看两边（价格低于 / 高于 50%）的偏离方向，超过 3 倍标准差才下结论。 */
export function biasNote(b: Bin[]): { kind: BiasKind; text: string } {
  const c = coverage(b);
  const side = (xs: Bin[]) => xs.reduce((s, x) => ({ gap: s.gap + x.wins - x.n * x.meanPrice, v: s.v + x.n * x.meanPrice * (1 - x.meanPrice) }), { gap: 0, v: 0 });
  const low = side(b.filter((x) => x.hi <= 0.5 + 1e-9)), high = side(b.filter((x) => x.lo >= 0.5 - 1e-9));
  const z = (high.gap - low.gap) / Math.sqrt(low.v + high.v || 1);
  const net = (high.gap + low.gap) / Math.sqrt(low.v + high.v || 1);
  const head = `${c.used} 个有数据的格子里，${c.covered} 个的误差条盖住对角线。`;
  if (z > 3 && low.gap < 0 && high.gap > 0) return { kind: "longshot", text: `${head}便宜的那一边卖得太贵、贵的那一边卖得太便宜：这就是长尾偏差。` };
  if (z < -3 && low.gap > 0 && high.gap < 0) return { kind: "overconfident", text: `${head}价格太极端：标 10% 的事其实更常发生，标 90% 的事其实没那么稳。` };
  if (Math.abs(net) > 3) return { kind: "shift", text: `${head}点大多偏在对角线${net < 0 ? "下方：价格整体标高了" : "上方：价格整体标低了"}。` };
  if (c.used - c.covered >= 3) return { kind: "mixed", text: `${head}盖不住的偏多，但看不出是哪一种简单的偏差。` };
  return { kind: "ok", text: `${head}看不出系统偏差${c.covered < c.used ? "；没盖住的，用运气就能解释（95% 的误差条，平均每 20 个会漏 1 个）" : ""}。` };
}

/** 只加了噪声、没加偏差，却得出“太极端”时，解释一下为什么。 */
export function noiseNote(c: CalibParams, kind: BiasKind): string {
  return c.k === 1 && c.noise > 0 && kind === "overconfident" ? "这里没有加偏差（k = 1），只加了噪声：噪声把一些价格随机推向两端，本身就会让价格显得太极端。" : "";
}

const toBins = (rows: readonly (readonly [number, number, number])[]): Bin[] =>
  rows.map(([n, wins, meanPrice], i) => ({ lo: i / 10, hi: (i + 1) / 10, n, wins, meanPrice, freq: wins / n }));

/** 本书抽样：2026-06-01 至 11-30 计划截止的 4,912 个 Polymarket 市场，计划截止前 7 天的“第一个结果”价格与最终结果。每行是 [市场数, 发生数, 平均价格]（方法见 25.6 节）。 */
export const REAL_SAMPLE: Bin[] = toBins([
  [407, 14, 0.0370], [293, 49, 0.1553], [540, 139, 0.2514], [575, 202, 0.3509], [1141, 506, 0.4581],
  [1090, 572, 0.5290], [378, 255, 0.6424], [213, 146, 0.7445], [144, 121, 0.8482], [131, 123, 0.9536],
]);

/** 按“取价时刻离开赛还有多久”分组：≥ 160 小时；0–24 小时；其余（没有开赛时间，或介于两者之间等）。 */
export const REAL_GROUPS: { id: "all" | "early" | "kick" | "rest"; label: string; bins: Bin[] }[] = [
  { id: "all", label: "全部", bins: REAL_SAMPLE },
  { id: "early", label: "开赛前约 7 天", bins: toBins([
    [107, 5, 0.0606], [177, 23, 0.1527], [373, 92, 0.2522], [364, 119, 0.3487], [737, 304, 0.4618],
    [728, 369, 0.5217], [136, 87, 0.6411], [81, 57, 0.7444], [31, 21, 0.8431], [21, 17, 0.9388],
  ]) },
  { id: "kick", label: "开赛前 24 小时内", bins: toBins([
    [40, 3, 0.0477], [45, 9, 0.1611], [82, 24, 0.2497], [139, 50, 0.3563], [323, 156, 0.4516],
    [270, 157, 0.5458], [171, 119, 0.6423], [86, 57, 0.7443], [53, 47, 0.8446], [36, 35, 0.9507],
  ]) },
  { id: "rest", label: "无开赛时间及其余", bins: toBins([
    [260, 6, 0.0256], [71, 17, 0.1580], [85, 23, 0.2494], [72, 33, 0.3521], [81, 46, 0.4501],
    [92, 46, 0.5375], [71, 49, 0.6451], [46, 32, 0.7449], [60, 53, 0.8541], [74, 71, 0.9593],
  ]) },
];

export const realTotals = (bins: Bin[] = REAL_SAMPLE) => bins.reduce((s, b) => ({ n: s.n + b.n, wins: s.wins + b.wins }), { n: 0, wins: 0 });

export function validateCalib(c: CalibParams): string | null {
  if (!Number.isInteger(c.n) || c.n < 10 || c.n > 20_000) return "市场个数要是 10 到 20,000 之间的整数。";
  if (!Number.isInteger(c.run) || c.run < 0 || c.run > 1_000_000) return "随机编号要是 0 到 1,000,000 之间的整数。";
  if (!(c.k >= 0.2 && c.k <= 3)) return "偏差系数 k 要在 0.2 到 3 之间（1 = 没有偏差）。";
  if (!(c.noise >= 0 && c.noise <= 2)) return "噪声要在 0 到 2 之间。";
  return null;
}
