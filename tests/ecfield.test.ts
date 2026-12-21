import { describe, it, expect } from "vitest";
import { TOY_CURVES, mod, modInv, onCurve, points, add, neg, addSteps, mul, mulTrace, linePoints, type Curve, type Pt } from "../src/widgets/ecfield/ecfield";

const isPrime = (n: bigint) => { if (n < 2n) return false; for (let d = 2n; d * d <= n; d++) if (n % d === 0n) return false; return true; };
const C97: Curve = { p: 97n, a: 0n, b: 7n };
const G: Pt = { x: 1n, y: 28n };

describe("modular helpers", () => {
  it("mod is always non-negative", () => {
    expect(mod(-216n, 97n)).toBe(75n);
    expect(mod(6082n, 97n)).toBe(68n);
  });
  it("modInv agrees with brute force for p = 97", () => {
    for (let a = 1n; a < 97n; a++) expect(mod(a * modInv(a, 97n), 97n)).toBe(1n);
    expect(modInv(56n, 97n)).toBe(26n);
    expect(modInv(67n, 97n)).toBe(42n);
  });
  it("modInv(0) throws", () => {
    expect(() => modInv(0n, 97n)).toThrow();
  });
});

describe("toy curves (all y² = x³ + 7, group size prime, h = 1)", () => {
  it("each listed curve: p prime, G on curve, n prime, n·G = O, and #points (incl. O) = n", () => {
    for (const t of TOY_CURVES) {
      expect(isPrime(t.c.p)).toBe(true);
      expect(onCurve(t.c, t.G)).toBe(true);
      expect(isPrime(t.n)).toBe(true);
      expect(mul(t.c, t.n, t.G)).toBeNull();
      expect(BigInt(points(t.c).length + 1)).toBe(t.n);
    }
  });
  it("F_97: 78 affine points + O = 79; every x with a point has two of them", () => {
    const ps = points(C97);
    expect(ps).toHaveLength(78);
    expect(new Set(ps.map((q) => q.x)).size).toBe(39);
    expect(ps).toContainEqual({ x: 1n, y: 28n });
  });
});

describe("point addition in F_97 (the worked examples in §4.3)", () => {
  it("(1, 28) + (5, 36) = (95, 75) with λ = 2", () => {
    const s = addSteps(C97, G, { x: 5n, y: 36n });
    expect(s.kind).toBe("chord");
    expect(s.lambda).toBe(2n);
    expect(s.sum).toEqual({ x: 95n, y: 75n });
  });
  it("2G = (68, 81): λ = 3·56⁻¹ = 3·26 = 78", () => {
    const s = addSteps(C97, G, G);
    expect(s.kind).toBe("tangent");
    expect(s.num).toBe(3n);
    expect(s.den).toBe(56n);
    expect(s.inv).toBe(26n);
    expect(s.lambda).toBe(78n);
    expect(s.sum).toEqual({ x: 68n, y: 81n });
  });
  it("G + 2G = 3G = (53, 38)", () => {
    expect(add(C97, G, { x: 68n, y: 81n })).toEqual({ x: 53n, y: 38n });
  });
  it("P + (−P) = O and −P = (x, p − y)", () => {
    expect(neg(C97, G)).toEqual({ x: 1n, y: 69n });
    expect(add(C97, G, neg(C97, G))).toBeNull();
    expect(addSteps(C97, G, { x: 1n, y: 69n }).kind).toBe("vertical");
  });
  it("O is the identity", () => {
    expect(add(C97, null, G)).toEqual(G);
    expect(add(C97, G, null)).toEqual(G);
    expect(addSteps(C97, G, null).kind).toBe("identity");
  });
  it("closure, commutativity and associativity hold on the whole F_97 curve", () => {
    const ps: Pt[] = [null, ...points(C97)];
    for (const P of ps) for (const Q of ps) {
      const s = add(C97, P, Q);
      expect(s === null || onCurve(C97, s)).toBe(true);
      expect(s).toEqual(add(C97, Q, P));
    }
    for (let i = 0; i < 300; i++) {
      const [P, Q, R] = [ps[(i * 7) % ps.length], ps[(i * 13 + 5) % ps.length], ps[(i * 29 + 11) % ps.length]];
      expect(add(C97, add(C97, P, Q), R)).toEqual(add(C97, P, add(C97, Q, R)));
    }
  });
  it("P, Q and −(P + Q) lie on one line y ≡ λx + c (mod p)", () => {
    const Q: Pt = { x: 5n, y: 36n };
    const s = addSteps(C97, G, Q);
    const line = linePoints(C97, s);
    const third = neg(C97, s.sum)!;
    for (const P of [G, Q, third]) expect(line).toContainEqual({ x: P!.x, y: P!.y });
    expect(line).toHaveLength(97);
  });
});

describe("scalar multiplication kG", () => {
  it("double-and-add agrees with repeated addition for every k on F_97", () => {
    let R: Pt = null;
    for (let k = 0n; k <= 80n; k++) {
      expect(mul(C97, k, G)).toEqual(R);
      R = add(C97, R, G);
    }
  });
  it("13G via 1101₂: 3 doublings + 2 additions, result (13, 19)", () => {
    const t = mulTrace(C97, 13n, G);
    expect(t.steps.map((s) => s.op)).toEqual(["start", "double", "add", "double", "double", "add"]);
    expect(t.steps.map((s) => s.k)).toEqual([1n, 2n, 3n, 6n, 12n, 13n]);
    expect(t.doublings).toBe(3);
    expect(t.additions).toBe(2);
    expect(t.result).toEqual({ x: 13n, y: 19n });
  });
  it("79G = O on F_97 (back to the start)", () => {
    expect(mulTrace(C97, 79n, G).result).toBeNull();
  });
  it("k = 1 needs no work; k = 0 gives O", () => {
    expect(mulTrace(C97, 1n, G)).toMatchObject({ doublings: 0, additions: 0, result: G });
    expect(mulTrace(C97, 0n, G).result).toBeNull();
  });
});
