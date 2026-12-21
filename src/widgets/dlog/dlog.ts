// 离散对数演示的纯逻辑：快速幂（正向）与暴力搜索（反向）。

/** 每个位数取“小于 2^bits 的最大安全素数” p = 2q + 1（q 也是质数），g 是生成元。由测试验证。 */
export const PRIMES: { bits: number; p: bigint; g: bigint }[] = [
  { bits: 8, p: 227n, g: 2n },
  { bits: 12, p: 4079n, g: 11n },
  { bits: 16, p: 65267n, g: 2n },
  { bits: 20, p: 1048343n, g: 5n },
  { bits: 24, p: 16776899n, g: 2n },
  { bits: 32, p: 4294967087n, g: 5n },
  { bits: 48, p: 281474976705359n, g: 13n },
  { bits: 64, p: 18446744073709550147n, g: 2n },
  { bits: 96, p: 79228162514264337593543946887n, g: 5n },
  { bits: 128, p: 340282366920938463463374607431768196007n, g: 5n },
  { bits: 192, p: 6277101735386680763835789423207666416102355444464034471683n, g: 2n },
  { bits: 256, p: 115792089237316195423570985008687907853269984665640564039457584007913129603823n, g: 5n },
];

/** 浏览器里真跑暴力搜索的上限（p < 2^24，乘积 < 2^48，用普通 Number 也不会失精度）。 */
export const BRUTE_MAX_BITS = 24;

/** 平方-乘法（从最高位往下）。返回结果与所用的平方次数、额外乘法次数。 */
export function modPow(base: bigint, exp: bigint, m: bigint): { value: bigint; squarings: number; multiplies: number } {
  if (exp === 0n) return { value: 1n % m, squarings: 0, multiplies: 0 };
  const bits = exp.toString(2);
  const b = ((base % m) + m) % m;
  let v = b, squarings = 0, multiplies = 0;
  for (let i = 1; i < bits.length; i++) {
    v = (v * v) % m; squarings++;
    if (bits[i] === "1") { v = (v * b) % m; multiplies++; }
  }
  return { value: v, squarings, multiplies };
}

function powNum(g: number, e: number, p: number): number {
  let r = 1, b = g % p;
  while (e > 0) {
    if (e & 1) r = (r * b) % p;
    b = (b * b) % p;
    e = Math.floor(e / 2);
  }
  return r;
}

/** 从 x = from 开始逐个试 g^x ≡ y (mod p)，最多试 count 个。p 需小于 2^26。 */
export function bruteForceChunk(g: number, y: number, p: number, from: number, count: number): { found: number | null; next: number } {
  let v = powNum(g, from, p);
  for (let x = from; x < from + count; x++) {
    if (v === y) return { found: x, next: x + 1 };
    v = (v * g) % p;
  }
  return { found: null, next: from + count };
}

/** 散点：横轴 x/(p−1)，纵轴 (g^x mod p)/p。p 小时取全部 x，p 大时均匀取 n 个。 */
export function scatter(g: bigint, p: bigint, n: number): { x: number; y: number }[] {
  const total = p - 1n;
  const xs: bigint[] = [];
  if (total <= BigInt(n)) for (let x = 1n; x <= total; x++) xs.push(x);
  else for (let i = 0; i < n; i++) xs.push(1n + (BigInt(i) * (total - 1n)) / BigInt(n - 1));
  const ratio = (a: bigint, b: bigint) => (total <= 1_000_000n ? Number(a) / Number(b) : Number((a * 1_000_000n) / b) / 1_000_000);
  return xs.map((x) => ({ x: ratio(x, total), y: ratio(modPow(g, x, p).value, p) }));
}

const trim = (s: string) => (s.includes(".") && !s.includes("e") ? s.replace(/\.?0+$/, "") : s);
const group = (v: number) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const sig2 = (v: number) => (v >= 100 ? group(v) : trim(v.toPrecision(2)));

function sci(v: number): string {
  const e = Math.floor(Math.log10(v));
  let m = v / 10 ** e;
  let ee = e;
  if (Number(m.toFixed(1)) >= 10) { m /= 10; ee += 1; }
  return `${trim(m.toFixed(1))} × 10^${ee}`;
}

/** 次数：小于一千万直接写出（三位一空格），否则写成 a × 10^b。 */
export function formatCount(v: number): string {
  return v < 1e7 ? group(v) : sci(v);
}

const YEAR_S = 365.25 * 24 * 3600;

/** 把“多少年”写成人话：秒 / 分钟 / 小时 / 天 / 年 / a × 10^b 年。 */
export function formatYears(years: number): string {
  const s = years * YEAR_S;
  if (s < 1e-3) return "不到 1 毫秒";
  if (s < 60) return `${sig2(s)} 秒`;
  if (s < 3600) return `${sig2(s / 60)} 分钟`;
  if (s < 86400) return `${sig2(s / 3600)} 小时`;
  if (years < 1) return `${sig2(s / 86400)} 天`;
  if (years < 1e4) return `${years < 100 ? sig2(years) : group(years)} 年`;
  return `${sci(years)} 年`;
}
