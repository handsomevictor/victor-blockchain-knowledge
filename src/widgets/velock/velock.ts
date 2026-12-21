// ve（vote-escrow，投票托管）模型，按 Curve veCRV 的规则简化：
// - 锁定时长以“周”为单位，最长 4 年（合约里 MAXTIME = 4 × 365 天，解锁时间向下取整到整周，所以最多 208 周）；
// - 投票权 = 锁定数量 × 剩余锁定天数 / 1460，随时间线性衰减，到期归零；
// - 每周的代币排放按各池子（gauge）得到的票数比例分配；
// - 贿选：第三方按“每票多少钱”付给投票者，换取把票投给自己想要的池子。

export const MAX_LOCK_DAYS = 4 * 365;
export const MAX_LOCK_WEEKS = Math.floor(MAX_LOCK_DAYS / 7); // 208

/** 锁 amount 枚、锁 lockWeeks 周，过了 elapsedWeeks 周之后的投票权。 */
export function vePower(amount: number, lockWeeks: number, elapsedWeeks: number): number {
  const remainingDays = Math.max(0, lockWeeks - elapsedWeeks) * 7;
  return (amount * remainingDays) / MAX_LOCK_DAYS;
}

/** 从第 0 周到解锁那一周，每周一个点。 */
export function powerCurve(amount: number, lockWeeks: number): number[] {
  return Array.from({ length: lockWeeks + 1 }, (_, w) => vePower(amount, lockWeeks, w));
}

/** 本周排放按票数比例分给各池子。 */
export function allocateEmissions(votes: number[], emission: number): number[] {
  const total = votes.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return votes.map(() => 0);
  return votes.map((v) => (emission * v) / total);
}

export type BribeInput = {
  othersToTarget: number; // 其他人投给目标池的票
  othersTotal: number; // 其他人投出的全部票（含目标池）
  yourVotes: number; // 你（或你代表的一大批票）被买来、全部投给目标池的票
  bribePerVote: number; // 每票贿赂（美元）
  emission: number; // 本周排放（枚）
  price: number; // 排放代币的价格（美元）
};

export function bribeDeal(b: BribeInput) {
  const bribePaid = b.yourVotes * b.bribePerVote;
  const emissionWithout = b.othersTotal > 0 ? (b.emission * b.othersToTarget) / b.othersTotal : 0;
  const totalWith = b.othersTotal + b.yourVotes;
  const emissionWith = totalWith > 0 ? (b.emission * (b.othersToTarget + b.yourVotes)) / totalWith : 0;
  const extraEmission = emissionWith - emissionWithout;
  const extraValue = extraEmission * b.price;
  return {
    bribePaid, emissionWithout, emissionWith, extraEmission, extraValue,
    valuePerDollar: bribePaid > 0 ? extraValue / bribePaid : null,
  };
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const num = /^\d+(\.\d+)?$/;

export function parseAmount(text: string, name = "锁定数量"): Parsed<number> {
  const t = text.trim().replace(/[,，\s]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!num.test(t)) return { ok: false, error: `${name}要填一个正数（如 1000）。` };
  const v = Number(t);
  if (!(v > 0)) return { ok: false, error: `${name}要大于 0。` };
  if (v > 1e12) return { ok: false, error: `${name}太大了（上限 1 万亿）。` };
  return { ok: true, value: v };
}

export function parseNonNeg(text: string, name: string, max: number): Parsed<number> {
  const t = text.trim().replace(/[,，\s]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!num.test(t)) return { ok: false, error: `${name}要填一个不小于 0 的数。` };
  const v = Number(t);
  if (v > max) return { ok: false, error: `${name}不能超过 ${max.toLocaleString("en-US")}。` };
  return { ok: true, value: v };
}

export function parseWeeks(text: string): Parsed<number> {
  const t = text.trim();
  if (t === "") return { ok: false, error: "请填写锁定周数。" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "锁定周数要填 1 到 208 的整数（合约按整周计）。" };
  const v = Number(t);
  if (v < 1 || v > MAX_LOCK_WEEKS) return { ok: false, error: `锁定周数要在 1 到 ${MAX_LOCK_WEEKS} 之间（最长 4 年）。` };
  return { ok: true, value: v };
}

/** 一组百分比（空白当 0），每个 0–100，总和不超过 100。 */
export function parsePercents(texts: string[]): Parsed<number[]> {
  const out: number[] = [];
  for (const raw of texts) {
    const t = raw.trim().replace(/[%％]/g, "");
    if (t === "") { out.push(0); continue; }
    if (!num.test(t)) return { ok: false, error: "投票比例要填 0 到 100 的数。" };
    out.push(Number(t));
  }
  const sum = out.reduce((a, b) => a + b, 0);
  if (sum > 100 + 1e-9) return { ok: false, error: `投票比例加起来是 ${+sum.toFixed(4)}%，不能超过 100%。` };
  return { ok: true, value: out };
}
