import { describe, it, expect } from "vitest";
import { createHmac, pbkdf2Sync } from "node:crypto";
import { bytesToHex } from "@noble/hashes/utils.js";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import * as bip39 from "@scure/bip39";
import { HDKey } from "@scure/bip32";
import {
  entropyToWords, wordsToBits, checksumOk, validLastWordCount, mnemonicToSeed,
  masterFromSeed, deriveChild, derivePath, neuter, parsePath, formatPath, serializeXpub,
  HARDENED, SCHEMES, schemeAddress, mnemonicShape,
} from "../src/widgets/hd/hd";
import { deriveAddresses } from "../src/widgets/addr/addr";

// 安全约定：本文件不写任何助记词、种子、私钥或扩展密钥。全部运行时随机生成，
// 用 @scure/bip39、@scure/bip32 和 Node 自带的 crypto 交叉核对；固定数据只有公开的 BIP-39 英文词表。
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));

describe("BIP-39 English wordlist (public data)", () => {
  it("has 2048 = 2¹¹ unique, sorted words whose first 4 letters are unique", () => {
    expect(wordlist).toHaveLength(2048);
    expect(new Set(wordlist).size).toBe(2048);
    expect([...wordlist].sort()).toEqual(wordlist);
    expect(new Set(wordlist.map((w) => w.slice(0, 4))).size).toBe(2048);
  });
});

describe("mnemonic shape: entropy bits, checksum bits, word count", () => {
  it("128→4→12, 160→5→15, 192→6→18, 224→7→21, 256→8→24", () => {
    expect([128, 160, 192, 224, 256].map(mnemonicShape)).toEqual([
      { ent: 128, cs: 4, words: 12, lastEntropyBits: 7 },
      { ent: 160, cs: 5, words: 15, lastEntropyBits: 6 },
      { ent: 192, cs: 6, words: 18, lastEntropyBits: 5 },
      { ent: 224, cs: 7, words: 21, lastEntropyBits: 4 },
      { ent: 256, cs: 8, words: 24, lastEntropyBits: 3 },
    ]);
  });
});

describe("own BIP-39 vs @scure/bip39 (runtime-random entropy)", () => {
  it("entropy → words agrees for every allowed size, and round-trips", () => {
    for (const bytes of [16, 20, 24, 28, 32]) {
      for (let i = 0; i < 5; i++) {
        const e = rnd(bytes);
        const words = entropyToWords(e, wordlist);
        expect(words.join(" ")).toBe(bip39.entropyToMnemonic(e, wordlist));
        expect(checksumOk(words, wordlist)).toBe(true);
        const b = wordsToBits(words, wordlist)!;
        expect(b.entropyBits.length).toBe(bytes * 8);
        expect(b.checksumBits.length).toBe(bytes * 8 / 32);
      }
    }
  });
  it("exactly 2048 / 2^cs last words are valid: 128 for 12 words, 8 for 24 words", () => {
    const w12 = entropyToWords(rnd(16), wordlist);
    expect(validLastWordCount(w12.slice(0, 11), wordlist)).toBe(128);
    const w24 = entropyToWords(rnd(32), wordlist);
    expect(validLastWordCount(w24.slice(0, 23), wordlist)).toBe(8);
  });
  it("checksum agrees with @scure/bip39 validateMnemonic on random 12-word strings", () => {
    let valid = 0;
    for (let i = 0; i < 400; i++) {
      const words = Array.from({ length: 12 }, () => { const r = rnd(2); return wordlist[((r[0] << 8) | r[1]) & 2047]; });
      const ours = checksumOk(words, wordlist);
      expect(ours).toBe(bip39.validateMnemonic(words.join(" "), wordlist));
      if (ours) valid++;
    }
    // 约 1/16 能通过；400 次里通过数远小于一半
    expect(valid).toBeLessThan(100);
  });
  it("rejects unknown words and wrong counts without throwing", () => {
    expect(checksumOk(["notaword", ...Array(11).fill(wordlist[0])], wordlist)).toBe(false);
    expect(checksumOk(Array(11).fill(wordlist[0]), wordlist)).toBe(false);
    expect(wordsToBits(["notaword"], wordlist)).toBeNull();
  });
  it("seed = PBKDF2-HMAC-SHA512(mnemonic, \"mnemonic\" + passphrase, 2048 rounds, 64 bytes): own vs @scure vs node:crypto", () => {
    const m = entropyToWords(rnd(16), wordlist).join(" ");
    for (const pass of ["", "example"]) {
      const ours = mnemonicToSeed(m, pass);
      expect(ours).toHaveLength(64);
      expect(bytesToHex(ours)).toBe(bytesToHex(bip39.mnemonicToSeedSync(m, pass)));
      expect(bytesToHex(ours)).toBe(pbkdf2Sync(m.normalize("NFKD"), ("mnemonic" + pass).normalize("NFKD"), 2048, 64, "sha512").toString("hex"));
    }
    expect(bytesToHex(mnemonicToSeed(m, ""))).not.toBe(bytesToHex(mnemonicToSeed(m, "example")));
  });
});

describe("own BIP-32 vs @scure/bip32 (runtime-random seeds)", () => {
  it("master key = HMAC-SHA512(\"Bitcoin seed\", seed): left half key, right half chain code", () => {
    const seed = rnd(64);
    const m = masterFromSeed(seed);
    const I = createHmac("sha512", "Bitcoin seed").update(seed).digest();
    expect(bytesToHex(m.priv!)).toBe(I.subarray(0, 32).toString("hex"));
    expect(bytesToHex(m.chain)).toBe(I.subarray(32).toString("hex"));
    const ref = HDKey.fromMasterSeed(seed);
    expect(bytesToHex(m.pub)).toBe(bytesToHex(ref.publicKey!));
  });
  it("path parsing and formatting", () => {
    expect(parsePath("m/84'/0'/0'/0/7")).toEqual([84 + HARDENED, HARDENED, HARDENED, 0, 7]);
    expect(formatPath([44 + HARDENED, 60 + HARDENED, HARDENED, 0, 3])).toBe("m/44'/60'/0'/0/3");
    expect(() => parsePath("m/x")).toThrow(/路径/);
    expect(() => parsePath("44/0")).toThrow(/路径/);
  });
  it("derived public keys and xpubs agree along every scheme's path", () => {
    for (let r = 0; r < 3; r++) {
      const seed = rnd(64);
      const ours = masterFromSeed(seed);
      const ref = HDKey.fromMasterSeed(seed);
      for (const s of SCHEMES) {
        for (const i of [0, 1, 9]) {
          const p = `${s.account}/0/${i}`;
          const a = derivePath(ours, p), b = ref.derive(p);
          expect(bytesToHex(a.pub), p).toBe(bytesToHex(b.publicKey!));
          expect(bytesToHex(a.chain), p).toBe(bytesToHex(b.chainCode!));
        }
        const acc = derivePath(ours, s.account);
        expect(serializeXpub(acc)).toBe(ref.derive(s.account).publicExtendedKey);
      }
    }
  });
  it("xpub (public key + chain code) derives the same non-hardened children, but no hardened ones", () => {
    const seed = rnd(64);
    const acc = derivePath(masterFromSeed(seed), "m/84'/0'/0'");
    const watch = neuter(acc);
    expect(watch.priv).toBeNull();
    for (const i of [0, 1, 2, 1000]) {
      const viaPriv = deriveChild(deriveChild(acc, 0), i);
      const viaPub = deriveChild(deriveChild(watch, 0), i);
      expect(bytesToHex(viaPub.pub)).toBe(bytesToHex(viaPriv.pub));
      expect(viaPub.priv).toBeNull();
    }
    expect(() => deriveChild(watch, HARDENED)).toThrow(/硬化/);
  });
  it("hardened and non-hardened children with the same number differ", () => {
    const m = masterFromSeed(rnd(64));
    expect(bytesToHex(deriveChild(m, 0).pub)).not.toBe(bytesToHex(deriveChild(m, HARDENED).pub));
  });
  it("scheme addresses match the single-key address code for the derived key", () => {
    const m = masterFromSeed(rnd(64));
    const want: Record<string, (k: bigint) => string> = {
      bip44: (k) => deriveAddresses(k).p2pkhCompressed.address,
      bip49: (k) => deriveAddresses(k).p2shP2wpkh.address,
      bip84: (k) => deriveAddresses(k).p2wpkh.address,
      bip86: (k) => deriveAddresses(k).p2tr.address,
      eth: (k) => deriveAddresses(k).eth.address,
    };
    for (const s of SCHEMES) {
      const leaf = derivePath(m, `${s.account}/0/0`);
      const k = BigInt("0x" + bytesToHex(leaf.priv!));
      expect(schemeAddress(s.id, leaf.pub), s.id).toBe(want[s.id](k));
    }
  });
});
