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

import { walkPositions, texOperand } from "../src/widgets/modclock/mod";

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
