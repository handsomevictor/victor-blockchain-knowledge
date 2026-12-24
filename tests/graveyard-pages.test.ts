// 第 31.5–31.8 节正文里的数字，要和数据、和算式对得上。
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { GRAVES, CAUSES, FUNDS, type FundsId } from "../src/data/graveyard";
import { causeRows } from "../src/widgets/graveyard/graveyard";
import { findRounds, gaps, dateToDay, START, type Point } from "../src/widgets/cycleruler/cycleruler";
import btc from "../src/data/btc-cycles.json";

const page = (n: string) => readFileSync(`src/content/docs/protocols/31-industry-overview/${n}.mdx`, "utf8");
const P = btc.points as Point[];
const at = (d: string) => P.find((x) => x[0] === dateToDay(d))![1];
const days = (a: string, b: string) => dateToDay(b) - dateToDay(a);

describe("31.7 项目墓地", () => {
  const t = page("07-graveyard");
  it("死因表逐行一致", () => {
    for (const r of causeRows(GRAVES)) expect(t).toContain(`| ${r.label} | ${r.main} | ${r.any} |`);
    expect(t.match(/^### \d\. /gm)).toHaveLength(CAUSES.length);
  });
  it("用户的钱：四行个数一致、合计 70", () => {
    const n = (k: FundsId) => GRAVES.filter((x) => x.fundsKind === k).length;
    expect(t).toContain(`| 大体能拿回，或本来就没动到 | ${n("back")} |`);
    expect(t).toContain(`| 只拿回一部分，或还在等 | ${n("part")} |`);
    expect(t).toContain(`| 大多没拿回 | ${n("lost")} |`);
    expect(t).toContain(`| 没人欠你钱，亏在币价上 | ${n("price")} |`);
    expect((Object.keys(FUNDS) as FundsId[]).reduce((s, k) => s + n(k), 0)).toBe(70);
  });
  it("举例的项目确实属于那一类", () => {
    const g = (id: string) => GRAVES.find((x) => x.id === id)!;
    expect(["busd", "bitmex", "leap"].map((i) => g(i).fundsKind)).toEqual(["back", "back", "back"]);
    expect(["mtgox", "celsius", "ascendex"].map((i) => g(i).fundsKind)).toEqual(["part", "part", "part"]);
    expect(["bitconnect", "terra", "multichain"].map((i) => g(i).fundsKind)).toEqual(["lost", "lost", "lost"]);
    expect(["stepn", "opensea", "magiceden"].map((i) => g(i).fundsKind)).toEqual(["price", "price", "price"]);
    const c: Record<string, string[]> = { incentive: ["blast", "berachain", "stepn"], revenue: ["zapper", "eigenda", "notional"], hack: ["balancer", "drift", "kinto"], run: ["terra", "3ac", "voyager", "blockfi", "stream", "elixir"], replaced: ["bitmex", "perp", "loopring"], team: ["multichain", "sushi", "movement"], fraud: ["ftx", "celsius", "bitconnect", "quadriga"], reg: ["diem", "busd", "bittrex"] };
    for (const [k, ids] of Object.entries(c)) for (const i of ids) expect([i, g(i).cause]).toEqual([i, k]);
    expect(GRAVES.filter((x) => x.cause === "reg")).toHaveLength(3);
  });
  it("年份个数", () => {
    const y = (...a: string[]) => GRAVES.filter((x) => a.some((k) => x.died.startsWith(k))).length;
    expect([y("2025", "2026"), y("2022")]).toEqual([42, 16]);
    expect(t).toContain("2025–2026 年的占了 42 个");
    expect(t).toContain("**年份选 2022**：16 个里");
  });
});

describe("31.5 周期", () => {
  const t = page("05-cycles").replace(/<br\/>/g, "，").replace(/<[^>]*>/g, "");
  it("高低点表：跌幅和天数由数据算出", () => {
    const rows: [string, string, string, number][] = [["2013-12-04", "2015-01-14", "84.9%", 406], ["2017-12-16", "2018-12-15", "83.4%", 364], ["2021-11-08", "2022-11-21", "76.7%", 378], ["2025-10-06", "2026-12-05", "65.5%", 425], ["2011-06-08", "2011-11-18", "92.7%", 163]];
    for (const [a, b, drop, n] of rows) {
      expect(`${((1 - at(b) / at(a)) * 100).toFixed(1)}%`).toBe(drop);
      expect(days(a, b)).toBe(n);
      expect(t).toMatch(new RegExp(`\\| ${a}，[^\\n|]*\\| ${b}，[^\\n|]*\\| ${drop} \\| ${n} \\|`));
    }
    expect(((1 - at("2026-12-23") / at("2025-10-06")) * 100).toFixed(1)).toBe("62.3");
    expect(((1 - at("2013-07-06") / at("2013-04-09")) * 100).toFixed(1)).toBe("71.0");
    expect(((1 - at("2020-03-12") / at("2019-06-26")) * 100).toFixed(1)).toBe("62.5");
  });
  it("减半到高点、间隔", () => {
    expect([days("2012-11-28", "2013-12-04"), days("2016-07-09", "2017-12-16"), days("2020-05-11", "2021-11-08"), days("2024-04-20", "2025-10-06")]).toEqual([371, 525, 546, 534]);
    expect(gaps(findRounds(P, 0.64, 3, START.neat))).toEqual([1473, 1423, 1428]);
    for (const s of ["| 371 |", "| 525 | 1,473 天 |", "| 546 | 1,423 天 |", "| 534 | 1,428 天 |", "最多差 38 天"]) expect(t).toContain(s);
    expect(Math.max(...[1473, 1423, 1428].map((x) => Math.abs(x - 1461)))).toBe(38);
  });
});

describe("31.6 ETF 与囤币公司", () => {
  const t = page("06-etf-treasuries");
  it("资产减少的拆分", () => {
    const drop = 1138.33 - 525.1, out = 569.01 - 490.7;
    expect([Math.round(drop), Math.round(out), Math.round((out / drop) * 100), Math.round(drop - out)]).toEqual([613, 78, 13, 535]);
    expect(Math.round((1138.33 * 45700) / 87605)).toBe(594);
    for (const s of ["少了约 613 亿", "$569 - 491 = 78$ 亿，占 13%", "剩下约 535 亿，占 87%", "也只剩约 594 亿"]) expect(t).toContain(s);
  });
  it("发股例子与 Strategy 账面", () => {
    expect([(120 / 110).toFixed(2), (108 / 110).toFixed(2), (92 / 90).toFixed(2), (230 / 220).toFixed(3)]).toEqual(["1.09", "0.98", "1.02", "1.045"]);
    const v = (855_000 * at("2026-12-23")) / 1e8;
    expect([Math.round(v), Math.round(644.2 - v)]).toEqual([402, 242]);
    expect(t).toContain("约 402 亿，账面亏约 242 亿");
  });
});

describe("31.8 幸存者", () => {
  const t = page("08-survivors-newcomers");
  it("11 个名字、11 个新面孔", () => {
    const names = ["Binance", "Bybit", "Bitfinex", "THORChain", "Euler", "Solana", "Curve", "Aave", "Hyperliquid", "Polymarket", "Tornado Cash"];
    for (const n of names) expect(t).toContain(`- **${n}**。`);
    expect(t.split("## 11 个名字")[1].split("### 一个对照：Morpho")[0].match(/^- \*\*/gm)).toHaveLength(names.length);
    for (const s of ["description: 11 个差点死掉的名字", "本书从 11 个例子里归纳"]) expect(t).toContain(s);
    expect(names).toHaveLength(11);
    expect(t).toContain("### 一个对照：Morpho");
    const table = t.split("| 名字 | 做什么 |")[1].split("\n\n")[0];
    expect(table.split("\n").filter((l) => l.startsWith("| ")).length).toBe(11);
  });
  it("缩水比例", () => {
    expect(Math.round((1 - 1.7 / 22) * 100)).toBe(92);
    expect(Math.round((1 - 41.1 / 131.9) * 100)).toBe(69);
    // Flap：8 月 31 天 5,082 万美元，12 月前 23 天 1,199 万；比日均
    expect(Math.round((1 - 11.99 / 23 / (50.82 / 31)) * 100)).toBe(68);
  });
});
