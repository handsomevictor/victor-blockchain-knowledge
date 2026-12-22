// 逐仓保证金与强平价（按 Hyperliquid 文档“Margining”“Liquidations”）。
//   维持保证金率 l = 1 / (2 × 最大杠杆)：等于“最大杠杆下初始保证金”的一半。
//   账户价值（逐仓）= 投入的保证金 + 未实现盈亏；未实现盈亏 = 方向 × 数量 × (标记价 − 入场价)
//   维持保证金 = l × 数量 × 标记价
//   账户价值 < 维持保证金 → 触发清算（先在订单簿上市价平仓）；
//   账户价值 < 2/3 × 维持保证金 → 后备清算（由清算金库接管）。
// 文档里的强平价公式：liq = price − side × margin_available / size / (1 − l × side)，
//   其中 margin_available = 账户价值 − 维持保证金（都按当前标记价 price 算）。
// 化简后与当前标记价无关：多头 liq = (入场价 − 保证金/数量) / (1 − l)；空头 liq = (入场价 + 保证金/数量) / (1 + l)。

export type Side = 1 | -1;
export type Position = { side: Side; entry: number; size: number; margin: number; maxLev: number };

export const maintRate = (maxLev: number) => 1 / (2 * maxLev);
export const BACKSTOP_FRACTION = 2 / 3;

/** 强平价；多头保证金不少于名义价值时返回 null（价格跌到 0 也不会被强平）。 */
export function liqPrice(p: Position): number | null {
  const l = maintRate(p.maxLev);
  const x = p.entry - (p.side * p.margin) / p.size;
  const v = x / (1 - p.side * l);
  return v > 0 ? v : null;
}

/** 文档原式：从当前标记价出发计算（用来验证化简式）。 */
export function liqPriceDocs(p: Position & { mark: number }): number {
  const l = maintRate(p.maxLev);
  const equity = p.margin + p.side * p.size * (p.mark - p.entry);
  const avail = equity - l * p.size * p.mark;
  return p.mark - (p.side * avail) / p.size / (1 - l * p.side);
}

/** 破产价：账户价值归零的价格。 */
export function bankruptPrice(p: Position): number {
  return p.entry - (p.side * p.margin) / p.size;
}

export type Stage = "safe" | "market" | "backstop" | "bankrupt";
export type State = { pnl: number; equity: number; maint: number; ratio: number; stage: Stage };

export function positionState(p: Position & { mark: number }): State {
  const pnl = p.side * p.size * (p.mark - p.entry) + 0; // + 0 把 −0 变成 +0
  const equity = p.margin + pnl;
  const maint = maintRate(p.maxLev) * p.size * p.mark;
  const ratio = equity > 0 ? maint / equity : Infinity;
  let stage: Stage = "safe";
  if (equity < 0) stage = "bankrupt";
  else if (equity < BACKSTOP_FRACTION * maint) stage = "backstop";
  else if (equity < maint) stage = "market";
  return { pnl, equity, maint, ratio, stage };
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };
export function parseNum(text: string, min: number, max: number, rawName: string): Parsed {
  // 名字以拉丁字母或数字结尾时，后面接中文要空一格（如“放大系数 A 要是数字”）
  const name = /[A-Za-z0-9]$/.test(rawName) ? rawName + " " : rawName;
  const lead = /^[A-Za-z0-9]/.test(rawName) ? " " : "";
  const t = text.trim().replace(/[,，_]/g, "");
  if (t === "") return { ok: false, error: `请填写${lead}${name.trimEnd()}。` };
  if (t.startsWith("-")) return { ok: false, error: `${name}不能是负数。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要是数字，例如 ${min < 1 ? "2.5" : min.toLocaleString("en-US")}。` };
  const v = Number(t);
  if (v === 0 && min > 0) return { ok: false, error: `${name}要大于 0。` };
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}

// ---------- 清算瀑布（简化演示） ----------
// 价格一下子跳到 gap（标记价）。
//   安全：不清算。
//   跳到“触发线”与“后备线”之间，且订单簿接得住：在簿上按 gap 平仓，剩余保证金还给交易者。
//   簿接不住：价格继续滑到后备线（或 gap 已在后备线以下）时，清算金库按当时价格接管仓位和剩余保证金，交易者归零；
//     清算金库之后在 unwind 价平掉，盈亏 = 保证金 + 方向 × 数量 × (unwind − 入场价)。
//   gap 越过破产价：账户价值为负，触发自动减仓（ADL），窟窿由被减仓的盈利对手方承担（少赚），HLP 不承担。
export type WaterfallStage = "safe" | "book" | "backstop" | "adl";
export type Waterfall = {
  final: WaterfallStage;
  takeover: number | null; // 清算金库接管价
  traderBack: number; // 交易者拿回的保证金
  traderLoss: number; // 交易者亏掉的保证金
  hlpPnl: number; // 清算金库（HLP）的盈亏
  deficit: number; // ADL 要填的窟窿
};

/** 后备线：账户价值 = 2/3 × 维持保证金 的价格。 */
export function backstopPrice(p: Position): number {
  return bankruptPrice(p) / (1 - p.side * BACKSTOP_FRACTION * maintRate(p.maxLev));
}

export function waterfall(a: { pos: Position; gap: number; bookAbsorbs: boolean; unwind: number }): Waterfall {
  const { pos } = a;
  const s = positionState({ ...pos, mark: a.gap });
  const equityAt = (px: number) => pos.margin + pos.side * pos.size * (px - pos.entry);
  if (s.stage === "safe") return { final: "safe", takeover: null, traderBack: s.equity, traderLoss: pos.margin - s.equity, hlpPnl: 0, deficit: 0 };
  if (s.stage === "bankrupt") return { final: "adl", takeover: null, traderBack: 0, traderLoss: pos.margin, hlpPnl: 0, deficit: -s.equity };
  if (s.stage === "market" && a.bookAbsorbs) return { final: "book", takeover: null, traderBack: s.equity, traderLoss: pos.margin - s.equity, hlpPnl: 0, deficit: 0 };
  const takeover = s.stage === "backstop" ? a.gap : backstopPrice(pos);
  return { final: "backstop", takeover, traderBack: 0, traderLoss: pos.margin, hlpPnl: equityAt(a.unwind), deficit: 0 };
}
