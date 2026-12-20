// 模运算钟表组件的纯逻辑部分。

/** a mod n，结果总在 [0, n) 内（负数也一样）。 */
export function mod(a: bigint, n: bigint): bigint {
  const r = a % n;
  return r < 0n ? r + n : r;
}

export type ModulusResult = { ok: true; n: bigint } | { ok: false; reason: string };
export type OperandResult = { ok: true; v: bigint } | { ok: false; reason: string };

const MAX_MODULUS = 10000n;

export function validateModulus(input: string): ModulusResult {
  const s = input.trim();
  if (!/^-?\d+$/.test(s)) return { ok: false, reason: "模数必须是整数，例如 12。" };
  const n = BigInt(s);
  if (n < 2n) return { ok: false, reason: "模数至少为 2（模 1 时所有数都等于 0，钟面上只有一个点）。" };
  if (n > MAX_MODULUS) return { ok: false, reason: `为了能画在钟面上，模数最大取 ${MAX_MODULUS}。` };
  return { ok: true, n };
}

export function validateOperand(input: string): OperandResult {
  const s = input.trim();
  if (!/^-?\d{1,30}$/.test(s)) return { ok: false, reason: "请输入一个整数（可以是负数，最多 30 位）。" };
  return { ok: true, v: BigInt(s) };
}

/** 指针从 a 出发、一格一格走 b 步时经过的刻度（含起点）。步数超过 max 时返回 null（只能直接跳到结果）。 */
export function walkPositions(a: bigint, b: bigint, n: bigint, max = 60): number[] | null {
  const steps = b < 0n ? -b : b;
  if (steps > BigInt(max)) return null;
  const dir = b < 0n ? -1n : 1n;
  const out: number[] = [];
  let p = mod(a, n);
  out.push(Number(p));
  for (let i = 0n; i < steps; i++) {
    p = mod(p + dir, n);
    out.push(Number(p));
  }
  return out;
}

/** 公式里的运算数：负数加括号，如 (-3)。 */
export function texOperand(v: bigint): string {
  return v < 0n ? `(${v})` : `${v}`;
}
