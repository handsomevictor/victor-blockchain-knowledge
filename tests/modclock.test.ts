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
