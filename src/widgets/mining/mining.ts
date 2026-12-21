// 挖矿模拟器的纯逻辑：一个玩具区块头 + 真正的 SHA-256d（@noble/hashes），逐个试 nonce。
// 玩具区块头的 6 个字段、字节顺序与比特币完全一致（80 字节，整数小端序），
// 只是“上一块哈希”“Merkle 根”是对虚构文字算出的哈希，不对应任何真实区块。
// 注意：这里的 nonce 是区块头里公开的计数器，和签名用的秘密随机数（第 6 章）不是一回事。
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type ToyHeader = {
  version: number;
  prevHash: Uint8Array; // 32 字节
  merkleRoot: Uint8Array; // 32 字节
  time: number;
  bits: number; // 紧凑编码的目标值
  nonce: number;
};

export const MIN_BITS = 1;
export const MAX_BITS = 22;

const sha256d = (b: Uint8Array) => sha256(sha256(b));

function writeU32LE(buf: Uint8Array, off: number, v: number) {
  buf[off] = v & 0xff;
  buf[off + 1] = (v >>> 8) & 0xff;
  buf[off + 2] = (v >>> 16) & 0xff;
  buf[off + 3] = (v >>> 24) & 0xff;
}

/** 按比特币的格式拼成 80 字节：版本 4 | 上一块哈希 32 | Merkle 根 32 | 时间 4 | bits 4 | nonce 4。 */
export function serializeHeader(h: ToyHeader): Uint8Array {
  const b = new Uint8Array(80);
  writeU32LE(b, 0, h.version);
  b.set(h.prevHash, 4);
  b.set(h.merkleRoot, 36);
  writeU32LE(b, 68, h.time);
  writeU32LE(b, 72, h.bits);
  writeU32LE(b, 76, h.nonce);
  return b;
}

/** 区块哈希 = 对 80 字节区块头做两次 SHA-256。 */
export function hashHeader(header80: Uint8Array): Uint8Array {
  return sha256d(header80);
}

/** 区块浏览器的显示习惯：把 32 字节倒过来写成十六进制（这样“小”的哈希开头是一串 0）。 */
export function displayHex(hash: Uint8Array): string {
  return bytesToHex(Uint8Array.from(hash).reverse());
}

/** 把哈希当作一个 256 位整数（小端序）时，最高位起有几个 0。 */
export function leadingZeroBits(hash: Uint8Array): number {
  let n = 0;
  for (let i = hash.length - 1; i >= 0; i--) {
    const v = hash[i];
    if (v === 0) { n += 8; continue; }
    return n + Math.clz32(v) - 24;
  }
  return n;
}

/** 达标 ⟺ 哈希 < 2^(256−d) ⟺ 至少 d 个前导 0 位。 */
export function meetsTarget(hash: Uint8Array, zeroBits: number): boolean {
  return leadingZeroBits(hash) >= zeroBits;
}

// ---- 目标值与 bits 紧凑编码 ----

/** bits = 1 字节指数 e + 3 字节系数 m，目标值 = m × 256^(e−3)。 */
export function fromCompact(bits: number): bigint {
  const e = bits >>> 24;
  const m = BigInt(bits & 0x007fffff);
  return e <= 3 ? m >> BigInt(8 * (3 - e)) : m << BigInt(8 * (e - 3));
}

export function toCompact(target: bigint): number {
  if (target <= 0n) return 0;
  let size = Math.ceil(target.toString(16).length / 2);
  let m = size <= 3 ? Number(target << BigInt(8 * (3 - size))) : Number(target >> BigInt(8 * (size - 3)));
  if (m & 0x00800000) { m >>>= 8; size += 1; } // 最高位是符号位，不能占用
  return ((size << 24) | m) >>> 0;
}

/** “难度 1”对应的目标值（2009 年创世时的目标值）：0xffff × 2^208。 */
export const DIFF1_TARGET = fromCompact(0x1d00ffff);

export function targetForZeroBits(d: number): bigint {
  return 1n << BigInt(256 - d);
}

/** 难度 = 难度 1 的目标值 ÷ 当前目标值。 */
export function difficultyOf(target: bigint): number {
  if (target <= 0n) return Infinity;
  return Number((DIFF1_TARGET << 64n) / target) / 2 ** 64;
}

// ---- 玩具区块头 ----

const TOY_PREV = sha256d(utf8ToBytes("玩具链：上一个区块"));
const TOY_TIME = 1_798_761_600; // 2027-01-01 00:00 UTC，玩具值

/**
 * 第 run 次挖矿用的区块头。每次换一个 extranonce（写在 coinbase 交易里），
 * Merkle 根随之改变，于是同一个 nonce 会得到完全不同的哈希。
 */
export function toyHeader(run: number, zeroBits: number): ToyHeader {
  const coinbase = utf8ToBytes(`玩具 coinbase 交易｜extranonce=${run}`);
  return {
    version: 0x20000000,
    prevHash: TOY_PREV,
    merkleRoot: sha256d(coinbase),
    time: TOY_TIME,
    bits: toCompact(targetForZeroBits(zeroBits)),
    nonce: 0,
  };
}

/** 逐个试 nonce。step(n) 最多试 n 次，便于页面分批运行、不卡住。 */
export class Miner {
  private buf: Uint8Array;
  readonly zeroBits: number;
  nonce = 0;
  tries = 0;
  lastHash: Uint8Array = new Uint8Array(32);

  constructor(header: ToyHeader, zeroBits?: number) {
    this.buf = serializeHeader({ ...header, nonce: 0 });
    // 默认从 bits 字段里读出要求的前导 0 位数
    this.zeroBits = zeroBits ?? 256 - (fromCompact(header.bits).toString(2).length - 1);
  }

  step(maxTries: number): { found: number | null } {
    const b = this.buf;
    for (let i = 0; i < maxTries; i++) {
      if (this.nonce > 0xffffffff) return { found: null }; // 32 位用完（演示里到不了）
      writeU32LE(b, 76, this.nonce);
      const h = sha256d(b);
      this.tries++;
      if (leadingZeroBits(h) >= this.zeroBits) {
        this.lastHash = h;
        return { found: this.nonce };
      }
      this.nonce++;
      if (i === maxTries - 1) this.lastHash = h;
    }
    return { found: null };
  }
}

// ---- 统计 ----

export function expectedTries(zeroBits: number): number {
  return 2 ** zeroBits;
}

/** 几何分布的尾概率：试了 k 次还没成功的概率 P(T > k) = (1 − p)^k。 */
export function geomTail(k: number, p: number): number {
  if (k === Infinity) return 0;
  return Math.exp(k * Math.log1p(-p));
}

export type Bin = { lo: number; hi: number; count: number; expected: number };

/**
 * 以平均值 mean 为单位分箱：每个箱宽 mean / perMean，共 perMean × maxMult 个箱，
 * 最后一个箱收下“更多”。expected = 理论上（几何分布，p = 1/mean）落在这个箱的次数。
 * 箱 [lo, hi) 对应 lo < T ≤ hi 的整数尝试次数。
 */
export function histogram(samples: number[], mean: number, perMean = 4, maxMult = 4): Bin[] {
  const w = mean / perMean;
  const n = perMean * maxMult;
  const p = 1 / mean;
  const bins: Bin[] = [];
  for (let i = 0; i <= n; i++) {
    const lo = i * w;
    const hi = i === n ? Infinity : (i + 1) * w;
    bins.push({ lo, hi, count: 0, expected: samples.length * (geomTail(Math.floor(lo), p) - geomTail(hi === Infinity ? Infinity : Math.floor(hi), p)) });
  }
  for (const s of samples) {
    const i = Math.min(n, Math.ceil(s / w) - 1);
    bins[Math.max(0, i)].count++;
  }
  return bins;
}

export function sampleStats(xs: number[]): { n: number; mean: number; median: number; max: number } {
  if (xs.length === 0) return { n: 0, mean: 0, median: 0, max: 0 };
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { n: s.length, mean: s.reduce((a, b) => a + b, 0) / s.length, median, max: s[s.length - 1] };
}

export function validateZeroBits(d: number): string | null {
  if (!Number.isFinite(d) || !Number.isInteger(d)) return "请输入整数。";
  if (d < MIN_BITS || d > MAX_BITS) return `请输入 ${MIN_BITS}–${MAX_BITS} 之间的整数：再大，浏览器要算很久。真实比特币如今约要求 79 个 0。`;
  return null;
}
