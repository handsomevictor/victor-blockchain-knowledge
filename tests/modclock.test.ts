import { describe, it, expect } from "vitest";
import { mod, validateModulus, validateOperand } from "../src/widgets/modclock/mod";

describe("mod", () => {
  it("wraps numbers larger than n", () => expect(mod(27n, 12n)).toBe(3n));
  it("maps negatives into [0, n)", () => expect(mod(-3n, 12n)).toBe(9n));
  it("returns 0 for exact multiples", () => expect(mod(-24n, 12n)).toBe(0n));
});

describe("validateModulus", () => {
  it("accepts a normal modulus", () => expect(validateModulus("12")).toEqual({ ok: true, n: 12n }));
  it("rejects 1 with a reason mentioning the minimum", () => {
    const r = validateModulus("1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("至少为 2");
  });
  it.each(["", "abc", "2.5", "100001", "-5"])("rejects %j", (s) => expect(validateModulus(s).ok).toBe(false));
});

describe("validateOperand", () => {
  it("accepts negative integers", () => expect(validateOperand("-7")).toEqual({ ok: true, v: -7n }));
  it.each(["", "1e3", "3.0x"])("rejects %j", (s) => expect(validateOperand(s).ok).toBe(false));
  it("rejects absurdly long input", () => expect(validateOperand("9".repeat(40)).ok).toBe(false));
});

import { walkPositions, texOperand, clockMarks } from "../src/widgets/modclock/mod";

describe("walkPositions (hand walking b steps from a)", () => {
  it("walks forward and wraps past n-1 back to 0", () => {
    expect(walkPositions(10n, 5n, 12n)).toEqual([10, 11, 0, 1, 2, 3]);
  });
  it("walks backwards for negative b", () => {
    expect(walkPositions(1n, -3n, 12n)).toEqual([1, 0, 11, 10]);
  });
  it("starts from a reduced into [0, n)", () => {
    expect(walkPositions(-3n, 1n, 12n)).toEqual([9, 10]);
  });
  it("refuses walks longer than the limit (too many steps to animate)", () => {
    expect(walkPositions(0n, 61n, 12n, 60)).toBeNull();
  });
});

describe("texOperand", () => {
  it("wraps negative numbers in parentheses", () => expect(texOperand(-3n)).toBe("(-3)"));
  it("leaves non-negative numbers bare", () => expect(texOperand(5n)).toBe("5"));
});

describe("clockMarks（钟面刻度）", () => {
  it("small moduli: every point is drawn", () => {
    expect(clockMarks(12)).toEqual({ dots: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], labels: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] });
    expect(clockMarks(120).dots).toHaveLength(120);
    expect(clockMarks(60).labels).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
  });
  it("large moduli: a few round-number marks instead of an empty clock", () => {
    expect(clockMarks(121)).toEqual({ dots: [0, 20, 40, 60, 80, 100], labels: [0, 20, 40, 60, 80, 100] });
    expect(clockMarks(1000).labels).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
    expect(clockMarks(10000).labels).toHaveLength(10);
  });
  it("the last mark never sits on top of 0", () => {
    expect(clockMarks(1010).labels).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
    for (let n = 2; n <= 10000; n++) {
      const { labels } = clockMarks(n);
      expect(labels[0]).toBe(0);
      expect(labels.length).toBeGreaterThanOrEqual(2);
      expect(labels.length).toBeLessThanOrEqual(24);
      if (n > 24) expect((n - labels.at(-1)!) / n, String(n)).toBeGreaterThan(0.03);
    }
  });
});
