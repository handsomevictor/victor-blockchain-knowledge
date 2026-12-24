// 构建时从快照裁出组件要用的字段，作为属性传给组件，浏览器不下载整份 JSON。
import snap from "../../data/overview-snapshot.json";
import { money, TOTAL, type Data, type Parts, type Row, type Span } from "./thennow";

type Step = { price: number; qty: number; rest: number };
type Decomp = Record<Span, Step>;
const parts = (d: Decomp): Record<Span, Parts> => {
  const f = (s: Step): Parts => [s.price, s.qty, s.rest];
  return { all: f(d.all), y1: f(d.y1), y2: f(d.y2) };
};
const NAMES: Record<string, string> = { BSC: "BNB Chain", Tron: "TRON", "Hyperliquid L1": "Hyperliquid", "Plume Mainnet": "Plume" };
/** 链名统一成本书的写法。 */
export const chainName = (n: string) => NAMES[n] ?? n;

// 早就存在、DeFiLlama 半路才开始收录的条目（见快照的 remarks）。其他 late 条目是真的新产品。
const LATE = ["LayerZero V2", "JustLend sTRX", "SSV Network"];
function flagOf(s: (typeof snap.sectors)[number]): string | undefined {
  const x = (s.late as [string, string, number][]).find(([n]) => LATE.includes(n));
  if (s.name === "永续与衍生品") return "不含 Hyperliquid、Lighter 等交易所自有桥里的存款（数据源把它们归在桥类），所以不能代表整个永续行业。";
  return x && `2026 年的数里有 ${money(x[2])}来自 ${x[1].slice(0, 7)} 才开始收录的 ${x[0]}，不是突然长出来的；扣掉它是 ${money(s.tvl[2]! - x[2])}。`;
}

export function thenNowData(): Data {
  const dc = snap.decomp.chains as unknown as Record<string, Decomp>;
  const chain: Row[] = [
    { n: TOTAL, v: snap.macro.tvl.at, s: parts(snap.decomp.total as unknown as Decomp) },
    ...snap.chains.map((c): Row => ({ n: chainName(c.name), v: c.tvl, ...(dc[c.name] && { s: parts(dc[c.name]) }) })),
  ];
  const protocol = snap.topTvl.map((r): Row => ({ n: r.name, v: r.at, ...("decomp" in r && r.decomp ? { s: parts(r.decomp as unknown as Decomp) } : {}) }));
  const sector = snap.sectors.filter((s) => s.tvl[0] !== null).map((s): Row => { const flag = flagOf(s); return { n: s.name, v: s.tvl as number[], ...(flag && { flag }) }; });
  const core = snap.decomp.total.mix.map((m) => m.eth + m.btc + m.sol + m.other);
  return { dates: snap.dates, eth: snap.macro.price.eth, core, rows: { chain, protocol, sector } };
}
