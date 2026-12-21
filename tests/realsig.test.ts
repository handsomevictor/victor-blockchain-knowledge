import { describe, it, expect } from "vitest";
import { secp256k1, schnorr } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { SECP } from "../src/widgets/secp/secp";
import {
  newSecret, hashMsg, bytesToBig, signAll, verifyAll, ownEcdsaSign, ownEcdsaVerify, ownSchnorrVerify,
  ownRecover, liftXEven, derLength, flipBit, ethAddress, recoverAddress, mutateOneChar,
} from "../src/widgets/realsig/realsig";

// 安全红线：这里没有写死任何真实曲线上的私钥、nonce 或签名，全部在运行时随机生成。
const rnd = (b: Uint8Array) => crypto.getRandomValues(b);
const N = SECP.n;
const randScalar = () => bytesToBig(newSecret(rnd));

describe("own ECDSA (book formulas) vs @noble/curves, runtime-random keys and nonces", () => {
  it("noble signatures verify under our formulas, and ours under noble", () => {
    for (let i = 0; i < 4; i++) {
      const sk = newSecret(rnd);
      const d = bytesToBig(sk);
      const P = secp256k1.Point.BASE.multiply(d).toAffine();
      const h = hashMsg(`message ${i} ${Math.random()}`);
      const z = bytesToBig(h);
      const sig = secp256k1.Signature.fromBytes(secp256k1.sign(h, sk, { prehash: false }), "compact");
      expect(ownEcdsaVerify(P, z, sig.r, sig.s)).toBe(true);
      expect(ownEcdsaVerify(P, z + 1n, sig.r, sig.s)).toBe(false);
      // 自己签：k 也在运行时随机生成
      const k = randScalar();
      const own = ownEcdsaSign(d, k, z);
      const compact = new secp256k1.Signature(own.r, own.s).toBytes("compact");
      expect(secp256k1.verify(compact, h, secp256k1.getPublicKey(sk), { prehash: false, lowS: false })).toBe(true);
      expect(ownEcdsaVerify(P, z, own.r, own.s)).toBe(true);
      // (r, n − s) 也能通过（可塑性）；noble 默认 lowS 会拒绝高 s 的那个
      expect(ownEcdsaVerify(P, z, own.r, N - own.s)).toBe(true);
      const high = own.s > N / 2n ? own.s : N - own.s;
      const highSig = new secp256k1.Signature(own.r, high).toBytes("compact");
      expect(secp256k1.verify(highSig, h, secp256k1.getPublicKey(sk), { prehash: false })).toBe(false);
    }
  });
});

describe("DER length", () => {
  it("matches noble's DER encoding for many random signatures; low-s DER is at most 71 bytes, mostly 70–71 (Bitcoin adds 1 sighash byte → 71–72)", () => {
    const sk = newSecret(rnd);
    const seen = new Map<number, number>();
    for (let i = 0; i < 200; i++) {
      const sig = secp256k1.Signature.fromBytes(secp256k1.sign(hashMsg(`m${i}${Math.random()}`), sk, { prehash: false }), "compact");
      const der = sig.toBytes("der");
      expect(derLength(sig.r, sig.s)).toBe(der.length);
      seen.set(der.length, (seen.get(der.length) ?? 0) + 1);
    }
    for (const len of seen.keys()) expect(len).toBeGreaterThanOrEqual(68);
    for (const len of seen.keys()) expect(len).toBeLessThanOrEqual(71); // low-s ⇒ s 不需要补 00
    expect((seen.get(70) ?? 0) + (seen.get(71) ?? 0)).toBeGreaterThan(180);
    expect(seen.get(71) ?? 0).toBeGreaterThan(50); // r 的最高位约一半是 1
    expect(seen.get(70) ?? 0).toBeGreaterThan(50);
  });
  it("handles the high-bit padding rule", () => {
    // 结构性检查：与任何密钥无关的整数编码长度
    expect(derLength(2n ** 255n, 2n ** 254n)).toBe(2 + (2 + 33) + (2 + 32));
    expect(derLength(2n ** 247n, 2n ** 247n)).toBe(2 + (2 + 32) + (2 + 32));
  });
});

describe("own BIP-340 verify vs noble schnorr", () => {
  it("liftXEven returns the even-y point", () => {
    const d = randScalar();
    const P = secp256k1.Point.BASE.multiply(d).toAffine();
    const L = liftXEven(P.x)!;
    expect(L.x).toBe(P.x);
    expect(L.y % 2n).toBe(0n);
    expect(L.y === P.y || L.y === SECP.c.p - P.y).toBe(true);
  });
  it("agrees on valid, tampered-message and tampered-signature cases", () => {
    for (let i = 0; i < 3; i++) {
      const sk = newSecret(rnd);
      const px = schnorr.getPublicKey(sk);
      const m = hashMsg(`hello ${i} ${Math.random()}`);
      const sig = schnorr.sign(m, sk);
      expect(sig.length).toBe(64);
      expect(ownSchnorrVerify(sig, m, px)).toBe(true);
      expect(schnorr.verify(sig, m, px)).toBe(true);
      const m2 = hashMsg(`hello ${i} x`);
      expect(ownSchnorrVerify(sig, m2, px)).toBe(false);
      expect(schnorr.verify(sig, m2, px)).toBe(false);
      const bad = flipBit(sig, 300);
      expect(ownSchnorrVerify(bad, m, px)).toBe(schnorr.verify(bad, m, px));
      expect(ownSchnorrVerify(bad, m, px)).toBe(false);
    }
  });
});

describe("public-key recovery (Ethereum ecrecover idea)", () => {
  it("own recovery formula matches noble and gives the signer's address", () => {
    for (let i = 0; i < 3; i++) {
      const sk = newSecret(rnd);
      const h = hashMsg(`tx ${i} ${Math.random()}`);
      const rec = secp256k1.sign(h, sk, { prehash: false, format: "recovered" });
      const sig = secp256k1.Signature.fromBytes(rec, "recovered");
      const ours = ownRecover(sig.r, sig.s, sig.recovery!, bytesToBig(h))!;
      const theirs = sig.recoverPublicKey(h).toAffine();
      expect(ours).toEqual({ x: theirs.x, y: theirs.y });
      const P = secp256k1.Point.BASE.multiply(bytesToBig(sk)).toAffine();
      expect(ours).toEqual({ x: P.x, y: P.y });
      // 以太坊地址：Keccak-256(x ‖ y) 的后 20 字节
      const xy = secp256k1.Point.BASE.multiply(bytesToBig(sk)).toBytes(false).slice(1);
      const want = "0x" + Buffer.from(keccak_256(xy).slice(12)).toString("hex");
      expect(ethAddress(ours).toLowerCase()).toBe(want);
      // 消息被改：不会报错，而是还原出另一个（陌生的）地址
      const other = recoverAddress(rec, hashMsg(`tx ${i} changed`));
      expect(other).not.toBeNull();
      expect(other!.toLowerCase()).not.toBe(want);
    }
  });
});

describe("signAll / verifyAll (what the widget calls)", () => {
  it("everything verifies for the signed text; a one-character change breaks both ECDSA and Schnorr", () => {
    const sk = newSecret(rnd);
    const text = "Alice 付给 Bob 0.1 BTC";
    const s = signAll(sk, text);
    expect(s.hash).toEqual(sha256(new TextEncoder().encode(text)));
    expect(s.compact.length).toBe(64);
    expect(s.schnorr.length).toBe(64);
    expect(s.der.length).toBeGreaterThanOrEqual(68);
    expect(s.der.length).toBeLessThanOrEqual(71);
    const ok = verifyAll(s, text);
    expect(ok).toEqual({ ecdsa: true, ecdsaOwn: true, schnorr: true, schnorrOwn: true, hashSame: true });
    for (let i = 0; i < 5; i++) {
      const t2 = mutateOneChar(text, Math.random);
      expect(t2).not.toBe(text);
      expect(t2.length).toBe(text.length);
      const v = verifyAll(s, t2);
      expect(v).toEqual({ ecdsa: false, ecdsaOwn: false, schnorr: false, schnorrOwn: false, hashSame: false });
    }
  });
  it("a flipped bit in the signature fails", () => {
    const sk = newSecret(rnd);
    const s = signAll(sk, "x");
    const v = verifyAll({ ...s, compact: flipBit(s.compact, 70), schnorr: flipBit(s.schnorr, 400) }, "x");
    expect(v.ecdsa).toBe(false);
    expect(v.ecdsaOwn).toBe(false);
    expect(v.schnorr).toBe(false);
    expect(v.schnorrOwn).toBe(false);
  });
  it("newSecret is 32 bytes and in [1, n − 1]", () => {
    for (let i = 0; i < 5; i++) {
      const sk = newSecret(rnd);
      expect(sk.length).toBe(32);
      const v = bytesToBig(sk);
      expect(v >= 1n && v < N).toBe(true);
    }
  });
});
