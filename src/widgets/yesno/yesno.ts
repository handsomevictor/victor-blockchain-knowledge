// 是/否份额的撮合与铸造：一本“是”的订单簿 + 三种成交方式 + 抵押品金库。
// 核心恒等式：1 份“是” + 1 份“否” = 1 美元抵押品，所以
//   以 p 买“否” ≡ 以 1 − p 卖“是”；以 p 卖“否” ≡ 以 1 − p 买“是”。
// 四种下单动作都换算成“是”的买单（bid）或卖单（ask），进同一本簿，按价格优先、时间优先撮合，按挂单价成交。
//   买是 × 卖是、买否 × 卖否 → transfer：份额转手，金库不变；
//   买是 × 买否 → mint：两人合计付 1 美元，进金库，铸造一对新份额；
//   卖是 × 卖否 → merge：一对份额销毁，金库放出 1 美元，两人分。
// 金额用整数记（1 美元 = 1,000,000 单位，与 USDC 的 6 位小数相同），守恒可以精确验证。
// taker 费：C × 费率 × p × (1 − p)，挂单方不付（Polymarket 文档的公式）。
export const UNIT = 1_000_000;
const CENT = UNIT / 100;

export type Action = "buyYes" | "sellYes" | "buyNo" | "sellNo";
export type Kind = "transfer" | "mint" | "merge";
export type Account = { cash: number; yes: number; no: number }; // cash 单位：1/1,000,000 美元
export type Order = { id: number; who: string; action: Action; cents: number; yesCents: number; side: "bid" | "ask"; left: number };
export type Fill = { kind: Kind; taker: string; maker: string; takerAction: Action; makerAction: Action; yesCents: number; noCents: number; qty: number; fee: number };
export type Market = { accounts: Record<string, Account>; orders: Order[]; vault: number; fees: number; feeRate: number; nextId: number; settled: number | null };
export type OrderIn = { who: string; action: Action; cents: number; qty: number };
export type SubmitResult = { ok: true; fills: Fill[]; resting: number; cancelled: number; fee: number } | { ok: false; error: string };

export const ACTION_LABEL: Record<Action, string> = { buyYes: "买“是”", sellYes: "卖“是”", buyNo: "买“否”", sellNo: "卖“否”" };
const isBuy = (a: Action) => a === "buyYes" || a === "buyNo";
const isYes = (a: Action) => a === "buyYes" || a === "sellYes";

/** 把某个动作的报价换算成“是”的价格（分）。 */
export const yesPrice = (a: Action, cents: number) => (isYes(a) ? cents : 100 - cents);
export function toBookSide(a: Action, cents: number): { side: "bid" | "ask"; yesCents: number } {
  return { side: a === "buyYes" || a === "sellNo" ? "bid" : "ask", yesCents: yesPrice(a, cents) };
}

export const feeUnits = (qty: number, cents: number, rate: number) => Math.round((qty * rate * cents * (100 - cents) * UNIT) / 10_000);

/** 开一个市场。cash 以美元给出；初始份额必须成对，每对在金库里有 1 美元。 */
export function newMarket(who: Record<string, Account>, feeRate: number): Market {
  const accounts: Record<string, Account> = {};
  let yes = 0, no = 0;
  for (const [k, a] of Object.entries(who)) {
    accounts[k] = { cash: Math.round(a.cash * UNIT), yes: a.yes, no: a.no };
    yes += a.yes; no += a.no;
  }
  if (yes !== no) throw new Error("“是”和“否”的总份数必须相等");
  return { accounts, orders: [], vault: yes * UNIT, fees: 0, feeRate, nextId: 1, settled: null };
}

export function validateOrder(cents: number, qty: number): string | null {
  if (!Number.isInteger(cents) || cents < 1 || cents > 99) return "价格要在 0.01 到 0.99 之间，最小变动 0.01。";
  if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) return "数量要是 1 到 100,000 之间的整数。";
  return null;
}

/** 扣掉自己未成交挂单占用的部分之后，还能动用多少。 */
export function available(m: Market, who: string): Account {
  const a = { ...m.accounts[who] };
  for (const o of m.orders) {
    if (o.who !== who) continue;
    if (isBuy(o.action)) a.cash -= o.left * o.cents * CENT;
    else if (o.action === "sellYes") a.yes -= o.left;
    else a.no -= o.left;
  }
  return a;
}

const usd = (u: number) => (u / UNIT).toFixed(2);

export function submit(m: Market, o: OrderIn): SubmitResult {
  if (m.settled !== null) return { ok: false, error: "市场已经结算，不能再下单。" };
  if (!m.accounts[o.who]) return { ok: false, error: "没有这个账户。" };
  const bad = validateOrder(o.cents, o.qty);
  if (bad) return { ok: false, error: bad };
  const free = available(m, o.who);
  if (isBuy(o.action)) {
    // 成交价只会比限价更好；p + 费率·p(1−p) 随 p 递增，所以按限价算的上限足够
    const need = o.qty * o.cents * CENT + feeUnits(o.qty, o.cents, m.feeRate);
    if (need > free.cash) return { ok: false, error: `可用现金不够：最多需要 ${usd(need)} 美元，可用 ${usd(free.cash)} 美元（挂单会占用现金）。` };
  } else {
    const [have, name] = o.action === "sellYes" ? [free.yes, "是"] : [free.no, "否"];
    if (o.qty > have) return { ok: false, error: `可用的“${name}”不够：要卖 ${o.qty} 份，可用 ${have} 份。` };
  }

  const { side, yesCents } = toBookSide(o.action, o.cents);
  const me = m.accounts[o.who];
  const fills: Fill[] = [];
  let left = o.qty, cancelled = 0, feeSum = 0;
  while (left > 0) {
    const best = bestOf(m, side === "bid" ? "ask" : "bid");
    if (!best) break;
    if (side === "bid" ? best.yesCents > yesCents : best.yesCents < yesCents) break;
    if (best.who === o.who) { cancelled = left; left = 0; break; } // 不和自己成交：余下部分撤销
    const qty = Math.min(left, best.left);
    const px = best.yesCents;
    const own = isYes(o.action) ? px : 100 - px; // 吃单方自己那种份额的成交价
    const kind: Kind = isBuy(o.action) !== isBuy(best.action) ? "transfer" : isBuy(o.action) ? "mint" : "merge";
    const fee = feeUnits(qty, own, m.feeRate);
    move(me, o.action, qty, own);
    move(m.accounts[best.who], best.action, qty, best.cents);
    me.cash -= fee;
    m.fees += fee;
    feeSum += fee;
    if (kind === "mint") m.vault += qty * UNIT;
    if (kind === "merge") m.vault -= qty * UNIT;
    fills.push({ kind, taker: o.who, maker: best.who, takerAction: o.action, makerAction: best.action, yesCents: px, noCents: 100 - px, qty, fee });
    best.left -= qty;
    left -= qty;
    if (best.left === 0) m.orders = m.orders.filter((x) => x !== best);
  }
  if (left > 0) m.orders.push({ id: m.nextId++, who: o.who, action: o.action, cents: o.cents, yesCents, side, left });
  return { ok: true, fills, resting: left, cancelled, fee: feeSum };
}

function move(a: Account, action: Action, qty: number, cents: number) {
  const k = isYes(action) ? "yes" : "no";
  const s = isBuy(action) ? 1 : -1;
  a[k] += s * qty;
  a.cash -= s * qty * cents * CENT;
}

/** 对手盘里最优的一张：价格最好，同价看谁先挂（编号小）。 */
function bestOf(m: Market, side: "bid" | "ask"): Order | null {
  let b: Order | null = null;
  for (const o of m.orders) {
    if (o.side !== side) continue;
    if (!b || (side === "ask" ? o.yesCents < b.yesCents : o.yesCents > b.yesCents) || (o.yesCents === b.yesCents && o.id < b.id)) b = o;
  }
  return b;
}

/** 订单簿：卖单从低到高、买单从高到低，同价按时间。 */
export function depth(m: Market) {
  const asks = m.orders.filter((o) => o.side === "ask").sort((a, b) => a.yesCents - b.yesCents || a.id - b.id);
  const bids = m.orders.filter((o) => o.side === "bid").sort((a, b) => b.yesCents - a.yesCents || a.id - b.id);
  return { asks, bids, bestAsk: asks[0]?.yesCents ?? null, bestBid: bids[0]?.yesCents ?? null };
}

/** 对账：现金合计、两种份额的合计。 */
export function audit(m: Market) {
  let cashTotal = 0, yesTotal = 0, noTotal = 0;
  for (const a of Object.values(m.accounts)) { cashTotal += a.cash; yesTotal += a.yes; noTotal += a.no; }
  return { cashTotal, yesTotal, noTotal };
}

/** 结算并赎回：“是”每份得 yesCents 分，“否”得 100 − yesCents 分；未成交挂单全部撤销。 */
export function settle(m: Market, yesCents: number) {
  for (const a of Object.values(m.accounts)) {
    const pay = (a.yes * yesCents + a.no * (100 - yesCents)) * CENT;
    a.cash += pay;
    m.vault -= pay;
    a.yes = 0;
    a.no = 0;
  }
  m.orders = [];
  m.settled = yesCents;
}

/** 一笔成交的大白话说明。 */
export function explainFill(f: Fill): string {
  const y = (f.yesCents / 100).toFixed(2), n = (f.noCents / 100).toFixed(2);
  if (f.kind === "mint") {
    const [ya, na] = f.takerAction === "buyYes" ? [f.taker, f.maker] : [f.maker, f.taker];
    return `铸造 ${f.qty} 对：${ya}出 ${y} 拿“是”，${na}出 ${n} 拿“否”，每对合计 1 美元进金库。`;
  }
  if (f.kind === "merge") {
    const [ya, na] = f.takerAction === "sellYes" ? [f.taker, f.maker] : [f.maker, f.taker];
    return `合并 ${f.qty} 对：${ya}交出“是”得 ${y}，${na}交出“否”得 ${n}，每对从金库放出 1 美元。`;
  }
  const buyer = isBuy(f.takerAction) ? f.taker : f.maker, seller = isBuy(f.takerAction) ? f.maker : f.taker;
  return isYes(f.takerAction)
    ? `转手 ${f.qty} 份“是”：${seller}卖给${buyer}，每份 ${y}，金库不变。`
    : `转手 ${f.qty} 份“否”：${seller}卖给${buyer}，每份 ${n}（等于“是” ${y}），金库不变。`;
}

/** 虚构的起始市场：270 对份额，金库 270 美元；tries 是几张示范单。 */
export const SCENARIOS: { start: { accounts: Record<string, Account>; orders: OrderIn[]; tries: Record<"mix" | Kind, Omit<OrderIn, "who">> } } = {
  start: {
    accounts: {
      你: { cash: 300, yes: 50, no: 50 },
      甲: { cash: 100, yes: 100, no: 60 },
      乙: { cash: 200, yes: 0, no: 80 },
      丙: { cash: 100, yes: 120, no: 80 },
      丁: { cash: 200, yes: 0, no: 0 },
    },
    orders: [
      { who: "甲", action: "sellYes", cents: 62, qty: 40 },
      { who: "乙", action: "buyNo", cents: 38, qty: 60 },
      { who: "丙", action: "sellYes", cents: 64, qty: 100 },
      { who: "乙", action: "buyNo", cents: 35, qty: 120 },
      { who: "丁", action: "buyYes", cents: 60, qty: 50 },
      { who: "丙", action: "sellNo", cents: 41, qty: 40 },
      { who: "丁", action: "buyYes", cents: 57, qty: 100 },
    ],
    tries: {
      mix: { action: "buyYes", cents: 62, qty: 100 },
      transfer: { action: "buyYes", cents: 62, qty: 40 },
      mint: { action: "buyNo", cents: 40, qty: 50 },
      merge: { action: "sellNo", cents: 38, qty: 40 },
    },
  },
};
