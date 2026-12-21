import { describe, it, expect } from "vitest";
import { getD, getY, getYClosed, outStable, outProduct, outSum, invariantResidual } from "../src/widgets/stableswap/stableswap";

// Curve StableSwap（白皮书，两种币 n = 2）：
//   A·n^n·(x + y) + D = A·D·n^n + D^(n+1) / (n^n·x·y)
// A → 0 时退化成 x·y = (D/2)²（恒定乘积）；A → ∞ 时退化成 x + y = D（恒定和）。

describe("getD (Newton's method)", () => {
  it("balanced pool: D = x + y", () => {
    for (const A of [0, 1, 10, 100, 2000]) {
      const r = getD(1_000_000, 1_000_000, A);
      expect(r.D).toBeCloseTo(2_000_000, 4);
    }
  });
  it("A = 0 gives D = 2√(xy) (constant product)", () => {
    const r = getD(4_000_000, 1_000_000, 0);
    expect(r.D).toBeCloseTo(4_000_000, 3);
  });
  it("satisfies the invariant and converges quickly for imbalanced pools", () => {
    for (const A of [0.01, 1, 50, 1000, 1e5]) {
      for (const [x, y] of [[1e6, 1e6], [9e5, 1.1e6], [2e5, 1.8e6], [1e3, 1e6]]) {
        const r = getD(x, y, A);
        expect(r.converged).toBe(true);
        expect(r.iters).toBeLessThan(100);
        expect(Math.abs(invariantResidual(x, y, r.D, A))).toBeLessThan(1e-9);
        // D 在 2√(xy)（恒定乘积）和 x+y（恒定和）之间
        expect(r.D).toBeLessThanOrEqual(x + y + 1e-6);
        expect(r.D).toBeGreaterThanOrEqual(2 * Math.sqrt(x * y) - 1e-6);
      }
    }
  });
});

describe("getY (Newton's method) agrees with the quadratic closed form", () => {
  it("for many A and x", () => {
    for (const A of [0.001, 0.5, 10, 200, 5000, 1e6]) {
      const D = getD(1e6, 1e6, A).D;
      for (const x of [1e4, 3e5, 1e6, 1.5e6, 1.99e6]) {
        const n = getY(x, D, A);
        expect(n.converged).toBe(true);
        expect(n.iters).toBeLessThan(100);
        expect(n.y / getYClosed(x, D, A)).toBeCloseTo(1, 9);
      }
    }
  });
});

describe("limits: A → 0 is constant product, A → ∞ is constant sum", () => {
  const x = 1e6, y = 1e6;
  it("A = 0 and A tiny match x·y = k", () => {
    for (const dx of [1e3, 1e5, 5e5, 2e6]) {
      expect(outStable(dx, x, y, 0) / outProduct(dx, x, y)).toBeCloseTo(1, 9);
      expect(outStable(dx, x, y, 1e-7) / outProduct(dx, x, y)).toBeCloseTo(1, 5);
    }
  });
  it("huge A approaches 1:1 (constant sum) while the pool has the coins", () => {
    for (const dx of [1e3, 1e5, 5e5, 9e5]) {
      expect(outStable(dx, x, y, 1e9) / outSum(dx, x, y)).toBeCloseTo(1, 3);
    }
  });
  it("for a fixed trade, more A means less price impact", () => {
    let prev = -Infinity;
    for (const A of [0, 1, 10, 100, 1000, 10000]) {
      const out = outStable(3e5, x, y, A);
      expect(out).toBeGreaterThan(prev);
      prev = out;
    }
  });
  it("never pays out more than the pool holds, and never more than 1:1 from a balanced pool", () => {
    for (const A of [0, 10, 1000, 1e6]) {
      for (const dx of [1e5, 1e6, 5e6, 5e7]) {
        const out = outStable(dx, x, y, A);
        expect(out).toBeLessThan(y);
        expect(out).toBeLessThanOrEqual(dx + 1e-6);
      }
    }
  });
  it("constant sum pays 1:1 until the pool runs dry", () => {
    expect(outSum(5e5, x, y)).toBe(5e5);
    expect(outSum(3e6, x, y)).toBe(1e6);
  });
});

describe("worked numbers used in the text (balanced 1M / 1M pool, 100k trade)", () => {
  it("constant product loses about 9.09%, StableSwap A=100 only a few hundredths of a percent", () => {
    const dx = 1e5;
    expect(1 - outProduct(dx, 1e6, 1e6) / dx).toBeCloseTo(0.0909, 4);
    const lossA100 = 1 - outStable(dx, 1e6, 1e6, 100) / dx;
    expect(lossA100).toBeLessThan(0.001);
    expect(lossA100).toBeGreaterThan(0);
  });
});
