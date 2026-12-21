// 单个验证者一年的期望收益拆解（共识层按规范权重，执行层按用户给的年化）。
// 假设：全网其余验证者都按时（参与率 100%）；本验证者以概率 uptime 按时完成每项职责。
//   投票（source 14 + target 26 + head 14 = 54/64）：按时拿奖励；漏了扣 source + target（40/64），head 不扣。
//   出块（8/64）：按有效余额被抽中的期望份额；离线时这块错过。
//   同步委员会（2/64）：期望份额；漏签扣同样多。
// 小费与 MEV 打到执行层地址，不进验证者余额，所以不会自动复利。
import { baseRewardPerIncrement, EPOCHS_PER_YEAR, parseNum } from "../issuance/issuance";

export type Input = { eb: number; uptime: number; stakedEth: number; elApr: number /* 百分数，如 0.12 表示 0.12% */ };
export type Breakdown = { attest: number; propose: number; sync: number; penalty: number; cl: number; el: number; total: number };

export function breakdown(x: Input): Breakdown {
  const basePerYear = Number(baseRewardPerIncrement(x.stakedEth)) * Math.floor(x.eb) * 1e-9 * EPOCHS_PER_YEAR;
  const u = x.uptime;
  const attest = (u * basePerYear * 54) / 64;
  const propose = (u * basePerYear * 8) / 64;
  const sync = (u * basePerYear * 2) / 64;
  const penalty = ((1 - u) * basePerYear * 42) / 64;
  const cl = attest + propose + sync - penalty;
  const el = x.eb * (x.elApr / 100) * u;
  return { attest, propose, sync, penalty, cl, el, total: cl + el };
}

/** 在线率低于这个值，共识层期望收益为负：u·64 = (1 − u)·42。 */
export function breakEvenUptime(): number {
  return 42 / 106;
}

export type CompoundResult = { swept: number; compounding: number; finalEb: number; validators01: number; idle01: number };

/**
 * amount ETH 质押 years 年，共识层年化 rate（小数），按天结算。
 * swept：0x01 凭证，每个验证者有效余额封顶 32，多出的自动提走（不再生息）；amount 不是 32 的倍数时，零头不质押。
 * compounding：0x02 凭证，一个验证者，有效余额最多 2048，奖励留在里面；有效余额按“超过 1.25 ETH 才上调”的规则整数上调。
 * 返回的都是“本金 + 累计奖励”（含已提走的）。
 */
export function compound(o: { amount: number; years: number; rate: number }): CompoundResult {
  const daysExact = o.years * 365.25;
  const days = Math.ceil(daysExact);
  const daily = o.rate / 365.25;

  const validators01 = Math.floor(o.amount / 32);
  const idle01 = o.amount - validators01 * 32;
  const swept = o.amount + validators01 * 32 * o.rate * o.years;

  let bal = o.amount;
  let eb = Math.min(Math.floor(bal), 2048);
  let out = 0;
  for (let d = 0; d < days; d++) {
    const frac = Math.min(1, daysExact - d); // 最后一天可能不满一天
    bal += eb * daily * frac;
    if (bal > 2048) { out += bal - 2048; bal = 2048; }
    if (eb + 1.25 < bal || bal + 0.25 < eb) eb = Math.min(Math.floor(bal), 2048);
  }
  return { swept, compounding: bal + out, finalEb: eb, validators01, idle01 };
}

export type Valid = { ok: true; amount: number; uptime: number; elApr: number; years: number } | { ok: false; error: string };

export function validate(amount: string, uptimePct: string, elAprPct: string, years: string): Valid {
  const a = parseNum(amount, { min: 32, max: 2048, label: "质押数量", unit: " ETH" });
  if (!a.ok) return { ok: false, error: a.error + "（单个验证者至少 32 ETH，有效余额最多 2048 ETH；更多请拆成几个验证者。）" };
  const u = parseNum(uptimePct, { min: 0, max: 100, label: "在线率", unit: "%" });
  if (!u.ok) return u;
  const e = parseNum(elAprPct, { min: 0, max: 10, label: "执行层年化", unit: "%" });
  if (!e.ok) return e;
  const y = parseNum(years, { min: 1, max: 30, label: "年数", unit: " 年" });
  if (!y.ok) return y;
  return { ok: true, amount: a.value, uptime: u.value / 100, elApr: e.value, years: y.value };
}
