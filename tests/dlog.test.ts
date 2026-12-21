import { describe, it, expect } from "vitest";
import { PRIMES, modPow, bruteForceChunk, scatter, formatYears, formatCount, BRUTE_MAX_BITS } from "../src/widgets/dlog/dlog";

const isProbablePrime = (n: bigint) => {
  if (n < 2n) return false;
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n]) if (n % p === 0n) return n === p;
  let d = n - 1n, s = 0;
  while (d % 2n === 0n) { d /= 2n; s++; }
  for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    let x = modPow(a, d, n).value;
    if (x === 1n || x === n - 1n) continue;
    let ok = false;
    for (let i = 1; i < s; i++) { x = (x * x) % n; if (x === n - 1n) { ok = true; break; } }
    if (!ok) return false;
  }
  return true;
};

describe("modPow (square-and-multiply)", () => {
  it("computes 5^13 mod 23 = 21 with 3 squarings and 2 extra multiplications (the §2.3 table)", () => {
    expect(modPow(5n, 13n, 23n)).toEqual({ value: 21n, squarings: 3, multiplies: 2 });
  });
  it("agrees with naive repeated multiplication", () => {
    for (let m = 2n; m < 40n; m++) for (let b = 0n; b < m; b++) for (let e = 0n; e < 30n; e++) {
      let v = 1n % m;
      for (let i = 0n; i < e; i++) v = (v * b) % m;
      expect(modPow(b, e, m).value).toBe(v);
    }
  });
  it("needs at most 2·256 multiplications for a 256-bit exponent", () => {
    const p = PRIMES[PRIMES.length - 1].p;
    const r = modPow(5n, p - 2n, p);
    expect(r.squarings + r.multiplies).toBeLessThanOrEqual(512);
    expect(r.squarings).toBe(255);
  });
  it("Fermat: a^(p−1) ≡ 1 for the 256-bit prime", () => {
    const p = PRIMES[PRIMES.length - 1].p;
    expect(modPow(123456789n, p - 1n, p).value).toBe(1n);
  });
});

describe("PRIMES table", () => {
  it("each p has exactly the stated bit length, is a safe prime, and g generates the whole group", () => {
    for (const { bits, p, g } of PRIMES) {
      expect(p.toString(2).length).toBe(bits);
      const q = (p - 1n) / 2n;
      expect(isProbablePrime(p)).toBe(true);
      expect(isProbablePrime(q)).toBe(true);
      // order of g divides 2q; it is 2q iff g² ≠ 1 and g^q ≠ 1
      expect(modPow(g, 2n, p).value).not.toBe(1n);
      expect(modPow(g, q, p).value).not.toBe(1n);
    }
  });
  it("small entries fit the in-browser brute force limit", () => {
    expect(PRIMES.some((e) => e.bits === BRUTE_MAX_BITS)).toBe(true);
    for (const e of PRIMES) if (e.bits <= BRUTE_MAX_BITS) expect(Number(e.p) ** 2).toBeLessThan(2 ** 53);
  });
});

describe("bruteForceChunk", () => {
  it("finds x for 5^x ≡ 21 (mod 23) after trying x = 13", () => {
    expect(bruteForceChunk(5, 21, 23, 1, 100)).toEqual({ found: 13, next: 14 });
  });
  it("resumes across chunks and recovers a random exponent on the 20-bit prime", () => {
    const { p, g } = PRIMES.find((e) => e.bits === 20)!;
    const x = 777777;
    const y = Number(modPow(g, BigInt(x), p).value);
    let from = 1, found: number | null = null, rounds = 0;
    while (found === null) {
      const r = bruteForceChunk(Number(g), y, Number(p), from, 100000);
      found = r.found; from = r.next; rounds++;
    }
    expect(found).toBe(x);
    expect(rounds).toBe(8);
  });
  it("returns found = null when the chunk does not contain the answer", () => {
    expect(bruteForceChunk(5, 21, 23, 1, 5)).toEqual({ found: null, next: 6 });
  });
});

describe("scatter", () => {
  it("for p = 23, g = 5 gives all x = 1..22 with heights in [0,1)", () => {
    const pts = scatter(5n, 23n, 200);
    expect(pts.length).toBe(22);
    expect(pts[0]).toEqual({ x: 1 / 22, y: 5 / 23 });
    for (const q of pts) expect(q.y >= 0 && q.y < 1).toBe(true);
  });
  it("samples at most n points for a big p", () => {
    const { p, g } = PRIMES[PRIMES.length - 1];
    expect(scatter(g, p, 120).length).toBe(120);
  });
});

describe("formatting", () => {
  it("formats durations in Chinese, switching to powers of ten", () => {
    expect(formatYears(0.5 / 31557600)).toBe("0.5 秒");
    expect(formatYears(90 / 31557600)).toBe("1.5 分钟");
    expect(formatYears(3 / 365.25)).toBe("3 天");
    expect(formatYears(12)).toBe("12 年");
    expect(formatYears(1.8e48)).toBe("1.8 × 10^48 年");
  });
  it("formats counts", () => {
    expect(formatCount(510)).toBe("510");
    expect(formatCount(113)).toBe("113");
    expect(formatCount(2 ** 255)).toBe("5.8 × 10^76");
    expect(formatCount(1234567)).toBe("1 234 567");
  });
});
