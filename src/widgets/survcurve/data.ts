// 构建时从快照裁出曲线，作为属性传给组件。
import snap from "../../data/overview-snapshot.json";
import type { Curve, Group } from "./survcurve";

type Km = { n: number; medianMonths: number | null; curve: number[][] };
const one = (id: string, label: string, k: Km): Curve => ({ id, label, n: k.n, median: k.medianMonths, pts: k.curve });

export function survData(): Group[] {
  const { byEntry, byCat, all, dataEndCensored, relative99, over10m } = snap.survival.km as unknown as Record<"all" | "dataEndCensored" | "relative99" | "over10m", Km> & Record<"byEntry" | "byCat", Record<string, Km>>;
  return [
    { id: "def", label: "“死”怎么定义", curves: [one("all", "跌破 10 万美元（基准）", all), one("dataEndCensored", "基准，但数据中断不算死", dataEndCensored), one("relative99", "跌到自己高点的 1%", relative99), one("over10m", "基准，只看曾到 1,000 万的", over10m)] },
    { id: "year", label: "哪一年进来的", curves: Object.entries(byEntry).map(([y, k]) => one(y, `${y} 年进入`, k)) },
    { id: "cat", label: "属于哪个赛道", curves: Object.entries(byCat).map(([c, k]) => one(c, c, k)) },
  ];
}
