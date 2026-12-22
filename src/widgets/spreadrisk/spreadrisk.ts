// 把一笔钱平均放进 n 个协议，一年内几个出事？
// 每个协议各自的出事概率固定为 p。其中 shared 这一部分来自“共同风险”：发生时全体一起出事；其余部分互相独立。
// 设共同事件概率 s = p·shared，独立部分 q = (p − s)/(1 − s)，则单个协议的概率 s + (1 − s)q 恰好还是 p。
// 出事就当作那一份全部亏光（最坏的假设）。
export type Params = { n: number; p: number; money: number; shared: number };
export const DEFAULTS: Params = { n: 10, p: 0.05, money: 10_000, shared: 0 };
export const MAX_N = 20;

function binom(n: number, k: number): number {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return c;
}

/** dist[k] = 恰好 k 个协议出事的概率。 */
export function dist({ n, p, shared }: Params): number[] {
  const s = p * shared, q = s >= 1 ? 0 : (p - s) / (1 - s);
  const d = Array.from({ length: n + 1 }, (_, k) => (1 - s) * binom(n, k) * q ** k * (1 - q) ** (n - k));
  d[n] += s;
  return d;
}

export type Result = { each: number; any: number; half: number; expected: number; sd: number };
export function solve(x: Params): Result {
  const d = dist(x), each = x.money / x.n, sum = (f: (k: number) => number) => d.reduce((t, q, k) => t + q * f(k), 0);
  const mean = sum((k) => k * each);
  return {
    each, any: 1 - d[0], half: sum((k) => (2 * k >= x.n ? 1 : 0)),
    expected: mean, sd: Math.sqrt(sum((k) => (k * each - mean) ** 2)),
  };
}

export const pct = (v: number) => (v === 0 ? "0%" : v >= 0.01 ? `${(v * 100).toFixed(1)}%` : `${Number((v * 100).toPrecision(2))}%`);
const TINY = 1e-6; // 小于 0.0001% 就不写具体数字
const is = (v: number, verb: string) => (v < TINY ? "不到 0.0001%" : `${verb} ${pct(v)}`);
const yuan = (v: number) => (v > 0 && v < 0.005) ? "不到 0.01 元" : `${Number(v.toFixed(v >= 100 ? 0 : 2)).toLocaleString("en-US")} 元`;

/** 图里每一行右边：k 个出事，亏掉本金的百分之几。 */
export const lossShare = (k: number, n: number) => (k === 0 ? "不亏" : `亏 ${Math.round((k / n) * 100)}%`);

/** 给读者看的结论。方向词由数字决定，不写死。 */
export function notes(x: Params): string[] {
  const r = solve(x), avg = `平均每年亏 ${yuan(r.expected)}`.replace("亏 不到", "亏不到");
  if (x.n === 1) return [`${yuan(x.money)}全放在一个协议里，它出事就全部亏掉。`, `一年内出事的概率${is(x.p, "是")}，${avg}。`];
  const first = `每个协议放 ${yuan(r.each)}，任何一个出事，就亏掉这 ${yuan(r.each)}。`;
  if (x.p === 0) return [first, "按这个假设，没有一个会出事。真实世界里不要假设概率是 0。", `${avg}。`];
  if (x.p === 1) return [first, "按这个假设，每一个都会出事，分散没有用。", `${avg}。`];
  const one = `只放一个协议时${x.p < TINY ? "也" : ""}${is(x.p, "是")}。`;
  const same = (v: number) => pct(v) === pct(x.p), tiny = (v: number) => v < TINY && x.p < TINY;
  const any = tiny(r.any) ? "两者都极小。" : !same(r.any) ? "出事变得更常见。"
    : x.shared === 1 ? "两者一样：它们总是一起出事。" : "两者都接近必然。";
  const half = tiny(r.half) ? "两者都极小。"
    : same(r.half) ? (x.p > 0.99 && x.shared < 1 ? "两者都接近必然，分散帮不上忙。" : x.shared === 1 || x.n === 1 ? "两者一样：分散没有起作用。" : "两者一样：在这个概率下，分散没有减少大亏。")
    : r.half < x.p ? "大亏变得更少见。"
    : x.n === 2 ? "两个里坏一个就是一半，所以这一项反而更高。" : "单个协议太容易出事时，这一项反而更高。";
  return [
    first,
    `一年内至少一个出事的概率${is(r.any, "约")}；${one}${any}`,
    `亏掉一半或更多的概率${is(r.half, "约")}；${one}${half}`,
    `${avg}，和放几个协议无关。分散改变的是“怎样亏”，不是“平均亏多少”。`,
  ];
}

export function validate(x: Params): string | null {
  if (!(Number.isInteger(x.n) && x.n >= 1 && x.n <= MAX_N)) return `协议个数要是 1 到 ${MAX_N} 之间的整数。`;
  if (!(x.p >= 0 && x.p <= 1)) return "出事概率要在 0% 到 100% 之间。";
  if (!(x.money >= 1 && x.money <= 1e9)) return "本金要在 1 到 1,000,000,000 之间。";
  if (!(x.shared >= 0 && x.shared <= 1)) return "共同风险要在 0% 到 100% 之间。";
  return null;
}
