import { describe, it, expect } from "vitest";
import {
  INTERVAL, SPACING, nextDifficulty, SCENARIOS, simulate, validateCustom, customScenario,
} from "../src/widgets/retarget/retarget";

const EXPECTED = INTERVAL * SPACING; // 2016 × 600 秒 = 两周

describe("nextDifficulty（每 2016 块调整一次）", () => {
  it("constants: 2016 blocks, 600 s spacing, two weeks", () => {
    expect(INTERVAL).toBe(2016);
    expect(SPACING).toBe(600);
    expect(EXPECTED).toBe(14 * 24 * 3600);
  });
  it("keeps difficulty when the period took exactly two weeks", () => {
    expect(nextDifficulty(100, EXPECTED)).toEqual({ difficulty: 100, factor: 1, clamped: false });
  });
  it("doubles difficulty when blocks came twice as fast, halves when twice as slow", () => {
    expect(nextDifficulty(100, EXPECTED / 2).difficulty).toBeCloseTo(200, 9);
    expect(nextDifficulty(100, EXPECTED * 2).difficulty).toBeCloseTo(50, 9);
  });
  it("never changes by more than ×4 or ÷4 in one step", () => {
    const up = nextDifficulty(100, EXPECTED / 10);
    expect(up.difficulty).toBeCloseTo(400, 9);
    expect(up.clamped).toBe(true);
    const down = nextDifficulty(100, EXPECTED * 10);
    expect(down.difficulty).toBeCloseTo(25, 9);
    expect(down.clamped).toBe(true);
    expect(nextDifficulty(100, EXPECTED / 4).clamped).toBe(false);
  });
});

describe("simulate", () => {
  const byId = (id: string) => SCENARIOS.find((s) => s.id === id)!;

  it("is reproducible for a seed", () => {
    expect(simulate(byId("steady").hashrate, 1, 10)).toEqual(simulate(byId("steady").hashrate, 1, 10));
  });
  it("each period has 2016 blocks and the time adds up", () => {
    const r = simulate(byId("steady").hashrate, 2, 5);
    expect(r.periods).toHaveLength(5);
    for (const p of r.periods) {
      expect(p.avgSpacing * INTERVAL).toBeCloseTo(p.end - p.start, 6);
    }
    expect(r.periods[1].start).toBe(r.periods[0].end);
  });
  it("steady hash rate: average spacing stays close to 10 minutes", () => {
    const r = simulate(byId("steady").hashrate, 3, 26);
    const total = r.periods[r.periods.length - 1].end;
    const avg = total / (26 * INTERVAL);
    expect(avg).toBeGreaterThan(SPACING * 0.98);
    expect(avg).toBeLessThan(SPACING * 1.02);
  });
  it("a sudden ×10 jump hits the ×4 cap, then needs another step", () => {
    const r = simulate(customScenario(10, 0), 4, 4);
    expect(r.periods[0].next.clamped).toBe(true);
    expect(r.periods[0].next.factor).toBeCloseTo(4, 9);
    expect(r.periods[0].avgSpacing).toBeLessThan(75); // 约 60 秒一块
    expect(r.periods[1].next.factor).toBeGreaterThan(2);
    expect(r.periods[2].avgSpacing).toBeGreaterThan(500);
  });
  it("a ban-like drop makes blocks slow until difficulty catches down", () => {
    const r = simulate(byId("ban").hashrate, 5, 12);
    const slowest = Math.max(...r.periods.map((p) => p.avgSpacing));
    expect(slowest).toBeGreaterThan(13 * 60);
    expect(r.periods.some((p) => p.next.factor < 0.8)).toBe(true);
    const last = r.periods[r.periods.length - 1];
    expect(last.avgSpacing).toBeGreaterThan(8 * 60);
    expect(last.avgSpacing).toBeLessThan(12 * 60);
  });
  it("ban scenario: across 200 seeds the biggest cut is usually −24% to −30% (real 2021: −27.94%)", () => {
    const cuts: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const r = simulate(byId("ban").hashrate, seed, 26);
      cuts.push(Math.min(...r.periods.map((p) => p.next.factor)) - 1);
    }
    cuts.sort((a, b) => a - b);
    const median = cuts[100];
    expect(median).toBeGreaterThan(-0.3);
    expect(median).toBeLessThan(-0.25);
    const inside = cuts.filter((c) => c >= -0.30 && c <= -0.24).length;
    expect(inside / cuts.length).toBeGreaterThanOrEqual(0.7);
  }, 30_000); // 200 次模拟，机器忙时可能超过默认的 5 秒
  it("daily series: one point per simulated day with the average block time", () => {
    const r = simulate(byId("steady").hashrate, 6, 4);
    expect(r.days.length).toBeGreaterThanOrEqual(50);
    for (const d of r.days) expect(d.blocks).toBeGreaterThan(0);
  });
});

describe("custom scenario validation", () => {
  it("accepts a multiplier 0.1–10 and a day 0–300", () => {
    expect(validateCustom(3, 30)).toBeNull();
    expect(validateCustom(0.1, 0)).toBeNull();
  });
  it("rejects bad input with a Chinese message", () => {
    for (const [m, d] of [[0, 30], [11, 30], [NaN, 30], [2, -1], [2, 400], [2, NaN]] as [number, number][]) {
      expect(validateCustom(m, d), `${m},${d}`).toMatch(/[\u4e00-\u9fa5]/);
    }
  });
});
