// 多仓位的通用清算瀑布与自动减仓（ADL）排序（纯逻辑，全部为虚构仓位）。
// 一个市场（ETH）里有若干逐仓仓位，价格从 1,500 突然跳到 mark。处理顺序：
//   1. 账户价值（保证金 + 未实现盈亏，按 mark）< 维持保证金（maint × 数量 × mark）的仓位被清算，最危险的先处理。
//   2. 清算单在市场上成交，但薄的盘口会让成交价比 mark 更差：多单按 mark × (1 − slip) 卖出，空单按 mark × (1 + slip) 买回；
//      这段差价付给了外面接盘的人（slippageOut）。
//      · 平完还有剩余：收清算罚金 min(penalty × 名义价值, 剩余) 进保险基金，其余还给交易者；
//      · 平完是负数（穿仓）：保险基金够，就由它垫付；
//      · 保险基金不够填这一笔：这一笔改走 ADL——不进市场，而是按它的破产价，和对面方向排在最前面的仓位直接成交（对方被强制减仓）。
//   3. ADL 排序分数（按 Binance 的说明）：盈利时 = 盈利率 × 有效杠杆，亏损时 = 盈利率 ÷ 有效杠杆；
//      盈利率 = 未实现盈亏 ÷ 名义价值，有效杠杆 = 名义价值 ÷ 账户价值（名义价值按 mark）。分数越高越先被减。
//      盈利时两者相乘正好约掉名义价值：分数 = 未实现盈亏 ÷ 账户价值。
// 守恒：Σ 各仓位按 mark 的账户价值 + 保险基金（前）= Σ 各仓位最终价值 + 保险基金（后）+ 付给外部市场的滑点。

export type Side = 1 | -1;
export type Pos = { id: string; side: Side; entry: number; size: number; margin: number };
export type Params = { mark: number; maint: number; penalty: number; slip: number; fund: number };

export const START_PRICE = 1_500;

/** 8 个虚构的逐仓仓位：多空各 100 个 ETH。 */
export const DEFAULT_POSITIONS: Pos[] = [
  { id: "A", side: 1, entry: 1_510, size: 20, margin: 1_208 }, // 25 倍
  { id: "B", side: 1, entry: 1_500, size: 30, margin: 4_500 }, // 10 倍
  { id: "C", side: 1, entry: 1_450, size: 30, margin: 14_500 }, // 3 倍
  { id: "D", side: 1, entry: 1_480, size: 20, margin: 1_480 }, // 20 倍
  { id: "E", side: -1, entry: 1_620, size: 25, margin: 2_025 }, // 20 倍
  { id: "F", side: -1, entry: 1_550, size: 25, margin: 7_750 }, // 5 倍
  { id: "G", side: -1, entry: 1_480, size: 30, margin: 4_440 }, // 10 倍
  { id: "H", side: -1, entry: 1_700, size: 20, margin: 17_000 }, // 2 倍
];

export const DEFAULT_PARAMS: Params = { mark: 1_375, maint: 0.02, penalty: 0.005, slip: 0.01, fund: 1_000 };

export const markEquity = (p: Pos, mark: number) => p.margin + p.side * p.size * (mark - p.entry);
export const bankruptcy = (p: Pos) => p.entry - (p.side * p.margin) / p.size;
export const leverage = (p: Pos) => (p.size * p.entry) / p.margin;

export function adlScore(p: Pos, mark: number): number {
  const pnl = p.side * p.size * (mark - p.entry);
  const eq = p.margin + pnl;
  if (eq <= 0) return -Infinity;
  const notional = p.size * mark;
  const pnlPct = pnl / notional;
  const effLev = notional / eq;
  return pnl >= 0 ? pnlPct * effLev : pnlPct / effLev;
}

export type Status = "safe" | "liquidated" | "fund" | "adl-source" | "adl-hit";
export type Row = Pos & {
  lev: number;
  markEquity: number;
  maintMargin: number;
  liquidated: boolean;
  status: Status;
  execPrice: number | null;
  penalty: number;
  fundPaid: number;
  reducedQty: number; // 被 ADL 减掉的数量
  cashOut: number; // 已经平掉部分拿回的钱
  remainingSize: number;
  finalValue: number; // 已平部分拿回的钱 + 未平部分按 mark 的账户价值
};
export type AdlEvent = { from: string; to: string; qty: number; price: number; givenUp: number };
export type QueueItem = { id: string; side: Side; score: number };
export type WaterfallResult = {
  rows: Row[];
  queue: QueueItem[];
  adl: AdlEvent[];
  fundBefore: number;
  fundAfter: number;
  penaltiesIn: number;
  fundPaid: number;
  slippageOut: number;
  badDebt: number; // 对面已经没有仓位可减、保险基金被打穿的部分
  steps: Step[]; // 按处理顺序，每一步之后保险基金的余额
};
export type Step = { id: string; kind: "liquidated" | "fund" | "adl-source"; amount: number; fundAfter: number };

export function runWaterfall(positions: Pos[], prm: Params): WaterfallResult {
  const { mark, maint, penalty, slip } = prm;
  const rows: Row[] = positions.map((p) => {
    const eq = markEquity(p, mark);
    const mm = maint * p.size * mark;
    return {
      ...p, lev: leverage(p), markEquity: eq, maintMargin: mm, liquidated: eq < mm, status: "safe",
      execPrice: null, penalty: 0, fundPaid: 0, reducedQty: 0, cashOut: 0, remainingSize: p.size, finalValue: eq,
    };
  });
  const queue: QueueItem[] = rows
    .filter((r) => !r.liquidated)
    .map((r) => ({ id: r.id, side: r.side, score: adlScore(r, mark) }))
    .sort((a, b) => b.score - a.score);
  const byId = new Map(rows.map((r) => [r.id, r]));

  let fund = prm.fund;
  let penaltiesIn = 0;
  let fundPaid = 0;
  let slippageOut = 0;
  const adl: AdlEvent[] = [];
  const steps: Step[] = [];

  const order = rows.filter((r) => r.liquidated).sort((a, b) => a.markEquity / a.maintMargin - b.markEquity / b.maintMargin);
  for (const r of order) {
    const pe = mark * (1 - r.side * slip);
    const ePrime = r.margin + r.side * r.size * (pe - r.entry);
    if (ePrime >= 0 || fund >= -ePrime) {
      r.execPrice = pe;
      slippageOut += r.size * mark * slip;
      if (ePrime >= 0) {
        r.status = "liquidated";
        r.penalty = Math.min(penalty * r.size * mark, ePrime);
        fund += r.penalty;
        penaltiesIn += r.penalty;
        r.cashOut = ePrime - r.penalty;
      } else {
        r.status = "fund";
        r.fundPaid = -ePrime;
        fund -= r.fundPaid;
        fundPaid += r.fundPaid;
        r.cashOut = 0;
      }
      r.remainingSize = 0;
      r.finalValue = r.cashOut;
      steps.push({ id: r.id, kind: r.status, amount: r.status === "liquidated" ? r.penalty : r.fundPaid, fundAfter: fund } as Step);
      continue;
    }
    // 保险基金不够：按破产价与对面排在最前的仓位成交
    // 成交价：按标记价已经穿仓（markEquity < 0）时用破产价——它在标记价“更差”的一侧，被减仓者让出的正好是窟窿；
    // 按标记价还有余额、只是加上滑点才会变负时，用标记价——自己拿回按标记价的余额，被减仓者不多不少。
    // 两种情况下，被减仓者按 ADL 价平仓都不会比按标记价平更好。
    r.status = "adl-source";
    const solventAtMark = r.markEquity >= 0;
    const pb = solventAtMark ? mark : bankruptcy(r);
    r.execPrice = pb;
    let need = r.size;
    for (const qi of queue) {
      if (need <= 1e-12) break;
      if (qi.side !== -r.side) continue;
      const t = byId.get(qi.id)!;
      if (t.remainingSize <= 1e-12) continue;
      const k = Math.min(need, t.remainingSize);
      const marginShare = t.margin * (k / t.remainingSize);
      const realized = marginShare + t.side * k * (pb - t.entry);
      const atMark = marginShare + t.side * k * (mark - t.entry);
      t.cashOut += realized;
      t.margin -= marginShare;
      t.remainingSize -= k;
      t.reducedQty += k;
      t.status = "adl-hit";
      adl.push({ from: r.id, to: t.id, qty: k, price: pb, givenUp: atMark - realized });
      need -= k;
    }
    if (need > 1e-12) {
      // 对面没有可减的仓位了：剩下的只能进市场，由保险基金兜底（可能打穿）
      const part = need / r.size;
      const ePart = part * r.margin + r.side * need * (pe - r.entry);
      slippageOut += need * mark * slip;
      fund += ePart; // ePart < 0
      fundPaid += -ePart;
      r.fundPaid = -ePart;
    }
    r.remainingSize = 0;
    // 按破产价成交的部分拿回 0；按标记价成交的部分拿回按标记价的余额
    r.cashOut = solventAtMark ? r.markEquity * ((r.size - need) / r.size) : 0;
    r.finalValue = r.cashOut;
    steps.push({ id: r.id, kind: "adl-source", amount: -r.markEquity, fundAfter: fund });
  }
  for (const r of rows) {
    if (r.status === "adl-hit") {
      r.finalValue = r.cashOut + r.margin + r.side * r.remainingSize * (mark - r.entry);
    }
  }
  // 恢复原始保证金字段，方便显示（内部扣减只用于计算剩余部分）
  for (const r of rows) r.margin = positions.find((p) => p.id === r.id)!.margin;
  return { rows, queue, adl, fundBefore: prm.fund, fundAfter: fund, penaltiesIn, fundPaid, slippageOut, badDebt: Math.max(0, -fund), steps };
}
