// secp256k1：只放公开的曲线参数（SEC 2 第 2.4.1 节）。私钥只在运行时随机生成，从不写进源码。
import { mulTrace, type Curve } from "../ecfield/ecfield";

export const SECP: { c: Curve; G: { x: bigint; y: bigint }; n: bigint; h: bigint } = {
  c: { p: 2n ** 256n - 2n ** 32n - 977n, a: 0n, b: 7n },
  G: {
    x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
    y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
  },
  n: 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n,
  h: 1n,
};

/** 在 [1, n − 1] 里均匀取一个整数（拒绝采样）。fill 一般是 crypto.getRandomValues。 */
export function randomScalar(n: bigint, fill: (b: Uint8Array) => Uint8Array): bigint {
  const bytes = Math.ceil(n.toString(2).length / 8);
  const buf = new Uint8Array(bytes);
  for (;;) {
    fill(buf);
    let v = 0n;
    for (const b of buf) v = (v << 8n) | BigInt(b);
    if (v >= 1n && v < n) return v;
  }
}

/** 自己写的倍加法算 kG（用来数步数，并与 @noble/curves 的结果交叉核对）。 */
export function publicPoint(k: bigint): { point: { x: bigint; y: bigint }; doublings: number; additions: number } {
  const t = mulTrace(SECP.c, k, SECP.G);
  if (!t.result) throw new Error("k 必须在 1 到 n − 1 之间");
  return { point: t.result, doublings: t.doublings, additions: t.additions };
}

export const hex64 = (v: bigint) => v.toString(16).padStart(64, "0");
