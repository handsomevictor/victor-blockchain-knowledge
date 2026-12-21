// 有限域 F_p 上的椭圆曲线 y² = x³ + ax + b（BigInt，精确计算）。玩具曲线与 secp256k1 共用这一套代码。

export type Curve = { p: bigint; a: bigint; b: bigint };
/** null 表示无穷远点 O。 */
export type Pt = { x: bigint; y: bigint } | null;

export const mod = (a: bigint, m: bigint) => ((a % m) + m) % m;

/** 模逆元（扩展欧几里得，第 2.2 节）。 */
export function modInv(a: bigint, m: bigint): bigint {
  let r0 = mod(a, m), r1 = m, s0 = 1n, s1 = 0n;
  if (r0 === 0n) throw new Error("0 没有模逆元");
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  if (r0 !== 1n) throw new Error("不互素，没有模逆元");
  return mod(s0, m);
}

export function onCurve(c: Curve, P: Pt): boolean {
  if (!P) return true;
  return mod(P.y * P.y - (P.x * P.x * P.x + c.a * P.x + c.b), c.p) === 0n;
}

/** 列出全部（有限）点，按 x、y 排序。只用于小 p。 */
export function points(c: Curve): { x: bigint; y: bigint }[] {
  const p = Number(c.p);
  const roots = new Map<number, number[]>();
  for (let y = 0; y < p; y++) {
    const s = (y * y) % p;
    (roots.get(s) ?? roots.set(s, []).get(s)!).push(y);
  }
  const out: { x: bigint; y: bigint }[] = [];
  for (let x = 0; x < p; x++) {
    const rhs = Number(mod(BigInt(x) ** 3n + c.a * BigInt(x) + c.b, c.p));
    for (const y of roots.get(rhs) ?? []) out.push({ x: BigInt(x), y: BigInt(y) });
  }
  return out;
}

export function neg(c: Curve, P: Pt): Pt {
  return P ? { x: P.x, y: mod(-P.y, c.p) } : null;
}

export type AddSteps = {
  kind: "identity" | "vertical" | "chord" | "tangent";
  P: Pt;
  Q: Pt;
  /** 斜率 λ = num / den = num · inv (mod p) */
  num?: bigint;
  den?: bigint;
  inv?: bigint;
  lambda?: bigint;
  sum: Pt;
};

/** 点加法，并记下每一步（给组件显示）。公式与实数时完全相同，只是除法换成乘模逆元。 */
export function addSteps(c: Curve, P: Pt, Q: Pt): AddSteps {
  if (!P) return { kind: "identity", P, Q, sum: Q };
  if (!Q) return { kind: "identity", P, Q, sum: P };
  const p = c.p;
  let num: bigint, den: bigint, kind: "chord" | "tangent";
  if (P.x === Q.x) {
    if (mod(P.y + Q.y, p) === 0n) return { kind: "vertical", P, Q, sum: null };
    num = mod(3n * P.x * P.x + c.a, p);
    den = mod(2n * P.y, p);
    kind = "tangent";
  } else {
    num = mod(Q.y - P.y, p);
    den = mod(Q.x - P.x, p);
    kind = "chord";
  }
  const inv = modInv(den, p);
  const lambda = mod(num * inv, p);
  const x3 = mod(lambda * lambda - P.x - Q.x, p);
  const y3 = mod(lambda * (P.x - x3) - P.y, p);
  return { kind, P, Q, num, den, inv, lambda, sum: { x: x3, y: y3 } };
}

export const add = (c: Curve, P: Pt, Q: Pt): Pt => addSteps(c, P, Q).sum;

/** “直线”y ≡ λx + c (mod p) 上的全部 p 个格点（竖直线时是 x = x₁ 上的全部点）。 */
export function linePoints(c: Curve, s: AddSteps): { x: bigint; y: bigint }[] {
  const out: { x: bigint; y: bigint }[] = [];
  if (!s.P || !s.Q || s.kind === "identity") return out;
  if (s.kind === "vertical") {
    for (let y = 0n; y < c.p; y++) out.push({ x: s.P.x, y });
    return out;
  }
  const c0 = mod(s.P.y - s.lambda! * s.P.x, c.p);
  for (let x = 0n; x < c.p; x++) out.push({ x, y: mod(s.lambda! * x + c0, c.p) });
  return out;
}

export type MulStep = { op: "start" | "double" | "add"; k: bigint; point: Pt };
export type MulTrace = { steps: MulStep[]; doublings: number; additions: number; result: Pt };

/** 倍加法（double-and-add），从 k 的二进制最高位往下读：每读一位先加倍，读到 1 再加一次 G。 */
export function mulTrace(c: Curve, k: bigint, G: Pt): MulTrace {
  if (k <= 0n || !G) return { steps: [], doublings: 0, additions: 0, result: null };
  const bits = k.toString(2);
  let R: Pt = G, kk = 1n, doublings = 0, additions = 0;
  const steps: MulStep[] = [{ op: "start", k: 1n, point: G }];
  for (let i = 1; i < bits.length; i++) {
    R = add(c, R, R); kk *= 2n; doublings++;
    steps.push({ op: "double", k: kk, point: R });
    if (bits[i] === "1") {
      R = add(c, R, G); kk += 1n; additions++;
      steps.push({ op: "add", k: kk, point: R });
    }
  }
  return { steps, doublings, additions, result: R };
}

export const mul = (c: Curve, k: bigint, G: Pt): Pt => mulTrace(c, k, G).result;

export type Toy = { name: string; c: Curve; G: { x: bigint; y: bigint }; n: bigint };

/** 玩具曲线：都是 y² = x³ + 7（和比特币同形），点数（含 O）都是质数，所以 h = 1。由测试逐一验证。 */
export const TOY_CURVES: Toy[] = [
  { name: "F₁₃", c: { p: 13n, a: 0n, b: 7n }, G: { x: 7n, y: 5n }, n: 7n },
  { name: "F₄₃", c: { p: 43n, a: 0n, b: 7n }, G: { x: 2n, y: 12n }, n: 31n },
  { name: "F₉₇", c: { p: 97n, a: 0n, b: 7n }, G: { x: 1n, y: 28n }, n: 79n },
  { name: "F₁₆₃", c: { p: 163n, a: 0n, b: 7n }, G: { x: 2n, y: 34n }, n: 139n },
];
