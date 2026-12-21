import { describe, it, expect } from "vitest";
import { minBalance, parseBytes, ACCOUNT_OVERHEAD, MAX_ACCOUNT_BYTES, PRESETS, RATES, CURRENT_RATE, LEGACY_RATE } from "../src/widgets/rent/rent";

// 免租最低余额 = (128 + 数据字节数) × 每字节价格（lamports）
// 2026-03 之前写成“每字节每年 3480 × 2 年”= 6960；SIMD-0437 分步下调，截至 2026-12 为 2575。
describe("minBalance at the current rate (2575 lamports/byte)", () => {
  it("current rate is 2575, legacy 6960 = 3480 × 2", () => {
    expect(CURRENT_RATE).toBe(2575);
    expect(LEGACY_RATE).toBe(3480 * 2);
  });
  it("empty account", () => {
    expect(minBalance(0)).toBe(329_600n);
  });
  it("SPL token account: 165 bytes", () => {
    expect(minBalance(165)).toBe(754_475n);
  });
  it("SPL mint: 82 bytes", () => {
    expect(minBalance(82)).toBe(540_750n);
  });
  it("Token-2022 associated token account: 170 bytes", () => {
    expect(minBalance(170)).toBe(767_350n);
  });
  it("is linear in size: every extra byte costs the same", () => {
    const perByte = minBalance(1) - minBalance(0);
    expect(perByte).toBe(2575n);
    expect(minBalance(1000) - minBalance(0)).toBe(perByte * 1000n);
    expect(minBalance(0)).toBe(perByte * BigInt(ACCOUNT_OVERHEAD));
  });
  it("largest account (10 MiB) needs about 27 SOL", () => {
    const sol = Number(minBalance(MAX_ACCOUNT_BYTES)) / 1e9;
    expect(sol).toBeGreaterThan(26.9);
    expect(sol).toBeLessThan(27.1);
  });
});

describe("other rates", () => {
  it("legacy rate gives the familiar 0.00203928 SOL token account", () => {
    expect(minBalance(165, LEGACY_RATE)).toBe(2_039_280n);
    expect(minBalance(0, LEGACY_RATE)).toBe(890_880n);
    expect(minBalance(82, LEGACY_RATE)).toBe(1_461_600n);
  });
  it("SIMD-0437 steps 6333 → 5080 → 2575 → 1322 → 696", () => {
    expect(RATES.map((r) => r.value)).toEqual([6960, 6333, 5080, 2575, 1322, 696]);
    expect(RATES.filter((r) => r.live).map((r) => r.value)).toEqual([6960, 6333, 5080, 2575]);
    expect(RATES.find((r) => r.current)?.value).toBe(CURRENT_RATE);
    expect(minBalance(165, 696)).toBe(203_928n);
  });
});

describe("presets", () => {
  it("carry their byte sizes", () => {
    for (const b of [0, 82, 165, 170]) expect(PRESETS.find((p) => p.bytes === b), String(b)).toBeTruthy();
  });
});

describe("parseBytes", () => {
  it("accepts 0 … 10 MiB, commas allowed", () => {
    expect(parseBytes("165")).toEqual({ ok: true, value: 165 });
    expect(parseBytes("0")).toEqual({ ok: true, value: 0 });
    expect(parseBytes("10,485,760")).toEqual({ ok: true, value: 10_485_760 });
  });
  it("rejects bad input in Chinese", () => {
    for (const bad of ["", "-5", "1.5", "abc", "10485761", "1e3"]) {
      const r = parseBytes(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
