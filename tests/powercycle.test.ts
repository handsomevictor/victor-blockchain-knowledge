import { describe, it, expect } from "vitest";
import { isPrime, powerCycle, generators, parseCycleInput } from "../src/widgets/powercycle/cycle";

describe("isPrime", () => {
  it("knows the small primes", () => {
    const ps = Array.from({ length: 100 }, (_, i) => i).filter(isPrime);
    expect(ps).toEqual([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97]);
  });
});

describe("powerCycle (g¹, g², … until it returns to 1)", () => {
  it("3 generates everything mod 7: 3, 2, 6, 4, 5, 1", () => expect(powerCycle(3, 7)).toEqual([3, 2, 6, 4, 5, 1]));
  it("2 mod 7 only reaches 2, 4, 1 (order 3)", () => expect(powerCycle(2, 7)).toEqual([2, 4, 1]));
  it("the order always divides p − 1 and the last element is 1", () => {
    for (let p = 3; p < 200; p++) {
      if (!isPrime(p)) continue;
      for (let g = 1; g < p; g++) {
        const c = powerCycle(g, p);
        expect(c[c.length - 1]).toBe(1);
        expect((p - 1) % c.length).toBe(0);
        expect(new Set(c).size).toBe(c.length);
      }
    }
  });
});

describe("generators", () => {
  it("mod 7 the generators are 3 and 5", () => expect(generators(7)).toEqual([3, 5]));
  it("mod 23 there are φ(22) = 10 generators, and 5 is one", () => {
    const gs = generators(23);
    expect(gs.length).toBe(10);
    expect(gs).toContain(5);
  });
});

describe("parseCycleInput", () => {
  it("accepts a prime and a g in range", () => expect(parseCycleInput("23", "5")).toEqual({ ok: true, p: 23, g: 5 }));
  it.each([
    ["24", "5", "质数"],
    ["2", "1", "至少"],
    ["101", "5", "最大"],
    ["23", "0", "1 到 22"],
    ["23", "23", "1 到 22"],
    ["23", "-1", "1 到 22"],
    ["x", "5", "整数"],
    ["23", "", "整数"],
  ])("rejects p=%j g=%j mentioning %j", (p, g, word) => {
    const r = parseCycleInput(p, g);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(word);
  });
});
