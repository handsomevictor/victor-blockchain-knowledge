import { describe, it, expect } from "vitest";
import {
  isqrt,
  baseRewardPerIncrement,
  annualIssuance,
  apr,
  approxAnnualIssuance,
  curve,
  EPOCHS_PER_YEAR,
  BASE_REWARD_FACTOR,
  WEIGHTS,
  WEIGHT_DENOMINATOR,
  parseNum,
  niceTicks,
} from "../src/widgets/issuance/issuance";

describe("integer square root (spec integer_squareroot)", () => {
  it("is exact on perfect squares and floors otherwise", () => {
    for (const n of [0n, 1n, 4n, 9n, 10n ** 18n, 123456789n ** 2n]) {
      const r = isqrt(n);
      expect(r * r).toBe(n);
    }
    for (const n of [2n, 3n, 8n, 10n ** 17n, 4_460_000_000_000_000n]) {
      const r = isqrt(n);
      expect(r * r <= n).toBe(true);
      expect((r + 1n) * (r + 1n) > n).toBe(true);
    }
  });
});

describe("consensus-spec constants", () => {
  it("BASE_REWARD_FACTOR = 64, weights 14/26/14/2/8 of 64", () => {
    expect(BASE_REWARD_FACTOR).toBe(64n);
    expect(WEIGHTS).toEqual({ source: 14, target: 26, head: 14, sync: 2, proposer: 8 });
    expect(WEIGHTS.source + WEIGHTS.target + WEIGHTS.head + WEIGHTS.sync + WEIGHTS.proposer).toBe(WEIGHT_DENOMINATOR);
  });
  it("one year = 365.25 days × 225 epochs", () => {
    expect(EPOCHS_PER_YEAR).toBe(82181.25);
    expect((365.25 * 86400) / (32 * 12)).toBe(EPOCHS_PER_YEAR);
  });
});

describe("base reward per increment = 1e9 × 64 ÷ isqrt(total active balance in gwei)", () => {
  it("matches the spec formula computed independently", () => {
    for (const s of [1_000_000, 14_000_000, 34_000_000, 44_600_000, 100_000_000]) {
      const total = BigInt(s) * 1_000_000_000n;
      // 独立重算：用浮点开方再取整，与 BigInt 牛顿法结果比较
      const root = BigInt(Math.floor(Math.sqrt(Number(total))));
      expect(baseRewardPerIncrement(s)).toBe((1_000_000_000n * 64n) / root);
    }
  });
  it("is 303 gwei per ETH per epoch at 44.6M ETH staked", () => {
    expect(baseRewardPerIncrement(44_600_000)).toBe(303n);
  });
});

describe("ideal annual issuance and APR", () => {
  it("≈ 166.3 × √S ETH per year", () => {
    for (const s of [2e6, 1e7, 3e7, 4.46e7, 1e8]) {
      expect(Math.abs(annualIssuance(s) / approxAnnualIssuance(s) - 1)).toBeLessThan(0.005);
    }
    expect(approxAnnualIssuance(1e6)).toBeCloseTo(166_323, -1);
  });
  it("at 44.6M ETH: ≈ 1.11M ETH/year, APR ≈ 2.49%", () => {
    expect(annualIssuance(44_600_000) / 1e6).toBeCloseTo(1.1106, 3);
    expect(apr(44_600_000) * 100).toBeCloseTo(2.49, 2);
  });
  it("4× the stake → issuance ×2, APR ÷2 (up to integer rounding)", () => {
    const a = 10_000_000, b = 40_000_000;
    expect(annualIssuance(b) / annualIssuance(a)).toBeCloseTo(2, 2);
    expect(apr(a) / apr(b)).toBeCloseTo(2, 2);
  });
  it("curve is monotone: issuance up, APR down", () => {
    const pts = curve(1e6, 1e8, 60);
    expect(pts.length).toBe(61);
    for (let i = 1; i < pts.length; i++) {
      expect(pts[i].issuance).toBeGreaterThan(pts[i - 1].issuance);
      expect(pts[i].apr).toBeLessThan(pts[i - 1].apr);
    }
  });
});

describe("parseNum", () => {
  it("accepts plain numbers in range", () => {
    expect(parseNum("44.6", { min: 1, max: 100, label: "总质押" })).toEqual({ ok: true, value: 44.6 });
    expect(parseNum(" 1 ", { min: 1, max: 100, label: "总质押" })).toEqual({ ok: true, value: 1 });
  });
  it("rejects empty, junk, negative and out-of-range with Chinese messages", () => {
    for (const t of ["", "abc", "-3", "1e400", "0", "1000", "NaN", "Infinity"]) {
      const r = parseNum(t, { min: 1, max: 100, label: "总质押" });
      expect(r.ok, t).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe("niceTicks", () => {
  it("covers the max with round steps", () => {
    const t = niceTicks(17.3);
    expect(t[0]).toBe(0);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(17.3);
    expect(t.length).toBeLessThanOrEqual(7);
  });
});
