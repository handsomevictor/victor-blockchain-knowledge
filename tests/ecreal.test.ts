import { describe, it, expect } from "vitest";
import { f, isSingular, realRoots, components, addReal, curvePaths, pointAt, nearestPoint } from "../src/widgets/ecreal/ecreal";

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);
const onCurve = (P: { x: number; y: number }, a: number, b: number, eps = 1e-6) => close(P.y * P.y, f(P.x, a, b), eps * Math.max(1, Math.abs(P.y * P.y)));

describe("curve shape", () => {
  it("detects singular curves (4a³ + 27b² = 0)", () => {
    expect(isSingular(-3, 2)).toBe(true);
    expect(isSingular(0, 0)).toBe(true);
    expect(isSingular(0, 7)).toBe(false);
    expect(isSingular(-3, 1)).toBe(false);
  });
  it("finds the real roots of x³ + ax + b", () => {
    const r = realRoots(0, 7);
    expect(r).toHaveLength(1);
    close(r[0], -Math.cbrt(7));
    const r3 = realRoots(-3, 1);
    expect(r3).toHaveLength(3);
    for (const x of r3) close(f(x, -3, 1), 0, 1e-9);
  });
  it("counts the pieces: one for y² = x³ + 7, two for y² = x³ − 3x + 1", () => {
    expect(components(0, 7)).toBe(1);
    expect(components(0, 17)).toBe(1);
    expect(components(-3, 1)).toBe(2);
  });
  it("draws polylines that lie on the curve", () => {
    for (const [a, b, pieces] of [[0, 7, 1], [-3, 1, 2], [0, 17, 1]] as const) {
      const paths = curvePaths(a, b, -5, 7);
      expect(paths).toHaveLength(pieces);
      for (const path of paths) for (const P of path) if (Math.abs(P.y) < 12) onCurve(P, a, b, 1e-6);
    }
  });
  it("pointAt returns null where x³ + ax + b < 0", () => {
    expect(pointAt(-3, 1, 0, 7)).toBeNull();
    expect(pointAt(4, -1, 0, 17)).toEqual({ x: 4, y: -9 });
  });
  it("nearestPoint snaps a click to the curve and the right half", () => {
    const n = nearestPoint(4.05, -8.8, 0, 17, -5, 7, 30, 12);
    close(n.x, 4, 0.1);
    expect(n.sign).toBe(-1);
  });
});

describe("point addition over the reals (the worked examples in §4.2)", () => {
  it("(−2, 3) + (−1, 4) = (4, −9) on y² = x³ + 17, slope 1, third point (4, 9)", () => {
    const r = addReal({ x: -2, y: 3 }, { x: -1, y: 4 }, 0);
    expect(r.kind).toBe("chord");
    close(r.lambda!, 1);
    close(r.third!.x, 4); close(r.third!.y, 9);
    close(r.sum!.x, 4); close(r.sum!.y, -9);
  });
  it("2·(−2, 3) = (8, −23) by the tangent, slope 2", () => {
    const r = addReal({ x: -2, y: 3 }, { x: -2, y: 3 }, 0);
    expect(r.kind).toBe("tangent");
    close(r.lambda!, 2);
    close(r.sum!.x, 8); close(r.sum!.y, -23);
  });
  it("P + (−P) = O (vertical line)", () => {
    const r = addReal({ x: 4, y: 9 }, { x: 4, y: -9 }, 0);
    expect(r.kind).toBe("vertical");
    expect(r.sum).toBeNull();
  });
  it("doubling a point with y = 0 gives O (vertical tangent)", () => {
    const r = addReal({ x: 1, y: 0 }, { x: 1, y: 0 }, -1); // y² = x³ − x
    expect(r.kind).toBe("vertical");
    expect(r.sum).toBeNull();
  });
  it("O is the identity", () => {
    expect(addReal({ x: 2, y: 5 }, null, 0)).toMatchObject({ kind: "identity", sum: { x: 2, y: 5 } });
    expect(addReal(null, { x: 2, y: 5 }, 0)).toMatchObject({ kind: "identity", sum: { x: 2, y: 5 } });
    expect(addReal(null, null, 0).sum).toBeNull();
  });
  it("results stay on the curve, addition commutes and associates (numerically)", () => {
    const a = -2, b = 5;
    const pts = [-1.5, -0.4, 0.7, 1.9, 2.6].flatMap((x) => [pointAt(x, 1, a, b)!, pointAt(x, -1, a, b)!]);
    for (const P of pts) for (const Q of pts) {
      const s = addReal(P, Q, a).sum;
      if (s) onCurve(s, a, b, 1e-6);
      const t = addReal(Q, P, a).sum;
      if (s && t) { close(s.x, t.x); close(s.y, t.y); } else expect(s).toBe(t);
    }
    const [P, Q, R] = [pts[0], pts[3], pts[6]];
    const l = addReal(addReal(P, Q, a).sum, R, a).sum!;
    const r = addReal(P, addReal(Q, R, a).sum, a).sum!;
    close(l.x, r.x, 1e-6); close(l.y, r.y, 1e-6);
  });
});

describe("singular example", () => {
  it("y² = x³ − 3x + 2 = (x − 1)²(x + 2) still draws (a loop and a tail meeting at (1, 0))", () => {
    const paths = curvePaths(-3, 2, -4, 6);
    expect(paths).toHaveLength(2);
    for (const path of paths) for (const P of path) close(P.y * P.y, f(P.x, -3, 2), 1e-6 * Math.max(1, P.y * P.y));
  });
});
