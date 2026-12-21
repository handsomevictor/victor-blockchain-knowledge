// 雪崩效应演示的纯逻辑：真实哈希（@noble/hashes）+ 位比较。
import { sha256 } from "@noble/hashes/sha2.js";
import { keccak_256, sha3_256 } from "@noble/hashes/sha3.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type Algo = "sha256" | "sha256d" | "keccak256" | "sha3_256" | "ripemd160";

export const ALGOS: { id: Algo; label: string; bits: number; note: string }[] = [
  { id: "sha256", label: "SHA-256", bits: 256, note: "比特币的主力哈希" },
  { id: "sha256d", label: "SHA-256d", bits: 256, note: "SHA-256 做两次：比特币的区块哈希、交易 ID、Merkle 树" },
  { id: "keccak256", label: "Keccak-256", bits: 256, note: "以太坊用的版本（填充补 0x01）" },
  { id: "sha3_256", label: "SHA3-256", bits: 256, note: "NIST 标准版（填充补 0x06），与 Keccak-256 结果不同" },
  { id: "ripemd160", label: "RIPEMD-160", bits: 160, note: "比特币传统地址里用（套在 SHA-256 外面）" },
];

export function hashBytes(algo: Algo, data: Uint8Array): Uint8Array {
  switch (algo) {
    case "sha256": return sha256(data);
    case "sha256d": return sha256(sha256(data));
    case "keccak256": return keccak_256(data);
    case "sha3_256": return sha3_256(data);
    case "ripemd160": return ripemd160(data);
  }
}

/** 把文本按 UTF-8 编码成字节，再哈希。 */
export function hashText(algo: Algo, text: string): Uint8Array {
  return hashBytes(algo, utf8ToBytes(text));
}

export const toHex = (b: Uint8Array): string => bytesToHex(b);

export const utf8Length = (text: string): number => utf8ToBytes(text).length;

/** 字节 → 位（每个字节从最高位到最低位）。 */
export function toBits(b: Uint8Array): number[] {
  const out: number[] = [];
  for (const byte of b) for (let k = 7; k >= 0; k--) out.push((byte >> k) & 1);
  return out;
}

/** 逐位比较两个等长字节串，返回“这一位是否不同”。 */
export function diffBits(a: Uint8Array, b: Uint8Array): boolean[] {
  const x = toBits(a), y = toBits(b);
  return x.map((v, i) => v !== y[i]);
}

/** 逐字符比较两个十六进制串。 */
export function hexDiff(a: string, b: string): boolean[] {
  return [...a].map((c, i) => c !== b[i]);
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** 随机把一个字符换成另一个不同的字符（按 Unicode 字符计，不拆汉字）。空串变成一个字符。 */
export function mutateOneChar(text: string, rand: () => number = Math.random): string {
  const chars = [...text];
  const pick = (avoid?: string) => {
    for (;;) {
      const c = ALPHABET[Math.floor(rand() * ALPHABET.length) % ALPHABET.length];
      if (c !== avoid) return c;
    }
  };
  if (chars.length === 0) return pick();
  const i = Math.floor(rand() * chars.length) % chars.length;
  chars[i] = pick(chars[i]);
  return chars.join("");
}
