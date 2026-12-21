// 可组合交易模拟器：在一笔交易里依次调用闪电贷池、DEX 池、借贷协议。
// 任一步失败（或交易结束时闪电贷没还清），整笔交易回滚，所有余额恢复原样。
// 全部数字虚构：预言机价 1 ETH = 2,000 USDC，池子 200 万 USDC + 1,000 ETH。

export type Token = "USDC" | "ETH";
export type Holder = "you" | "flash" | "pool" | "lend";
export type State = {
  bal: Record<Holder, Record<Token, number>>;
  collateral: number; // 你在借贷协议里的抵押（ETH），实物在 lend.ETH 里
  debt: number; // 你欠借贷协议的 USDC
  flashDebt: number; // 你欠闪电贷池的 USDC（本金 + 手续费）
};
export type StepKind = "flash" | "swapUE" | "swapEU" | "deposit" | "borrow" | "repayFlash";
export type Amount = number | "max";
export type Step = { kind: StepKind; amount: Amount };

export type Params = {
  price: number; // 借贷协议用的预言机价（USDC/ETH）
  poolUSDC: number;
  poolETH: number;
  poolFee: number;
  flashFee: number;
  flashLiquidity: number;
  lendUSDC: number;
  ltv: number;
  youETH: number;
  slippage: number; // %，每次兑换的“最少可得” = 前端报价 × (1 − 容忍度)
  front: number; // 在你之前上链的一笔买入（USDC），把池子价格推高
};

export const DEFAULTS: Params = {
  price: 2000, poolUSDC: 2_000_000, poolETH: 1000, poolFee: 0.003,
  flashFee: 0.0005, flashLiquidity: 10_000_000, lendUSDC: 5_000_000, ltv: 0.8,
  youETH: 1, slippage: 1, front: 0,
};

export const KINDS: { id: StepKind; label: string; unit: string; proto: string }[] = [
  { id: "flash", label: "闪电贷借 USDC", unit: "USDC", proto: "闪电贷池" },
  { id: "swapUE", label: "DEX：USDC 换 ETH", unit: "USDC", proto: "DEX 池" },
  { id: "swapEU", label: "DEX：ETH 换 USDC", unit: "ETH", proto: "DEX 池" },
  { id: "deposit", label: "存 ETH 作抵押", unit: "ETH", proto: "借贷协议" },
  { id: "borrow", label: "借出 USDC", unit: "USDC", proto: "借贷协议" },
  { id: "repayFlash", label: "还闪电贷（含 0.05%）", unit: "", proto: "闪电贷池" },
];

export const PRESETS: { id: string; label: string; desc: string; steps: Step[]; params?: Partial<Params> }[] = [
  {
    id: "loop", label: "一键加杠杆（成功）",
    desc: "你有 1 ETH，想做多约 2 倍。不用来回存、借、换好几轮，一笔交易就够：先闪电贷借 USDC 换成 ETH，连同自己的 ETH 一起存进借贷协议，再借出 USDC 还掉闪电贷。",
    steps: [
      { kind: "flash", amount: 2000 },
      { kind: "swapUE", amount: "max" },
      { kind: "deposit", amount: "max" },
      { kind: "borrow", amount: 2001 },
      { kind: "repayFlash", amount: "max" },
    ],
  },
  {
    id: "slippage", label: "滑点超限",
    desc: "同样的五步，但就在你的交易之前，有人用 4 万 USDC 买入了 ETH，池子价格涨了约 4%，超过 1% 的容忍度。",
    steps: [
      { kind: "flash", amount: 2000 },
      { kind: "swapUE", amount: "max" },
      { kind: "deposit", amount: "max" },
      { kind: "borrow", amount: 2001 },
      { kind: "repayFlash", amount: "max" },
    ],
    params: { front: 40_000 },
  },
  {
    id: "overborrow", label: "借太多（抵押不足）",
    desc: "想借 3,500 USDC，但约 1.996 ETH 的抵押按 80% 最多只能借约 3,194。",
    steps: [
      { kind: "flash", amount: 2000 },
      { kind: "swapUE", amount: "max" },
      { kind: "deposit", amount: "max" },
      { kind: "borrow", amount: 3500 },
      { kind: "repayFlash", amount: "max" },
    ],
  },
  {
    id: "short", label: "钱不够还闪电贷",
    desc: "只借出 1,500 USDC，可闪电贷要还 2,001。",
    steps: [
      { kind: "flash", amount: 2000 },
      { kind: "swapUE", amount: "max" },
      { kind: "deposit", amount: "max" },
      { kind: "borrow", amount: 1500 },
      { kind: "repayFlash", amount: "max" },
    ],
  },
  {
    id: "noRepay", label: "忘了还闪电贷",
    desc: "前四步都成功，但没有“归还闪电贷”这一步。交易结束时闪电贷池一查：钱没回来。",
    steps: [
      { kind: "flash", amount: 2000 },
      { kind: "swapUE", amount: "max" },
      { kind: "deposit", amount: "max" },
      { kind: "borrow", amount: 2001 },
    ],
  },
];

const EPS = 1e-9;
const clone = (s: State): State => JSON.parse(JSON.stringify(s));
const f2 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const f4 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 4 });

/** 恒定乘积池：投入 dx，得到多少 y（手续费从投入里扣）。 */
export function swapOut(dx: number, x: number, y: number, fee: number): number {
  const a = dx * (1 - fee);
  return (y * a) / (x + a);
}

export function initialState(p: Params): State {
  let pu = p.poolUSDC;
  let pe = p.poolETH;
  if (p.front > 0) {
    const out = swapOut(p.front, pu, pe, p.poolFee);
    pu += p.front;
    pe -= out;
  }
  return {
    bal: {
      you: { USDC: 0, ETH: p.youETH },
      flash: { USDC: p.flashLiquidity, ETH: 0 },
      pool: { USDC: pu, ETH: pe },
      lend: { USDC: p.lendUSDC, ETH: 0 },
    },
    collateral: 0, debt: 0, flashDebt: 0,
  };
}

export function totals(s: State): Record<Token, number> {
  const t = { USDC: 0, ETH: 0 };
  for (const h of Object.values(s.bal)) { t.USDC += h.USDC; t.ETH += h.ETH; }
  return t;
}

type StepRes = { ok: true; note: string; out?: number } | { ok: false; reason: string };

/** 在 s 上原地执行一步。minOut 只对兑换有效。 */
function apply(s: State, st: Step, p: Params, minOut: number): StepRes {
  const you = s.bal.you;
  const amt = (have: number) => (st.amount === "max" ? have : st.amount);
  switch (st.kind) {
    case "flash": {
      const a = amt(s.bal.flash.USDC);
      if (!(a > 0)) return { ok: false, reason: "闪电贷金额要大于 0。" };
      if (a > s.bal.flash.USDC + EPS) return { ok: false, reason: `闪电贷池只有 ${f2(s.bal.flash.USDC)} USDC，借不了 ${f2(a)}。` };
      const fee = a * p.flashFee;
      s.bal.flash.USDC -= a; you.USDC += a; s.flashDebt += a + fee;
      return { ok: true, note: `借入 ${f2(a)} USDC，交易结束前要还 ${f2(a + fee)}（含 0.05% 手续费）。` };
    }
    case "swapUE":
    case "swapEU": {
      const [tin, tout]: [Token, Token] = st.kind === "swapUE" ? ["USDC", "ETH"] : ["ETH", "USDC"];
      const a = amt(you[tin]);
      if (!(a > 0)) return { ok: false, reason: `余额不足：你手里没有 ${tin} 可换。` };
      if (a > you[tin] + EPS) return { ok: false, reason: `余额不足：要换 ${f4(a)} ${tin}，你只有 ${f4(you[tin])}。` };
      const out = swapOut(a, s.bal.pool[tin], s.bal.pool[tout], p.poolFee);
      if (out < minOut - EPS) {
        return { ok: false, reason: `滑点超限：实际只能换到 ${f4(out)} ${tout}，低于“最少可得” ${f4(minOut)}。` };
      }
      you[tin] -= a; s.bal.pool[tin] += a; s.bal.pool[tout] -= out; you[tout] += out;
      return { ok: true, out, note: `用 ${f4(a)} ${tin} 换到 ${f4(out)} ${tout}（最少可得 ${f4(minOut)}）。` };
    }
    case "deposit": {
      const a = amt(you.ETH);
      if (!(a > 0)) return { ok: false, reason: "余额不足：你手里没有 ETH 可存。" };
      if (a > you.ETH + EPS) return { ok: false, reason: `余额不足：要存 ${f4(a)} ETH，你只有 ${f4(you.ETH)}。` };
      you.ETH -= a; s.bal.lend.ETH += a; s.collateral += a;
      return { ok: true, note: `存入 ${f4(a)} ETH 作抵押，抵押合计 ${f4(s.collateral)} ETH。` };
    }
    case "borrow": {
      const limit = s.collateral * p.price * p.ltv;
      const room = Math.max(0, limit - s.debt);
      const a = amt(Math.min(room, s.bal.lend.USDC));
      if (!(a > 0)) return { ok: false, reason: "抵押不足：没有可借的额度。" };
      if (s.debt + a > limit * (1 + EPS) + EPS) {
        return { ok: false, reason: `抵押不足：${f4(s.collateral)} ETH × ${p.price} × ${p.ltv * 100}% 最多借 ${f2(limit)} USDC，你要借到 ${f2(s.debt + a)}。` };
      }
      if (a > s.bal.lend.USDC + EPS) return { ok: false, reason: `借贷协议只剩 ${f2(s.bal.lend.USDC)} USDC 可借。` };
      s.bal.lend.USDC -= a; you.USDC += a; s.debt += a;
      return { ok: true, note: `借出 ${f2(a)} USDC，负债 ${f2(s.debt)}，额度上限 ${f2(limit)}。` };
    }
    case "repayFlash": {
      const pay = s.flashDebt;
      if (!(pay > 0)) return { ok: false, reason: "没有要还的闪电贷。" };
      if (you.USDC < pay - EPS * Math.max(1, pay)) {
        return { ok: false, reason: `钱不够还闪电贷：要还 ${f2(pay)} USDC，你手里只有 ${f2(you.USDC)}。` };
      }
      const moved = Math.min(pay, you.USDC);
      you.USDC -= moved; s.bal.flash.USDC += moved; s.flashDebt = 0;
      return { ok: true, note: `还给闪电贷池 ${f2(moved)} USDC。` };
    }
  }
}

export type Frame = { label: string; status: "start" | "ok" | "fail" | "rollback" | "commit"; note: string; state: State };
export type TxResult = { ok: boolean; failedAt: number; reason: string; frames: Frame[]; initial: State; final: State };

/** 前端先在“它看到的状态”（没有抢跑）上模拟，算出每次兑换的报价；最少可得 = 报价 × (1 − 容忍度)。 */
function quotes(steps: Step[], p: Params): number[] {
  const s = initialState({ ...p, front: 0 });
  const q: number[] = steps.map(() => 0);
  for (let i = 0; i < steps.length; i++) {
    const r = apply(s, steps[i], p, 0);
    if (!r.ok) break;
    if (r.out !== undefined) q[i] = r.out * (1 - p.slippage / 100);
  }
  return q;
}

export function runTx(steps: Step[], p: Params): TxResult {
  const initial = initialState(p);
  const frames: Frame[] = [{ label: "交易开始前", status: "start", note: "这是交易开始前各方的余额。", state: clone(initial) }];
  if (steps.length === 0) {
    return { ok: false, failedAt: 0, reason: "一笔交易至少要有一步。", frames, initial, final: clone(initial) };
  }
  const minOuts = quotes(steps, p);
  const s = clone(initial);
  let failedAt = -1;
  let reason = "";
  for (let i = 0; i < steps.length; i++) {
    const r = apply(s, steps[i], p, minOuts[i]);
    if (!r.ok) { failedAt = i; reason = r.reason; break; }
    frames.push({ label: `第 ${i + 1} 步：${KINDS.find((k) => k.id === steps[i].kind)!.label}`, status: "ok", note: r.note, state: clone(s) });
  }
  if (failedAt < 0 && s.flashDebt > EPS) {
    failedAt = steps.length;
    reason = `交易结束时闪电贷还欠 ${f2(s.flashDebt)} USDC 没还，闪电贷池拒绝放行。`;
  }
  if (failedAt >= 0) {
    const where = failedAt < steps.length ? `第 ${failedAt + 1} 步失败` : "结束检查失败";
    frames.push({ label: where, status: "fail", note: reason, state: clone(s) });
    frames.push({ label: "整笔回滚", status: "rollback", note: "整笔交易撤销：前面已经成功的步骤也一起作废，所有余额回到交易开始前（只扣了手续费 gas，不在这张表里）。", state: clone(initial) });
    return { ok: false, failedAt, reason, frames, initial, final: clone(initial) };
  }
  frames.push({ label: "交易成功", status: "commit", note: "所有步骤成功、闪电贷已还清，改动一次性生效。", state: clone(s) });
  return { ok: true, failedAt: -1, reason: "", frames, initial, final: clone(s) };
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseAmount(text: string): Parsed<Amount> {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "全部" || t.toLowerCase() === "max") return { ok: true, value: "max" };
  if (t === "") return { ok: false, error: "请填写金额，或写“全部”。" };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `“${t}”不是正数：请填一个数字，或写“全部”。` };
  const v = Number(t);
  if (!(v > 0)) return { ok: false, error: "金额要大于 0。" };
  if (v > 1e12) return { ok: false, error: "金额太大了（上限 1 万亿）。" };
  return { ok: true, value: v };
}

export function parseParam(text: string, min: number, max: number, name: string): Parsed<number> {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个不小于 0 的数。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}
