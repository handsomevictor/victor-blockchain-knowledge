import { describe, it, expect } from "vitest";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { SECP, randomScalar, publicPoint } from "../src/widgets/secp/secp";
import { onCurve, mul, mulTrace } from "../src/widgets/ecfield/ecfield";

// 只用公开参数（p、n、G）和运行时随机生成的标量；仓库里不写任何私钥。
const runtimeScalar = () => randomScalar(SECP.n, (b) => crypto.getRandomValues(b));

describe("secp256k1 public parameters", () => {
  it("match @noble/curves and SEC 2", () => {
    const C = secp256k1.Point.CURVE();
    expect(SECP.c.p).toBe(C.p);
    expect(SECP.c.p).toBe(2n ** 256n - 2n ** 32n - 977n);
    expect(SECP.n).toBe(C.n);
    expect(SECP.c.a).toBe(0n);
    expect(SECP.c.b).toBe(7n);
    expect(SECP.G).toEqual({ x: C.Gx, y: C.Gy });
    expect(C.h).toBe(1n);
  });
  it("G is on the curve and n·G = O", () => {
    expect(onCurve(SECP.c, SECP.G)).toBe(true);
    expect(mul(SECP.c, SECP.n, SECP.G)).toBeNull();
  });
});

describe("randomScalar", () => {
  it("rejects 0 and values ≥ n, returns something in [1, n − 1]", () => {
    let calls = 0;
    const feed = (b: Uint8Array) => { calls++; if (calls === 1) b.fill(0xff); else if (calls === 2) b.fill(0); else crypto.getRandomValues(b); return b; };
    const k = randomScalar(SECP.n, feed);
    expect(calls).toBe(3);
    expect(k >= 1n && k < SECP.n).toBe(true);
  });
});

describe("kG: own double-and-add vs @noble/curves (runtime-random k)", () => {
  it("agree on random scalars; step counts match the bits of k", () => {
    for (let i = 0; i < 4; i++) {
      const k = runtimeScalar();
      const ours = publicPoint(k);
      const ref = secp256k1.Point.BASE.multiply(k).toAffine();
      expect(ours.point).toEqual({ x: ref.x, y: ref.y });
      expect(onCurve(SECP.c, ours.point)).toBe(true);
      const bits = k.toString(2);
      expect(ours.doublings).toBe(bits.length - 1);
      expect(ours.additions).toBe(bits.split("").filter((c) => c === "1").length - 1);
      expect(ours.doublings + ours.additions).toBeLessThanOrEqual(2 * 255);
    }
  });
  it("aG + bG = (a + b)G for random a, b", () => {
    const a = runtimeScalar(), b = runtimeScalar();
    const A = secp256k1.Point.BASE.multiply(a), B = secp256k1.Point.BASE.multiply(b);
    const s = (a + b) % SECP.n;
    const ours = mulTrace(SECP.c, s, SECP.G).result;
    const ref = A.add(B).toAffine();
    expect(ours).toEqual({ x: ref.x, y: ref.y });
  });
});
