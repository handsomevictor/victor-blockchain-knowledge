// 联合曲线交易器的纯逻辑：pump.fun 的 SOL 计价曲线 → 毕业 → PumpSwap 外盘池。
// 参数：2026-12-22 从链上全局配置账户读出（见 26.2 节来源）：虚拟 30 SOL、虚拟 10.73 亿枚、曲线可卖 7.931 亿枚、总量 10 亿枚、迁移费 0.015 SOL。
// 定价就是第 20 章的 x·y = k，直接复用 amm.ts 的 swap（手续费在外面单独算，所以传 fee = 0）。
//   买：付 B（含费）→ 净额 n = B/(1+f) 进曲线；卖：曲线吐出 g → 到手 g·(1−f)。
// 外盘池：定价用的 SOL = 真实 SOL + 虚拟 SOL（BOOST 那 17.58）；LP 费留在池子里。
import { swap } from "../amm/amm";

export const PUMP = { vSol: 30, vTok: 1_073_000_000, curveTok: 793_100_000, supply: 1_000_000_000, migrationFee: 0.015, curveFee: 0.0125 };
export const MAX_BUY = 1000;
/** 开盘价、开盘市值都只由参数决定。 */
const P0 = PUMP.vSol / PUMP.vTok;
const DUST = 1e-3; // 枚；浮点误差以内当作 0

export type Who = "you" | "others";
export type Dir = "buy" | "sell";
export type CurveState = {
  phase: "curve" | "pool";
  complete: boolean; // 曲线卖光、还没迁移
  x: number; // 定价用的 SOL
  y: number; // 定价用的枚数
  reserveTokens: number; // 合约或池子里真实的枚数
  realSol: number; // 合约或池子里真实的 SOL
  virtualSol: number; // 外盘池里只参与定价的 SOL
  you: number;
  others: number;
  burned: number;
  boosted: boolean;
  fees: number; // 累计手续费（SOL）
  youPaid: number;
  youGot: number;
};

export const startState = (): CurveState => ({
  phase: "curve", complete: false, x: PUMP.vSol, y: PUMP.vTok, reserveTokens: PUMP.supply, realSol: 0, virtualSol: 0,
  you: 0, others: 0, burned: 0, boosted: false, fees: 0, youPaid: 0, youGot: 0,
});

export const price = (s: { x: number; y: number }) => s.x / s.y; // SOL/枚
export const marketCap = (s: { x: number; y: number }) => price(s) * PUMP.supply; // 官方口径：现价 × 10 亿枚
export const outstanding = (s: CurveState) => s.you + s.others;
export const raised = (s: CurveState) => s.realSol;
export const progress = (s: CurveState) => (s.phase === "pool" || s.complete ? 1 : (PUMP.vTok - s.y) / PUMP.curveTok);

export function curveEnd() {
  const y = PUMP.vTok - PUMP.curveTok, x = (PUMP.vSol * PUMP.vTok) / y;
  return { x, y, raise: x - PUMP.vSol, multiple: x / y / P0 };
}

/** 卖出 q 枚之后的曲线价格：k / (虚拟枚数 − q)²。 */
export const priceAtSold = (q: number) => (PUMP.vSol * PUMP.vTok) / (PUMP.vTok - q) ** 2;
/** 价格涨到开盘价的 m 倍时，一共卖出了多少枚。 */
export const soldAtPriceMultiple = (m: number) => PUMP.vTok * (1 - 1 / Math.sqrt(m));

/** 外盘池：流通在外 q 枚时的价格（不计 LP 费让 k 略微变大）。 */
export function poolPriceAtOutstanding(s: CurveState, q: number): number {
  const y = s.y + outstanding(s) - q;
  return (s.x * s.y) / (y * y);
}

/** 画外盘曲线用的点：从没人持币一直画到价格 top；按池中剩余枚数的等比间隔取点，陡的地方不会断开。 */
export function poolPath(s: CurveState, top: number, n = 120): { q: number; p: number }[] {
  const all = s.y + outstanding(s), k = s.x * s.y, end = Math.min(all, Math.sqrt(k / top));
  return Array.from({ length: n + 1 }, (_, i) => { const y = all * (end / all) ** (i / n); return { q: all - y, p: k / (y * y) }; });
}

// 官方费用页（2026-12-07 更新）：外盘毕业池按 SOL 市值分档 [下限, 总费率]；LP 部分 420 以下 0.02%，以上 0.20%。
const TIERS: [number, number][] = [
  [0, 1.25], [420, 1.2], [1470, 1.15], [2460, 1.1], [3440, 1.05], [4420, 1], [9820, 0.95], [14740, 0.9], [19650, 0.85], [24560, 0.8],
  [29470, 0.75], [34380, 0.7], [39300, 0.65], [44210, 0.6], [49120, 0.55], [54030, 0.525], [58940, 0.5], [63860, 0.475], [68770, 0.45],
  [73681, 0.425], [78590, 0.4], [83500, 0.375], [88400, 0.35], [93330, 0.325], [98240, 0.3],
];
export function feeRate(s: CurveState): number {
  if (s.phase === "curve") return PUMP.curveFee;
  const m = marketCap(s) * (1 + 1e-12);
  return TIERS.filter(([lo]) => m >= lo).at(-1)![1] / 100;
}
const lpRate = (s: CurveState) => (s.phase === "curve" ? 0 : marketCap(s) * (1 + 1e-12) < 420 ? 0.0002 : 0.002);

export type TradeResult = {
  who: Who; dir: Dir;
  sol: number; // 买：实际付出（含费）；卖：到手（扣费后）
  fee: number;
  tokens: number;
  avg: number; // SOL/枚，含费
  before: number;
  after: number;
  impact: number; // 价格冲击，定义同 20.2 节
  cappedRefund: number; // 曲线剩余不够，没花掉的 SOL
  state: CurveState;
};

/** amount：买 = 付出的 SOL（含费）；卖 = 卖出持仓的百分之几。 */
export function trade(s: CurveState, who: Who, dir: Dir, amount: number): TradeResult {
  const bad = validateTradeInput(s, who, dir, amount);
  if (bad) throw new Error(bad);
  const f = feeRate(s), lp = lpRate(s), before = price(s);
  const pool = { x: s.x, y: s.y, fee: 0 };
  if (dir === "buy") {
    let net = amount / (1 + f), done = false;
    if (s.phase === "curve") {
      const left = curveEnd().x - s.x;
      if (net >= left) { net = left; done = true; }
    }
    const r = swap(pool, "buy", net), fee = net * f, sol = net + fee;
    const y = done ? curveEnd().y : r.pool.y, tokens = s.y - y;
    const st: CurveState = {
      ...s, complete: done, x: r.pool.x + net * lp, y, reserveTokens: s.reserveTokens - tokens, realSol: s.realSol + net * (1 + lp),
      [who]: s[who] + tokens, fees: s.fees + fee, youPaid: s.youPaid + (who === "you" ? sol : 0),
    };
    return { who, dir, sol, fee, tokens, avg: sol / tokens, before, after: price(st), impact: r.impact, cappedRefund: done ? Math.max(0, amount - sol) : 0, state: st };
  }
  const tokens = amount === 100 ? s[who] : (s[who] * amount) / 100;
  const r = swap(pool, "sell", tokens), fee = r.out * f, sol = r.out - fee;
  const st: CurveState = {
    ...s, x: r.pool.x + r.out * lp, y: r.pool.y, reserveTokens: s.reserveTokens + tokens, realSol: s.realSol - r.out * (1 - lp),
    [who]: s[who] - tokens, fees: s.fees + fee, youGot: s.youGot + (who === "you" ? sol : 0),
  };
  return { who, dir, sol, fee, tokens, avg: sol / tokens, before, after: price(st), impact: r.impact, cappedRefund: 0, state: st };
}

/** 毕业：剩下的 2.069 亿枚 + 募到的 SOL（扣 0.015）进外盘池；其中约 17.58 SOL 改为虚拟，真实的那份留给 BOOST。 */
export function migrate(s: CurveState): CurveState {
  if (s.phase !== "curve" || !s.complete) throw new Error("曲线还没卖光，不能迁移。");
  const x = s.realSol - PUMP.migrationFee, y = s.reserveTokens;
  const virtualSol = (x * y) / PUMP.supply; // 所有流通币都卖回来时，池子里还剩的 SOL
  return { ...s, phase: "pool", complete: false, x, y, virtualSol, realSol: x - virtualSol };
}

/** BOOST：用挪出来的那份 SOL 买币并销毁。真实情况是 5 分钟内分批买，这里一次做完，且期间没有别人交易。 */
export function runBoost(s: CurveState): { state: CurveState; spent: number; burned: number } {
  if (s.phase !== "pool" || s.boosted) throw new Error("只有刚毕业的池子能做一次 BOOST。");
  const r = swap({ x: s.x, y: s.y, fee: 0 }, "buy", s.virtualSol);
  return {
    spent: s.virtualSol, burned: r.out,
    state: { ...s, boosted: true, x: r.pool.x, y: r.pool.y, reserveTokens: s.reserveTokens - r.out, realSol: s.realSol + s.virtualSol, burned: s.burned + r.out },
  };
}

/** 你现在全部卖掉能到手多少 SOL（扣费）。 */
export function liquidate(s: CurveState): number {
  return s.complete || s.you < DUST ? 0 : trade(s, "you", "sell", 100).sol;
}

const NAME: Record<Who, string> = { you: "你", others: "其他人" };

export function validateTradeInput(s: CurveState, who: Who, dir: Dir, v: number): string | null {
  if (s.complete) return "曲线已经卖光，迁移之前买卖都暂停。先点“迁移到外盘”。";
  if (dir === "buy") {
    if (!(v > 0)) return "买入金额要大于 0。";
    if (v < 0.001) return "买入金额至少填 0.001 SOL。";
    if (v > MAX_BUY) return `买入金额最多填 ${MAX_BUY.toLocaleString("en-US")} SOL。`;
    return null;
  }
  if (s[who] < DUST) return `${NAME[who]}手里还没有币，没有东西可卖。`;
  if (!(v > 0)) return "卖出比例要大于 0。";
  if (v > 100) return "卖出比例要在 0 到 100 之间。";
  return null;
}

const n2 = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wan = (x: number) => n2(x / 1e4) + " 万枚";
/** 每百万枚多少 SOL */
export const perM = (p: number) => (p * 1e6).toFixed(4);

export function tradeNote(r: TradeResult): string {
  const a = perM(r.before), b = perM(r.after), pct = Math.abs(r.after / r.before - 1) * 100;
  const pc = pct.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
  const move = a === b ? `现价几乎不变（${a}）。` : r.after > r.before ? `现价从 ${a} 涨到 ${b}（+${pc}）。` : `现价从 ${a} 跌到 ${b}（${pct >= 99.95 ? "跌掉 99.9% 以上" : "−" + pc}）。`;
  const head = r.dir === "buy"
    ? `${NAME[r.who]}付 ${r.sol.toFixed(4)} SOL（其中手续费 ${r.fee.toFixed(4)}），拿到 ${wan(r.tokens)}`
    : `${NAME[r.who]}卖出 ${wan(r.tokens)}，到手 ${r.sol.toFixed(4)} SOL（已扣手续费 ${r.fee.toFixed(4)}）`;
  const cap = r.cappedRefund > 0 ? `曲线只剩这么多，多出的 ${r.cappedRefund.toFixed(4)} SOL 没有花掉。` : "";
  return `${head}，均价每百万枚 ${perM(r.avg)} SOL；${move}${cap}`;
}

export const previewNote = (r: TradeResult) => `预览：${tradeNote(r)}价格冲击 ${percentText(r.impact)}。`;
export const percentText = (x: number, digits = 2) => (x * 100).toFixed(digits) + "%";

/** 迁移前后的一句话；差多少按传进来的两个状态现算。 */
export function migrateNote(before: CurveState, after: CurveState): string {
  const gap = (price(after) / price(before) - 1) * 1e4;
  return `迁移完成：剩下的 ${wan(after.y)}和约 ${after.x.toFixed(2)} SOL 进入外盘池。现价从 ${perM(price(before))} 变成 ${perM(price(after))}，${gap < 0 ? "低" : "高"}了万分之 ${Math.abs(gap).toFixed(1)}，来自 0.015 SOL 的迁移费和参数取整。`;
}

export const boostNote = (before: CurveState, r: { state: CurveState; spent: number; burned: number }) =>
  `BOOST 用 ${r.spent.toFixed(2)} SOL 买入并销毁 ${wan(r.burned)}，现价从 ${perM(price(before))} 涨到 ${perM(price(r.state))}（假设这期间没有别人交易）。`;

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
/** “你 / 其他人”手里各多少万枚 */
export const holdingsText = (s: CurveState) => `${n0(s.you / 1e4)} / ${n0(s.others / 1e4)}`;

/** 纵轴刻度：最多 5 个字符，免得被图的左边裁掉。 */
export function axisLabel(v: number): string {
  if (v >= 1e4) return v < 9.95e4 ? (v / 1e4).toFixed(1) + "万" : Math.round(v / 1e4) + "万";
  return v < 9.995 ? v.toFixed(2) : v < 99.95 ? v.toFixed(1) : String(Math.round(v));
}

export function positionNote(s: CurveState): string {
  if (s.youPaid === 0) return "你还没有买过。";
  const head = `你一共付出 ${s.youPaid.toFixed(4)} SOL、收回 ${s.youGot.toFixed(4)} SOL`;
  if (s.complete && s.you >= DUST) return `${head}。曲线已卖光，迁移完成前暂时卖不掉。`;
  const v = liquidate(s), pnl = s.youGot + v - s.youPaid;
  const t = Math.abs(pnl) < 0.00005 ? "不赚不亏" : `${pnl > 0 ? "赚" : "亏"} ${Math.abs(pnl).toFixed(4)} SOL`;
  return s.you < DUST ? `${head}，手里已经没有币，合计${t}。` : `${head}。现在全部卖掉能再拿 ${v.toFixed(4)} SOL，合计${t}。`;
}

export const multipleNote = (s: CurveState) => `现价是开盘价的 ${(price(s) / P0).toFixed(2)} 倍。`;
