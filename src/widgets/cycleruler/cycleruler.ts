// 周期尺子：给定“跌多少才算一轮”，在日收盘序列里机械地找出高点，看间隔整不整齐。只描述过去，不预测。
export type Point = [day: number, price: number];
export type Restart = 2 | 3 | "ath";
/** open：低点之后还没有重新开始，所以这个低点还没定局。 */
export type Round = { topDay: number; topPrice: number; lowDay: number; lowPrice: number; open: boolean };
export type Tone = "neat" | "messy" | "few";

const DAY = 86_400_000;
const BASE = Date.UTC(2010, 6, 18);
export const dateToDay = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - BASE) / DAY);
export const dayToDate = (n: number) => new Date(BASE + n * DAY).toISOString().slice(0, 10);

export const START = { all: 0, neat: dateToDay("2013-12-04") };
export const DROP_MIN = 30, DROP_MAX = 85;
const NEAT_RATIO = 1.1;

export const clampDrop = (n: number) => (Number.isFinite(n) ? Math.min(DROP_MAX, Math.max(DROP_MIN, Math.round(n))) : 60);

export function findRounds(points: Point[], drop: number, restart: Restart, from: number): Round[] {
  const out: Round[] = [];
  let hi: Point | null = null, ath = 0, falling = false;
  for (const p of points) {
    if (p[0] < from) continue;
    ath = Math.max(ath, p[1]);
    if (!falling) {
      if (!hi || p[1] > hi[1]) hi = p;
      else if (p[1] <= hi[1] * (1 - drop)) {
        falling = true;
        out.push({ topDay: hi[0], topPrice: hi[1], lowDay: p[0], lowPrice: p[1], open: true });
      }
      continue;
    }
    const r = out[out.length - 1];
    if (p[1] < r.lowPrice) { r.lowDay = p[0]; r.lowPrice = p[1]; }
    else if (restart === "ath" ? p[1] >= ath : p[1] >= r.lowPrice * restart) { r.open = false; falling = false; hi = p; }
  }
  return out;
}

export const gaps = (r: Round[]) => r.slice(1).map((x, i) => x.topDay - r[i].topDay);

const n = (x: number) => x.toLocaleString("en-US");

export function verdict(r: Round[]): { tone: Tone; text: string } {
  const g = gaps(r);
  if (!r.length) return { tone: "few", text: "按这个门槛，一轮也没有。" };
  if (!g.length) return { tone: "few", text: "只识别出 1 个高点，没有间隔可比。" };
  const list = `${g.map(n).join("、")} 天`;
  if (g.length === 1) return { tone: "few", text: `识别出 2 个高点，只有 1 个间隔：${list}。一个数看不出规律。` };
  if (g.length === 2) return { tone: "few", text: `识别出 3 个高点，只有 2 个间隔：${list}。${Math.max(...g) / Math.min(...g) <= NEAT_RATIO ? "两个数凑巧接近并不稀奇，说明不了规律。" : "两个数，说明不了规律。"}` };
  const ratio = Math.max(...g) / Math.min(...g), head = `识别出 ${r.length} 个高点，${g.length} 个间隔：${list}。`;
  return ratio <= NEAT_RATIO
    ? { tone: "neat", text: `${head}最长的只比最短的多 ${((ratio - 1) * 100).toFixed(1)}%，看上去很整齐。` }
    : { tone: "messy", text: `${head}最长的是最短的 ${ratio.toFixed(1)} 倍，看不出固定的长度。` };
}

export const restartLine = (drop: number, up: Restart) =>
  `规则：从最高点跌掉 ${Math.round(drop * 100)}% 以上，记一个高点；${up === "ath" ? "要等价格重新创出历史新高" : `再从低点涨到 ${up} 倍`}，才开始找下一个高点。`;

export function openLine(r: Round[], asOf = "2026-12-23"): string {
  const x = r[r.length - 1];
  return x?.open ? `最后一行还没有定局：${dayToDate(x.lowDay)} 只是到 ${asOf} 为止的最低收盘，不等于这一轮的低点。` : "";
}

export type Scan = { drop: number; tone: Tone }[];
export const scan = (points: Point[], up: Restart, from: number): Scan =>
  Array.from({ length: DROP_MAX - DROP_MIN + 1 }, (_, i) => ({ drop: DROP_MIN + i, tone: verdict(findRounds(points, (DROP_MIN + i) / 100, up, from)).tone }));

export function scanLine(s: Scan): string {
  const c = (t: Tone) => s.filter((x) => x.tone === t);
  const neat = c("neat");
  const contiguous = neat.length > 1 && neat[neat.length - 1].drop - neat[0].drop === neat.length - 1;
  const where = contiguous ? `（${neat[0].drop}%–${neat[neat.length - 1].drop}%）` : neat.length ? `（${neat.map((x) => `${x.drop}%`).join("、")}）` : "";
  return `${DROP_MIN}% 到 ${DROP_MAX}% 共 ${s.length} 档，其中 ${neat.length} 档看上去整齐${where}，${c("messy").length} 档看不出固定长度，${c("few").length} 档间隔太少、没法判断。`;
}
