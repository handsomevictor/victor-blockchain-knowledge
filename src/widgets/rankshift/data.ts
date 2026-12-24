// 构建时从快照裁出五张榜单，作为属性传给组件。
import snap from "../../data/overview-snapshot.json";
import { chainName } from "../thennow/data";
import type { List, Row } from "./rankshift";

type Src = { name: string; at: number[]; rank: (number | null)[]; days?: number[] };
const rowsOf = (a: Src[]): Row[] => a.map((x) => {
  const part = x.days?.map((d) => (d > 0 && d < 25 ? d : 0));
  return { n: x.name, r: x.rank, v: x.at, ...(part?.some((d) => d) && { part }) };
});

function chainRows(): Row[] {
  const lists = snap.chainTop as unknown as [string, number][][];
  const names = [...new Set(lists.flat().map(([n]) => n))];
  return names.map((n) => {
    const c = snap.chains.find((x) => x.name === n);
    const note = n === "Anubis" ? "这个数存疑：几乎全在一个 2026-05 才上线的交易所里，本书没有独立核实。" : undefined;
    const pos = lists.map((l) => l.findIndex(([m]) => m === n));
    return { n: chainName(n), r: c ? c.rank : pos.map((i) => (i < 0 ? -1 : i + 1)), v: c ? c.tvl : pos.map((i, k) => (i < 0 ? null : lists[k][i][1])), ...(note && { note }) };
  });
}

export function rankData(): List[] {
  const dates = snap.dates;
  return [
    { id: "tvl", label: "协议：存了多少钱", unit: "TVL", n: 30, dates, rows: rowsOf(snap.topTvl), note: "含流动性质押和重复计算，不含交易所、桥、公链本身。" },
    { id: "chain", label: "链：存了多少钱", unit: "TVL", n: 30, dates, rows: chainRows(), note: "不含流动性质押、重复计算和桥，所以和协议榜不能相加。" },
    { id: "fees", label: "协议：30 天收费", unit: "30 天费用", n: 15, dates, rows: rowsOf(snap.topFees), note: "Hyperliquid 在 2024 年那一栏只有 1 天数据，所以它看起来是“新进”，其实不是新面孔。" },
    { id: "dex", label: "DEX：30 天成交", unit: "30 天成交", n: 15, dates, rows: rowsOf(snap.topDex), note: "按 DeFiLlama 现在给出的历史数据排；PancakeSwap 的 2024 年数字后来被大幅下修过。" },
    { id: "oi", label: "永续：未平仓量", unit: "未平仓量", n: 10, dates, rows: rowsOf(snap.topOi), note: "2024 年收录的交易所很少，左边那一栏的名次只作参考。" },
  ];
}
