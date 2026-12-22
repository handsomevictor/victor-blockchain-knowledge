// 长尾与幸存者偏差：造 n 个币，看“全部的平均”“正中间”“只看活着的”“只看榜单”差多少。
// 假设（示意，不是拟合）：每个币以概率 alive 活下来；死掉的剩 0–10%（均匀）；活下来的倍数服从帕累托分布 P(V > x) = x^(−α)，x ≥ 1。
// 理论平均 = (1 − alive)·0.05 + alive·α/(α − 1)。α ≤ 2 时方差无穷大，样本平均数会随“抽到哪一批”大幅跳动。
// “随机编号”只是伪随机数生成器的起点，同一编号每次结果相同，与钱包无关。
import { makeRng } from "../calibration/calibration";

export type TailParams = { n: number; run: number; alive: number; alpha: number; basket: number };
export const DEFAULT_TAIL: TailParams = { n: 1000, run: 1, alive: 0.02, alpha: 1.5, basket: 10 };
export type Coin = { v: number; alive: boolean };
export const TOP = 10;

/** 每个币固定用 2 个随机数，所以只改 α 时，活下来的还是同一批币。 */
export function simulateCoins(p: TailParams): Coin[] {
  const r = makeRng(p.run);
  return Array.from({ length: p.n }, () => {
    const alive = r() < p.alive, u = r();
    return { alive, v: alive ? (1 - u) ** (-1 / p.alpha) : 0.1 * u };
  });
}

export const theoryMean = (p: TailParams) => (1 - p.alive) * 0.05 + (p.alive * p.alpha) / (p.alpha - 1);

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

export type TailStats = { n: number; mean: number; median: number; aliveCount: number; aliveMean: number | null; topMean: number; top1Share: number; above: number };
export function stats(coins: Coin[]): TailStats {
  const v = coins.map((c) => c.v).sort((a, b) => b - a), n = v.length, total = v.reduce((s, x) => s + x, 0);
  const alive = coins.filter((c) => c.alive).map((c) => c.v);
  const h = Math.floor(n / 2);
  return {
    n, mean: total / n, median: n % 2 ? v[h] : (v[h - 1] + v[h]) / 2,
    aliveCount: alive.length, aliveMean: alive.length ? mean(alive) : null,
    topMean: mean(v.slice(0, TOP)), top1Share: v.slice(0, Math.ceil(n / 100)).reduce((s, x) => s + x, 0) / total,
    above: v.filter((x) => x > 1).length / n,
  };
}

export const BINS: { lo: number; hi: number; label: string }[] = [
  { lo: 0, hi: 0.05, label: "不到 0.05" }, { lo: 0.05, hi: 1, label: "0.05–1" }, { lo: 1, hi: 2, label: "1–2" }, { lo: 2, hi: 5, label: "2–5" },
  { lo: 5, hi: 10, label: "5–10" }, { lo: 10, hi: 100, label: "10–100" }, { lo: 100, hi: Infinity, label: "100 以上" },
];
export const histogram = (coins: Coin[]) => BINS.map((b) => ({ ...b, count: coins.filter((c) => c.v >= b.lo && c.v < b.hi).length }));

export const BASKETS = 2000;
/** 从这批币里随机抽 basket 个等额买入（可重复抽到），重复 2,000 次，亏钱的比例。 */
export function basketLossRate(p: TailParams): number {
  const v = simulateCoins(p).map((c) => c.v), r = makeRng(p.run + 500_009);
  let lose = 0;
  for (let k = 0; k < BASKETS; k++) {
    let s = 0;
    for (let i = 0; i < p.basket; i++) s += v[Math.floor(r() * v.length)];
    if (s < p.basket) lose++;
  }
  return lose / BASKETS;
}

/** 从当前编号起连续 20 个编号，各自的样本平均数的最小值和最大值。 */
export function meanRange(p: TailParams): { lo: number; hi: number } {
  const m = Array.from({ length: 20 }, (_, i) => mean(simulateCoins({ ...p, run: p.run + i }).map((c) => c.v)));
  return { lo: Math.min(...m), hi: Math.max(...m) };
}

const y2 = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function viewNote(s: TailStats): string {
  const p = Math.round(Math.abs(s.mean - 1) * 100);
  const head = p === 0 ? `平均还是 ${y2(s.mean)} 元，不赚不亏；` : s.mean > 1 ? `平均变成 ${y2(s.mean)} 元，赚 ${p.toLocaleString("en-US")}%；` : `平均剩 ${y2(s.mean)} 元，亏 ${p}%；`;
  const mid = `正中间的那个币${s.median < 1 ? "只剩" : "变成"} ${y2(s.median)} 元。`;
  const tail = s.aliveMean === null
    ? "这一批没有一个活下来，“只看活着的”就没有数据了。"
    : s.aliveCount === s.n ? "这一批全都活着，“只看活着的”和看全部是一回事。"
    : `只看还活着的 ${s.aliveCount.toLocaleString("en-US")} 个：平均变成 ${y2(s.aliveMean)} 元${s.mean < 1 ? "，看起来在赚" : "，看起来赚得更多"}。`;
  return `看全部的币：每投 1 元，${head}${mid}${tail}`;
}

/** 表单里的存活率是百分数，模型里是 0–1 的比例。 */
export const fromInputs = (v: { n: number; alivePct: number; basket: number; run: number; alpha: number }): TailParams =>
  ({ n: v.n, alive: v.alivePct / 100, basket: v.basket, run: v.run, alpha: v.alpha });
export const top1Note = (s: TailStats) => `最好的 1% 的币，占了全部剩余价值的 ${(s.top1Share * 100).toFixed(0)}%。`;
/** 直方图条长（%）：对数刻度，1 个也看得见，0 个就是 0。 */
export const barWidth = (count: number, max: number) => (count ? 6 + (94 * Math.log10(count)) / Math.max(1, Math.log10(max)) : 0);

export const basketNote = (k: number, rate: number) => `随机挑 ${k} 个、每个投一样多，重复 ${BASKETS.toLocaleString("en-US")} 次：${(rate * 100).toFixed(1)}% 的次数是亏的。`;
export const rangeNote = (r: { lo: number; hi: number }, theory: number) => `换 20 个随机编号重做，平均数在 ${y2(r.lo)} 到 ${y2(r.hi)} 之间跳，理论值是 ${y2(theory)}。`;

export function validateTail(p: TailParams): string | null {
  if (!(Number.isInteger(p.n) && p.n >= 100 && p.n <= 20_000)) return "币的数量要是 100 到 20,000 之间的整数。";
  if (!(Number.isInteger(p.run) && p.run >= 0 && p.run <= 1_000_000)) return "随机编号要是 0 到 1,000,000 之间的整数。";
  if (!(p.alive >= 0 && p.alive <= 1)) return "存活率要在 0% 到 100% 之间。";
  if (!(p.alpha >= 1.1 && p.alpha <= 3)) return "尾部指数 α 要在 1.1 到 3 之间。";
  if (!(Number.isInteger(p.basket) && p.basket >= 1 && p.basket <= 100)) return "每次买几个币，要是 1 到 100 之间的整数。";
  return null;
}
