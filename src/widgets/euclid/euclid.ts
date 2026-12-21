// 欧几里得算法步进器的纯逻辑：辗转相除 + 回代求模逆元。

export type DivStep = { a: bigint; b: bigint; q: bigint; r: bigint }; // a = q·b + r，0 ≤ r < b
/** 回代的一行：gcd = x·lo + y·hi。j 是本行用到的除法步骤编号（从 0 起）。 */
export type BackLine = { j: number; x: bigint; lo: bigint; y: bigint; hi: bigint };

export type EuclidResult = {
  n: bigint;
  aRed: bigint;
  steps: DivStep[];
  gcd: bigint;
  back: BackLine[];
  /** 最终 gcd = x·n + y·aRed */
  x: bigint;
  y: bigint;
  inverse: bigint | null;
};

const mod = (a: bigint, n: bigint) => ((a % n) + n) % n;

export function extendedEuclid(a: bigint, n: bigint): EuclidResult {
  const aRed = mod(a, n);
  const steps: DivStep[] = [];
  let u = n, v = aRed;
  while (v !== 0n) {
    const q = u / v, r = u % v;
    steps.push({ a: u, b: v, q, r });
    u = v; v = r;
  }
  const gcd = u;
  const m = steps.length;
  if (m === 0) return { n, aRed, steps, gcd, back: [], x: 1n, y: 0n, inverse: null };

  // 初始：gcd = 0·a_{m-1} + 1·b_{m-1}（最后一步的除数就是 gcd）。
  let x = 0n, y = 1n;
  const back: BackLine[] = [];
  for (let j = m - 2; j >= 0; j--) {
    const s = steps[j];
    [x, y] = [y, x - y * s.q]; // gcd = y·a_j + (x − y·q_j)·b_j
    back.push({ j, x, lo: s.a, y, hi: s.b });
  }
  // 此时 gcd = x·n + y·aRed（m = 1 时 x = 0, y = 1，也成立）。
  return { n, aRed, steps, gcd, back, x, y, inverse: gcd === 1n ? mod(y, n) : null };
}

export type EuclidInput = { ok: true; a: bigint; n: bigint; aRed: bigint } | { ok: false; reason: string };

const MAX_DIGITS = 80;

export function parseEuclidInput(aText: string, nText: string): EuclidInput {
  const a = aText.trim(), n = nText.trim();
  if (a === "") return { ok: false, reason: "请填写 a（一个整数）。" };
  if (n === "") return { ok: false, reason: "请填写模数 n（一个至少为 2 的整数）。" };
  if (!/^-?\d+$/.test(a)) return { ok: false, reason: "a 必须是整数，例如 7 或 -3。" };
  if (!/^-?\d+$/.test(n)) return { ok: false, reason: "模数 n 必须是整数，例如 40。" };
  if (a.replace("-", "").length > MAX_DIGITS || n.replace("-", "").length > MAX_DIGITS)
    return { ok: false, reason: `数字最多 ${MAX_DIGITS} 位（够放下比特币用的 78 位大数了）。` };
  const nv = BigInt(n);
  if (nv < 2n) return { ok: false, reason: "模数 n 至少为 2。" };
  const av = BigInt(a);
  return { ok: true, a: av, n: nv, aRed: mod(av, nv) };
}
