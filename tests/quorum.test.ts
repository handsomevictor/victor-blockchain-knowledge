import { describe, it, expect } from "vitest";
import {
  quorumSize, minOverlap, maxTolerable, isSafe, worstHonestOverlap,
  analyze, worstPair, randomPair, byzantineSet, validateQuorumInputs, MAX_N,
} from "../src/widgets/quorum/quorum";

/** 枚举 {0..n-1} 的所有 k 元子集（位掩码）。 */
function subsets(n: number, k: number): number[] {
  const out: number[] = [];
  for (let m = 0; m < 1 << n; m++) {
    let c = 0;
    for (let x = m; x; x &= x - 1) c++;
    if (c === k) out.push(m);
  }
  return out;
}
const pop = (m: number) => { let c = 0; for (let x = m; x; x &= x - 1) c++; return c; };
const toList = (m: number, n: number) => Array.from({ length: n }, (_, i) => i).filter((i) => (m >> i) & 1);

describe("quorum arithmetic", () => {
  it("quorum = n − f (cannot wait for the f nodes that may stay silent)", () => {
    expect(quorumSize(4, 1)).toBe(3);
    expect(quorumSize(7, 2)).toBe(5);
    expect(quorumSize(100, 33)).toBe(67);
  });
  it("maxTolerable(n) = ⌊(n−1)/3⌋", () => {
    expect([3, 4, 6, 7, 10, 100].map(maxTolerable)).toEqual([0, 1, 1, 2, 3, 33]);
  });
  it("two q-subsets of n overlap in at least max(0, 2q − n)", () => {
    expect(minOverlap(4, 3)).toBe(2);
    expect(minOverlap(3, 2)).toBe(1);
    expect(minOverlap(7, 3)).toBe(0);
  });
  it("the overlap bound is tight (exhaustive, n ≤ 9)", () => {
    for (let n = 1; n <= 9; n++) {
      for (let q = 1; q <= n; q++) {
        const S = subsets(n, q);
        let best = Infinity;
        for (const a of S) for (const b of S) best = Math.min(best, pop(a & b));
        expect(best, `n=${n} q=${q}`).toBe(minOverlap(n, q));
      }
    }
  });
  it("with quorum 2f+1: 2(2f+1) − n ≥ f+1 ⇔ n ≤ 3f+1 (exhaustive)", () => {
    for (let f = 0; f <= 30; f++) {
      for (let n = 2 * f + 1; n <= 100; n++) {
        expect(2 * (2 * f + 1) - n >= f + 1, `n=${n} f=${f}`).toBe(n <= 3 * f + 1);
      }
    }
  });
  it("with quorum n−f: overlap n−2f ≥ f+1 ⇔ n ≥ 3f+1, and isSafe agrees", () => {
    for (let n = 1; n <= 100; n++) {
      for (let f = 0; f < n; f++) {
        const ok = minOverlap(n, quorumSize(n, f)) >= f + 1;
        expect(ok, `n=${n} f=${f}`).toBe(n >= 3 * f + 1);
        expect(isSafe(n, f)).toBe(ok);
      }
    }
  });
  it("worst-case honest overlap is max(0, n − 3f), checked by brute force (n ≤ 9)", () => {
    for (let n = 1; n <= 9; n++) {
      for (let f = 0; f < n; f++) {
        const q = quorumSize(n, f);
        const byz = (1 << n) - (1 << (n - f)); // 最后 f 个
        const S = subsets(n, q);
        let best = Infinity;
        for (const a of S) for (const b of S) best = Math.min(best, pop(a & b & ~byz));
        expect(best, `n=${n} f=${f}`).toBe(worstHonestOverlap(n, f));
      }
    }
  });
});

describe("byzantineSet / worstPair / randomPair", () => {
  it("marks the last f nodes as Byzantine", () => {
    expect(byzantineSet(7, 2)).toEqual([5, 6]);
    expect(byzantineSet(4, 0)).toEqual([]);
  });
  it("worstPair returns two quorums whose honest overlap is minimal", () => {
    for (let n = 1; n <= 19; n++) {
      for (let f = 0; f < n; f++) {
        const q = quorumSize(n, f);
        const byz = byzantineSet(n, f);
        const { A, B } = worstPair(n, f);
        expect(A).toHaveLength(q);
        expect(B).toHaveLength(q);
        const r = analyze(n, q, byz, A, B);
        expect(r.honestOverlap.length, `n=${n} f=${f}`).toBe(worstHonestOverlap(n, f));
      }
    }
  });
  it("randomPair returns two valid quorums, deterministic for a given seed", () => {
    const a = randomPair(10, 7, 42);
    const b = randomPair(10, 7, 42);
    expect(a).toEqual(b);
    expect(a.A).toHaveLength(7);
    expect(a.B).toHaveLength(7);
    expect(new Set(a.A).size).toBe(7);
    for (const x of [...a.A, ...a.B]) expect(x >= 0 && x < 10).toBe(true);
  });
});

describe("analyze", () => {
  it("n = 4, f = 1: overlap 2, one honest → safe", () => {
    const r = analyze(4, 3, [3], [0, 1, 3], [1, 2, 3]);
    expect(r.overlap).toEqual([1, 3]);
    expect(r.honestOverlap).toEqual([1]);
    expect(r.aIsQuorum && r.bIsQuorum).toBe(true);
    expect(r.conflictPossible).toBe(false);
  });
  it("n = 3, f = 1: the only shared node is the traitor → conflict possible", () => {
    const r = analyze(3, 2, [2], [0, 2], [1, 2]);
    expect(r.overlap).toEqual([2]);
    expect(r.honestOverlap).toEqual([]);
    expect(r.conflictPossible).toBe(true);
  });
  it("a set smaller than the quorum cannot confirm anything", () => {
    const r = analyze(4, 3, [3], [0, 1], [1, 2, 3]);
    expect(r.aIsQuorum).toBe(false);
    expect(r.conflictPossible).toBe(false);
  });
  it("matches brute force on random sets", () => {
    for (let n = 1; n <= 8; n++) {
      for (let m1 = 0; m1 < 1 << n; m1 += 3) {
        const m2 = (m1 * 7 + 5) & ((1 << n) - 1);
        const r = analyze(n, 1, [0], toList(m1, n), toList(m2, n));
        expect(r.overlap).toEqual(toList(m1 & m2, n));
        expect(r.honestOverlap).toEqual(toList(m1 & m2 & ~1, n));
      }
    }
  });
});

describe("validateQuorumInputs", () => {
  it("accepts sensible values", () => {
    expect(validateQuorumInputs(4, 1)).toBeNull();
    expect(validateQuorumInputs(MAX_N, 0)).toBeNull();
  });
  it("rejects bad input with a Chinese message", () => {
    for (const [n, f] of [[NaN, 1], [2.5, 1], [2, 0], [MAX_N + 1, 1], [4, -1], [4, 4], [4, 1.5], [4, NaN]] as [number, number][]) {
      const e = validateQuorumInputs(n, f);
      expect(e, `n=${n} f=${f}`).toBeTypeOf("string");
      expect(e!).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
