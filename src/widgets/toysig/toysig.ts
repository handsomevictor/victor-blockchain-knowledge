// 玩具签名：在 F₉₇ 上的 y² = x³ + 7（第 4.3 节，群的大小 79，是质数）上做 ECDSA 与 Schnorr。
// 这里的数字全是玩具参数，可以写死；真实曲线上的密钥只在浏览器运行时生成（见 realsig）。
import { sha256 } from "@noble/hashes/sha2.js";
import { TOY_CURVES, add, neg, mul, mod, modInv, type Pt } from "../ecfield/ecfield";

export const TOY = TOY_CURVES.find((t) => t.c.p === 97n)!;
const { c, G, n } = TOY;
const modn = (a: bigint) => mod(a, n);

/** 玩具哈希：SHA-256 的 32 字节当作一个大整数，再除以 79 取余。真实签名直接用 256 位的哈希。 */
export function toyHash(msg: string, m: bigint = n): bigint {
  let v = 0n;
  for (const b of sha256(new TextEncoder().encode(msg))) v = (v << 8n) | BigInt(b);
  return v % m;
}

/** 公钥 P = dG。 */
export const pub = (d: bigint): Pt => mul(c, modn(d), G);
const pt = (k: bigint): Pt => (modn(k) === 0n ? null : mul(c, modn(k), G));

// ───────────── ECDSA ─────────────

export type EcdsaSign =
  | { ok: true; d: bigint; k: bigint; z: bigint; P: Pt; R: { x: bigint; y: bigint }; r: bigint; kInv: bigint; s: bigint }
  | { ok: false; reason: string };

/** 签名：R = kG，r = R 的 x 坐标 mod n，s = k⁻¹(z + r·d) mod n。 */
export function ecdsaSign(d: bigint, k: bigint, z: bigint): EcdsaSign {
  if (d < 1n || d >= n) return { ok: false, reason: `私钥 d 必须在 1 到 ${n - 1n} 之间` };
  if (k < 1n || k >= n) return { ok: false, reason: `随机数 k 必须在 1 到 ${n - 1n} 之间` };
  const R = pt(k)!;
  const r = modn(R.x);
  if (r === 0n) return { ok: false, reason: "r = 0，这个 k 不能用，换一个 k" };
  const kInv = modInv(k, n);
  const s = modn(kInv * (z + r * d));
  if (s === 0n) return { ok: false, reason: "算出 s = 0（没有模逆元，验证方没法用），换一个 k" };
  return { ok: true, d, k, z: modn(z), P: pub(d), R, r, kInv, s };
}

export type EcdsaVerify = {
  ok: boolean;
  /** 哪一步对不上：range = r 或 s 不在 1..n−1；match = 最后 X 的 x 坐标 ≠ r */
  failStep?: "range" | "match";
  w?: bigint; u1?: bigint; u2?: bigint; A?: Pt; B?: Pt; X?: Pt; xr?: bigint | null;
};

/** 验证：w = s⁻¹，u₁ = z·w，u₂ = r·w，X = u₁G + u₂P，检查 X 的 x 坐标 mod n 是否等于 r。 */
export function ecdsaVerify(P: Pt, z: bigint, r: bigint, s: bigint): EcdsaVerify {
  if (r < 1n || r >= n || s < 1n || s >= n) return { ok: false, failStep: "range" };
  const w = modInv(s, n);
  const u1 = modn(modn(z) * w), u2 = modn(r * w);
  const A = pt(u1), B = u2 === 0n ? null : mul(c, u2, P);
  const X = add(c, A, B);
  const xr = X ? modn(X.x) : null;
  const ok = xr === r;
  return { ok, failStep: ok ? undefined : "match", w, u1, u2, A, B, X, xr };
}

// ───────────── Schnorr 身份证明（承诺–挑战–回应） ─────────────

/** 回应：s = k + e·d (mod n)。 */
export const idRespond = (d: bigint, k: bigint, e: bigint) => modn(k + e * d);

/** 检查：sG 是否等于 R + eP。 */
export function idCheck(P: Pt, R: Pt, e: bigint, s: bigint): { ok: boolean; left: Pt; right: Pt } {
  const left = pt(s);
  const right = add(c, R, modn(e) === 0n ? null : mul(c, modn(e), P));
  const ok = left === null ? right === null : right !== null && left.x === right.x && left.y === right.y;
  return { ok, left, right };
}

/** 作弊者事先知道 e：随便挑 s，再令 R = sG − eP，不需要私钥也能通过检查。 */
export function idForge(P: Pt, e: bigint, s: bigint): Pt {
  return add(c, pt(s), neg(c, modn(e) === 0n ? null : mul(c, modn(e), P)));
}

/** 同一个 R（同一个 k）回答了两个不同的挑战：d = (s₁ − s₂)/(e₁ − e₂)。 */
export function schnorrRecoverFromReuse(e1: bigint, s1: bigint, e2: bigint, s2: bigint): { ok: true; d: bigint } | { ok: false; reason: string } {
  const de = modn(e1 - e2);
  if (de === 0n) return { ok: false, reason: "两次挑战相同，解不出来" };
  return { ok: true, d: modn((s1 - s2) * modInv(de, n)) };
}

// ───────────── Schnorr 签名（Fiat–Shamir：挑战换成哈希） ─────────────

/** e = H(R ‖ P ‖ 消息)，玩具版把它们写成字符串 "Rx,Ry|Px,Py|消息" 再做 toyHash。 */
export function schnorrChallenge(R: Pt, P: Pt, msg: string): bigint {
  const s = (Q: Pt) => (Q ? `${Q.x},${Q.y}` : "O");
  return toyHash(`${s(R)}|${s(P)}|${msg}`);
}

export type SchnorrSign = { ok: true; R: { x: bigint; y: bigint }; e: bigint; s: bigint } | { ok: false; reason: string };

export function schnorrSign(d: bigint, k: bigint, msg: string): SchnorrSign {
  if (d < 1n || d >= n) return { ok: false, reason: `私钥 d 必须在 1 到 ${n - 1n} 之间` };
  if (k < 1n || k >= n) return { ok: false, reason: `随机数 k 必须在 1 到 ${n - 1n} 之间` };
  const R = pt(k)!;
  const e = schnorrChallenge(R, pub(d), msg);
  return { ok: true, R, e, s: modn(k + e * d) };
}

export function schnorrVerify(P: Pt, msg: string, R: Pt, s: bigint) {
  const e = schnorrChallenge(R, P, msg);
  return { e, ...idCheck(P, R, e, s) };
}

// ───────────── nonce 重用攻击 ─────────────

export type ReuseAttack =
  | { ok: true; dz: bigint; ds: bigint; dsInv: bigint; k: bigint; rInv: bigint; d: bigint }
  | { ok: false; reason: string };

/**
 * 两个签名用了同一个 k（所以 r 相同）：
 *   s₁k ≡ z₁ + r·d，s₂k ≡ z₂ + r·d  ⇒  k ≡ (z₁ − z₂)/(s₁ − s₂)，d ≡ (s₁k − z₁)/r。
 */
export function recoverFromReuse(r: bigint, z1: bigint, s1: bigint, z2: bigint, s2: bigint): ReuseAttack {
  const dz = modn(z1 - z2), ds = modn(s1 - s2);
  if (dz === 0n) return { ok: false, reason: "两条消息的哈希相同（玩具哈希只有 79 种取值，偶尔会撞上），两个方程其实是同一个，解不出来" };
  if (ds === 0n) return { ok: false, reason: "两个 s 相同，但哈希不同：这两个签名不可能出自同一个 k" };
  if (modn(r) === 0n) return { ok: false, reason: "r 不能是 0" };
  const dsInv = modInv(ds, n);
  const k = modn(dz * dsInv);
  const rInv = modInv(r, n);
  const d = modn((s1 * k - z1) * rInv);
  return { ok: true, dz, ds, dsInv, k, rInv, d };
}

// ───────────── 输入解析 ─────────────

export type Parsed = { ok: true; value: bigint } | { ok: false; msg: string };

function parseRange(raw: string, lo: bigint, hi: bigint, what: string): Parsed {
  const t = raw.trim();
  if (!/^-?[0-9]+$/.test(t)) return { ok: false, msg: `${what}请输入 ${lo} 到 ${hi} 之间的整数` };
  const v = BigInt(t);
  if (v < lo || v > hi) return { ok: false, msg: `${what}超出范围：请输入 ${lo} 到 ${hi} 之间的整数` };
  return { ok: true, value: v };
}
/** 私钥、随机数、r、s：1 到 n − 1。 */
export const parseScalar = (raw: string, m: bigint = n, what = "") => parseRange(raw, 1n, m - 1n, what);
/** 哈希值：0 到 n − 1。 */
export const parseInt0 = (raw: string, m: bigint = n, what = "") => parseRange(raw, 0n, m - 1n, what);
