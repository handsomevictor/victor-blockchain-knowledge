// 欺诈证明“二分挑战”游戏的纯逻辑。
// 一段玩具程序：N 步，每步“x ← x + a_i”（a_i 是 1–9 的小整数）。诚实的执行轨迹 s_0, s_1, …, s_N。
// 撒谎的一方在第 c 步算错（多加 1）。双方都同意 s_0（上一个已确认的状态），对 s_N 有分歧。
// 二分：每轮双方公布区间中点 mid 处的状态；一致 → 分歧在后半段（lo = mid），不一致 → 在前半段（hi = mid）。
// 直到 hi = lo + 1：L1 合约只执行这一步（从双方都同意的 s_lo 出发算 s_lo + a_hi），谁的 s_hi 对不上谁输。

export type Party = "sequencer" | "challenger";
export type LiarStyle = "consistent" | "sneaky";

/** 可复现的伪随机数（mulberry32）。 */
function rng(variant: number) {
  let t = variant >>> 0;
  return () => {
    t = (t + 1831565813) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** N 步玩具程序：每步加一个 1–9 的数。 */
export function makeProgram(n: number, variant: number): number[] {
  const r = rng(variant);
  return Array.from({ length: n }, () => 1 + Math.floor(r() * 9));
}

export function honestTrace(prog: number[], start: number): number[] {
  const s = [start];
  for (const a of prog) s.push(s[s.length - 1] + a);
  return s;
}

/**
 * 撒谎者的轨迹。consistent：从第 c 步起一直错（多 1）；
 * sneaky：只在第 c 步和最后的结论上错，其余中间点都报正确值，想“装老实”把二分引开。
 */
export function liarTrace(prog: number[], start: number, cheat: number, style: LiarStyle): number[] {
  const h = honestTrace(prog, start);
  const n = prog.length;
  return h.map((v, i) => {
    if (style === "consistent") return i >= cheat ? v + 1 : v;
    return i === cheat || i === n ? v + 1 : v;
  });
}

export const roundsNeeded = (n: number) => Math.ceil(Math.log2(n) - 1e-12);

export type Round = { lo: number; hi: number; mid: number; seq: number; chal: number; agree: boolean };
export type Dispute = {
  n: number;
  rounds: Round[];
  lo: number; // 最后双方都同意的位置
  step: number; // L1 要执行的那一步 = lo + 1
  preState: number; // s_lo（双方同意）
  op: number; // a_step
  l1Result: number; // L1 算出的 s_step
  seqClaim: number;
  chalClaim: number;
  claimed: number; // 撒谎者在 step 处的说法
  loser: Party;
  seqFinal: number;
  chalFinal: number;
};

export function runDispute(prog: number[], start: number, cheat: number, style: LiarStyle, liar: Party): Dispute {
  const n = prog.length;
  const honest = honestTrace(prog, start);
  const lie = liarTrace(prog, start, cheat, style);
  const seq = liar === "sequencer" ? lie : honest;
  const chal = liar === "challenger" ? lie : honest;
  let lo = 0, hi = n;
  const rounds: Round[] = [];
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const agree = seq[mid] === chal[mid];
    rounds.push({ lo, hi, mid, seq: seq[mid], chal: chal[mid], agree });
    if (agree) lo = mid;
    else hi = mid;
  }
  const step = hi;
  const pre = seq[lo]; // 此处双方一致
  const l1 = pre + prog[step - 1];
  const loser: Party = seq[step] !== l1 ? "sequencer" : "challenger";
  return {
    n, rounds, lo, step, preState: pre, op: prog[step - 1], l1Result: l1,
    seqClaim: seq[step], chalClaim: chal[step], claimed: lie[step], loser,
    seqFinal: seq[n], chalFinal: chal[n],
  };
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parseSteps(text: string, min: number, max: number): Parsed {
  const t = text.trim();
  if (t === "") return { ok: false, error: "请填写步数。" };
  if (t.startsWith("-")) return { ok: false, error: "步数不能是负数。" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "步数要填正整数，例如 64。" };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `步数要在 ${min} 到 ${max} 之间。` };
  return { ok: true, value: v };
}
