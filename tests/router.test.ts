import { describe, it, expect } from "vitest";
import { bestSplit, outFor, marginal, type RPool } from "../src/widgets/router/router";

const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const POOLS: RPool[] = [
  { name: "A", x: 3_000_000, y: 1_000, fee: 0.003 },
  { name: "B", x: 1_200_000, y: 400, fee: 0.0005 },
  { name: "C", x: 450_000, y: 150, fee: 0.01 },
];

describe("bestSplit without gas", () => {
  it("one pool takes everything", () => {
    const r = bestSplit([POOLS[0]], 30_000, 0, 3000);
    expect(r.alloc[0]).toBeCloseTo(30_000, 6);
  });
  it("two identical pools split evenly — the 18.3 example (9.775 vs 9.872 ETH)", () => {
    const twin: RPool[] = [
      { name: "甲", x: 1_000_000, y: 500, fee: 0.003 },
      { name: "乙", x: 1_000_000, y: 500, fee: 0.003 },
    ];
    const r = bestSplit(twin, 20_000, 0, 2000);
    expect(r.alloc[0]).toBeCloseTo(10_000, 4);
    expect(r.out).toBeCloseTo(9.8716, 3);
    expect(outFor(twin, [20_000, 0])).toBeCloseTo(9.7751, 3);
  });
  it("allocations are non-negative and add up to the order", () => {
    const r = bestSplit(POOLS, 200_000, 0, 3000);
    expect(r.alloc.reduce((a, b) => a + b, 0)).toBeCloseTo(200_000, 4);
    for (const a of r.alloc) expect(a).toBeGreaterThanOrEqual(0);
  });
  it("equalises marginal prices across the pools it uses", () => {
    const r = bestSplit(POOLS, 200_000, 0, 3000);
    const used = r.alloc.map((a, i) => [a, i] as const).filter(([a]) => a > 1e-6);
    expect(used.length).toBeGreaterThanOrEqual(2);
    const ms = used.map(([a, i]) => marginal(POOLS[i], a));
    for (const m of ms) expect(m / ms[0]).toBeCloseTo(1, 8);
    // 没用到的池子：第一块钱的边际产出不高于已用池子的边际产出
    r.alloc.forEach((a, i) => { if (a <= 1e-6) expect(marginal(POOLS[i], 0)).toBeLessThanOrEqual(ms[0] * (1 + 1e-9)); });
  });
  it("is never worse than any single pool, the even split, or random splits", () => {
    const rand = rng(42);
    for (const X of [1_000, 30_000, 200_000, 800_000]) {
      const r = bestSplit(POOLS, X, 0, 3000);
      for (let i = 0; i < 3; i++) {
        const single = [0, 0, 0]; single[i] = X;
        expect(r.out).toBeGreaterThanOrEqual(outFor(POOLS, single) - 1e-9);
      }
      expect(r.out).toBeGreaterThanOrEqual(outFor(POOLS, [X / 3, X / 3, X / 3]) - 1e-9);
      for (let k = 0; k < 200; k++) {
        const w = [rand(), rand(), rand()];
        const s = w[0] + w[1] + w[2];
        expect(r.out).toBeGreaterThanOrEqual(outFor(POOLS, w.map((v) => (X * v) / s)) - 1e-9);
      }
    }
  });
});

describe("bestSplit with a gas cost per pool", () => {
  it("a small order goes to one pool; a big order is split", () => {
    const small = bestSplit(POOLS, 2_000, 5, 3000);
    expect(small.alloc.filter((a) => a > 0).length).toBe(1);
    const big = bestSplit(POOLS, 500_000, 5, 3000);
    expect(big.alloc.filter((a) => a > 0).length).toBeGreaterThanOrEqual(2);
  });
  it("net output is never worse than any single pool after gas (random orders)", () => {
    const rand = rng(9);
    for (let k = 0; k < 100; k++) {
      const X = 100 + rand() * 900_000;
      const gas = rand() * 50;
      const r = bestSplit(POOLS, X, gas, 3000);
      for (let i = 0; i < 3; i++) {
        const single = [0, 0, 0]; single[i] = X;
        expect(r.net).toBeGreaterThanOrEqual(outFor(POOLS, single) - gas / 3000 - 1e-9);
      }
    }
  });
});
