import { describe, it, expect } from "vitest";
import { borrowRate, supplyRate, kinkPoints, rateFromPoints, validateKink, validatePoints, accrue, PRESETS, type Kink } from "../src/widgets/ratecurve/ratecurve";

const K: Kink = { base: 0, slope1: 0.04, slope2: 0.6, kink: 0.9 };

describe("kinked borrow-rate curve", () => {
  it("equals the base rate at U = 0 and base + slope1 + slope2 at U = 1", () => {
    expect(borrowRate(K, 0)).toBeCloseTo(0, 15);
    expect(borrowRate(K, 1)).toBeCloseTo(0.64, 12);
    expect(borrowRate({ ...K, base: 0.01 }, 0)).toBeCloseTo(0.01, 15);
  });
  it("equals base + slope1 exactly at the kink and is continuous there", () => {
    expect(borrowRate(K, 0.9)).toBeCloseTo(0.04, 12);
    const eps = 1e-9;
    expect(Math.abs(borrowRate(K, 0.9 - eps) - borrowRate(K, 0.9 + eps))).toBeLessThan(1e-6);
  });
  it("is linear on each side with slopes slope1/kink and slope2/(1-kink)", () => {
    expect(borrowRate(K, 0.45)).toBeCloseTo(0.02, 12);
    expect(borrowRate(K, 0.95)).toBeCloseTo(0.04 + 0.3, 12);
    const left = (borrowRate(K, 0.6) - borrowRate(K, 0.3)) / 0.3;
    const right = (borrowRate(K, 0.98) - borrowRate(K, 0.92)) / 0.06;
    expect(left).toBeCloseTo(0.04 / 0.9, 10);
    expect(right).toBeCloseTo(0.6 / 0.1, 10);
  });
  it("is non-decreasing everywhere", () => {
    let prev = -1;
    for (let i = 0; i <= 1000; i++) {
      const r = borrowRate(K, i / 1000);
      expect(r).toBeGreaterThanOrEqual(prev - 1e-15);
      prev = r;
    }
  });
  it("handles kink = 1 (no steep segment)", () => {
    const k1 = { base: 0.01, slope1: 0.1, slope2: 0.5, kink: 1 };
    expect(borrowRate(k1, 1)).toBeCloseTo(0.11, 12);
    expect(borrowRate(k1, 0.5)).toBeCloseTo(0.06, 12);
  });
  it("clamps U outside [0, 1]", () => {
    expect(borrowRate(K, -0.2)).toBeCloseTo(borrowRate(K, 0), 15);
    expect(borrowRate(K, 1.3)).toBeCloseTo(borrowRate(K, 1), 15);
  });
});

describe("supply rate", () => {
  it("is borrow × U × (1 − reserve factor)", () => {
    expect(supplyRate(0.05, 0.8, 0.1)).toBeCloseTo(0.036, 15);
    expect(supplyRate(0.64, 1, 0.1)).toBeCloseTo(0.576, 15);
  });
  it("is zero at U = 0 and never exceeds the borrow rate", () => {
    expect(supplyRate(0.2, 0, 0.1)).toBe(0);
    for (let i = 0; i <= 100; i++) {
      const u = i / 100;
      const b = borrowRate(K, u);
      expect(supplyRate(b, u, 0.1)).toBeLessThanOrEqual(b + 1e-15);
    }
  });
  it("interest paid by borrowers = interest to depositors + reserve (money is conserved)", () => {
    const deposits = 100_000_000;
    for (const u of [0.1, 0.5, 0.9, 0.97]) {
      const b = borrowRate(K, u);
      const paid = deposits * u * b;
      const toDepositors = deposits * supplyRate(b, u, 0.15);
      const toReserve = paid * 0.15;
      expect(toDepositors + toReserve).toBeCloseTo(paid, 4);
    }
  });
});

describe("multi-point curves (Kamino style)", () => {
  it("kinkPoints reproduces the kinked curve", () => {
    const pts = kinkPoints(K);
    for (let i = 0; i <= 200; i++) {
      const u = i / 200;
      expect(rateFromPoints(pts, u)).toBeCloseTo(borrowRate(K, u), 12);
    }
  });
  it("interpolates linearly between points and hits each point exactly", () => {
    const pts = [{ u: 0, r: 0 }, { u: 0.5, r: 0.05 }, { u: 0.8, r: 0.1 }, { u: 1, r: 1 }];
    expect(rateFromPoints(pts, 0.25)).toBeCloseTo(0.025, 12);
    expect(rateFromPoints(pts, 0.8)).toBeCloseTo(0.1, 12);
    expect(rateFromPoints(pts, 0.9)).toBeCloseTo(0.55, 12);
    expect(rateFromPoints(pts, 1)).toBeCloseTo(1, 12);
  });
  it("validatePoints rejects curves that do not start at 0, end at 1, or go backwards", () => {
    expect(validatePoints([{ u: 0, r: 0 }, { u: 1, r: 0.1 }])).toBeNull();
    expect(validatePoints([{ u: 0.1, r: 0 }, { u: 1, r: 0.1 }])).not.toBeNull();
    expect(validatePoints([{ u: 0, r: 0 }, { u: 0.9, r: 0.1 }])).not.toBeNull();
    expect(validatePoints([{ u: 0, r: 0.2 }, { u: 0.5, r: 0.1 }, { u: 1, r: 0.3 }])).not.toBeNull();
    expect(validatePoints([{ u: 0, r: 0 }, { u: 0.5, r: 0.1 }, { u: 0.5, r: 0.2 }, { u: 1, r: 0.3 }])).not.toBeNull();
  });
});

describe("validation", () => {
  it("accepts sensible parameters and rejects bad kinks or negative numbers", () => {
    expect(validateKink(K)).toBeNull();
    expect(validateKink({ ...K, kink: 0 })).toMatch(/拐点/);
    expect(validateKink({ ...K, kink: 1.2 })).toMatch(/拐点/);
    expect(validateKink({ ...K, slope1: -0.01 })).toMatch(/负/);
    expect(validateKink({ ...K, base: Number.NaN })).not.toBeNull();
  });
});

describe("index accrual (share × index)", () => {
  it("compounds per second toward e^r and is exactly 1 + r with one period", () => {
    expect(accrue(0.05, 1)).toBeCloseTo(1.05, 15);
    expect(accrue(0.05, 365)).toBeCloseTo((1 + 0.05 / 365) ** 365, 12);
    expect(accrue(0.05, 31_536_000)).toBeCloseTo(Math.exp(0.05), 6);
  });
});

describe("presets", () => {
  it("every preset is a valid curve with its source and date", () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(2);
    for (const p of PRESETS) {
      expect(validatePoints(p.points)).toBeNull();
      expect(p.reserveFactor).toBeGreaterThanOrEqual(0);
      expect(p.reserveFactor).toBeLessThan(1);
      expect(p.source.length).toBeGreaterThan(5);
      expect(p.asOf).toMatch(/^20\d\d-\d\d/);
    }
  });
});

describe("presets reproduce the live readings they were taken from", () => {
  it("Aave USDC at U = 85.4582%: APR 4.5133%, per-second APY ≈ 4.6166% (Aave API, 2026-12-22)", () => {
    const p = PRESETS.find((x) => x.id === "aave-usdc")!;
    const apr = rateFromPoints(p.points, 0.854582);
    expect(apr).toBeCloseTo(0.01 + 0.037 * (0.854582 / 0.9), 12);
    expect(Math.exp(apr) - 1).toBeCloseTo(0.046166, 5);
  });
  it("Kamino USDG at U = 90.61%: borrow APY ≈ 5.92% incl. 0.5% host rate, supply APY ≈ 4.38% with a 10% take rate", () => {
    const p = PRESETS.find((x) => x.id === "kamino-usdg")!;
    const curve = rateFromPoints(p.points, 0.9061);
    expect(Math.exp(curve + 0.005) - 1).toBeCloseTo(0.0592, 3);
    expect(Math.exp(supplyRate(curve, 0.9061, p.reserveFactor)) - 1).toBeCloseTo(0.0438, 3);
  });
});
