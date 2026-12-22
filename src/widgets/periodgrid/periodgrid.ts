// “找倾斜”小游戏：Shor 算法为什么能解离散对数。
// 用一个只有 13 个元素的小群，元素写成 0–12，G 对应 1，P = d·G 对应 d（d 就是要找的秘密）。
// 格子 (a, b) 里放 a·G + b·P，也就是 (a + b·d) mod 13。同一个数每往上一行就左移 d 格：秘密写在图案的倾斜里。
export const N = 13;

export const value = (a: number, b: number, d: number) => (a + b * d) % N;

/** grid[b][a]：第 b 行、第 a 列。 */
export const grid = (d: number): number[][] => Array.from({ length: N }, (_, b) => Array.from({ length: N }, (_, a) => value(a, b, d)));

/** 某个数在每一行出现的位置，按行排列。 */
export const sameCells = (v: number, d: number) => Array.from({ length: N }, (_, b) => ({ a: (((v - b * d) % N) + N) % N, b }));

/** 从图案里读出：每往上一行，左移几格。 */
export const shiftPerRow = (cells: { a: number; b: number }[]) => (cells[0].a - cells[1].a + N) % N;

/** 普通电脑逐个试：第 d 次才试到。 */
export const classicalTries = (d: number) => d;

/** 随机挑一个 1–12 的秘密，不和上一个重复。 */
export function pickSecret(rng: () => number, prev?: number): number {
  const pool = Array.from({ length: N - 1 }, (_, i) => i + 1).filter((x) => x !== prev);
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

export function checkGuess(text: string, d: number): { ok: boolean; right: boolean; text: string } {
  const t = text.trim(), g = /^\d+$/.test(t) ? Number(t) : NaN;
  if (!(g >= 1 && g <= N - 1)) return { ok: false, right: false, text: `请填 1 到 ${N - 1} 之间的整数。` };
  if (g === d) return { ok: true, right: true, text: `对了：每往上一行，同一种颜色就往左移 ${d} 格，所以 P = ${d}G。` };
  return { ok: true, right: false, text: `不是 ${g}。选一种颜色，看它从第 0 行到第 1 行往左移了几格（移出左边就从右边回来）。` };
}

export type Cell = { a: number; v: number; on: boolean; aria: string };
/** 画出来的棋盘：第 12 行在最上面，第 0 行在最下面；picked 是选中的数。 */
export const board = (d: number, picked: number | null): { b: number; cells: Cell[] }[] =>
  grid(d).map((row, b) => ({ b, cells: row.map((v, a) => ({ a, v, on: v === picked, aria: `第 ${b} 行第 ${a} 列，结果 ${v}` })) })).reverse();

export const LEAD = `有一个 ${N} 个元素的小群。已知 G 和 P，想知道 P 是几个 G。下面第 b 行、第 a 列的格子里，是 a·G ＋ b·P 算出来的结果（用 0–${N - 1} 编号）。点任意一格，看同一个结果都出现在哪里。`;
export const afterText = (d: number) => `逐个试要试 ${classicalTries(d)} 次。这里只有 ${N} 个元素，怎么做都快；secp256k1 有约 2²⁵⁶ 个元素，这张表谁也画不出来，更别说用眼睛看。`;
