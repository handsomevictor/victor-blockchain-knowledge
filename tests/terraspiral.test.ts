import { describe, it, expect } from "vitest";
import { spiral, stableThreshold, validateSpiral, PRESETS, type SpiralParams } from "../src/widgets/terraspiral/terraspiral";

const P = (over: Partial<SpiralParams> = {}): SpiralParams => ({ ust: 10e9, lunaSupply: 1e8, lunaPrice: 50, redeemFrac: 0.2, elasticity: 2, rounds: 10, ...over });

describe("mint/burn conservation", () => {
  it("each round: LUNA minted × LUNA price at that moment = UST burned (1 UST ↔ 1 dollar of LUNA)", () => {
    const s = spiral(P());
    let price = 50;
    for (const r of s.rows) {
      expect(r.minted * price).toBeCloseTo(r.burned, 3);
      price = r.lunaPrice;
    }
  });
  it("UST left + UST burned = starting UST; LUNA supply = start + all minted", () => {
    const s = spiral(P());
    const burned = s.rows.reduce((a, r) => a + r.burned, 0);
    const minted = s.rows.reduce((a, r) => a + r.minted, 0);
    expect(s.rows.at(-1)!.ust + burned).toBeCloseTo(10e9, 0);
    expect(s.rows.at(-1)!.lunaSupply).toBeCloseTo(1e8 + minted, 0);
  });
  it("burned each round = redeem fraction × UST at the start of the round", () => {
    const s = spiral(P({ redeemFrac: 0.3 }));
    let ust = 10e9;
    for (const r of s.rows) {
      expect(r.burned).toBeCloseTo(0.3 * ust, 3);
      ust -= r.burned;
    }
  });
});

describe("price response (illustrative model)", () => {
  it("elasticity 1: market cap stays constant (price falls exactly with dilution)", () => {
    const s = spiral(P({ elasticity: 1 }));
    for (const r of s.rows) expect(r.lunaMcap).toBeCloseTo(5e9, 0);
  });
  it("elasticity 0: price does not move", () => {
    const s = spiral(P({ elasticity: 0 }));
    for (const r of s.rows) expect(r.lunaPrice).toBeCloseTo(50, 9);
  });
  it("higher elasticity → lower final price and lower coverage (monotone)", () => {
    let lastP = Infinity, lastC = Infinity;
    for (const e of [0.5, 1, 1.5, 2, 3, 4]) {
      const r = spiral(P({ lunaPrice: 500, elasticity: e })).rows.at(-1)!; // 覆盖率 5，不会崩
      expect(r.round).toBe(10);
      expect(r.lunaPrice).toBeLessThan(lastP);
      expect(r.coverage).toBeLessThan(lastC);
      lastP = r.lunaPrice;
      lastC = r.coverage;
    }
  });
  it("bigger starting LUNA market cap → higher final coverage", () => {
    let last = -Infinity;
    for (const price of [40, 80, 200, 500]) {
      const c = spiral(P({ lunaPrice: price, redeemFrac: 0.1 })).rows.at(-1)!.coverage;
      expect(c).toBeGreaterThan(last);
      last = c;
    }
  });
  it("what a redeemer actually gets for 1 UST when selling the new LUNA: 1 if price doesn't move, less otherwise", () => {
    expect(spiral(P({ elasticity: 0 })).rows[0].ustValue).toBeCloseTo(1, 12);
    let last = 1;
    for (const e of [0.5, 1, 2, 4]) {
      const v = spiral(P({ elasticity: e })).rows[0].ustValue;
      expect(v).toBeLessThan(last);
      expect(v).toBeGreaterThan(0);
      last = v;
    }
    // e = 1 有闭式：(N/m) ln(1 + m/N)，m 为新增 LUNA
    const r = spiral(P({ elasticity: 1 })).rows[0];
    const m = r.minted, N = 1e8;
    expect(r.ustValue).toBeCloseTo((N / m) * Math.log(1 + m / N), 12);
  });
});

describe("two regimes", () => {
  it("LUNA cap ≫ UST: coverage rises, LUNA supply grows modestly", () => {
    const s = spiral(P({ ust: 10e9, lunaPrice: 500, elasticity: 2 })); // 覆盖率 5
    const rows = s.rows;
    expect(rows.at(-1)!.coverage).toBeGreaterThan(5);
    expect(rows.at(-1)!.lunaSupply / 1e8).toBeLessThan(3);
  });
  it("LUNA cap < UST: coverage collapses round after round and LUNA supply explodes", () => {
    const s = spiral(P({ ust: 10e9, lunaPrice: 50, elasticity: 2, rounds: 12 })); // 覆盖率 0.5
    const c = s.rows.map((r) => r.coverage);
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeLessThan(c[i - 1]);
    expect(s.rows.at(-1)!.lunaSupply / 1e8).toBeGreaterThan(1000);
  });
  it("elasticity 2: the dividing line is coverage = 1 − redeem fraction", () => {
    expect(stableThreshold(0.2, 2)).toBeCloseTo(0.8, 9);
    const just = (c: number) => spiral(P({ lunaPrice: (c * 10e9) / 1e8, elasticity: 2, rounds: 1 })).rows[0].coverage - c;
    expect(just(0.81)).toBeGreaterThan(0);
    expect(just(0.79)).toBeLessThan(0);
  });
  it("elasticity ≤ 1 never spirals (threshold 0)", () => {
    expect(stableThreshold(0.3, 1)).toBe(0);
    expect(stableThreshold(0.3, 0.5)).toBe(0);
  });
});

describe("numerical collapse", () => {
  it("stops (like the real chain halt) once LUNA supply passes 10¹⁵ or the price is ~0, never NaN", () => {
    const s = spiral(P({ lunaPrice: 5, elasticity: 4, redeemFrac: 0.5, rounds: 40 }));
    expect(s.halted).not.toBeNull();
    expect(s.rows.length).toBe(s.halted);
    for (const r of s.rows) {
      for (const v of [r.burned, r.minted, r.ust, r.lunaSupply, r.lunaPrice, r.lunaMcap, r.coverage, r.ustValue]) expect(Number.isNaN(v)).toBe(false);
    }
  });
  it("halts at the first round where supply > 10¹⁵ or price < 10⁻¹², not later", () => {
    for (const params of [P({ lunaPrice: 5, elasticity: 4, redeemFrac: 0.5, rounds: 40 }), PRESETS[1].params, PRESETS[2].params]) {
      const s = spiral({ ...params, rounds: 40 });
      const first = s.rows.findIndex((r) => r.lunaSupply > 1e15 || r.lunaPrice < 1e-12);
      expect(first).toBeGreaterThanOrEqual(0);
      expect(s.halted).toBe(first + 1);
      expect(s.rows.length).toBe(first + 1);
    }
  });
  it("a healthy system is not halted", () => {
    expect(spiral(P({ lunaPrice: 500 })).halted).toBeNull();
  });
});

describe("presets and validation", () => {
  it("every preset passes validation", () => {
    for (const p of PRESETS) expect(validateSpiral(p.params)).toBeNull();
  });
  it("rejects bad inputs with Chinese messages", () => {
    expect(validateSpiral(P({ redeemFrac: 0 }))).toMatch(/赎回/);
    expect(validateSpiral(P({ redeemFrac: 1 }))).toMatch(/赎回/);
    expect(validateSpiral(P({ elasticity: -1 }))).toMatch(/弹性/);
    expect(validateSpiral(P({ ust: 0 }))).toMatch(/UST/);
  });
});
