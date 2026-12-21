// 法定人数（quorum）交集：n 个节点、最多 f 个拜占庭节点。
// 每个节点最多只能等 n − f 张票（f 个坏节点可能一直不回话），所以法定人数 q = n − f。
// 任意两个大小为 q 的集合至少交在 2q − n 个节点上；当 q = n − f 时就是 n − 2f。
// 交集里最坏情况下全部 f 个坏节点都在里面，诚实的至少 n − 3f 个；
// 只要 n ≥ 3f + 1，交集里就至少有 1 个诚实节点，它不会给两个冲突的提案都投票。

export const MAX_N = 19;

export const quorumSize = (n: number, f: number) => n - f;

/** 两个大小分别为 qa、qb 的子集至少交几个（容斥原理：|A∩B| ≥ |A| + |B| − n）。 */
export const minOverlap = (n: number, qa: number, qb: number = qa) => Math.max(0, qa + qb - n);

/** n 个节点最多能容忍几个拜占庭节点：⌊(n − 1)/3⌋。 */
export const maxTolerable = (n: number) => Math.floor((n - 1) / 3);

/** 法定人数取 n − f 时，两个法定人数的交集里是否一定有诚实节点。 */
export const isSafe = (n: number, f: number) => n - 2 * f >= f + 1;

/** 最坏情况下（坏节点全在交集里），交集里诚实节点的个数。 */
export const worstHonestOverlap = (n: number, f: number) => Math.max(0, n - 3 * f);

/** 约定：编号最大的 f 个节点是拜占庭节点。 */
export const byzantineSet = (n: number, f: number) => Array.from({ length: f }, (_, i) => n - f + i);

export type Analysis = {
  sizeA: number;
  sizeB: number;
  aIsQuorum: boolean;
  bIsQuorum: boolean;
  overlap: number[];
  honestOverlap: number[];
  /** 两个集合都够法定人数，且交集里没有诚实节点：坏节点可以让 A 确认一个结果、B 确认另一个。 */
  conflictPossible: boolean;
};

export function analyze(n: number, q: number, byz: number[], A: number[], B: number[]): Analysis {
  const inA = new Set(A.filter((x) => x >= 0 && x < n));
  const inB = new Set(B.filter((x) => x >= 0 && x < n));
  const bad = new Set(byz);
  const overlap = [...inA].filter((x) => inB.has(x)).sort((a, b) => a - b);
  const honestOverlap = overlap.filter((x) => !bad.has(x));
  const aIsQuorum = inA.size >= q;
  const bIsQuorum = inB.size >= q;
  return {
    sizeA: inA.size,
    sizeB: inB.size,
    aIsQuorum,
    bIsQuorum,
    overlap,
    honestOverlap,
    conflictPossible: aIsQuorum && bIsQuorum && honestOverlap.length === 0,
  };
}

/** 最坏情况：两个法定人数都包含全部坏节点，诚实部分尽量错开。 */
export function worstPair(n: number, f: number): { A: number[]; B: number[] } {
  const q = quorumSize(n, f);
  const byz = byzantineSet(n, f);
  const honest = Array.from({ length: n - f }, (_, i) => i);
  const takeBad = byz.slice(0, Math.min(f, q));
  const needHonest = q - takeBad.length;
  const A = [...honest.slice(0, needHonest), ...takeBad];
  const B = [...honest.slice(honest.length - needHonest), ...takeBad];
  return { A: A.sort((a, b) => a - b), B: B.sort((a, b) => a - b) };
}

/** 可复现的伪随机数（mulberry32），返回 [0, 1)。 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sample(n: number, k: number, r: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k).sort((x, y) => x - y);
}

/** 随机抽两个大小为 q 的集合。 */
export function randomPair(n: number, q: number, seed: number): { A: number[]; B: number[] } {
  const r = rng(seed);
  return { A: sample(n, q, r), B: sample(n, q, r) };
}

export function validateQuorumInputs(n: number, f: number): string | null {
  if (!Number.isFinite(n) || !Number.isInteger(n)) return "节点总数 n 请输入整数。";
  if (n < 3 || n > MAX_N) return `节点总数 n 请输入 3–${MAX_N} 之间的整数。`;
  if (!Number.isFinite(f) || !Number.isInteger(f)) return "拜占庭节点数 f 请输入整数。";
  if (f < 0 || f >= n) return `拜占庭节点数 f 要在 0 到 ${n - 1} 之间（总得有诚实节点）。`;
  return null;
}
