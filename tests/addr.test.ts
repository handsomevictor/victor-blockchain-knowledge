import { describe, it, expect } from "vitest";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { base58, createBase58check, bech32, bech32m } from "@scure/base";
import * as btc from "@scure/btc-signer";
import { addr as ethAddr } from "micro-eth-signer";
import {
  base58Encode, base58Decode, base58checkEncode, base58checkDecode,
  bech32Encode, bech32Decode, segwitEncode, segwitDecode, bech32Polymod, hrpExpand,
  hash160, publicKeys, taprootTweak, deriveAddresses, ethAddressLower,
  toChecksumAddress, checkAddress, B58_ALPHABET, BECH32_CHARSET,
  randomBytes20Addresses, diffSummary,
} from "../src/widgets/addr/addr";
import { SECP, randomScalar } from "../src/widgets/secp/secp";

// 安全约定：本文件不写任何私钥。所有密钥都是运行时随机生成，用两套独立实现交叉核对；
// 固定字符串只用 BIP-173 / BIP-350 规范里不含任何密钥的通用 Bech32 校验串。
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const runtimeScalar = () => randomScalar(SECP.n, (b) => crypto.getRandomValues(b));
const b58c = createBase58check(sha256);

describe("Base58 / Base58Check vs @scure/base", () => {
  it("alphabet drops 0, O, I, l", () => {
    expect(B58_ALPHABET).toHaveLength(58);
    for (const c of "0OIl") expect(B58_ALPHABET.includes(c)).toBe(false);
  });
  it("encode/decode agree with @scure/base, including leading zero bytes", () => {
    for (let i = 0; i < 200; i++) {
      const b = rnd(1 + (i % 40));
      if (i % 5 === 0) b[0] = 0;
      if (i % 10 === 0 && b.length > 1) b[1] = 0;
      const s = base58Encode(b);
      expect(s).toBe(base58.encode(b));
      expect(bytesToHex(base58Decode(s))).toBe(bytesToHex(b));
    }
  });
  it("Base58Check agrees with @scure/base and round-trips", () => {
    for (let i = 0; i < 100; i++) {
      const p = rnd(21);
      if (i % 2) p[0] = 0;
      const s = base58checkEncode(p);
      expect(s).toBe(b58c.encode(p));
      const d = base58checkDecode(s);
      expect(d.ok).toBe(true);
      if (d.ok) expect(bytesToHex(d.payload)).toBe(bytesToHex(p));
    }
  });
  it("rejects characters outside the alphabet with a Chinese message", () => {
    const d = base58checkDecode("1O0Il");
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toMatch(/字符/);
  });
});

describe("Bech32 / Bech32m", () => {
  it("charset has 32 chars and drops 1, b, i, o", () => {
    expect(BECH32_CHARSET).toHaveLength(32);
    for (const c of "1bio") expect(BECH32_CHARSET.includes(c)).toBe(false);
  });
  it("accepts the generic valid strings from BIP-173 and BIP-350 (no keys inside)", () => {
    for (const s of ["A12UEL5L", "a12uel5l", "abcdef1qpzry9x8gf2tvdw0s3jn54khce6mua7lmqqqxw", "split1checkupstagehandshakeupstreamerranterredcaperred2y9e3w"]) {
      expect(bech32Decode(s)?.variant, s).toBe("bech32");
    }
    for (const s of ["A1LQFN3A", "a1lqfn3a", "abcdef1l7aum6echk45nj3s0wdvt2fg8x9yrzpqzd3ryx", "split1checkupstagehandshakeupstreamerranterredcaperredlc445v"]) {
      expect(bech32Decode(s)?.variant, s).toBe("bech32m");
    }
  });
  it("rejects mixed case and bad checksums", () => {
    expect(bech32Decode("A12uEL5L")).toBeNull();
    expect(bech32Decode("a12uel5m")).toBeNull();
  });
  it("encode agrees with @scure/base for random data", () => {
    for (let i = 0; i < 50; i++) {
      const words = Array.from(rnd(10 + (i % 30)), (x) => x & 31);
      expect(bech32Encode("bc", words, "bech32")).toBe(bech32.encode("bc", words));
      expect(bech32Encode("bc", words, "bech32m")).toBe(bech32m.encode("bc", words));
    }
  });
  it("segwit encode/decode round-trips; version 0 uses Bech32, version 1 uses Bech32m", () => {
    const p20 = rnd(20), p32 = rnd(32);
    const a0 = segwitEncode("bc", 0, p20), a1 = segwitEncode("bc", 1, p32);
    expect(a0.startsWith("bc1q")).toBe(true);
    expect(a1.startsWith("bc1p")).toBe(true);
    expect(a0).toHaveLength(42);
    expect(a1).toHaveLength(62);
    expect(bech32Decode(a0)?.variant).toBe("bech32");
    expect(bech32Decode(a1)?.variant).toBe("bech32m");
    expect(bytesToHex(segwitDecode("bc", a0)!.program)).toBe(bytesToHex(p20));
    expect(bytesToHex(segwitDecode("bc", a1)!.program)).toBe(bytesToHex(p32));
  });
  it("Bech32's known weakness: with a final 'p', inserting a 'q' before it keeps the checksum valid; Bech32m fixes it", () => {
    // 找一个以 p 结尾的随机 Bech32 串（期望约 32 次）
    let s = "";
    for (let i = 0; i < 5000 && !s.endsWith("p"); i++) s = bech32Encode("ab", Array.from(rnd(12), (x) => x & 31), "bech32");
    expect(s.endsWith("p")).toBe(true);
    const inserted = s.slice(0, -1) + "qp";
    expect(bech32Decode(inserted)?.variant).toBe("bech32");
    // 页面里的解释：送最后的 p 之前，状态正好是 0；送进 q（= 0）后仍是 0
    const vals = [...s.slice(3, -1)].map((c) => BECH32_CHARSET.indexOf(c));
    expect(bech32Polymod([...hrpExpand("ab"), ...vals])).toBe(0);
    expect(bech32Polymod([...hrpExpand("ab"), ...vals, 0])).toBe(0);
    let m = "";
    for (let i = 0; i < 5000 && !m.endsWith("p"); i++) m = bech32Encode("ab", Array.from(rnd(12), (x) => x & 31), "bech32m");
    expect(bech32Decode(m.slice(0, -1) + "qp")).toBeNull();
  });
});

describe("addresses from a runtime-random key: own code vs @scure/btc-signer and micro-eth-signer", () => {
  it("public keys: uncompressed 65 bytes (04|x|y), compressed 33 bytes (02/03|x), prefix = parity of y", () => {
    for (let i = 0; i < 5; i++) {
      const k = runtimeScalar();
      const { uncompressed: u, compressed: c } = publicKeys(k);
      expect(u).toHaveLength(65);
      expect(c).toHaveLength(33);
      expect(u[0]).toBe(4);
      expect(bytesToHex(c.slice(1))).toBe(bytesToHex(u.slice(1, 33)));
      const yOdd = (u[64] & 1) === 1;
      expect(c[0]).toBe(yOdd ? 3 : 2);
      expect(bytesToHex(u)).toBe(bytesToHex(secp256k1.getPublicKey(hexToBytes(k.toString(16).padStart(64, "0")), false)));
    }
  });
  it("all six addresses match the reference libraries", () => {
    for (let i = 0; i < 8; i++) {
      const k = runtimeScalar();
      const a = deriveAddresses(k);
      const { uncompressed: u, compressed: c } = publicKeys(k);
      expect(a.p2pkhUncompressed.address).toBe(btc.p2pkh(u).address);
      expect(a.p2pkhCompressed.address).toBe(btc.p2pkh(c).address);
      expect(a.p2shP2wpkh.address).toBe(btc.p2sh(btc.p2wpkh(c)).address);
      expect(a.p2wpkh.address).toBe(btc.p2wpkh(c).address);
      expect(a.p2tr.address).toBe(btc.p2tr(c.slice(1)).address);
      expect(a.eth.address).toBe(ethAddr.fromPublicKey(u));
      expect(a.p2pkhUncompressed.address).not.toBe(a.p2pkhCompressed.address);
      expect(a.p2pkhCompressed.address[0]).toBe("1");
      expect(a.p2shP2wpkh.address[0]).toBe("3");
      expect(a.p2wpkh.address.startsWith("bc1q")).toBe(true);
      expect(a.p2tr.address.startsWith("bc1p")).toBe(true);
      expect(a.eth.address.startsWith("0x")).toBe(true);
    }
  });
  it("HASH160 is RIPEMD-160 of SHA-256 (20 bytes); ETH address is the last 20 bytes of Keccak-256(x‖y)", () => {
    const k = runtimeScalar();
    const { uncompressed: u } = publicKeys(k);
    expect(hash160(u)).toHaveLength(20);
    expect(ethAddressLower(u)).toBe("0x" + bytesToHex(keccak_256(u.slice(1)).slice(12)));
  });
  it("Taproot: output key Q = P + t·G with P of even y, t = TapTweak hash of P's x", () => {
    for (let i = 0; i < 4; i++) {
      const k = runtimeScalar();
      const { compressed: c } = publicKeys(k);
      const t = taprootTweak(c);
      const P = secp256k1.Point.fromBytes(new Uint8Array([2, ...c.slice(1)]));
      const Q = P.add(secp256k1.Point.BASE.multiply(t.tweak)).toAffine();
      expect(t.outputX).toBe(Q.x);
      expect(t.internalX).toBe(P.toAffine().x);
      expect(t.tweak > 0n && t.tweak < SECP.n).toBe(true);
    }
  });
});

describe("EIP-55 mixed-case checksum vs micro-eth-signer", () => {
  it("agrees on random addresses and is idempotent", () => {
    for (let i = 0; i < 100; i++) {
      const lower = "0x" + bytesToHex(rnd(20));
      const ours = toChecksumAddress(lower);
      expect(ours).toBe(ethAddr.addChecksum(lower));
      expect(ours.toLowerCase()).toBe(lower);
      expect(toChecksumAddress(ours)).toBe(ours);
      expect(checkAddress(ours).ok).toBe(true);
    }
  });
  it("flipping the case of any letter is never accepted as a verified checksum", () => {
    const a = toChecksumAddress("0x" + bytesToHex(rnd(20)));
    for (let i = 2; i < a.length; i++) {
      const ch = a[i];
      if (!/[a-fA-F]/.test(ch)) continue;
      const flipped = a.slice(0, i) + (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()) + a.slice(i + 1);
      const r = checkAddress(flipped);
      // 极少数地址只有一个大写（或小写）字母，翻转后全是同一种大小写：按规则没有校验和可查，不算错，但绝不能说“已通过校验”。
      const body = flipped.slice(2);
      if (body === body.toLowerCase() || body === body.toUpperCase()) expect(r.verified).toBe(false);
      else expect(r.ok).toBe(false);
    }
  });
  it("all-lowercase addresses carry no checksum: valid but unverified", () => {
    const r = checkAddress("0x" + bytesToHex(rnd(20)));
    expect(r.ok).toBe(true);
    expect(r.verified).toBe(false);
  });
});

describe("diffSummary (the “N 处不同” line in the checksum widget)", () => {
  it("reports the position only for a single same-length substitution", () => {
    expect(diffSummary("abcdef", "abcdef")).toEqual({ count: 0, position: null });
    expect(diffSummary("abcdef", "abXdef")).toEqual({ count: 1, position: 2 });
    expect(diffSummary("abcdef", "XbcdeY")).toEqual({ count: 2, position: null });
  });
  it("counts length changes and never invents a position after free typing", () => {
    expect(diffSummary("abcdef", "abcde")).toEqual({ count: 1, position: null });
    expect(diffSummary("abcdef", "abcdefgh")).toEqual({ count: 2, position: null });
    expect(diffSummary("abcdef", "")).toEqual({ count: 6, position: null });
    expect(diffSummary("abcdef", "Xbcdefg")).toEqual({ count: 2, position: null });
  });
});

describe("checkAddress: every single-character substitution is caught", () => {
  it("Base58Check and Bech32 catch all single substitutions of a random address", () => {
    const { p2pkh, p2wpkh } = randomBytes20Addresses((n) => rnd(n));
    expect(checkAddress(p2pkh).ok).toBe(true);
    expect(checkAddress(p2wpkh).ok).toBe(true);
    for (let i = 0; i < p2pkh.length; i++) {
      for (const c of B58_ALPHABET) {
        if (c === p2pkh[i]) continue;
        expect(checkAddress(p2pkh.slice(0, i) + c + p2pkh.slice(i + 1)).ok).toBe(false);
      }
    }
    for (let i = 3; i < p2wpkh.length; i++) {
      for (const c of BECH32_CHARSET) {
        if (c === p2wpkh[i]) continue;
        expect(checkAddress(p2wpkh.slice(0, i) + c + p2wpkh.slice(i + 1)).ok).toBe(false);
      }
    }
  });
  it("gives Chinese messages for junk input and never throws", () => {
    for (const s of ["", "abc", "0x12", "bc1", "1111", "0xZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ", "bc1qqqqq"]) {
      const r = checkAddress(s);
      expect(r.ok).toBe(false);
      expect(r.reason).toMatch(/[\u4e00-\u9fa5]/);
    }
  });
  it("EIP-55's 0.0247% figure: (13/16)^40 is the average chance a random mistype passes", () => {
    expect((13 / 16) ** 40).toBeCloseTo(0.000247, 6);
  });
});
