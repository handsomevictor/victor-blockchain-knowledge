// UTXO 钱包模拟器的纯逻辑。金额全部虚构，单位：聪（sat，1 BTC = 1 亿聪）。
// 钱包里全是 bc1q…（P2WPKH）的“钞票”；大小按 txweight 的逐字段模型：
//   vB = ⌈10.5 + 68 × 输入数 + 31 × 输出数⌉。
import { txSize, feeFor, checkFeeRate } from "../txweight/txweight";

export type Coin = { id: string; amount: number; note: string; fresh?: boolean };
export type Output = { kind: "pay" | "change"; amount: number };

export const START_COINS: Coin[] = [
  { id: "a", amount: 250_000, note: "工资" },
  { id: "b", amount: 80_000, note: "朋友还款" },
  { id: "c", amount: 30_000, note: "卖二手书" },
  { id: "d", amount: 12_000, note: "红包" },
  { id: "e", amount: 600, note: "很久以前的零头" },
];

/** P2WPKH 输出的粉尘线：Bitcoin Core 默认按 3 聪/vB 算，(31 + 67) × 3 = 294 聪。 */
export const DUST_P2WPKH = 294;
/** 一个 P2WPKH 输入占 68 vB。 */
export const INPUT_VB = 68;

export const balance = (coins: Coin[]) => coins.reduce((s, c) => s + c.amount, 0);
export const vbytes = (nIn: number, nOut: number) => txSize("p2wpkh", nIn, nOut).vsize;
/** 花掉一张钞票本身要多付的手续费。 */
export const inputCost = (rate: number) => feeFor(INPUT_VB, rate);

export type Plan =
  | {
      ok: true;
      inputs: Coin[];
      inputTotal: number;
      outputs: Output[];
      fee: number;
      vsize: number;
      /** 找零低于粉尘线、被并进手续费的金额 */
      droppedChange?: number;
    }
  | { ok: false; reason: string };

const fmt = (n: number) => n.toLocaleString("en-US");

export function planTx(coins: Coin[], selected: string[], pay: number, rate: number): Plan {
  if (!Number.isFinite(pay) || !Number.isInteger(pay) || pay <= 0)
    return { ok: false, reason: "付款金额请填一个大于 0 的整数（单位：聪）" };
  if (pay < DUST_P2WPKH)
    return { ok: false, reason: `金额太小：低于 ${DUST_P2WPKH} 聪的输出算“粉尘”，节点默认不转发这样的交易` };
  const rateErr = checkFeeRate(rate);
  if (rateErr) return { ok: false, reason: rateErr };
  const inputs = coins.filter((c) => selected.includes(c.id));
  if (inputs.length === 0) return { ok: false, reason: "还没选钞票：点上面的钞票，把它放进这笔交易" };

  const inputTotal = balance(inputs);
  const n = inputs.length;
  const v1 = vbytes(n, 1);
  const fee1 = feeFor(v1, rate);
  if (inputTotal < pay + fee1) {
    const short = pay + fee1 - inputTotal;
    return {
      ok: false,
      reason: `不够：选中的钞票共 ${fmt(inputTotal)} 聪，要付 ${fmt(pay)} 聪，再加手续费约 ${fmt(fee1)} 聪，还差 ${fmt(short)} 聪`,
    };
  }
  const v2 = vbytes(n, 2);
  const fee2 = feeFor(v2, rate);
  const change = inputTotal - pay - fee2;
  if (change >= DUST_P2WPKH) {
    return { ok: true, inputs, inputTotal, outputs: [{ kind: "pay", amount: pay }, { kind: "change", amount: change }], fee: fee2, vsize: v2 };
  }
  const fee = inputTotal - pay;
  return { ok: true, inputs, inputTotal, outputs: [{ kind: "pay", amount: pay }], fee, vsize: v1, droppedChange: Math.max(0, change) };
}

/**
 * 简化版自动挑钞票：
 * 1. 先跳过“花掉它的手续费比它本身还贵”的钞票；
 * 2. 能用一张搞定，就用够付的最小那张；
 * 3. 否则从大到小一张张加，直到够付。
 * 真实钱包（如 Bitcoin Core）会同时跑几种算法再挑最好的，这里只演示思路。
 */
export function autoSelect(coins: Coin[], pay: number, rate: number): string[] | null {
  const usable = coins.filter((c) => c.amount > inputCost(rate));
  const asc = [...usable].sort((x, y) => x.amount - y.amount);
  for (const c of asc) if (planTx(coins, [c.id], pay, rate).ok) return [c.id];
  const picked: string[] = [];
  for (const c of [...asc].reverse()) {
    picked.push(c.id);
    if (planTx(coins, picked, pay, rate).ok) return picked;
  }
  return null;
}

/** 付款：花掉的钞票消失，找零变成一张新钞票（还没确认）。不修改传入的数组。 */
export function applyPayment(coins: Coin[], plan: Extract<Plan, { ok: true }>, seq: number) {
  const spent = new Set(plan.inputs.map((c) => c.id));
  const next = coins.filter((c) => !spent.has(c.id)).map((c) => ({ ...c }));
  const change = plan.outputs.find((o) => o.kind === "change");
  if (change) next.push({ id: `chg-${seq}`, amount: change.amount, note: "找零", fresh: true });
  return { coins: next };
}
