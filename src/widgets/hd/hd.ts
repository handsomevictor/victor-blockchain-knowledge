// HD 钱包：本书自写的 BIP-39（助记词 → 种子）与 BIP-32（种子 → 树状派生）。
// 安全约定：本文件不含任何助记词、种子、私钥或扩展密钥；它们只在运行时由调用者传入。
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { hmac } from "@noble/hashes/hmac.js";
import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { hash160, base58checkEncode, deriveAddressesFromPub } from "../addr/addr";

const Point = secp256k1.Point;
const N = Point.CURVE().n;
export const HARDENED = 0x80000000;

// ---------------- BIP-39 ----------------

/** 熵 ENT 位 → 校验 ENT/32 位 → (ENT + CS)/11 个词；最后一个词里有 11 − CS 位熵。 */
export function mnemonicShape(ent: number) {
  const cs = ent / 32;
  return { ent, cs, words: (ent + cs) / 11, lastEntropyBits: 11 - cs };
}

const bits = (b: Uint8Array) => [...b].map((x) => x.toString(2).padStart(8, "0")).join("");

export function entropyToWords(entropy: Uint8Array, wordlist: readonly string[]): string[] {
  if (![16, 20, 24, 28, 32].includes(entropy.length)) throw new Error("熵必须是 128、160、192、224 或 256 位");
  const cs = entropy.length * 8 / 32;
  const all = bits(entropy) + bits(sha256(entropy)).slice(0, cs);
  return all.match(/.{11}/g)!.map((b) => wordlist[parseInt(b, 2)]);
}

/** 把词换回比特串，拆成“熵”和“校验位”两段。词不在词表或个数不对时返回 null。 */
export function wordsToBits(words: string[], wordlist: readonly string[]): { indices: number[]; entropyBits: string; checksumBits: string } | null {
  if (![12, 15, 18, 21, 24].includes(words.length)) return null;
  const indices = words.map((w) => wordlist.indexOf(w));
  if (indices.some((i) => i < 0)) return null;
  const all = indices.map((i) => i.toString(2).padStart(11, "0")).join("");
  const ent = (all.length * 32) / 33;
  return { indices, entropyBits: all.slice(0, ent), checksumBits: all.slice(ent) };
}

const bitsToBytes = (s: string) => Uint8Array.from(s.match(/.{8}/g)!.map((b) => parseInt(b, 2)));

export function checksumOk(words: string[], wordlist: readonly string[]): boolean {
  const b = wordsToBits(words, wordlist);
  if (!b) return false;
  return bits(sha256(bitsToBytes(b.entropyBits))).slice(0, b.checksumBits.length) === b.checksumBits;
}

/** 前面的词固定时，词表里有多少个词能当合法的最后一个词。 */
export function validLastWordCount(first: string[], wordlist: readonly string[]): number {
  return wordlist.filter((w) => checksumOk([...first, w], wordlist)).length;
}

/** 种子 = PBKDF2-HMAC-SHA512(助记词, "mnemonic" + 口令, 2048 轮)，64 字节。 */
export function mnemonicToSeed(mnemonic: string, passphrase = ""): Uint8Array {
  return pbkdf2(sha512, utf8ToBytes(mnemonic.normalize("NFKD")), utf8ToBytes(("mnemonic" + passphrase).normalize("NFKD")), { c: 2048, dkLen: 64 });
}

// ---------------- BIP-32 ----------------

export type ExtKey = { priv: Uint8Array | null; pub: Uint8Array; chain: Uint8Array; depth: number; index: number; parentFp: number };

const toBig = (b: Uint8Array) => BigInt("0x" + bytesToHex(b));
const to32 = (v: bigint) => Uint8Array.from(v.toString(16).padStart(64, "0").match(/../g)!.map((x) => parseInt(x, 16)));
const ser32 = (i: number) => new Uint8Array([(i >>> 24) & 255, (i >>> 16) & 255, (i >>> 8) & 255, i & 255]);
const pubOf = (priv: Uint8Array) => secp256k1.getPublicKey(priv, true);
const fingerprint = (pub: Uint8Array) => {
  const h = hash160(pub);
  return ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
};

/** 主密钥：I = HMAC-SHA512(键 "Bitcoin seed", 种子)；左 32 字节是主私钥，右 32 字节是链码。 */
export function masterFromSeed(seed: Uint8Array): ExtKey {
  const I = hmac(sha512, utf8ToBytes("Bitcoin seed"), seed);
  const k = toBig(I.slice(0, 32));
  if (k === 0n || k >= N) throw new Error("这个种子得到的主私钥无效（概率约 2⁻¹²⁸），请换一个");
  const priv = I.slice(0, 32);
  return { priv, pub: pubOf(priv), chain: I.slice(32), depth: 0, index: 0, parentFp: 0 };
}

/**
 * 子密钥：I = HMAC-SHA512(链码, 数据 ‖ 序号)。
 * 普通（非硬化）：数据 = 父公钥 → 只有公钥也能算出子公钥。
 * 硬化（序号 ≥ 2³¹）：数据 = 00 ‖ 父私钥 → 必须有私钥。
 * 子私钥 = (I 左半 + 父私钥) mod n；子公钥 = I 左半 · G + 父公钥；子链码 = I 右半。
 */
export function deriveChild(parent: ExtKey, index: number): ExtKey {
  if (!Number.isInteger(index) || index < 0 || index > 0xffffffff) throw new Error("序号必须是 0 到 2³² − 1 的整数");
  const hardened = index >= HARDENED;
  if (hardened && !parent.priv) throw new Error("做不到：硬化派生要用父私钥，只有扩展公钥（xpub）算不出来");
  const data = hardened ? concatBytes(new Uint8Array([0]), parent.priv!, ser32(index)) : concatBytes(parent.pub, ser32(index));
  const I = hmac(sha512, parent.chain, data);
  const il = toBig(I.slice(0, 32));
  if (il >= N) throw new Error("这个序号恰好无效（概率约 2⁻¹²⁸），请跳过它用下一个");
  const base = { chain: I.slice(32), depth: parent.depth + 1, index, parentFp: fingerprint(parent.pub) };
  if (parent.priv) {
    const k = (il + toBig(parent.priv)) % N;
    if (k === 0n) throw new Error("这个序号恰好无效，请用下一个");
    const priv = to32(k);
    return { ...base, priv, pub: pubOf(priv) };
  }
  const P = Point.BASE.multiply(il).add(Point.fromBytes(parent.pub));
  return { ...base, priv: null, pub: P.toBytes(true) };
}

export function parsePath(path: string): number[] {
  const parts = path.trim().split("/");
  if (parts[0] !== "m") throw new Error("路径必须以 m 开头，例如 m/84'/0'/0'/0/0");
  return parts.slice(1).map((p) => {
    const m = p.match(/^(\d+)(['h]?)$/);
    if (!m) throw new Error(`路径里的“${p}”不是合法的一层（应是数字，硬化的在后面加 '）`);
    const n = Number(m[1]);
    if (n >= HARDENED) throw new Error(`路径里的“${p}”太大（每层序号要小于 2³¹）`);
    return m[2] ? n + HARDENED : n;
  });
}

export const formatPath = (idx: number[]) => ["m", ...idx.map((i) => (i >= HARDENED ? `${i - HARDENED}'` : String(i)))].join("/");

export function derivePath(root: ExtKey, path: string): ExtKey {
  return parsePath(path).reduce(deriveChild, root);
}

/** 去掉私钥，只留公钥和链码（即“扩展公钥”）。 */
export const neuter = (k: ExtKey): ExtKey => ({ ...k, priv: null });

/** xpub 序列化：版本 0488B21E ‖ 深度 ‖ 父指纹 ‖ 序号 ‖ 链码 ‖ 公钥，再 Base58Check。 */
export function serializeXpub(k: ExtKey): string {
  return base58checkEncode(concatBytes(
    new Uint8Array([0x04, 0x88, 0xb2, 0x1e, k.depth]),
    ser32(k.parentFp), ser32(k.index), k.chain, k.pub,
  ));
}

// ---------------- 常见派生方案 ----------------

export type SchemeId = "bip44" | "bip49" | "bip84" | "bip86" | "eth";
export const SCHEMES: { id: SchemeId; name: string; account: string; purpose: string; coin: string; addr: string }[] = [
  { id: "bip84", name: "BIP-84 比特币 bc1q…", account: "m/84'/0'/0'", purpose: "84'：原生 SegWit（P2WPKH）", coin: "0'：比特币", addr: "bc1q…" },
  { id: "bip86", name: "BIP-86 比特币 bc1p…", account: "m/86'/0'/0'", purpose: "86'：Taproot（P2TR）", coin: "0'：比特币", addr: "bc1p…" },
  { id: "bip49", name: "BIP-49 比特币 3…", account: "m/49'/0'/0'", purpose: "49'：嵌套 SegWit（P2SH-P2WPKH）", coin: "0'：比特币", addr: "3…" },
  { id: "bip44", name: "BIP-44 比特币 1…", account: "m/44'/0'/0'", purpose: "44'：传统（P2PKH）", coin: "0'：比特币", addr: "1…" },
  { id: "eth", name: "以太坊 0x…", account: "m/44'/60'/0'", purpose: "44'：BIP-44 结构", coin: "60'：以太坊", addr: "0x…" },
];

/** 给一个压缩公钥，按方案生成对应的地址。 */
export function schemeAddress(id: SchemeId, pub: Uint8Array): string {
  const P = Point.fromBytes(pub);
  const a = deriveAddressesFromPub(P.toBytes(false), pub);
  switch (id) {
    case "bip44": return a.p2pkhCompressed.address;
    case "bip49": return a.p2shP2wpkh.address;
    case "bip84": return a.p2wpkh.address;
    case "bip86": return a.p2tr.address;
    case "eth": return a.eth.address;
  }
}
