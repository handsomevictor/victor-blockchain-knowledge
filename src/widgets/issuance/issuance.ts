// 以太坊共识层“理想发行量”：按共识规范（Altair 起的奖励公式，Electra 仍沿用）。
//   base_reward_per_increment = EFFECTIVE_BALANCE_INCREMENT × BASE_REWARD_FACTOR ÷ integer_squareroot(总有效余额，单位 gwei)
//   每个验证者每个 epoch 的 base_reward = (有效余额 ÷ 1 ETH) × base_reward_per_increment
// 所有人都按时投票、出块、参加同步委员会时，全网每个 epoch 发出的奖励之和正好是全部 base_reward 之和
// （权重 14 + 26 + 14 + 2 + 8 = 64 = WEIGHT_DENOMINATOR）。
// 一年按 365.25 天 × 225 个 epoch 算（规范里没有“每年 epoch 数”这个常量）。

export const BASE_REWARD_FACTOR = 64n;
export const EFFECTIVE_BALANCE_INCREMENT = 1_000_000_000n; // 1 ETH，单位 gwei
export const SLOTS_PER_EPOCH = 32;
export const SECONDS_PER_SLOT = 12;
export const EPOCHS_PER_YEAR = (365.25 * 86400) / (SLOTS_PER_EPOCH * SECONDS_PER_SLOT); // 82,181.25
export const SLOTS_PER_YEAR = EPOCHS_PER_YEAR * SLOTS_PER_EPOCH; // 2,629,800

export const WEIGHTS = { source: 14, target: 26, head: 14, sync: 2, proposer: 8 } as const;
export const WEIGHT_DENOMINATOR = 64;

/** 规范里的 integer_squareroot：牛顿法，向下取整。 */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new Error("negative");
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

/** 总质押（ETH，取整）→ 每 1 ETH 有效余额每个 epoch 的基础奖励（gwei）。 */
export function baseRewardPerIncrement(totalStakedEth: number): bigint {
  const total = BigInt(Math.round(totalStakedEth)) * EFFECTIVE_BALANCE_INCREMENT;
  return (EFFECTIVE_BALANCE_INCREMENT * BASE_REWARD_FACTOR) / isqrt(total);
}

/** 理想情况（全部按时）下，全网一年新发行的 ETH。 */
export function annualIssuance(totalStakedEth: number): number {
  const perEpochGwei = Number(baseRewardPerIncrement(totalStakedEth)) * Math.round(totalStakedEth);
  return (perEpochGwei * EPOCHS_PER_YEAR) / 1e9;
}

/** 理想情况下的共识层年化收益率（小数，0.0249 = 2.49%）。不含复利、不含执行层收入。 */
export function apr(totalStakedEth: number): number {
  return annualIssuance(totalStakedEth) / totalStakedEth;
}

/** 去掉整数取整后的连续近似：年发行 ≈ 64 × 82181.25 ÷ √(10⁹) × √S ≈ 166.3 √S。 */
export const ISSUANCE_COEF = (64 * EPOCHS_PER_YEAR) / Math.sqrt(1e9);
export function approxAnnualIssuance(totalStakedEth: number): number {
  return ISSUANCE_COEF * Math.sqrt(totalStakedEth);
}

export type CurvePoint = { staked: number; issuance: number; apr: number };
export function curve(lo: number, hi: number, steps: number): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = lo + ((hi - lo) * i) / steps;
    out.push({ staked: s, issuance: annualIssuance(s), apr: apr(s) });
  }
  return out;
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 解析一个普通小数，带中文错误提示。 */
export function parseNum(text: string, opt: { min: number; max: number; label: string; unit?: string }): Parsed {
  const t = text.trim();
  const unit = opt.unit ?? "";
  if (t === "") return { ok: false, error: `请输入${opt.label}。` };
  if (t.startsWith("-")) return { ok: false, error: `${opt.label}不能是负数。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${opt.label}请输入普通的数字，例如 12 或 0.5。` };
  const v = Number(t);
  if (!Number.isFinite(v)) return { ok: false, error: `${opt.label}太大了。` };
  if (v < opt.min || v > opt.max)
    return { ok: false, error: `${opt.label}要在 ${opt.min.toLocaleString("en-US")}${unit} 到 ${opt.max.toLocaleString("en-US")}${unit} 之间。` };
  return { ok: true, value: v };
}

/** 纵轴刻度：0 起，步长取 1/2/2.5/5 × 10ᵏ，最多 6 段。 */
export function niceTicks(max: number): number[] {
  const m = max > 0 ? max : 1;
  const raw = m / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => m / s <= 6)!;
  const out: number[] = [];
  for (let v = 0; v < m + step * 0.999; v += step) out.push(Number(v.toPrecision(10)));
  return out;
}
