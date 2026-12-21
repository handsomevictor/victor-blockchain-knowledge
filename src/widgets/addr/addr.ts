// 从公钥到各种地址：本书自写的 Base58Check、Bech32/Bech32m、EIP-55 编码，以及比特币四类地址与以太坊地址。
// 安全约定：本文件不含任何私钥或已知私钥对应的地址；密钥只在运行时由调用者传入。
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";

const Point = secp256k1.Point;
const N = Point.CURVE().n;

// ---------------- Base58 / Base58Check ----------------

/** 58 个字符：数字和大小写字母，去掉了容易看混的 0、O、I、l。 */
export const B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Encode(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  let s = "";
  while (v > 0n) {
    s = B58_ALPHABET[Number(v % 58n)] + s;
    v /= 58n;
  }
  return "1".repeat(zeros) + s;
}

export function base58Decode(s: string): Uint8Array {
  let zeros = 0;
  while (zeros < s.length && s[zeros] === "1") zeros++;
  let v = 0n;
  for (const c of s) {
    const d = B58_ALPHABET.indexOf(c);
    if (d < 0) throw new Error(`字符“${c}”不在 Base58 字母表里`);
    v = v * 58n + BigInt(d);
  }
  const out: number[] = [];
  while (v > 0n) {
    out.unshift(Number(v & 0xffn));
    v >>= 8n;
  }
  return new Uint8Array([...new Array(zeros).fill(0), ...out]);
}

const sha256d = (b: Uint8Array) => sha256(sha256(b));
/** Base58Check 的校验和：SHA-256 做两次，取前 4 字节。 */
export const checksum4 = (payload: Uint8Array) => sha256d(payload).slice(0, 4);

export function base58checkEncode(payload: Uint8Array): string {
  return base58Encode(concatBytes(payload, checksum4(payload)));
}

export type B58Check = { ok: true; payload: Uint8Array } | { ok: false; reason: string };
export function base58checkDecode(s: string): B58Check {
  let raw: Uint8Array;
  try {
    raw = base58Decode(s);
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "无法解码" };
  }
  if (raw.length < 5) return { ok: false, reason: "太短，连 4 字节校验和都放不下" };
  const payload = raw.slice(0, -4), got = raw.slice(-4), want = checksum4(payload);
  if (bytesToHex(got) !== bytesToHex(want)) return { ok: false, reason: `校验和不符：末尾 4 字节是 ${bytesToHex(got)}，按前面内容重算应为 ${bytesToHex(want)}` };
  return { ok: true, payload };
}

// ---------------- Bech32 / Bech32m（BIP-173 / BIP-350） ----------------

/** 32 个字符：小写字母和数字，去掉了 1、b、i、o。 */
export const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
export type Bech32Variant = "bech32" | "bech32m";
const CONST: Record<Bech32Variant, number> = { bech32: 1, bech32m: 0x2bc830a3 };
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

export function bech32Polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = (((chk & 0x1ffffff) << 5) ^ v) >>> 0;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk = (chk ^ GEN[i]) >>> 0;
  }
  return chk;
}
export const hrpExpand = (hrp: string) => [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];

export function bech32Encode(hrp: string, data: number[], variant: Bech32Variant): string {
  const pm = bech32Polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ CONST[variant];
  const chk = Array.from({ length: 6 }, (_, i) => (pm >>> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...chk].map((d) => BECH32_CHARSET[d]).join("");
}

/** 解码并验校验和；返回 null 表示不合法。 */
export function bech32Decode(s: string): { hrp: string; data: number[]; variant: Bech32Variant } | null {
  if (s.length < 8 || s.length > 90) return null;
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return null;
  const low = s.toLowerCase();
  const pos = low.lastIndexOf("1");
  if (pos < 1 || pos + 7 > low.length) return null;
  const hrp = low.slice(0, pos);
  for (const c of hrp) if (c.charCodeAt(0) < 33 || c.charCodeAt(0) > 126) return null;
  const data: number[] = [];
  for (const c of low.slice(pos + 1)) {
    const d = BECH32_CHARSET.indexOf(c);
    if (d < 0) return null;
    data.push(d);
  }
  const pm = bech32Polymod([...hrpExpand(hrp), ...data]);
  const variant = pm === CONST.bech32 ? "bech32" : pm === CONST.bech32m ? "bech32m" : null;
  if (!variant) return null;
  return { hrp, data: data.slice(0, -6), variant };
}

/** 位宽转换：8 位一组 ↔ 5 位一组。 */
export function convertBits(data: ArrayLike<number>, from: number, to: number, pad: boolean): number[] | null {
  let acc = 0, bits = 0;
  const out: number[] = [], maxv = (1 << to) - 1;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v < 0 || v >> from) return null;
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits) out.push((acc << (to - bits)) & maxv);
  } else if (bits >= from || ((acc << (to - bits)) & maxv)) return null;
  return out;
}

/** SegWit 地址：见证版本 0 用 Bech32，版本 1–16 用 Bech32m（BIP-350）。 */
export function segwitEncode(hrp: string, version: number, program: Uint8Array): string {
  return bech32Encode(hrp, [version, ...convertBits(program, 8, 5, true)!], version === 0 ? "bech32" : "bech32m");
}

export function segwitDecode(hrp: string, addr: string): { version: number; program: Uint8Array } | null {
  const d = bech32Decode(addr);
  if (!d || d.hrp !== hrp || d.data.length < 1) return null;
  const version = d.data[0];
  if (version > 16) return null;
  if ((version === 0) !== (d.variant === "bech32")) return null;
  const prog = convertBits(d.data.slice(1), 5, 8, false);
  if (!prog || prog.length < 2 || prog.length > 40) return null;
  if (version === 0 && prog.length !== 20 && prog.length !== 32) return null;
  return { version, program: new Uint8Array(prog) };
}

// ---------------- 公钥与哈希 ----------------

/** HASH160 = RIPEMD-160(SHA-256(x))，20 字节。 */
export const hash160 = (b: Uint8Array) => ripemd160(sha256(b));

const scalarBytes = (k: bigint) => {
  const h = k.toString(16).padStart(64, "0");
  return Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));
};

/** 同一个公钥点的两种写法：未压缩 04‖x‖y（65 字节），压缩 02/03‖x（33 字节）。 */
export function publicKeys(k: bigint): { uncompressed: Uint8Array; compressed: Uint8Array } {
  if (k <= 0n || k >= N) throw new Error("私钥必须在 1 到 n − 1 之间");
  const sk = scalarBytes(k);
  return { uncompressed: secp256k1.getPublicKey(sk, false), compressed: secp256k1.getPublicKey(sk, true) };
}

/** BIP-340 的“带标签哈希”：SHA-256(SHA-256(标签) ‖ SHA-256(标签) ‖ 消息)。 */
export function taggedHash(tag: string, msg: Uint8Array): Uint8Array {
  const t = sha256(utf8ToBytes(tag));
  return sha256(concatBytes(t, t, msg));
}

const toBig = (b: Uint8Array) => BigInt("0x" + (bytesToHex(b) || "0"));
const big32 = (v: bigint) => scalarBytes(v);

/**
 * Taproot（BIP-341/86，没有脚本树时）：内部公钥 P 取 y 为偶数的那个点（只用 x 坐标），
 * 调整值 t = TapTweak 哈希(P 的 x)，输出公钥 Q = P + t·G，地址里放 Q 的 x 坐标。
 */
export function taprootTweak(compressed: Uint8Array): { internalX: bigint; tweak: bigint; outputX: bigint; outputYOdd: boolean } {
  const xOnly = compressed.slice(1, 33);
  const P = Point.fromBytes(concatBytes(new Uint8Array([2]), xOnly));
  const t = toBig(taggedHash("TapTweak", xOnly));
  if (t >= N) throw new Error("调整值超出范围（概率约 2⁻¹²⁸）");
  const Q = P.add(Point.BASE.multiply(t)).toAffine();
  return { internalX: toBig(xOnly), tweak: t, outputX: Q.x, outputYOdd: (Q.y & 1n) === 1n };
}

// ---------------- 以太坊 ----------------

/** 以太坊地址：Keccak-256(x‖y)（64 字节，不含 04 前缀）的最后 20 字节。 */
export function ethAddressLower(uncompressed: Uint8Array): string {
  return "0x" + bytesToHex(keccak_256(uncompressed.slice(1)).slice(12));
}

/** EIP-55：对小写十六进制地址（不含 0x）做 Keccak-256；第 i 个字符是字母且哈希第 i 个十六进制位 ≥ 8 时写成大写。 */
export function toChecksumAddress(addr: string): string {
  const hex = addr.replace(/^0x/i, "").toLowerCase();
  const h = bytesToHex(keccak_256(utf8ToBytes(hex)));
  return "0x" + [...hex].map((c, i) => (/[a-f]/.test(c) && parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}

// ---------------- 一把私钥的全部地址 ----------------

export type Step = { op: string; value: string };
export type AddrInfo = { address: string; steps: Step[] };
export type AllAddresses = {
  p2pkhUncompressed: AddrInfo;
  p2pkhCompressed: AddrInfo;
  p2shP2wpkh: AddrInfo;
  p2wpkh: AddrInfo;
  p2tr: AddrInfo;
  eth: AddrInfo;
};

const hx = bytesToHex;

function p2pkhSteps(pub: Uint8Array, label: string): AddrInfo {
  const h = hash160(pub);
  const payload = concatBytes(new Uint8Array([0x00]), h);
  return {
    address: base58checkEncode(payload),
    steps: [
      { op: `${label}（${pub.length} 字节）`, value: hx(pub) },
      { op: "HASH160 = RIPEMD-160(SHA-256(·))", value: hx(h) },
      { op: "前面加版本号 00", value: hx(payload) },
      { op: "校验和 = SHA-256 两次的前 4 字节", value: hx(checksum4(payload)) },
      { op: "Base58 编码（开头的 00 字节写成 1）", value: base58checkEncode(payload) },
    ],
  };
}

export function deriveAddressesFromPub(uncompressed: Uint8Array, compressed: Uint8Array): AllAddresses {
  const h = hash160(compressed);
  const redeem = concatBytes(new Uint8Array([0x00, 0x14]), h);
  const rh = hash160(redeem);
  const shPayload = concatBytes(new Uint8Array([0x05]), rh);
  const tr = taprootTweak(compressed);
  const outX = big32(tr.outputX);
  const ethLower = ethAddressLower(uncompressed);
  const kecc = keccak_256(uncompressed.slice(1));
  return {
    p2pkhUncompressed: p2pkhSteps(uncompressed, "未压缩公钥"),
    p2pkhCompressed: p2pkhSteps(compressed, "压缩公钥"),
    p2shP2wpkh: {
      address: base58checkEncode(shPayload),
      steps: [
        { op: "压缩公钥（33 字节）", value: hx(compressed) },
        { op: "HASH160", value: hx(h) },
        { op: "拼出“赎回脚本”：00 14 ‖ HASH160（= 一个 P2WPKH 锁）", value: hx(redeem) },
        { op: "对赎回脚本再做 HASH160", value: hx(rh) },
        { op: "前面加版本号 05，再 Base58Check", value: base58checkEncode(shPayload) },
      ],
    },
    p2wpkh: {
      address: segwitEncode("bc", 0, h),
      steps: [
        { op: "压缩公钥（33 字节）", value: hx(compressed) },
        { op: "HASH160", value: hx(h) },
        { op: "Bech32 编码：前缀 bc、见证版本 0（写作 q）", value: segwitEncode("bc", 0, h) },
      ],
    },
    p2tr: {
      address: segwitEncode("bc", 1, outX),
      steps: [
        { op: "内部公钥 P：只取 x 坐标（32 字节），约定 y 取偶数", value: hx(compressed.slice(1)) },
        { op: "调整值 t = TapTweak 哈希(P 的 x)", value: tr.tweak.toString(16).padStart(64, "0") },
        { op: "输出公钥 Q = P + t·G，取 Q 的 x 坐标", value: hx(outX) },
        { op: "Bech32m 编码：前缀 bc、见证版本 1（写作 p）", value: segwitEncode("bc", 1, outX) },
      ],
    },
    eth: {
      address: toChecksumAddress(ethLower),
      steps: [
        { op: "未压缩公钥去掉 04：x‖y（64 字节）", value: hx(uncompressed.slice(1)) },
        { op: "Keccak-256", value: hx(kecc) },
        { op: "取最后 20 字节，前面写 0x", value: ethLower },
        { op: "EIP-55：按地址自身的哈希把部分字母改成大写", value: toChecksumAddress(ethLower) },
      ],
    },
  };
}

export function deriveAddresses(k: bigint): AllAddresses {
  const { uncompressed, compressed } = publicKeys(k);
  return deriveAddressesFromPub(uncompressed, compressed);
}

// ---------------- 校验：输错一个字符会怎样 ----------------

export type CheckKind = "base58check" | "bech32" | "bech32m" | "eip55" | "unknown";
export type CheckResult = { ok: boolean; verified: boolean; kind: CheckKind; reason: string };

/** 判断一个字符串是不是格式正确、校验和对得上的地址。从不抛异常。 */
export function checkAddress(raw: string): CheckResult {
  const s = raw.trim();
  if (s === "") return { ok: false, verified: false, kind: "unknown", reason: "请输入一个地址" };
  if (/^0x/i.test(s)) {
    const hex = s.slice(2);
    if (!/^[0-9a-fA-F]*$/.test(hex)) return { ok: false, verified: false, kind: "eip55", reason: "0x 后面只能是十六进制字符 0–9、a–f" };
    if (hex.length !== 40) return { ok: false, verified: false, kind: "eip55", reason: `0x 后面应有 40 个十六进制字符，这里有 ${hex.length} 个` };
    if (hex === hex.toLowerCase() || hex === hex.toUpperCase())
      return { ok: true, verified: false, kind: "eip55", reason: "格式正确，但全是小写（或全是大写）就没有 EIP-55 校验：打错了也发现不了" };
    const want = toChecksumAddress(hex);
    if (want.slice(2) !== hex) return { ok: false, verified: true, kind: "eip55", reason: "大小写和地址自身的哈希对不上：很可能打错了" };
    return { ok: true, verified: true, kind: "eip55", reason: "大小写与哈希一致，EIP-55 校验通过" };
  }
  if (/^bc1/i.test(s)) {
    const d = bech32Decode(s);
    if (!d) return { ok: false, verified: true, kind: "bech32", reason: s !== s.toLowerCase() && s !== s.toUpperCase() ? "Bech32 不允许大小写混写" : "Bech32 校验和对不上（或含有 1、b、i、o 等不在字母表里的字符）" };
    const w = segwitDecode("bc", s.toLowerCase());
    if (!w) return { ok: false, verified: true, kind: d.variant, reason: d.data[0] === 0 && d.variant === "bech32m" ? "版本 0 的地址必须用 Bech32，不能用 Bech32m" : d.data[0] !== 0 && d.variant === "bech32" ? "版本 1 及以上的地址必须用 Bech32m" : "校验和对上了，但长度不符合 SegWit 地址的规则" };
    return { ok: true, verified: true, kind: d.variant, reason: `${d.variant === "bech32" ? "Bech32" : "Bech32m"} 校验和通过（见证版本 ${w.version}，${w.program.length} 字节）` };
  }
  const d = base58checkDecode(s);
  if (!d.ok) return { ok: false, verified: true, kind: "base58check", reason: d.reason };
  if (d.payload.length !== 21 || (d.payload[0] !== 0x00 && d.payload[0] !== 0x05))
    return { ok: false, verified: true, kind: "base58check", reason: "校验和对上了，但不是比特币主网的 1… 或 3… 地址格式" };
  return { ok: true, verified: true, kind: "base58check", reason: "Base58Check 校验和通过" };
}

/** 用 20 个随机字节拼出三种格式的地址（没有对应的已知私钥），给“打错字”演示用。 */
export function randomBytes20Addresses(rand: (n: number) => Uint8Array): { p2pkh: string; p2wpkh: string; eth: string } {
  const a = rand(20), b = rand(20), c = rand(20);
  return {
    p2pkh: base58checkEncode(concatBytes(new Uint8Array([0]), a)),
    p2wpkh: segwitEncode("bc", 0, b),
    eth: toChecksumAddress(hx(c)),
  };
}

/**
 * 比较改动后的地址和原地址：有几处不同，以及（恰好只改了一个字符、长度没变时）是第几个字符。
 * 只看两个字符串本身，不依赖“上一次按钮改了哪一位”，所以手动输入后也不会报错位置。
 */
export function diffSummary(original: string, text: string): { count: number; position: number | null } {
  let count = Math.abs(original.length - text.length);
  const positions: number[] = [];
  for (let i = 0; i < Math.min(original.length, text.length); i++) if (original[i] !== text[i]) positions.push(i);
  count += positions.length;
  return { count, position: original.length === text.length && positions.length === 1 ? positions[0] : null };
}

/** 把第 i 个字符换成同一字母表里的另一个字符（大小写敏感）。 */
export function mutateAt(s: string, i: number, rand: () => number): string {
  const c = s[i];
  let pool: string;
  if (/^0x/i.test(s)) pool = "0123456789abcdefABCDEF";
  else if (/^bc1/i.test(s)) pool = BECH32_CHARSET;
  else pool = B58_ALPHABET;
  const choices = [...pool].filter((x) => x !== c);
  return s.slice(0, i) + choices[Math.floor(rand() * choices.length)] + s.slice(i + 1);
}

/** 第一个可以改的位置（跳过 0x、bc1 前缀）。 */
export const editableFrom = (s: string) => (/^0x/i.test(s) ? 2 : /^bc1/i.test(s) ? 3 : 0);

/** 穷举：把每个位置换成字母表里每个其他字符，统计校验能发现几次。 */
export function exhaustiveSingleErrors(s: string): { tried: number; caught: number } {
  const pool = /^0x/i.test(s) ? "0123456789abcdefABCDEF" : /^bc1/i.test(s) ? BECH32_CHARSET : B58_ALPHABET;
  let tried = 0, caught = 0;
  for (let i = editableFrom(s); i < s.length; i++) {
    for (const c of pool) {
      if (c === s[i]) continue;
      tried++;
      if (!checkAddress(s.slice(0, i) + c + s.slice(i + 1)).ok) caught++;
    }
  }
  return { tried, caught };
}
