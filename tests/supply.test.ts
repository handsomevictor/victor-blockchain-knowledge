import { describe, it, expect } from "vitest";
import {
  HALVING_INTERVAL, subsidyAt, supplyAfter, TOTAL_SUPPLY_SATS, LAST_SUBSIDY_HEIGHT, eraOf,
  estimateDate, NOW, validateHeight, formatBtc,
} from "../src/widgets/supply/supply";

describe("subsidyAt（区块补贴，单位：聪）", () => {
  it("starts at 50 BTC and halves every 210,000 blocks", () => {
    expect(HALVING_INTERVAL).toBe(210000);
    expect(subsidyAt(0)).toBe(5_000_000_000n);
    expect(subsidyAt(209_999)).toBe(5_000_000_000n);
    expect(subsidyAt(210_000)).toBe(2_500_000_000n);
    expect(subsidyAt(839_999)).toBe(625_000_000n);
    expect(subsidyAt(840_000)).toBe(312_500_000n); // 2024-04 第四次减半：3.125 BTC
    expect(subsidyAt(1_050_000)).toBe(156_250_000n); // 第五次：1.5625 BTC
  });
  it("rounds down to whole satoshis: era 32 pays 1 sat, then zero", () => {
    expect(subsidyAt(32 * 210_000)).toBe(1n);
    expect(LAST_SUBSIDY_HEIGHT).toBe(6_929_999);
    expect(subsidyAt(LAST_SUBSIDY_HEIGHT)).toBe(1n);
    expect(subsidyAt(LAST_SUBSIDY_HEIGHT + 1)).toBe(0n);
    expect(subsidyAt(64 * 210_000)).toBe(0n);
  });
  it("eraOf counts halvings so far", () => {
    expect(eraOf(0)).toBe(0);
    expect(eraOf(981_050)).toBe(4);
  });
});

describe("supply", () => {
  it("total is 2,099,999,997,690,000 sat, not exactly 21 million BTC", () => {
    expect(TOTAL_SUPPLY_SATS).toBe(2_099_999_997_690_000n);
    expect(supplyAfter(10_000_000)).toBe(TOTAL_SUPPLY_SATS);
    expect(21_000_000n * 100_000_000n - TOTAL_SUPPLY_SATS).toBe(2_310_000n); // 差 0.0231 BTC
  });
  it("supply after a height counts blocks 0..h inclusive", () => {
    expect(supplyAfter(0)).toBe(5_000_000_000n);
    expect(supplyAfter(209_999)).toBe(210_000n * 5_000_000_000n); // 1050 万 BTC
    expect(supplyAfter(839_999)).toBe(1_968_750_000_000_000n); // 1968.75 万 BTC
  });
  it("as of 2026-12, block 981,050: about 20.13 million BTC (≈ 95.85%)", () => {
    expect(NOW.height).toBe(981_050);
    const s = supplyAfter(NOW.height);
    expect(s).toBe(2_012_828_437_500_000n);
    expect(Number(s) / Number(TOTAL_SUPPLY_SATS)).toBeCloseTo(0.95849, 4);
  });
});

describe("estimateDate", () => {
  it("returns the real dates of the halvings", () => {
    expect(estimateDate(0)).toBe("2009-01-03");
    expect(estimateDate(210_000)).toBe("2012-11-28");
    expect(estimateDate(420_000)).toBe("2016-07-09");
    expect(estimateDate(630_000)).toBe("2020-05-11");
    expect(estimateDate(840_000)).toBe("2024-04-20");
    expect(estimateDate(NOW.height)).toBe(NOW.date);
  });
  it("extrapolates at 10 minutes per block after today: next halving ≈ 2028-04", () => {
    expect(estimateDate(1_050_000).startsWith("2028-04")).toBe(true);
    expect(estimateDate(LAST_SUBSIDY_HEIGHT).startsWith("214")).toBe(true);
  });
});

describe("helpers", () => {
  it("formatBtc prints satoshis as BTC without float error", () => {
    expect(formatBtc(312_500_000n)).toBe("3.125");
    expect(formatBtc(1n)).toBe("0.00000001");
    expect(formatBtc(TOTAL_SUPPLY_SATS)).toBe("20,999,999.9769");
  });
  it("validateHeight rejects negatives, non-integers, NaN", () => {
    expect(validateHeight(100)).toBeNull();
    for (const h of [-1, 1.5, NaN, 1e9]) expect(validateHeight(h)).toMatch(/[\u4e00-\u9fa5]/);
  });
});
