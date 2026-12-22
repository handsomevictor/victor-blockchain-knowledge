// Lamport 一次性签名的玩具版。真实方案：摘要 256 位、每个秘密数 256 位；这里：摘要 16 位、秘密数是 0–9999 的“玩具秘密数”。
// 玩具参数一秒钟就能穷举，只用来看清结构，不能保护任何东西。秘密数在浏览器里随机产生，不保存、不上传。
import { sha256 } from "@noble/hashes/sha2.js";

export const BITS = 16;
const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** 消息摘要：SHA-256 的前 16 位。 */
export function digestBits(message: string): number[] {
  const h = sha256(enc.encode(message)), v = h[0] * 256 + h[1];
  return Array.from({ length: BITS }, (_, i) => (v >> (BITS - 1 - i)) & 1);
}
/** 玩具哈希：把位置一起算进去，取 SHA-256 的前 4 字节。 */
export const toyHash = (i: number, bit: number, secret: number) => hex(sha256(enc.encode(`${i}/${bit}/${secret}`))).slice(0, 8);

export type Pair<T> = [T, T];
export type Keys = { secret: Pair<number>[]; pub: Pair<string>[] };
/** rand() 返回 0–9999 的整数。 */
export function keygen(rand: () => number): Keys {
  const secret = Array.from({ length: BITS }, (): Pair<number> => [rand(), rand()]);
  return { secret, pub: secret.map(([x, y], i) => [toyHash(i, 0, x), toyHash(i, 1, y)]) };
}

export const sign = (k: Keys, bits: number[]) => bits.map((b, i) => k.secret[i][b]);
export const verify = (pub: Keys["pub"], bits: number[], sig: number[]) =>
  sig.length === BITS && bits.length === BITS && bits.every((b, i) => toyHash(i, b, sig[i]) === pub[i][b]);

export type Known = Pair<number | null>[];
/** 旁观者从已公开的签名里收集到的秘密数。 */
export function known(signed: { bits: number[]; sig: number[] }[]): Known {
  const k: Known = Array.from({ length: BITS }, () => [null, null]);
  for (const s of signed) s.bits.forEach((b, i) => { k[i][b] = s.sig[i]; });
  return k;
}
/** 想伪造这个摘要，还缺哪几列（从 0 数）。 */
export const missing = (k: Known, bits: number[]) => bits.flatMap((b, i) => (k[i][b] === null ? [i] : []));
export const forge = (k: Known, bits: number[]): number[] | null => (missing(k, bits).length ? null : bits.map((b, i) => k[i][b]!));
/** 能伪造多少种摘要：每列已打开的格子数相乘。 */
export const forgeable = (k: Known) => k.reduce((n, p) => n * p.filter((x) => x !== null).length, 1);

/** 签过 k 条随机消息后，再随机挑一个摘要，恰好能伪造的概率 (1 − 2^−k)^n。 */
export const chance = (k: number, n = BITS) => (1 - 2 ** -k) ** n;
/** 平均要试多少条消息才碰到一条能伪造的，写成 2 的几次方。 */
export const workBits = (k: number, n: number) => -n * Math.log2(1 - 2 ** -k);

/** 依次试“付给骗子 1 元、2 元……”，找第一条能伪造的。 */
export function findForgery(k: Known, signed: string[], limit: number): { message: string; sig: number[]; tries: number } | null {
  for (let i = 1; i <= limit; i++) {
    const message = `付给骗子 ${i} 元`;
    if (signed.includes(message)) continue;
    const sig = forge(k, digestBits(message));
    if (sig) return { message, sig, tries: i };
  }
  return null;
}

const ONE = "旁观者手里的数，只够拼出摘要完全相同的消息：65,536 种摘要里的 1 种。";
export function notes(msgs: string[], k: Known): string[] {
  if (!msgs.length) return ["还没签名：32 个格子全是关着的。外人只看得到每个格子的哈希。"];
  const both = k.filter((p) => p[0] !== null && p[1] !== null).length;
  if (both === 0) return [
    msgs.length === 1 ? "签了 1 条消息：每一列打开一个格子，一共公开了 16 个，还有 16 个关着。"
      : `签了 ${msgs.length} 条消息，但摘要完全相同，打开的是同样的 16 个格子，没有多泄露。`,
    ONE,
  ];
  return [
    `签了 ${msgs.length} 条消息：一共公开了 ${BITS + both} 个，还有 ${BITS - both} 个关着。有 ${both} 列两个格子都打开了。`,
    `在这些列上，旁观者想填 0 就填 0，想填 1 就填 1，能拼出 ${forgeable(k).toLocaleString("en-US")} 种摘要（65,536 种里）。这把钥匙不能再用了。`,
  ];
}

/** 默认的两条示例消息：摘要有 8 位不同，正好是平均水平。 */
export const EXAMPLES = ["付给小明 10 元", "付给小红 65 元"];
export const MAX_MESSAGE = 40;
export function checkMessage(t: string): string | null {
  if (!t.trim()) return "请先写一条消息。";
  return t.length > MAX_MESSAGE ? `消息请不要超过 ${MAX_MESSAGE} 个字。` : null;
}

export const WARN = "玩具演示：摘要只有 16 位，“玩具秘密数”只有 0–9999，一秒就能猜光。数字由你的浏览器随机产生，不保存、不上传，不能用于任何真实资产。";
export const legend = (forged: boolean) => `每列上格管 0，下格管 1。灰色 #：关着，只公开了哈希。橙色：打开了。红色：两格都打开了。粗框：${forged ? "伪造签名" : "最近一次签名"}用到的格子。`;

export type Box = { half: number; text: string; open: boolean; both: boolean; now: boolean };
/** 画出来的 16 列：上格是 0，下格是 1。used 是当前那份签名的摘要，用来画粗框。 */
export const columns = (k: Known, pub: Keys["pub"] | null, used: number[] | null): { title: string; cells: Box[] }[] =>
  k.map((pair, i) => ({
    title: `第 ${i + 1} 位`,
    cells: pair.map((v, half) => ({
      half,
      text: v !== null ? String(v).padStart(4, "0") : pub ? `#${pub[i][half].slice(0, 4)}` : "····",
      open: v !== null, both: pair[0] !== null && pair[1] !== null, now: v !== null && used?.[i] === half,
    })),
  }));

export const TRIES = 500;
/** 扮演旁观者：依次试 TRIES 条消息，报告结果。 */
export function attack(pub: Keys["pub"], k: Known, signed: string[]): { ok: boolean; bits: number[]; text: string } {
  const f = findForgery(k, signed, TRIES);
  if (!f) {
    const bits = digestBits("付给骗子 1 元");
    return { ok: false, bits, text: `试了 ${TRIES} 条“付给骗子 N 元”，没有一条能拼出来。例如“付给骗子 1 元”还缺 ${missing(k, bits).length} 个没公开的数。` };
  }
  const bits = digestBits(f.message);
  return { ok: true, bits, text: `试到第 ${f.tries} 条时成功：“${f.message}”。它需要的 16 个数全都公开过，验证结果：${verify(pub, bits, f.sig) ? "通过" : "不通过"}。主人从没签过这条消息。` };
}
