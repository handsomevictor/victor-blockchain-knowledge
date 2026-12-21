// 椭圆曲线离散对数演示：在玩具曲线上，已知 Q = kG，找回 k。
// 用普通 Number 计算：p < 2²⁶，乘积 < 2⁵²，不会失精度。

export type NPt = [number, number] | null;
export type NCurve = { p: number; n: number; G: [number, number] };

/** 都是 y² = x³ + 7，群的大小 n 是质数（h = 1）。n 从 79 到约 6700 万，共 7 档（中间几档相邻约差 16 倍）。由测试逐一验证。 */
export const RACE_CURVES: NCurve[] = [
  { p: 97, n: 79, G: [1, 28] },
  { p: 211, n: 199, G: [3, 33] },
  { p: 3931, n: 4021, G: [4, 1427] },
  { p: 65419, n: 64921, G: [3, 16991] },
  { p: 1048549, n: 1050523, G: [2, 277215] },
  { p: 16777213, n: 16770451, G: [6, 7827705] },
  { p: 67108753, n: 67110601, G: [1, 23734851] },
];

const md = (a: number, m: number) => ((a % m) + m) % m;

export function invN(a: number, m: number): number {
  let r0 = md(a, m), r1 = m, s0 = 1, s1 = 0;
  if (r0 === 0) throw new Error("0 没有模逆元");
  while (r1 !== 0) {
    const q = Math.floor(r0 / r1);
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  return md(s0, m);
}

export function addN(c: NCurve, P: NPt, Q: NPt): NPt {
  if (!P) return Q;
  if (!Q) return P;
  const p = c.p;
  let l: number;
  if (P[0] === Q[0]) {
    if ((P[1] + Q[1]) % p === 0) return null;
    l = (md(3 * ((P[0] * P[0]) % p), p) * invN(2 * P[1], p)) % p;
  } else {
    l = (md(Q[1] - P[1], p) * invN(md(Q[0] - P[0], p), p)) % p;
  }
  const x3 = md((l * l) % p - P[0] - Q[0], p);
  const y3 = md((l * md(P[0] - x3, p)) % p - P[1], p);
  return [x3, y3];
}

export function mulN(c: NCurve, k: number, P: NPt): NPt {
  let R: NPt = null;
  if (k <= 0 || !P) return null;
  for (const bit of k.toString(2)) {
    R = addN(c, R, R);
    if (bit === "1") R = addN(c, R, P);
  }
  return R;
}

const same = (A: NPt, B: NPt) => (A === null ? B === null : B !== null && A[0] === B[0] && A[1] === B[1]);

/** 暴力：从 R = kG 开始，逐个比较、再加一个 G，最多 count 次。 */
export function bruteForceChunk(c: NCurve, Q: NPt, st: { R: NPt; k: number }, count: number): { found: number | null; state: { R: NPt; k: number } } {
  let { R, k } = st;
  for (let i = 0; i < count && k <= c.n; i++) {
    if (same(R, Q)) return { found: k, state: { R, k } };
    R = addN(c, R, c.G);
    k++;
  }
  return { found: null, state: { R, k } };
}

/**
 * Pollard rho（教学版）：按点的坐标把它分进 16 个“岔路口”之一，每个岔路口加上一个固定的 cG + dQ，
 * 一路记下 (a, b)，使当前点 = aG + bQ。走到以前走过的点（碰撞，生日悖论）时：
 * aG + bQ = a′G + b′Q ⇒ k = (a − a′)/(b′ − b) mod n。
 * 为了好懂，这里用一张表记住走过的点；实际的 rho 用“龟兔赛跑”等办法省内存，步数同样约 √n。
 */
export function rho(c: NCurve, Q: NPt, rnd: () => number = Math.random): { k: number; steps: number; restarts: number } {
  const n = c.n, R = 16;
  const ri = () => Math.floor(rnd() * n);
  const mm = (x: number, y: number) => {
    // x·y mod n，n 可能略大于 2²⁶：拆成两半避免超过 2⁵³
    const hi = Math.floor(y / 65536), lo = y % 65536;
    return (((x * hi) % n) * 65536 + x * lo) % n;
  };
  let steps = 0, restarts = 0;
  for (;;) {
    const cs = Array.from({ length: R }, ri), ds = Array.from({ length: R }, ri);
    const M = cs.map((cc, j) => addN(c, mulN(c, cc, c.G), mulN(c, ds[j], Q)));
    let a = ri(), b = ri();
    let X = addN(c, mulN(c, a, c.G), mulN(c, b, Q));
    const seen = new Map<number, [number, number]>();
    for (;;) {
      if (X === null) {
        if (b !== 0) { const k = md(mm(n - a, invN(b, n)), n); if (same(mulN(c, k, c.G), Q)) return { k, steps, restarts }; }
        break;
      }
      const key = X[0] * c.p + X[1];
      const prev = seen.get(key);
      if (prev) {
        const db = md(prev[1] - b, n);
        if (db !== 0) {
          const k = mm(md(a - prev[0], n), invN(db, n));
          if (same(mulN(c, k, c.G), Q)) return { k: k === 0 ? n : k, steps, restarts };
        }
        break;
      }
      seen.set(key, [a, b]);
      const j = (X[0] ^ (X[0] >>> 7) ^ X[1]) & (R - 1);
      X = addN(c, X, M[j]);
      a = (a + cs[j]) % n;
      b = (b + ds[j]) % n;
      steps++;
    }
    restarts++;
  }
}
