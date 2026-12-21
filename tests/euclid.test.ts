import { describe, it, expect } from "vitest";
import { parseEuclidInput, extendedEuclid } from "../src/widgets/euclid/euclid";

const mod = (a: bigint, n: bigint) => ((a % n) + n) % n;

describe("extendedEuclid: division steps", () => {
  it("runs the textbook example 7 mod 40 (the one used in §2.2)", () => {
    const r = extendedEuclid(7n, 40n);
    expect(r.steps.map((s) => [s.a, s.q, s.b, s.r])).toEqual([
      [40n, 5n, 7n, 5n],
      [7n, 1n, 5n, 2n],
      [5n, 2n, 2n, 1n],
      [2n, 2n, 1n, 0n],
    ]);
    expect(r.gcd).toBe(1n);
  });
  it("every step satisfies a = q·b + r with 0 ≤ r < b", () => {
    for (const [a, n] of [[17n, 3120n], [240n, 46n], [12345678901234567890n, 98765432109876543211n]] as const) {
      for (const s of extendedEuclid(a, n).steps) {
        expect(s.a).toBe(s.q * s.b + s.r);
        expect(s.r >= 0n && s.r < s.b).toBe(true);
      }
    }
  });
});

describe("extendedEuclid: back-substitution and inverse", () => {
  it("finds 7⁻¹ ≡ 23 (mod 40) via 1 = 3·40 − 17·7", () => {
    const r = extendedEuclid(7n, 40n);
    expect(r.inverse).toBe(23n);
    const last = r.back[r.back.length - 1];
    expect([last.x, last.lo, last.y, last.hi]).toEqual([3n, 40n, -17n, 7n]);
  });
  it("every back-substitution line is a true equation gcd = x·lo + y·hi", () => {
    for (const [a, n] of [[7n, 40n], [17n, 3120n], [3n, 7n], [1234567n, 1000000007n]] as const) {
      const r = extendedEuclid(a, n);
      for (const b of r.back) expect(b.x * b.lo + b.y * b.hi).toBe(r.gcd);
    }
  });
  it("matches brute force for every a in 1..n-1, n up to 60", () => {
    for (let n = 2n; n <= 60n; n++) {
      for (let a = 1n; a < n; a++) {
        const r = extendedEuclid(a, n);
        let brute: bigint | null = null;
        for (let x = 1n; x < n; x++) if ((a * x) % n === 1n) { brute = x; break; }
        expect(r.inverse).toBe(brute);
        if (r.inverse !== null) expect(mod(a * r.inverse, n)).toBe(1n);
      }
    }
  });
  it("reports no inverse when gcd ≠ 1 (6 mod 9 → gcd 3)", () => {
    const r = extendedEuclid(6n, 9n);
    expect(r.gcd).toBe(3n);
    expect(r.inverse).toBeNull();
  });
  it("handles a ≡ 1 (one division step, inverse 1)", () => {
    const r = extendedEuclid(1n, 10n);
    expect(r.steps.length).toBe(1);
    expect(r.inverse).toBe(1n);
  });
  it("handles a ≡ 0 (gcd = n, no inverse, no steps)", () => {
    const r = extendedEuclid(0n, 10n);
    expect(r.gcd).toBe(10n);
    expect(r.inverse).toBeNull();
    expect(r.steps).toEqual([]);
  });
  it("works for a 256-bit prime modulus", () => {
    const p = 2n ** 256n - 2n ** 32n - 977n;
    const a = 123456789123456789123456789n;
    const r = extendedEuclid(a, p);
    expect(mod(a * r.inverse!, p)).toBe(1n);
  });
});

describe("parseEuclidInput", () => {
  it("accepts normal input and reduces a mod n", () => {
    expect(parseEuclidInput("47", "40")).toEqual({ ok: true, a: 47n, n: 40n, aRed: 7n });
    expect(parseEuclidInput("-3", "40")).toEqual({ ok: true, a: -3n, n: 40n, aRed: 37n });
  });
  it.each([
    ["", "40", "a"],
    ["7", "", "n"],
    ["7", "1", "至少"],
    ["7", "-5", "至少"],
    ["2.5", "40", "整数"],
    ["7", "1e3", "整数"],
    ["9".repeat(90), "40", "位"],
  ])("rejects a=%j n=%j with a Chinese reason mentioning %j", (a, n, word) => {
    const r = parseEuclidInput(a, n);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(word);
  });
});
