// 真实曲线 secp256k1 上的签名演示。
// 安全红线：源码里没有任何私钥、nonce、签名；私钥只在浏览器运行时随机生成。
// 签名用经过审计的 @noble/curves；本书按正文公式自己写的验证、还原函数只用来交叉核对。
import { secp256k1, schnorr } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { SECP, randomScalar } from "../secp/secp";
import { add, mul, mod, modInv, neg, type Pt } from "../ecfield/ecfield";

const { c, G, n } = SECP;
const p = c.p;

export const bytesToBig = (b: Uint8Array) => BigInt("0x" + (bytesToHex(b) || "0"));
export const bigTo32 = (v: bigint) => {
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
};

/** 运行时随机生成一个私钥（32 字节，值在 1..n−1）。fill 一般是 crypto.getRandomValues。 */
export const newSecret = (fill: (b: Uint8Array) => Uint8Array) => bigTo32(randomScalar(n, fill));

/** 消息哈希：SHA-256(UTF-8 文本)。签名永远是对这 32 字节签，而不是对原文签。 */
export const hashMsg = (text: string) => sha256(utf8ToBytes(text));

// ───────── 按正文公式自写（只用于交叉核对） ─────────

/** ECDSA 签名公式：R = kG，r = x(R) mod n，s = k⁻¹(z + r·d) mod n。只在测试里用（k 由测试运行时随机生成）。 */
export function ownEcdsaSign(d: bigint, k: bigint, z: bigint): { r: bigint; s: bigint } {
  const R = mul(c, k, G)!;
  const r = mod(R.x, n);
  const s = mod(modInv(k, n) * (z + r * d), n);
  if (r === 0n || s === 0n) throw new Error("r 或 s 为 0，换一个 k");
  return { r, s };
}

/** ECDSA 验证公式：w = s⁻¹，X = (z·w)G + (r·w)P，检查 x(X) mod n = r。 */
export function ownEcdsaVerify(P: { x: bigint; y: bigint }, z: bigint, r: bigint, s: bigint): boolean {
  if (r < 1n || r >= n || s < 1n || s >= n) return false;
  const w = modInv(s, n);
  const u1 = mod(mod(z, n) * w, n), u2 = mod(r * w, n);
  const X = add(c, u1 === 0n ? null : mul(c, u1, G), mul(c, u2, P));
  return !!X && mod(X.x, n) === r;
}

/** x-only 公钥还原成点：y² = x³ + 7，取 y 为偶数的那个根（p ≡ 3 mod 4，所以平方根 = 幂 (p+1)/4）。 */
export function liftXEven(x: bigint): { x: bigint; y: bigint } | null {
  if (x <= 0n || x >= p) return null;
  const rhs = mod(x * x * x + 7n, p);
  let y = 1n, b = rhs, e = (p + 1n) / 4n;
  while (e > 0n) { if (e & 1n) y = (y * b) % p; b = (b * b) % p; e >>= 1n; }
  if ((y * y) % p !== rhs) return null;
  return { x, y: y % 2n === 0n ? y : p - y };
}

const tagged = (tag: string, ...msgs: Uint8Array[]) => {
  const t = sha256(utf8ToBytes(tag));
  return sha256(concatBytes(t, t, ...msgs));
};

/** BIP-340 验证：e = H_tag(r ‖ P ‖ m)，R = sG − eP，要求 R 的 y 为偶数且 x(R) = r。 */
export function ownSchnorrVerify(sig: Uint8Array, m: Uint8Array, px: Uint8Array): boolean {
  if (sig.length !== 64 || px.length !== 32) return false;
  const P = liftXEven(bytesToBig(px));
  if (!P) return false;
  const r = bytesToBig(sig.slice(0, 32)), s = bytesToBig(sig.slice(32));
  if (r >= p || s >= n) return false;
  const e = mod(bytesToBig(tagged("BIP0340/challenge", sig.slice(0, 32), px, m)), n);
  const R = add(c, s === 0n ? null : mul(c, s, G), neg(c, e === 0n ? null : mul(c, e, P)));
  return !!R && R.y % 2n === 0n && R.x === r;
}

/** 从签名还原公钥（以太坊 ecrecover 的数学）：由 r 和奇偶位还原 R，再算 P = r⁻¹(sR − zG)。 */
export function ownRecover(r: bigint, s: bigint, recid: number, z: bigint): { x: bigint; y: bigint } | null {
  const x = recid >= 2 ? r + n : r;
  const R0 = liftXEven(x);
  if (!R0) return null;
  const R = (recid & 1) === 1 ? { x: R0.x, y: p - R0.y } : R0;
  const sR = mul(c, s, R);
  const zG = mod(z, n) === 0n ? null : mul(c, mod(z, n), G);
  const Q = mul(c, modInv(r, n), add(c, sR, neg(c, zG)));
  return Q as { x: bigint; y: bigint } | null;
}

/** DER 编码长度：30 len 02 len(r) r 02 len(s) s；整数最高位是 1 时要前补一个 00 字节。 */
export function derLength(r: bigint, s: bigint): number {
  const intLen = (v: bigint) => {
    let bytes = Math.max(1, Math.ceil(v.toString(2).length / 8));
    if (v.toString(2).length % 8 === 0) bytes += 1; // 最高位是 1
    return bytes;
  };
  return 2 + (2 + intLen(r)) + (2 + intLen(s));
}

/** 把第 bit 位（从 0 数）翻转，返回新数组。 */
export function flipBit(b: Uint8Array, bit: number): Uint8Array {
  const out = b.slice();
  out[Math.floor(bit / 8) % out.length] ^= 1 << (bit % 8);
  return out;
}

const POOL = "abcdefghijkmnpqrstuvwxyz0123456789零一二三四五六七八九";
/** 随机改掉一个字符（换成另一个不同的字符）。空串返回 "?"。 */
export function mutateOneChar(text: string, rand: () => number): string {
  const chars = [...text];
  if (!chars.length) return "?";
  const i = Math.floor(rand() * chars.length);
  let ch = chars[i];
  while (ch === chars[i]) ch = [...POOL][Math.floor(rand() * [...POOL].length)];
  chars[i] = ch;
  return chars.join("");
}

/** 以太坊地址（EIP-55 大小写）：Keccak-256(x ‖ y) 的后 20 字节。 */
export function ethAddress(P: { x: bigint; y: bigint }): string {
  const hex = bytesToHex(keccak_256(concatBytes(bigTo32(P.x), bigTo32(P.y))).slice(12));
  const h = bytesToHex(keccak_256(utf8ToBytes(hex)));
  return "0x" + [...hex].map((ch, i) => (/[a-f]/.test(ch) && parseInt(h[i], 16) >= 8 ? ch.toUpperCase() : ch)).join("");
}

/** 用库从 65 字节可恢复签名（恢复位 ‖ r ‖ s）和消息哈希还原地址；签名本身坏掉时返回 null。 */
export function recoverAddress(recovered: Uint8Array, h: Uint8Array): string | null {
  try {
    const sig = secp256k1.Signature.fromBytes(recovered, "recovered");
    const P = sig.recoverPublicKey(h).toAffine();
    return ethAddress({ x: P.x, y: P.y });
  } catch {
    return null;
  }
}

// ───────── 组件用的打包函数 ─────────

export type Signed = {
  text: string;
  hash: Uint8Array;
  pub: { x: bigint; y: bigint };
  pubCompressed: Uint8Array;
  pubX: Uint8Array;
  compact: Uint8Array; // ECDSA r ‖ s，64 字节
  der: Uint8Array; // ECDSA DER 编码（比特币交易里用），low-s 时最多 71 字节，通常 70 或 71
  recovered: Uint8Array; // 恢复位 ‖ r ‖ s，65 字节（以太坊思路）
  schnorr: Uint8Array; // BIP-340，64 字节
};

export function signAll(sk: Uint8Array, text: string): Signed {
  const h = hashMsg(text);
  const P = secp256k1.Point.BASE.multiply(bytesToBig(sk)).toAffine();
  const compact = secp256k1.sign(h, sk, { prehash: false });
  const sig = secp256k1.Signature.fromBytes(compact, "compact");
  return {
    text,
    hash: h,
    pub: { x: P.x, y: P.y },
    pubCompressed: secp256k1.getPublicKey(sk, true),
    pubX: schnorr.getPublicKey(sk),
    compact,
    der: sig.toBytes("der"),
    recovered: secp256k1.sign(h, sk, { prehash: false, format: "recovered" }),
    schnorr: schnorr.sign(h, sk),
  };
}

export function verifyAll(s: Signed, received: string) {
  const h = hashMsg(received);
  let ecdsa = false, ecdsaOwn = false, sch = false, schOwn = false;
  try { ecdsa = secp256k1.verify(s.compact, h, s.pubCompressed, { prehash: false }); } catch { ecdsa = false; }
  try {
    const sig = secp256k1.Signature.fromBytes(s.compact, "compact");
    ecdsaOwn = ownEcdsaVerify(s.pub, bytesToBig(h), sig.r, sig.s);
  } catch { ecdsaOwn = false; }
  try { sch = schnorr.verify(s.schnorr, h, s.pubX); } catch { sch = false; }
  try { schOwn = ownSchnorrVerify(s.schnorr, h, s.pubX); } catch { schOwn = false; }
  return { ecdsa, ecdsaOwn, schnorr: sch, schnorrOwn: schOwn, hashSame: bytesToHex(h) === bytesToHex(s.hash) };
}
