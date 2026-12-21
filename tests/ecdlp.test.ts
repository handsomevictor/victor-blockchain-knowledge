import { describe, it, expect } from "vitest";
import { RACE_CURVES, addN, mulN, bruteForceChunk, rho, type NCurve } from "../src/widgets/ecdlp/ecdlp";
import { mul as mulBig, onCurve as onCurveBig } from "../src/widgets/ecfield/ecfield";

const isProbablePrime = (n: bigint) => {
  if (n < 2n) return false;
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n]) if (n % p === 0n) return n === p;
  const pw = (b: bigint, e: bigint, m: bigint) => { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; };
  let d = n - 1n, s = 0;
  while (d % 2n === 0n) { d /= 2n; s++; }
  for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n]) {
    let x = pw(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let ok = false;
    for (let i = 1; i < s; i++) { x = (x * x) % n; if (x === n - 1n) { ok = true; break; } }
    if (!ok) return false;
  }
  return true;
};

// 确定性的伪随机数（只用于测试可重复）
function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

describe("race curves", () => {
  it("every curve: p prime < 2²⁶, G on curve, n prime, nG = O, and n > 4√p (so the group size is exactly n)", () => {
    for (const c of RACE_CURVES) {
      expect(c.p).toBeLessThan(2 ** 26);
      expect(isProbablePrime(BigInt(c.p))).toBe(true);
      expect(isProbablePrime(BigInt(c.n))).toBe(true);
      const big = { p: BigInt(c.p), a: 0n, b: 7n };
      const G = { x: BigInt(c.G[0]), y: BigInt(c.G[1]) };
      expect(onCurveBig(big, G)).toBe(true);
      expect(mulBig(big, BigInt(c.n), G)).toBeNull();
      expect(mulN(c, c.n, c.G)).toBeNull();
      expect(Math.abs(c.p + 1 - c.n)).toBeLessThanOrEqual(2 * Math.sqrt(c.p));
      expect(c.n).toBeGreaterThan(4 * Math.sqrt(c.p));
    }
  });
  it("Number arithmetic agrees with the BigInt reference", () => {
    const rnd = lcg(7);
    for (const c of RACE_CURVES) {
      const big = { p: BigInt(c.p), a: 0n, b: 7n };
      const G = { x: BigInt(c.G[0]), y: BigInt(c.G[1]) };
      for (let i = 0; i < 5; i++) {
        const k = 1 + Math.floor(rnd() * (c.n - 1));
        const a = mulN(c, k, c.G), b = mulBig(big, BigInt(k), G);
        expect(a && [BigInt(a[0]), BigInt(a[1])]).toEqual(b && [b.x, b.y]);
        const k2 = 1 + Math.floor(rnd() * (c.n - 1));
        const s = addN(c, a, mulN(c, k2, c.G));
        expect(s).toEqual(mulN(c, (k + k2) % c.n, c.G));
      }
    }
  });
});

describe("solving Q = kG", () => {
  const c: NCurve = RACE_CURVES[1];
  it("brute force walks G, 2G, 3G, … and finds k", () => {
    const k = 123;
    const Q = mulN(c, k, c.G)!;
    let st = { R: c.G, k: 1 };
    let found: number | null = null;
    while (found === null) { const r = bruteForceChunk(c, Q, st, 50); found = r.found; st = r.state; }
    expect(found).toBe(k);
  });
  it("Pollard rho finds the right k in about √n steps", () => {
    const rnd = lcg(42);
    for (const cc of RACE_CURVES.slice(0, 5)) {
      for (let t = 0; t < 4; t++) {
        const k = 1 + Math.floor(rnd() * (cc.n - 1));
        const Q = mulN(cc, k, cc.G)!;
        const r = rho(cc, Q, rnd);
        expect(r.k).toBe(k);
        expect(r.steps).toBeLessThan(20 * Math.sqrt(cc.n) + 50);
      }
    }
  });
});
