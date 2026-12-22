import { describe, it, expect } from "vitest";
import { netApy, liqRatio, leverageAfter } from "../src/widgets/loopcalc/loopcalc";
import {
  anyIndependent, anyComonotonic, frechet, allIndependent, allComonotonic,
  equityAfter, expectedLoss, summarize, validateLayers, wipeDrop, DEFAULT_LAYERS, type Layer,
} from "../src/widgets/riskstack/riskstack";

const L = (p: number, loss: number, on = true): Layer => ({ id: `${p}-${loss}`, name: "x", p, loss, on });

describe("probability that at least one layer fails", () => {
  it("independent: 1 − Π(1 − pᵢ)", () => {
    expect(anyIndependent([0.01, 0.02, 0.05])).toBeCloseTo(1 - 0.99 * 0.98 * 0.95, 14);
    expect(anyIndependent([])).toBe(0);
  });
  it("perfectly correlated (one shock drives all): max pᵢ", () => {
    expect(anyComonotonic([0.01, 0.02, 0.05])).toBe(0.05);
  });
  it("Fréchet bounds max pᵢ ≤ P ≤ min(1, Σpᵢ) contain the independent value", () => {
    const ps = [0.1, 0.3, 0.4];
    const b = frechet(ps);
    expect(b.low).toBe(0.4);
    expect(b.high).toBeCloseTo(0.8, 14);
    const ind = anyIndependent(ps);
    expect(ind).toBeGreaterThanOrEqual(b.low);
    expect(ind).toBeLessThanOrEqual(b.high);
    expect(frechet([0.6, 0.7]).high).toBe(1);
  });
  it("all layers fail together: Π pᵢ (independent) vs min pᵢ (correlated)", () => {
    expect(allIndependent([0.1, 0.2])).toBeCloseTo(0.02, 14);
    expect(allComonotonic([0.1, 0.2])).toBe(0.1);
  });
  it("edges: p = 0 everywhere → 0; any p = 1 → 1", () => {
    expect(anyIndependent([0, 0, 0])).toBe(0);
    expect(anyComonotonic([0, 0])).toBe(0);
    expect(anyIndependent([1, 0.2])).toBe(1);
    expect(anyComonotonic([1, 0.2])).toBe(1);
  });
});

describe("equity after a set of failures, with loop leverage", () => {
  it("unlevered: losses compound multiplicatively", () => {
    expect(equityAfter([0.1, 0.2], 1, 0.9, 0)).toBeCloseTo(0.9 * 0.8, 14);
    expect(equityAfter([], 1, 0.9, 0)).toBe(1);
  });
  it("leverage L multiplies a small loss by L: equity = 1 − L·ℓ", () => {
    expect(equityAfter([0.03], 3, 0.95, 0)).toBeCloseTo(1 - 3 * 0.03, 12);
  });
  it("never below zero; a loss of 1/L wipes the position out", () => {
    expect(equityAfter([0.5], 3, 0.95, 0)).toBe(0);
    expect(equityAfter([1 / 4], 4, 0.95, 0)).toBeCloseTo(0, 12);
  });
  it("a drop past the liquidation line (loopcalc.liqRatio) costs an extra penalty on the debt", () => {
    const lev = 4, lt = 0.95, pen = 0.05;
    const drop = 1 - liqRatio(lev, lt)!; // ≈ 21.05%
    const small = drop * 0.5, big = drop * 1.05;
    expect(equityAfter([small], lev, lt, pen)).toBeCloseTo(1 - lev * small, 12);
    expect(equityAfter([big], lev, lt, pen)).toBeCloseTo(Math.max(0, 1 - lev * big - pen * (lev - 1)), 12);
  });
  it("penalty is charged on the debt (L − 1), checked where equity stays positive", () => {
    const lev = 4, lt = 0.95, pen = 0.01;
    const big = (1 - liqRatio(lev, lt)!) * 1.05; // ≈ 22.1%
    const eq = equityAfter([big], lev, lt, pen);
    expect(eq).toBeGreaterThan(0);
    expect(eq).toBeCloseTo(1 - lev * big - pen * (lev - 1), 12);
    expect(eq).toBeCloseTo(0.0857895, 6);
  });
});

describe("expected loss", () => {
  it("one layer: p × loss (unlevered)", () => {
    expect(expectedLoss([L(0.02, 0.3)], { leverage: 1, lt: 0.9, penalty: 0, rho: 0 })).toBeCloseTo(0.006, 14);
  });
  it("two independent layers: 1 − (1 − p₁ℓ₁)(1 − p₂ℓ₂)", () => {
    const e = expectedLoss([L(0.1, 0.2), L(0.05, 0.5)], { leverage: 1, lt: 0.9, penalty: 0, rho: 0 });
    expect(e).toBeCloseTo(1 - (1 - 0.02) * (1 - 0.025), 14);
  });
  it("two perfectly correlated layers: p₂·(1 − (1 − ℓ₁)(1 − ℓ₂)) + (p₁ − p₂)·ℓ₁ for p₁ ≥ p₂", () => {
    const e = expectedLoss([L(0.1, 0.2), L(0.05, 0.5)], { leverage: 1, lt: 0.9, penalty: 0, rho: 1 });
    expect(e).toBeCloseTo(0.05 * (1 - 0.8 * 0.5) + 0.05 * 0.2, 14);
  });
  it("correlation ρ mixes the two cases linearly", () => {
    const ls = [L(0.1, 0.2), L(0.05, 0.5), L(0.02, 0.9)];
    const o = { leverage: 2, lt: 0.9, penalty: 0.05 };
    const a = expectedLoss(ls, { ...o, rho: 0 }), b = expectedLoss(ls, { ...o, rho: 1 });
    expect(expectedLoss(ls, { ...o, rho: 0.3 })).toBeCloseTo(0.7 * a + 0.3 * b, 14);
  });
  it("layers switched off are ignored", () => {
    const e = expectedLoss([L(0.1, 0.2), L(0.5, 0.9, false)], { leverage: 1, lt: 0.9, penalty: 0, rho: 0 });
    expect(e).toBeCloseTo(0.02, 14);
  });
  it("leverage amplifies expected loss (more than ×L once wipe-outs and penalties kick in)", () => {
    const ls = [L(0.05, 0.3)];
    const e1 = expectedLoss(ls, { leverage: 1, lt: 0.95, penalty: 0.05, rho: 0 });
    const e3 = expectedLoss(ls, { leverage: 3, lt: 0.95, penalty: 0.05, rho: 0 });
    expect(e3).toBeGreaterThan(e1 * 2.9);
    expect(e3).toBeCloseTo(0.05 * 1, 12); // 3 × 30% > 100%：出事就归零
  });
  it("p = 1 and loss = 1 → certain total loss; all p = 0 → no loss", () => {
    expect(expectedLoss([L(1, 1)], { leverage: 1, lt: 0.9, penalty: 0, rho: 0 })).toBe(1);
    expect(expectedLoss([L(0, 0.9), L(0, 0.5)], { leverage: 5, lt: 0.9, penalty: 0.1, rho: 0.5 })).toBe(0);
  });
});

describe("summary against yield (reuses loopcalc.netApy)", () => {
  it("net yield = L × collateral yield − (L − 1) × borrow rate; risk-adjusted = net − expected loss", () => {
    const lev = leverageAfter(0.85, 5);
    const s = summarize(DEFAULT_LAYERS, { leverage: lev, lt: 0.93, penalty: 0.01, rho: 0, collYield: 0.03, borrow: 0.025 });
    expect(s.netYield).toBeCloseTo(netApy(lev, 0.03, 0.025), 14);
    expect(s.riskAdjusted).toBeCloseTo(s.netYield - s.expLoss, 14);
    expect(s.pAny).toBeCloseTo(anyIndependent(DEFAULT_LAYERS.filter((x) => x.on).map((x) => x.p)), 14);
  });
  it("defaults are the documented illustrative values and all switched on", () => {
    expect(DEFAULT_LAYERS.length).toBeGreaterThanOrEqual(5);
    expect(DEFAULT_LAYERS.every((x) => x.on && x.p > 0 && x.p < 0.1 && x.loss > 0 && x.loss <= 1)).toBe(true);
  });
});


describe("loop preset pinned values (acceptance round 1)", () => {
  const O = { leverage: 4.15, lt: 0.93, penalty: 0.01, collYield: 0.025, borrow: 0.02 };
  it("ρ = 0 and ρ = 1 summary fields", () => {
    const s0 = summarize(DEFAULT_LAYERS, { ...O, rho: 0 });
    const s1 = summarize(DEFAULT_LAYERS, { ...O, rho: 1 });
    const sh = summarize(DEFAULT_LAYERS, { ...O, rho: 0.5 });
    expect(s0.pAny).toBeCloseTo(1 - 0.995 * 0.995 * 0.99 * 0.98 * 0.99, 14);
    expect(s0.pAnyMix).toBeCloseTo(s0.pAny, 14);
    expect(s1.pAnyMix).toBeCloseTo(0.02, 14);
    expect(sh.pAnyMix).toBeCloseTo(0.5 * s0.pAny + 0.5 * 0.02, 14);
    expect(s0.liqDrop!).toBeCloseTo(1 - 3.15 / (4.15 * 0.93), 12);
    expect(s0.worst).toBe(1);
    expect(s0.sumPL).toBeCloseTo(0.01155, 14);
    expect(s0.pAll).toBeCloseTo(5e-11, 20);
    expect(s0.pAllCorr).toBe(0.005);
    expect(s0.bounds.low).toBe(0.02);
    expect(s0.bounds.high).toBeCloseTo(0.05, 14);
    expect(s1.expLossUnlev).toBeCloseTo(0.0092326, 7);
    expect(s0.expLossUnlev).toBeCloseTo(0.011510, 5);
    expect(s1.expLoss).toBeCloseTo(0.02, 12);
  });
  it("switching a layer off changes the bounds", () => {
    const off = DEFAULT_LAYERS.map((x) => (x.id === "lrt" ? { ...x, on: false } : x));
    const s = summarize(off, { ...O, rho: 0 });
    expect(s.bounds.low).toBe(0.01);
    expect(s.bounds.high).toBeCloseTo(0.03, 14);
    expect(s.pAllCorr).toBe(0.005);
  });
  it("single-layer equity at 4.15×, penalty 1%: ≈96%, 58.5%, 13.85%, 0, 0", () => {
    const e = (loss: number) => equityAfter([loss], 4.15, 0.93, 0.01);
    expect(e(0.01)).toBeCloseTo(0.9585, 12);
    expect(e(0.1)).toBeCloseTo(0.585, 12);
    expect(e(0.2)).toBeCloseTo(1 - 0.83 - 0.0315, 12);
    expect(e(0.3)).toBe(0);
    expect(e(0.5)).toBe(0);
  });
});

describe("wipe-out drop: the collateral loss at which equity reaches 0", () => {
  it("default loop: (1 − penalty·(L − 1)) / L ≈ 23.3%", () => {
    const w = wipeDrop(4.15, 0.93, 0.01);
    expect(w).toBeCloseTo((1 - 0.01 * 3.15) / 4.15, 12);
    expect(w).toBeCloseTo(0.23337, 5);
    expect(equityAfter([w - 1e-6], 4.15, 0.93, 0.01)).toBeGreaterThan(0);
    expect(equityAfter([w + 1e-6], 4.15, 0.93, 0.01)).toBe(0);
  });
  it("no penalty → 1/L; no leverage → 100%", () => {
    expect(wipeDrop(4, 0.95, 0)).toBeCloseTo(0.25, 12);
    expect(wipeDrop(1, 0.93, 0.05)).toBe(1);
  });
  it("huge penalty: zero right past the liquidation line", () => {
    const lev = 3, lt = 0.9;
    const liq = 1 - liqRatio(lev, lt)!;
    expect(wipeDrop(lev, lt, 0.5)).toBeCloseTo(liq, 12);
  });
});

describe("validation", () => {
  it("accepts defaults", () => expect(validateLayers(DEFAULT_LAYERS, 1)).toBeNull());
  it("rejects probabilities or losses outside [0, 1]", () => {
    expect(validateLayers([L(1.2, 0.1)], 1)).toMatch(/概率/);
    expect(validateLayers([L(0.1, -0.1)], 1)).toMatch(/损失/);
    expect(validateLayers([L(NaN, 0.1)], 1)).toMatch(/数字/);
  });
  it("rejects leverage below 1 or absurd", () => {
    expect(validateLayers(DEFAULT_LAYERS, 0.5)).toMatch(/杠杆/);
    expect(validateLayers(DEFAULT_LAYERS, 50)).toMatch(/杠杆/);
  });
});
