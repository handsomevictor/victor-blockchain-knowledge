import { describe, it, expect } from "vitest";
import { annualBurn, netIssuance, breakEvenBaseFee, PRESETS, validateInputs, formatRate, trend, FLAT_RATE } from "../src/widgets/netissuance/netissuance";
import { annualIssuance, SLOTS_PER_YEAR } from "../src/widgets/issuance/issuance";

describe("annual burn = blocks per year × gas per block × base fee", () => {
  it("30M gas at 1 gwei, one block every 12 s → ≈ 78,894 ETH/year", () => {
    expect(SLOTS_PER_YEAR).toBe(2_629_800);
    expect(annualBurn(30, 1)).toBeCloseTo((2_629_800 * 30e6 * 1e-9), 6);
    expect(annualBurn(30, 1)).toBeCloseTo(78_894, 0);
  });
  it("is linear in both gas and base fee", () => {
    expect(annualBurn(60, 2) / annualBurn(30, 1)).toBeCloseTo(4, 10);
    expect(annualBurn(30, 0)).toBe(0);
  });
});

describe("net issuance", () => {
  it("issuance comes from the √ formula; net = issuance − burn; rate = net ÷ supply", () => {
    const r = netIssuance({ stakedM: 44.6, gasUsedM: 30, baseFeeGwei: 0.12, supplyM: 122 });
    expect(r.issuance).toBeCloseTo(annualIssuance(44_600_000), 6);
    expect(r.burn).toBeCloseTo(annualBurn(30, 0.12), 6);
    expect(r.net).toBeCloseTo(r.issuance - r.burn, 6);
    expect(r.rate).toBeCloseTo(r.net / 122e6, 12);
    expect(r.rate).toBeGreaterThan(0.008);
  });
  it("high fees make the supply shrink", () => {
    const r = netIssuance({ stakedM: 44.6, gasUsedM: 15, baseFeeGwei: 100, supplyM: 122 });
    expect(r.net).toBeLessThan(0);
    expect(r.rate).toBeLessThan(0);
  });
});

describe("break-even base fee", () => {
  it("≈ 14.1 gwei at 44.6M staked and 30M gas per block", () => {
    expect(breakEvenBaseFee(44.6, 30)).toBeCloseTo(annualIssuance(44_600_000) / (SLOTS_PER_YEAR * 30e6) * 1e9, 9);
    expect(breakEvenBaseFee(44.6, 30)).toBeCloseTo(14.08, 1);
  });
  it("at break-even the net is zero", () => {
    const fee = breakEvenBaseFee(30, 20);
    const r = netIssuance({ stakedM: 30, gasUsedM: 20, baseFeeGwei: fee, supplyM: 120 });
    expect(Math.abs(r.net)).toBeLessThan(1e-6);
  });
});

describe("presets and validation", () => {
  it("every preset is valid", () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const p of PRESETS) {
      const v = validateInputs(String(p.stakedM), String(p.gasUsedM), String(p.baseFeeGwei));
      expect(v.ok, p.id).toBe(true);
    }
  });
  it("rejects bad input with Chinese messages", () => {
    for (const bad of [["", "30", "1"], ["44.6", "abc", "1"], ["44.6", "30", "-1"], ["0", "30", "1"], ["44.6", "500", "1"], ["44.6", "30", "1e9"]]) {
      const v = validateInputs(bad[0], bad[1], bad[2]);
      expect(v.ok, bad.join(",")).toBe(false);
      if (!v.ok) expect(v.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe("formatRate and trend（打平附近的显示）", () => {
  it("formats signed percentages with two decimals", () => {
    expect(formatRate(0.0085)).toBe("+0.85%");
    expect(formatRate(-0.0232)).toBe("−2.32%");
  });
  it("|rate| < 0.005% shows 0.00% without a sign (no “−0.00%”)", () => {
    expect(FLAT_RATE).toBe(0.00005);
    expect(formatRate(0)).toBe("0.00%");
    expect(formatRate(0.00004)).toBe("0.00%");
    expect(formatRate(-0.00004)).toBe("0.00%");
    expect(formatRate(-0.00005)).toBe("−0.01%");
  });
  it("trend is flat near break-even, otherwise up/down", () => {
    expect(trend(0.00004)).toBe("flat");
    expect(trend(-0.00004)).toBe("flat");
    expect(trend(0.001)).toBe("up");
    expect(trend(-0.001)).toBe("down");
    const fee = breakEvenBaseFee(44.6, 30);
    const r = netIssuance({ stakedM: 44.6, gasUsedM: 30, baseFeeGwei: Math.round(fee * 10) / 10, supplyM: 122.32 });
    expect(trend(r.rate)).toBe("flat");
    expect(formatRate(r.rate)).toBe("0.00%");
  });
});
