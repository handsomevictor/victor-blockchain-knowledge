import { describe, it, expect } from "vitest";
import { premiumIndex, fundingRates, fundingPayment, average, impactPrices, HOURLY_CAP, INTEREST_8H } from "../src/widgets/funding/funding";

describe("premium index", () => {
  it("is zero when the oracle price sits between impact bid and ask", () => {
    expect(premiumIndex({ oracle: 100, impactBid: 99.9, impactAsk: 100.1 })).toBe(0);
  });
  it("is positive when even the impact bid is above the oracle (perp too expensive)", () => {
    expect(premiumIndex({ oracle: 100, impactBid: 100.3, impactAsk: 100.5 })).toBeCloseTo(0.003, 12);
  });
  it("is negative when even the impact ask is below the oracle", () => {
    expect(premiumIndex({ oracle: 100, impactBid: 99.5, impactAsk: 99.8 })).toBeCloseTo(-0.002, 12);
  });
});

describe("funding rate", () => {
  it("with zero premium the hourly rate is the interest part: 0.01% / 8 = 0.00125%", () => {
    const r = fundingRates(0);
    expect(r.rate8h).toBeCloseTo(INTEREST_8H, 15);
    expect(r.hourly).toBeCloseTo(0.0000125, 15);
    expect(r.annual).toBeCloseTo(0.0000125 * 24 * 365, 12);
  });
  it("small premiums are pulled to the interest rate by the ±0.05% clamp", () => {
    // P = 0.03%：interest − P = −0.02%，在 ±0.05% 以内 → F = P + (I − P) = I
    expect(fundingRates(0.0003).rate8h).toBeCloseTo(0.0001, 15);
    expect(fundingRates(-0.0004).rate8h).toBeCloseTo(0.0001, 15);
  });
  it("large premiums pass through minus/plus the clamp", () => {
    // P = 0.3%：I − P = −0.29% → 夹到 −0.05% → F = 0.25%；每小时 0.03125%
    const r = fundingRates(0.003);
    expect(r.rate8h).toBeCloseTo(0.0025, 15);
    expect(r.hourly).toBeCloseTo(0.0025 / 8, 15);
    // P = −0.2%：I − P = 0.21% → 夹到 +0.05% → F = −0.15%
    expect(fundingRates(-0.002).rate8h).toBeCloseTo(-0.0015, 15);
  });
  it("hourly rate is capped at ±0.5% (since the 2026 upgrade; was 4%)", () => {
    expect(HOURLY_CAP).toBe(0.005);
    const up = fundingRates(0.5);
    expect(up.hourly).toBe(HOURLY_CAP);
    // 8 小时费率 4.05% → 每小时 0.506%，刚好超过上限
    expect(fundingRates(0.041).capped).toBe(true);
    expect(fundingRates(0.039).capped).toBe(false);
    expect(up.capped).toBe(true);
    expect(fundingRates(-0.5).hourly).toBe(-HOURLY_CAP);
    expect(fundingRates(0.003).capped).toBe(false);
  });
});

describe("payments", () => {
  it("payment = size × oracle × rate; positive rate means longs pay shorts", () => {
    const longPay = fundingPayment({ side: 1, size: 10, oracle: 3000, hourly: 0.0000125 });
    expect(longPay).toBeCloseTo(-0.375, 12); // 多头付出 0.375 美元
    const shortGet = fundingPayment({ side: -1, size: 10, oracle: 3000, hourly: 0.0000125 });
    expect(shortGet).toBeCloseTo(0.375, 12);
  });
  it("negative rate: shorts pay longs", () => {
    expect(fundingPayment({ side: -1, size: 2, oracle: 100, hourly: -0.001 })).toBeCloseTo(-0.2, 12);
    expect(fundingPayment({ side: 1, size: 2, oracle: 100, hourly: -0.001 })).toBeCloseTo(0.2, 12);
  });
  it("longs and shorts of equal size net to zero (the protocol takes no cut)", () => {
    const a = fundingPayment({ side: 1, size: 7, oracle: 55, hourly: 0.0003 });
    const b = fundingPayment({ side: -1, size: 7, oracle: 55, hourly: 0.0003 });
    expect(a + b).toBeCloseTo(0, 12);
  });
});

describe("helpers", () => {
  it("average of 5-second samples over the hour", () => {
    const samples = Array.from({ length: 720 }, (_, i) => (i < 360 ? 0.001 : 0.003));
    expect(average(samples)).toBeCloseTo(0.002, 15);
    expect(average([])).toBe(0);
  });
  it("impactPrices reproduces the requested premium index exactly", () => {
    for (const prem of [0.003, 0.0001, -0.002, -0.00005]) {
      const p = impactPrices(1500, prem, 0.0001);
      expect(p.impactAsk).toBeGreaterThan(p.impactBid);
      expect(premiumIndex({ oracle: 1500, ...p })).toBeCloseTo(prem, 12);
    }
    const z = impactPrices(100, 0, 0.0002);
    expect(z.impactBid).toBeCloseTo(99.98, 10);
    expect(z.impactAsk).toBeCloseTo(100.02, 10);
    expect(premiumIndex({ oracle: 100, ...z })).toBe(0);
  });
});

import { parsePremium, premiumLabel, DEFAULT_PREMIUM_PCT } from "../src/widgets/funding/funding";

describe("premium input (widget)", () => {
  it("default premium matches the worked example in the text (0.3%)", () => {
    expect(DEFAULT_PREMIUM_PCT).toBe(0.3);
  });
  it("parses signed decimals, including the Unicode minus sign", () => {
    expect(parsePremium("0.3")).toEqual({ ok: true, value: 0.3 });
    expect(parsePremium("−0.05")).toEqual({ ok: true, value: -0.05 });
    expect(parsePremium(" -4 ")).toEqual({ ok: true, value: -4 });
  });
  it("rejects non-numbers and out-of-range values with Chinese messages", () => {
    for (const bad of ["", "abc", "1e2", "0.1.2", "-", "12", "-10.5"]) {
      const r = parsePremium(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
  it("slider label never shows a question mark", () => {
    expect(premiumLabel(0.3)).toBe("永续比现货贵 0.30%");
    expect(premiumLabel(-0.05)).toBe("永续比现货便宜 0.05%");
    expect(premiumLabel(0)).toBe("永续与现货持平 0.00%");
    expect(premiumLabel(Number.NaN)).toBe("（先在上面填一个有效的溢价）");
    expect(premiumLabel(Number.NaN)).not.toMatch(/\?/);
  });
});
