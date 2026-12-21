import { describe, it, expect } from "vitest";
import { breakdown, breakEvenUptime, compound, validate } from "../src/widgets/valreward/valreward";
import { apr, baseRewardPerIncrement, EPOCHS_PER_YEAR } from "../src/widgets/issuance/issuance";

const S = 44_600_000;

describe("expected yearly consensus rewards of one validator", () => {
  it("100% uptime: the parts add up to base_reward × epochs per year = the network APR", () => {
    const b = breakdown({ eb: 32, uptime: 1, stakedEth: S, elApr: 0 });
    const base = Number(baseRewardPerIncrement(S)) * 32 * 1e-9;
    expect(b.attest).toBeCloseTo((base * 54) / 64 * EPOCHS_PER_YEAR, 9);
    expect(b.propose).toBeCloseTo((base * 8) / 64 * EPOCHS_PER_YEAR, 9);
    expect(b.sync).toBeCloseTo((base * 2) / 64 * EPOCHS_PER_YEAR, 9);
    expect(b.penalty).toBe(0);
    expect(b.cl / 32).toBeCloseTo(apr(S), 12);
    expect(b.cl).toBeCloseTo(0.797, 3);
  });
  it("is proportional to effective balance (2048 ETH = 64 × 32 ETH)", () => {
    const a = breakdown({ eb: 32, uptime: 0.97, stakedEth: S, elApr: 0.1 });
    const c = breakdown({ eb: 2048, uptime: 0.97, stakedEth: S, elApr: 0.1 });
    expect(c.total / a.total).toBeCloseTo(64, 9);
  });
  it("missed duties cost source + target + sync weights (42/64); head is not penalized", () => {
    const b = breakdown({ eb: 32, uptime: 0, stakedEth: S, elApr: 0.1 });
    const base = Number(baseRewardPerIncrement(S)) * 32 * 1e-9;
    expect(b.penalty).toBeCloseTo((base * 42) / 64 * EPOCHS_PER_YEAR, 9);
    expect(b.cl).toBeCloseTo(-b.penalty, 12);
    expect(b.el).toBe(0);
  });
  it("execution-layer income = elApr × eb × uptime", () => {
    const b = breakdown({ eb: 32, uptime: 0.5, stakedEth: S, elApr: 0.2 });
    expect(b.el).toBeCloseTo(32 * 0.002 * 0.5, 12);
  });
  it("break-even uptime is 42 / 106 ≈ 39.6%", () => {
    expect(breakEvenUptime()).toBeCloseTo(42 / 106, 12);
    const b = breakdown({ eb: 32, uptime: breakEvenUptime(), stakedEth: S, elApr: 0 });
    expect(Math.abs(b.cl)).toBeLessThan(1e-9);
  });
});

describe("0x01 (rewards swept above 32) vs 0x02 (compounding up to 2048)", () => {
  it("in year 1 they are almost the same for 32 ETH; after 10 years compounding is ahead", () => {
    const y1 = compound({ amount: 32, years: 1, rate: apr(S) });
    expect(Math.abs(y1.compounding - y1.swept)).toBeLessThan(0.01);
    const y10 = compound({ amount: 32, years: 10, rate: apr(S) });
    expect(y10.compounding).toBeGreaterThan(y10.swept);
    // 单利：32 × (1 + 10r)；复利不会超过连续复利 32·e^{10r}
    expect(y10.swept).toBeCloseTo(32 * (1 + 10 * apr(S)), 6);
    expect(y10.compounding).toBeLessThan(32 * Math.exp(10 * apr(S)));
  });
  it("effective balance moves in whole-ETH steps, only after balance exceeds it by 1.25", () => {
    const r = compound({ amount: 32, years: 1, rate: apr(S) });
    // 一年约 0.8 ETH 奖励，不到 1.25，有效余额还停在 32
    expect(r.finalEb).toBe(32);
    const r2 = compound({ amount: 32, years: 3, rate: apr(S) });
    expect(r2.finalEb).toBeGreaterThanOrEqual(33);
  });
  it("0x02 balance above 2048 is swept out", () => {
    const r = compound({ amount: 2048, years: 2, rate: apr(S) });
    expect(r.finalEb).toBe(2048);
    expect(r.compounding).toBeCloseTo(r.swept, 6);
  });
  it("0x01 with more than 32 ETH: only whole validators of 32 are staked", () => {
    const r = compound({ amount: 100, years: 1, rate: 0.03 });
    expect(r.validators01).toBe(3);
    expect(r.idle01).toBeCloseTo(4, 12);
    expect(r.swept).toBeCloseTo(100 + 96 * 0.03, 6);
  });
});

describe("validate", () => {
  it("accepts reasonable input", () => {
    expect(validate("32", "99", "0.1", "5").ok).toBe(true);
    expect(validate("2048", "100", "0", "30").ok).toBe(true);
  });
  it("rejects bad input in Chinese", () => {
    for (const a of [["31", "99", "0.1", "5"], ["4096", "99", "0.1", "5"], ["32", "101", "0.1", "5"], ["32", "x", "0.1", "5"], ["32", "99", "-1", "5"], ["32", "99", "0.1", "0"], ["32", "99", "0.1", "31"], ["", "", "", ""]]) {
      const v = validate(a[0], a[1], a[2], a[3]);
      expect(v.ok, a.join(",")).toBe(false);
      if (!v.ok) expect(v.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
