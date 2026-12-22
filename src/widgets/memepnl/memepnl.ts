// 谁赚谁亏：一群人沿同一条联合曲线依次买入，再按某种顺序全部卖出。
// 曲线是一条来回走的路：进来的 SOL 减去手续费，就是能出去的 SOL。所以不论顺序如何，所有人盈亏之和 = −手续费。
// 顺序只决定钱在谁手里：后买的先卖（原路退回）时，每人只亏自己的手续费；先买的先卖时，后来的人补贴先来的人。
import { PUMP, curveEnd } from "../curvetrade/curvetrade";
import { swap } from "../amm/amm";
import { makeRng } from "../calibration/calibration";

export type SellOrder = "fifo" | "lifo" | "random";
/** dev：创建者首买（SOL，含费，0 = 没有首买）；each：每个买家付多少；hold：最后几个买家还没卖。 */
export type OrderParams = { dev: number; n: number; each: number; order: SellOrder; hold: number; run: number };
export const DEFAULT_ORDER: OrderParams = { dev: 5, n: 10, each: 2, order: "fifo", hold: 0, run: 1 };
export const maxBudget = curveEnd().raise * (1 + PUMP.curveFee);

export type Row = { name: string; dev: boolean; paid: number; tokens: number; got: number; pnl: number; rank: number; held: boolean };
export type OrderResult = {
  rows: Row[]; // 按买入顺序
  total: number; fees: number; creatorFee: number;
  gain: number; loss: number; // 赢家合计、输家合计（都是正数）
  winRate: number; realizedWinRate: number; sellers: number;
  devShare: number; // 创建者首买占总量的比例
  leftSol: number; // 全部卖完后曲线里剩的真实 SOL
};

export function simulateOrder(p: OrderParams): OrderResult {
  const f = PUMP.curveFee;
  let pool = { x: PUMP.vSol, y: PUMP.vTok, fee: 0 }, fees = 0;
  const people = [...(p.dev > 0 ? [{ name: "创建者", dev: true, paid: p.dev }] : []), ...Array.from({ length: p.n }, (_, i) => ({ name: `买家 ${i + 1}`, dev: false, paid: p.each }))];
  const rows: Row[] = people.map((q, i) => {
    const net = q.paid / (1 + f), r = swap(pool, "buy", net);
    pool = r.pool; fees += q.paid - net;
    return { ...q, tokens: r.out, got: 0, pnl: 0, rank: 0, held: i >= people.length - p.hold };
  });
  const sell = rows.map((_, i) => i).filter((i) => !rows[i].held);
  if (p.order === "lifo") sell.reverse();
  if (p.order === "random") {
    const r = makeRng(p.run);
    for (let i = sell.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [sell[i], sell[j]] = [sell[j], sell[i]]; }
  }
  const queue = [...sell, ...rows.map((_, i) => i).filter((i) => rows[i].held)];
  queue.forEach((i, k) => {
    const r = swap(pool, "sell", rows[i].tokens);
    pool = r.pool; fees += r.out * f;
    rows[i].got = r.out * (1 - f); rows[i].pnl = rows[i].got - rows[i].paid; rows[i].rank = k + 1;
  });
  const win = (a: Row[]) => (a.length ? a.filter((x) => x.pnl > 0).length / a.length : 0);
  const gain = rows.reduce((s, x) => s + Math.max(0, x.pnl), 0), loss = rows.reduce((s, x) => s + Math.max(0, -x.pnl), 0);
  const sold = rows.filter((x) => !x.held);
  return {
    rows, fees, gain, loss, total: rows.reduce((s, x) => s + x.pnl, 0), creatorFee: (fees * 0.3) / 1.25,
    winRate: win(rows), realizedWinRate: win(sold), sellers: sold.length,
    devShare: rows[0].dev ? rows[0].tokens / PUMP.supply : 0, leftSol: pool.x - PUMP.vSol,
  };
}

/** 金额：0.1 以上保留 2 位小数，更小的保留 2 位有效数字，免得显示成 0.00。 */
export function amount(x: number): string {
  const a = Math.abs(x);
  if (a < 1e-9) return "0.00";
  return a >= 0.0995 ? a.toFixed(2) : a.toFixed(Math.ceil(-Math.log10(Number(a.toPrecision(2))) - 1e-9) + 1);
}
export const signed = (x: number) => (Math.abs(x) < 1e-9 ? "" : x > 0 ? "+" : "−") + amount(x);

export function totals(r: OrderResult): { paid: number; got: number; text: string; pnl: string } {
  const paid = r.rows.reduce((s, x) => s + x.paid, 0), got = r.rows.reduce((s, x) => s + x.got, 0);
  return { paid, got, text: `${amount(paid)} → ${amount(got)}`, pnl: signed(r.total) };
}

/** 盈亏条：从中线出发，赚往右（left: 50%）、亏往左（right: 50%），最长的一条占半格。 */
export function bar(r: OrderResult, x: Row): { side: "left" | "right"; width: number } {
  const max = Math.max(...r.rows.map((y) => Math.abs(y.pnl)), 1e-12);
  return { side: x.pnl > 0 ? "left" : "right", width: (Math.abs(x.pnl) / max) * 50 };
}

export const devShareNote = (r: OrderResult) => (r.devShare > 0 ? `创建者首买占总量的 ${(r.devShare * 100).toFixed(1)}%。` : "");
export const footNote = (r: OrderResult) =>
  `${devShareNote(r)}上表按买入先后排列。手续费按曲线上的 1.25% 算，买卖各收一次；其中约 ${amount(r.creatorFee)} SOL 是创建者分成，归创建者，没有计入上表。“未卖”的人，到手一栏是假设其他人都卖完后再排队卖的结果。人物和金额都是虚构的。`;

export function resultNote(r: OrderResult): string {
  const w = r.rows.filter((x) => x.pnl > 0).length;
  if (w === 0) {
    const f = PUMP.curveFee, each = r.rows.every((x) => Math.abs(x.pnl + x.paid * (1 - (1 - f) / (1 + f))) < 1e-7 * x.paid);
    return each
      ? `没有人赚钱，也没有人被别人赚走钱：每人都只亏了自己那两次手续费（付出金额的约 2.47%），合计 ${amount(r.fees)} SOL。`
      : `没有人赚钱：价格的差距还盖不过手续费，所有人合计亏 ${amount(r.fees)} SOL，正好是手续费。`;
  }
  const best = r.rows.reduce((a, b) => (b.pnl > a.pnl ? b : a)), worst = r.rows.reduce((a, b) => (b.pnl < a.pnl ? b : a));
  return `${w} 人赚、${r.rows.length - w} 人亏。赚得最多的是${best.name}（+${amount(best.pnl)} SOL），亏得最多的是${worst.name}（−${amount(worst.pnl)} SOL）。赢家一共赚 ${amount(r.gain)}，输家一共亏 ${amount(r.loss)}，两者相差约 ${amount(r.fees)} SOL，就是手续费。`;
}

/** 有人没卖时：只看已卖出的人，和把所有人都算上，胜率差多少。 */
export function realizedNote(r: OrderResult): string | null {
  const held = r.rows.length - r.sellers;
  if (held === 0) return null;
  const pc = (x: number) => (x * 100).toFixed(0) + "%";
  const a = Math.round(r.realizedWinRate * 100), b = Math.round(r.winRate * 100); // 按显示出来的整数比较
  const only = a > b ? "只有" : a === b ? "也是" : "是";
  return `只统计已经卖出的 ${r.sellers} 人，${pc(r.realizedWinRate)} 赚钱；把还没卖的 ${held} 人也算上（按现在排队卖出能拿到的钱），${only} ${pc(r.winRate)} 赚钱。`;
}

export function validateOrder(p: OrderParams): string | null {
  if (!(p.dev >= 0)) return "创建者首买不能是负数。";
  if (!(Number.isInteger(p.n) && p.n >= 1 && p.n <= 30)) return "买家人数要是 1 到 30 之间的整数。";
  if (!(p.each > 0)) return "每人买入金额要大于 0。";
  if (p.each < 0.001) return "每人买入金额至少填 0.001 SOL。";
  if (!(Number.isInteger(p.hold) && p.hold >= 0 && p.hold <= p.n)) return `没卖的人数要是 0 到 ${p.n} 之间的整数。`;
  if (p.hold === p.n && p.dev === 0) return "至少要有一个人卖出，才谈得上“已实现”的盈亏。";
  const need = p.dev + p.n * p.each;
  if (need > maxBudget) return `所有人一共要付 ${need.toFixed(2)} SOL，超过了曲线能收下的约 ${maxBudget.toFixed(2)} SOL（含手续费）。请减少人数或金额。`;
  return null;
}
