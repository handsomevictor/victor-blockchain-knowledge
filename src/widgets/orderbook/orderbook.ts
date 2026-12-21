// 链上订单簿撮合器的纯逻辑（一个玩具版的 HyperCore 订单簿）。
// 价格用整数“跳”（tick）表示：1 跳 = 0.1 美元；数量是整数个币。
// 撮合规则：价格优先、时间优先（同价先到先成交）。
// 订单类型：
//   GTC（Good Til Cancel，一直有效）：能成交的部分立即成交，剩下的按限价挂在簿上；
//   IOC（Immediate Or Cancel，立即成交否则取消）：能成交的部分成交，剩下的取消；
//   ALO（Add Liquidity Only，只挂单 / post-only）：如果一挂上去就会成交，整单取消；否则挂上；
//   市价单：前端把它当成一个价格放得很宽的 IOC 单（这里简化为不设价格限制）。
// 区块内排序（Hyperliquid 文档“Order book”）：先处理“不下 GTC/IOC 单”的动作（含 ALO 挂单），
// 再处理撤单，最后处理下 GTC/IOC 单的动作；同一类内部保持提议者给的顺序。

export const TICK_USD = 0.1;

export type Side = "buy" | "sell";
export type Tif = "GTC" | "IOC" | "ALO";
export type Order =
  | { id: string; owner: string; side: Side; type: "limit"; tif: Tif; price: number; size: number }
  | { id: string; owner: string; side: Side; type: "market"; size: number };

export type Resting = { id: string; owner: string; side: Side; price: number; size: number; seq: number };
export type Book = { bids: Resting[]; asks: Resting[]; nextSeq: number };
export type Fill = { takerId: string; makerId: string; makerOwner: string; price: number; size: number };

export type SubmitResult =
  | {
      ok: true;
      book: Book;
      fills: Fill[];
      filled: number;
      rested: number;
      cancelled: number;
      avgPrice: number | null; // 单位：跳
      slippage: number | null; // 相对下单前对手方最优价的比例
      note?: string;
    }
  | { ok: false; error: string };

export function emptyBook(): Book {
  return { bids: [], asks: [], nextSeq: 1 };
}

function sortSide(list: Resting[], side: Side): Resting[] {
  return [...list].sort((a, b) => (side === "buy" ? b.price - a.price : a.price - b.price) || a.seq - b.seq);
}

/** 直接把一张单挂到簿上（不撮合），用来摆初始盘口。 */
export function addResting(b: Book, o: { id: string; owner: string; side: Side; price: number; size: number }): Book {
  const r: Resting = { ...o, seq: b.nextSeq };
  if (o.side === "buy") return { ...b, bids: sortSide([...b.bids, r], "buy"), nextSeq: b.nextSeq + 1 };
  return { ...b, asks: sortSide([...b.asks, r], "sell"), nextSeq: b.nextSeq + 1 };
}

export type Level = { price: number; size: number; count: number };
export function bookDepth(b: Book): { bids: Level[]; asks: Level[] } {
  const agg = (list: Resting[]) => {
    const out: Level[] = [];
    for (const o of list) {
      const last = out[out.length - 1];
      if (last && last.price === o.price) {
        last.size += o.size;
        last.count += 1;
      } else out.push({ price: o.price, size: o.size, count: 1 });
    }
    return out;
  };
  return { bids: agg(b.bids), asks: agg(b.asks) };
}

function validate(o: Order): string | null {
  if (!Number.isInteger(o.size) || o.size <= 0) return "数量要是正整数。";
  if (o.type === "limit") {
    if (!Number.isInteger(o.price)) return "价格要是 0.1 美元的整数倍（这是本例的最小价格变动单位）。";
    if (o.price <= 0) return "价格要大于 0。";
  }
  return null;
}

const crosses = (side: Side, limit: number, best: number) => (side === "buy" ? best <= limit : best >= limit);

export function submit(b: Book, o: Order): SubmitResult {
  const err = validate(o);
  if (err) return { ok: false, error: err };
  const opp = o.side === "buy" ? b.asks.map((x) => ({ ...x })) : b.bids.map((x) => ({ ...x }));
  const bestBefore = opp.length ? opp[0].price : null;
  const limit = o.type === "limit" ? o.price : null;

  if (o.type === "limit" && o.tif === "ALO" && bestBefore !== null && crosses(o.side, o.price, bestBefore)) {
    return { ok: true, book: b, fills: [], filled: 0, rested: 0, cancelled: o.size, avgPrice: null, slippage: null, note: "只挂单（ALO）会立即成交，被整单取消：它只允许当挂单方。" };
  }

  const fills: Fill[] = [];
  let left = o.size;
  while (left > 0 && opp.length) {
    const top = opp[0];
    if (limit !== null && !crosses(o.side, limit, top.price)) break;
    const q = Math.min(left, top.size);
    fills.push({ takerId: o.id, makerId: top.id, makerOwner: top.owner, price: top.price, size: q });
    left -= q;
    top.size -= q;
    if (top.size === 0) opp.shift();
  }
  const filled = o.size - left;
  let rested = 0;
  let cancelled = 0;
  let book: Book = o.side === "buy" ? { ...b, asks: opp } : { ...b, bids: opp };
  if (left > 0) {
    if (o.type === "limit" && (o.tif === "GTC" || o.tif === "ALO")) {
      rested = left;
      book = addResting(book, { id: o.id, owner: o.owner, side: o.side, price: o.price, size: left });
    } else cancelled = left;
  }
  const avgPrice = filled ? fills.reduce((s, f) => s + f.price * f.size, 0) / filled : null;
  const slippage =
    avgPrice !== null && bestBefore !== null ? (o.side === "buy" ? avgPrice - bestBefore : bestBefore - avgPrice) / bestBefore : null;
  let note: string | undefined;
  if (bestBefore === null && o.type === "market") note = "对手方一张挂单都没有，市价单无法成交，被取消。";
  else if (o.type === "market" && cancelled > 0) note = `对手方挂单不够，还有 ${cancelled} 个没成交，被取消。`;
  return { ok: true, book, fills, filled, rested, cancelled, avgPrice, slippage, note };
}

export type FeeRates = { takerBps: number; makerBps: number }; // 1 bp = 0.01%
export function feeFor(fills: Fill[], r: FeeRates) {
  const notionalUsd = fills.reduce((s, f) => s + f.price * TICK_USD * f.size, 0);
  return { notionalUsd, takerUsd: (notionalUsd * r.takerBps) / 1e4, makerUsd: (notionalUsd * r.makerBps) / 1e4 };
}

// ---------- 区块内排序 ----------
export type Action = { kind: "order"; order: Order } | { kind: "cancel"; owner: string; targetId: string };

/** 0 = 不下 GTC/IOC 单的动作（含 ALO），1 = 撤单，2 = 下 GTC/IOC（含市价）单。 */
export function actionClass(a: Action): 0 | 1 | 2 {
  if (a.kind === "cancel") return 1;
  if (a.order.type === "market") return 2;
  return a.order.tif === "ALO" ? 0 : 2;
}

export function orderBlock(actions: Action[], mode: "proposer" | "rule"): Action[] {
  if (mode === "proposer") return [...actions];
  return actions.map((a, i) => ({ a, i })).sort((x, y) => actionClass(x.a) - actionClass(y.a) || x.i - y.i).map((x) => x.a);
}

export type Step = { action: Action; fills?: Fill[]; note?: string; ok: boolean };
export function runBlock(b: Book, actions: Action[], mode: "proposer" | "rule"): { book: Book; steps: Step[] } {
  let book = b;
  const steps: Step[] = [];
  for (const a of orderBlock(actions, mode)) {
    if (a.kind === "cancel") {
      const inBids = book.bids.some((o) => o.id === a.targetId);
      const inAsks = book.asks.some((o) => o.id === a.targetId);
      if (!inBids && !inAsks) {
        steps.push({ action: a, ok: false, note: `找不到挂单 ${a.targetId}：它已经成交或已撤，撤单落空。` });
        continue;
      }
      book = { ...book, bids: book.bids.filter((o) => o.id !== a.targetId), asks: book.asks.filter((o) => o.id !== a.targetId) };
      steps.push({ action: a, ok: true, note: `撤掉 ${a.targetId}。` });
    } else {
      const r = submit(book, a.order);
      if (!r.ok) {
        steps.push({ action: a, ok: false, note: r.error });
        continue;
      }
      book = r.book;
      const parts: string[] = [];
      if (r.filled) parts.push(`成交 ${r.filled}`);
      if (r.rested) parts.push(`挂单 ${r.rested}`);
      if (r.cancelled) parts.push(`取消 ${r.cancelled}`);
      steps.push({ action: a, ok: true, fills: r.fills, note: r.note ?? parts.join("，") });
    }
  }
  return { book, steps };
}

// ---------- 输入解析与初始盘口 ----------
export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parsePrice(text: string): Parsed {
  const t = text.trim();
  if (t === "") return { ok: false, error: "请填写价格。" };
  if (t.startsWith("-")) return { ok: false, error: "价格不能是负数。" };
  if (!/^\d+(\.\d)?$/.test(t)) return { ok: false, error: "价格最多一位小数（最小变动 0.1 美元），例如 100.2。" };
  const v = Math.round(Number(t) * 10);
  if (v <= 0) return { ok: false, error: "价格要大于 0。" };
  if (v > 99999) return { ok: false, error: "价格要小于 10,000 美元。" };
  return { ok: true, value: v };
}

export function parseSize(text: string): Parsed {
  const t = text.trim();
  if (t === "") return { ok: false, error: "请填写数量。" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "数量要是正整数，例如 5。" };
  const v = Number(t);
  if (v < 1 || v > 1000) return { ok: false, error: "数量要在 1 到 1,000 之间。" };
  return { ok: true, value: v };
}

/** 一个币价约 100 美元的玩具盘口：卖 5 档、买 5 档。 */
export function presetBook(): Book {
  let b = emptyBook();
  const rows: [string, string, Side, number, number][] = [
    ["A1", "做市商甲", "sell", 1001, 3],
    ["A2", "做市商乙", "sell", 1001, 2],
    ["A3", "做市商甲", "sell", 1002, 4],
    ["A4", "做市商乙", "sell", 1003, 6],
    ["A5", "做市商甲", "sell", 1005, 10],
    ["B1", "做市商乙", "buy", 1000, 2],
    ["B2", "做市商甲", "buy", 1000, 3],
    ["B3", "做市商乙", "buy", 999, 5],
    ["B4", "做市商甲", "buy", 997, 6],
    ["B5", "做市商乙", "buy", 995, 10],
  ];
  for (const [id, owner, side, price, size] of rows) b = addResting(b, { id, owner, side, price, size });
  return b;
}

export const fmtPrice = (ticks: number) => (ticks * TICK_USD).toFixed(1);
