import { describe, it, expect } from "vitest";
import { nextBaseFee, simulate, walletFee, parseGwei, formatGwei, GWEI } from "../src/widgets/basefee/basefee";

// EIP-1559 规范中的整数运算：
//   target = limit / 2
//   used > target: base + max(base * (used − target) / target / 8, 1)
//   used < target: base − base * (target − used) / target / 8
const LIMIT = 60_000_000n;

describe("nextBaseFee", () => {
  it("full block: +12.5%", () => {
    expect(nextBaseFee(GWEI, LIMIT, LIMIT)).toBe(1_125_000_000n);
  });
  it("empty block: −12.5%", () => {
    expect(nextBaseFee(GWEI, 0n, LIMIT)).toBe(875_000_000n);
  });
  it("exactly half full: unchanged", () => {
    expect(nextBaseFee(GWEI, LIMIT / 2n, LIMIT)).toBe(GWEI);
  });
  it("75% full: +6.25%", () => {
    expect(nextBaseFee(GWEI, 45_000_000n, LIMIT)).toBe(1_062_500_000n);
  });
  it("25% full: −6.25%", () => {
    expect(nextBaseFee(GWEI, 15_000_000n, LIMIT)).toBe(937_500_000n);
  });
  it("rising always moves by at least 1 wei; at 7 wei an empty block can no longer lower it", () => {
    expect(nextBaseFee(7n, LIMIT, LIMIT)).toBe(8n);
    expect(nextBaseFee(7n, 0n, LIMIT)).toBe(7n);
    expect(nextBaseFee(8n, 0n, LIMIT)).toBe(7n);
  });
  it("uses integer division (truncation)", () => {
    // 1001 wei, full block: 1001 * 30e6 / 30e6 / 8 = 125.125 → 125
    expect(nextBaseFee(1001n, LIMIT, LIMIT)).toBe(1126n);
  });
});

describe("simulate", () => {
  it("20 full blocks in a row multiply the base fee by about 1.125^20 ≈ 10.55", () => {
    const r = simulate(GWEI, Array(20).fill(100), LIMIT, 0n);
    const ratio = Number(r[r.length - 1].nextBaseFee) / 1e9;
    expect(ratio).toBeCloseTo(1.125 ** 20, 6);
    expect(ratio).toBeGreaterThan(10.5);
    expect(ratio).toBeLessThan(10.6);
  });
  it("records burn = baseFee × gasUsed and tips = tip × gasUsed for each block", () => {
    const r = simulate(GWEI, [100, 50, 0], LIMIT, 100_000_000n);
    expect(r[0].baseFee).toBe(GWEI);
    expect(r[0].gasUsed).toBe(LIMIT);
    expect(r[0].burned).toBe(GWEI * LIMIT); // 0.06 ETH
    expect(r[0].tips).toBe(100_000_000n * LIMIT);
    expect(r[1].baseFee).toBe(1_125_000_000n);
    expect(r[2].baseFee).toBe(1_125_000_000n);
    expect(r[2].burned).toBe(0n);
    expect(r[2].nextBaseFee).toBe(984_375_000n);
  });
  it("rounds gas used down to a whole number", () => {
    const r = simulate(GWEI, [33], 1_000_001n, 0n);
    expect(r[0].gasUsed).toBe(330_000n);
  });
});

describe("walletFee (Max fee / Priority fee)", () => {
  it("pays base fee + priority fee and refunds the rest", () => {
    const r = walletFee(GWEI, 3n * GWEI, 100_000_000n);
    expect(r).toEqual({ ok: true, priority: 100_000_000n, price: 1_100_000_000n, refund: 1_900_000_000n });
  });
  it("caps the tip when max fee is only a little above the base fee", () => {
    const r = walletFee(GWEI, 1_050_000_000n, 100_000_000n);
    expect(r).toEqual({ ok: true, priority: 50_000_000n, price: 1_050_000_000n, refund: 0n });
  });
  it("cannot be included while max fee < base fee", () => {
    const r = walletFee(2n * GWEI, GWEI, 0n);
    expect(r.ok).toBe(false);
  });
  it("rejects priority fee larger than max fee", () => {
    const r = walletFee(GWEI, GWEI, 2n * GWEI);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
  });
});

describe("parseGwei / formatGwei", () => {
  it("parses decimals up to 9 places into wei", () => {
    expect(parseGwei("1")).toEqual({ ok: true, wei: GWEI });
    expect(parseGwei("0.5")).toEqual({ ok: true, wei: 500_000_000n });
    expect(parseGwei(" 12.345678901 ")).toEqual({ ok: true, wei: 12_345_678_901n });
    expect(parseGwei("0")).toEqual({ ok: true, wei: 0n });
  });
  it("rejects bad input with Chinese messages", () => {
    for (const bad of ["", "abc", "-1", "1.0000000001", "1e3", "100001"]) {
      const r = parseGwei(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
  it("formats wei as gwei with trimmed decimals", () => {
    expect(formatGwei(1_125_000_000n)).toBe("1.125");
    expect(formatGwei(GWEI)).toBe("1");
    expect(formatGwei(7n)).toBe("0.000000007");
  });
});

import { chartAxis, MAX_SIM_BLOCKS } from "../src/widgets/basefee/basefee";

describe("long runs keep the real starting point", () => {
  it("block 121 continues from block 120 instead of restarting at the start value", () => {
    const pcts = Array(130).fill(100);
    const r = simulate(GWEI, pcts, LIMIT, 0n);
    expect(r).toHaveLength(130);
    expect(r[0].baseFee).toBe(GWEI);
    for (let i = 1; i < r.length; i++) expect(r[i].baseFee).toBe(r[i - 1].nextBaseFee);
    expect(MAX_SIM_BLOCKS).toBeGreaterThanOrEqual(500);
  });
});

describe("chartAxis", () => {
  it("uses gwei with plain decimal labels for normal values", () => {
    const a = chartAxis(10.55);
    expect(a.unit).toBe("gwei");
    expect(a.ticks[0]).toBe(0);
    expect(a.top).toBeGreaterThanOrEqual(10.55);
    expect(a.labels.every((l) => !/e/i.test(l))).toBe(true);
  });
  it("switches to wei for tiny base fees so the axis is not squashed", () => {
    const a = chartAxis(8e-9); // 8 wei
    expect(a.unit).toBe("wei");
    expect(a.scale).toBe(1e9);
    expect(a.top).toBeGreaterThanOrEqual(8);
    expect(a.top).toBeLessThanOrEqual(20);
    expect(a.labels.every((l) => !/e/i.test(l))).toBe(true);
  });
  it("labels small gwei values without exponent notation", () => {
    const a = chartAxis(0.0007);
    expect(a.labels.every((l) => !/e/i.test(l))).toBe(true);
    expect(a.top).toBeGreaterThanOrEqual(0.0007 * (a.unit === "wei" ? 1e9 : 1));
  });
});

describe("chartAxis labels stay short", () => {
  it("uses 万 / 亿 for big numbers so labels fit the left margin", () => {
    const a = chartAxis(14_499_503.86);
    expect(a.labels).toContain("2000万");
    expect(a.labels.every((l) => l.length <= 6)).toBe(true);
    expect(chartAxis(3e9).labels.some((l) => l.endsWith("亿"))).toBe(true);
  });
});

import { fmtRatio, MAX_BASE_FEE_WEI } from "../src/widgets/basefee/basefee";
describe("display guards", () => {
  it("formats tiny and huge ratios without 0.000 or e+ notation", () => {
    expect(fmtRatio(1.125)).toBe("1.125");
    expect(fmtRatio(14499504)).toBe("1.45×10⁷");
    expect(fmtRatio(7e-9)).toBe("7×10⁻⁹");
    expect(fmtRatio(0.5)).toBe("0.500");
  });
  it("caps base fee at one million gwei", () => {
    expect(MAX_BASE_FEE_WEI).toBe(1_000_000n * 1_000_000_000n);
  });
});
