// 循环群组件的纯逻辑：在模 p 乘法下，看 g 的幂 g¹, g², … 走到哪些数。

export function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

/** g¹, g², …, g^k mod p，直到第一次回到 1 为止（含最后的 1）。长度 k 就是 g 的阶。 */
export function powerCycle(g: number, p: number): number[] {
  const out: number[] = [];
  let v = g % p;
  out.push(v);
  while (v !== 1) {
    v = (v * g) % p;
    out.push(v);
    if (out.length > p) throw new Error("not a unit"); // g 必须与 p 互素
  }
  return out;
}

/** 模 p 的全部生成元（阶为 p − 1 的元素）。 */
export function generators(p: number): number[] {
  const gs: number[] = [];
  for (let g = 2; g < p; g++) if (powerCycle(g, p).length === p - 1) gs.push(g);
  if (p === 2) gs.push(1);
  return gs;
}

export const MAX_P = 97;
export type CycleInput = { ok: true; p: number; g: number } | { ok: false; reason: string };

export function parseCycleInput(pText: string, gText: string): CycleInput {
  const ps = pText.trim(), gs = gText.trim();
  if (!/^\d+$/.test(ps)) return { ok: false, reason: "p 必须是正整数，例如 23。" };
  if (!/^-?\d+$/.test(gs)) return { ok: false, reason: "g 必须是整数，例如 5。" };
  const p = Number(ps), g = Number(gs);
  if (p < 3) return { ok: false, reason: "p 至少为 3。" };
  if (p > MAX_P) return { ok: false, reason: `为了画得下，p 最大取 ${MAX_P}。` };
  if (!isPrime(p)) return { ok: false, reason: `${p} 不是质数。请换一个质数，例如 7、11、13、23、29、31。` };
  if (g < 1 || g > p - 1) return { ok: false, reason: `请输入 1 到 ${p - 1} 之间的整数：这个群里只有这些数（0 没有乘法逆元，负数请先换成余数）。` };
  return { ok: true, p, g };
}
