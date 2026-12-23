// 攻击者追赶概率：白皮书第 11 节的公式、不做近似的精确公式、以及逐块的蒙特卡洛模拟。
// q = 攻击者算力占比，p = 1 − q = 诚实算力占比，z = 商家等待的确认数。

export const MAX_Z = 400;

/** 赌徒破产：落后 z 块的一方，最终追平的概率。q ≥ p 时必然追上。 */
export function catchUpFromBehind(q: number, z: number): number {
  const p = 1 - q;
  if (q >= p) return 1;
  return (q / p) ** z;
}

/**
 * 白皮书公式：诚实链出 z 块期间，攻击者出的块数 k 近似服从均值 λ = z·q/p 的泊松分布；
 * 已出 k 块时还差 z − k 块，再用赌徒破产公式。
 * P = 1 − Σ_{k=0}^{z} (λ^k e^{−λ} / k!) · (1 − (q/p)^{z−k})
 */
export function nakamotoP(q: number, z: number): number {
  const p = 1 - q;
  if (q >= p) return 1;
  const lambda = (z * q) / p;
  // 等价写法：Σ_{k≤z} Pois(k)·(q/p)^{z−k} + Σ_{k>z} Pois(k)。每一项都是正数，概率极小时不会被舍入误差淹没
  const lr = Math.log(q / p), ll = Math.log(lambda);
  if (!(lambda > 0)) return z === 0 ? 1 : 0;
  let logPois = -lambda, sum = 0;
  for (let k = 0; ; k++) {
    if (k > 0) logPois += ll - Math.log(k);
    const term = Math.exp(logPois + (k < z ? (z - k) * lr : 0));
    sum += term;
    if (k > z && term <= sum * 1e-17) break; // k > z > λ，后面的项只会越来越小
  }
  return Math.min(1, sum);
}

/**
 * 精确公式（不做泊松近似）：诚实链出第 z 块时，攻击者已出的块数 m 服从负二项分布
 * P(m) = C(m+z−1, m) p^z q^m。于是
 * P = 1 − Σ_{m=0}^{z−1} P(m) · (1 − (q/p)^{z−m})。
 */
export function exactP(q: number, z: number): number {
  const p = 1 - q;
  if (q >= p) return 1;
  if (z === 0) return 1;
  if (q === 0) return 0;
  // 在对数空间里算，避免 p^z 和组合数溢出
  // 用等价写法 P = 2·Σ_{m=0}^{z−1} C(m+z−1, m) q^z p^m：每一项都是正数，概率极小时不会被相减的舍入误差淹没
  const lp = Math.log(p), lq = Math.log(q);
  let logC = 0; // log C(m+z−1, m)，m = 0 时为 0
  let sum = 0;
  for (let m = 0; m < z; m++) {
    if (m > 0) logC += Math.log((m + z - 1) / m);
    sum += 2 * Math.exp(logC + z * lq + m * lp);
  }
  return Math.min(1, sum);
}

/** 最少要等几个确认，才能让成功概率低于 maxP。 */
export function minConfirmations(q: number, maxP: number, f: (q: number, z: number) => number = nakamotoP, limit = 2000): number | null {
  for (let z = 0; z <= limit; z++) if (f(q, z) < maxP) return z;
  return null;
}

/** 可复现的伪随机数（mulberry32），返回 [0, 1)。 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 蒙特卡洛：每个新区块以概率 q 属于攻击者、1 − q 属于诚实链。
 * 第一阶段：诚实链出满 z 块（商家发货），数攻击者出了几块；
 * 第二阶段：攻击者从落后 z − m 块开始追，追平就算成功（与白皮书的设定一致）；
 * q < 0.5 时，落后超过 giveUp 块就放弃（再追上的概率 ≤ (q/p)^giveUp，可忽略）；
 * q ≥ 0.5 时不放弃，但最多再比 maxSteps 个区块（理论上迟早追上，只是可能要很久）。
 */
export function monteCarlo(q: number, z: number, trials: number, seed: number, giveUp = 80, maxSteps = 100_000): { trials: number; successes: number } {
  const limit = q >= 0.5 ? Infinity : giveUp;
  const r = rng(seed);
  let successes = 0;
  for (let t = 0; t < trials; t++) {
    let honest = 0, attacker = 0;
    while (honest < z) {
      if (r() < q) attacker++;
      else honest++;
    }
    let behind = z - attacker;
    let steps = 0;
    while (behind > 0 && behind <= limit && steps < maxSteps) {
      behind += r() < q ? -1 : 1;
      steps++;
    }
    if (behind <= 0) successes++;
  }
  return { trials, successes };
}

export function validateInputs(q: number, z: number): string | null {
  if (!Number.isFinite(q)) return "攻击者算力占比请输入 0 到 0.99 之间的数字。";
  if (q < 0 || q >= 1) return "攻击者算力占比要在 0 到 1 之间（不含 1）：例如 0.1 表示 10%。";
  if (!Number.isFinite(z) || !Number.isInteger(z)) return "确认数请输入整数。";
  if (z < 1 || z > MAX_Z) return `确认数请输入 1–${MAX_Z} 之间的整数。`;
  return null;
}

/** 结果表下面那句话：把精确概率翻成大白话。 */
export function chanceLine(p: number, q = p): string {
  if (q <= 0) return "攻击者没有算力，追不上。";
  const how = p < 1e-9 ? "成功的机会不到十亿分之一"
    : p < 0.2 ? `平均约 ${Math.round(1 / p).toLocaleString("en-US")} 次里成功 1 次`
    : `成功的可能约 ${Math.round(p * 100)}%，${p < 0.5 ? "相当常见" : "比失败还常见"}`;
  return `按精确公式，这样的攻击${how}。确认数每加 1，概率大约再乘以一个小于 1 的数（指数下降）。`;
}
