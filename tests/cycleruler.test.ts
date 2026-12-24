import { describe, it, expect } from "vitest";
import data from "../src/data/btc-cycles.json";
import { findRounds, gaps, dayToDate, dateToDay, verdict, restartLine, openLine, scan, scanLine, clampDrop, START, type Point, type Restart } from "../src/widgets/cycleruler/cycleruler";

const P = data.points as Point[];
const tops = (drop: number, up: Restart = 3, from = START.neat) => findRounds(P, drop, up, from).map((r) => dayToDate(r.topDay));
const gp = (drop: number, up: Restart = 3, from = START.neat) => gaps(findRounds(P, drop, up, from));

describe("数据：BTC 日收盘的精简序列", () => {
  it("日期严格递增、价格为正、首尾正确", () => {
    for (let i = 1; i < P.length; i++) expect(P[i][0]).toBeGreaterThan(P[i - 1][0]);
    expect(P.every(([, p]) => p > 0)).toBe(true);
    expect([dayToDate(P[0][0]), dayToDate(P.at(-1)![0]), P.at(-1)![1], P.length]).toEqual(["2010-07-18", "2026-12-23", 47013, 544]);
    expect(data.asOf).toBe("2026-12-23");
  });
  it("正文引用的高低点", () => {
    const at = (d: string) => P.find((x) => x[0] === dateToDay(d))?.[1];
    expect([at("2013-12-04"), at("2015-01-14"), at("2017-12-16"), at("2018-12-15"), at("2021-11-08"), at("2022-11-21"), at("2025-10-06"), at("2026-12-05")])
      .toEqual([1132, 171.41, 19188, 3180, 67559, 15766, 124728, 43025]);
  });
});

describe("识别一轮：小例子手算", () => {
  const mini: Point[] = [[0, 10], [1, 100], [2, 45], [3, 30], [4, 80], [5, 95], [6, 200], [7, 90]];
  it("跌 50%、涨回 3 倍", () => {
    expect(findRounds(mini, 0.5, 3, 0)).toEqual([
      { topDay: 1, topPrice: 100, lowDay: 3, lowPrice: 30, open: false },
      { topDay: 6, topPrice: 200, lowDay: 7, lowPrice: 90, open: true },
    ]);
  });
  it("恰好跌到门槛也算；差一点不算", () => {
    expect(findRounds([[0, 100], [1, 50]], 0.5, 3, 0)).toHaveLength(1);
    expect(findRounds([[0, 100], [1, 50.1]], 0.5, 3, 0)).toHaveLength(0);
  });
  it("重新开始的条件决定中间那次算不算", () => {
    const s: Point[] = [[0, 100], [1, 20], [2, 50], [3, 24], [4, 70], [5, 30], [6, 150], [7, 60]];
    expect(findRounds(s, 0.5, 2, 0).map((r) => r.topDay)).toEqual([0, 2, 4, 6]);
    expect(findRounds(s, 0.5, 3, 0).map((r) => r.topDay)).toEqual([0, 4, 6]);
    expect(findRounds(s, 0.5, "ath", 0).map((r) => r.topDay)).toEqual([0, 6]);
  });
  it("恰好涨到 3 倍就重新开始；空序列不出错", () => {
    expect(findRounds([[0, 100], [1, 20], [2, 60], [3, 25]], 0.5, 3, 0).map((r) => r.topDay)).toEqual([0, 2]);
    expect(findRounds([], 0.5, 3, 0)).toEqual([]);
    expect(findRounds([[0, 100], [5, 50]], 0.5, 3, 3)).toEqual([]);
  });
});

describe("真实数据：结论随门槛翻转（用全部 6,003 天在 Python 里另算过）", () => {
  it("60% 与 64%", () => {
    expect(tops(0.6)).toEqual(["2013-12-04", "2017-12-16", "2019-06-26", "2021-11-08", "2025-10-06"]);
    expect(gp(0.6)).toEqual([1473, 557, 866, 1428]);
    expect(tops(0.64)).toEqual(["2013-12-04", "2017-12-16", "2021-11-08", "2025-10-06"]);
    expect(gp(0.64)).toEqual([1473, 1423, 1428]);
  });
  it("翻转点在 62% 与 63% 之间；66% 起 2025 那次也不算", () => {
    expect([gp(0.62).length, gp(0.63).length, gp(0.65).length, gp(0.66).length, gp(0.76).length, gp(0.77).length]).toEqual([4, 3, 3, 2, 2, 1]);
  });
  it("从 2010 年数起，64% 也不整齐", () => {
    expect(tops(0.64, 3, START.all)).toEqual(["2011-06-08", "2013-04-09", "2013-12-04", "2017-12-16", "2021-11-08", "2025-10-06"]);
    expect(gp(0.64, 3, START.all)).toEqual([671, 239, 1473, 1423, 1428]);
  });
  it("要创新高才算新一轮，60% 也整齐；涨 2 倍就算，50% 有 7 个高点", () => {
    expect(gp(0.6, "ath")).toEqual([1473, 1423, 1428]);
    expect(gp(0.5, 2)).toEqual([1473, 557, 657, 209, 1428]);
  });
  it("最后一轮的低点还没定局", () => {
    const r = findRounds(P, 0.64, 3, START.neat);
    expect(r.map((x) => x.open)).toEqual([false, false, false, true]);
    expect([dayToDate(r[3].lowDay), r[3].lowPrice]).toEqual(["2026-12-05", 43025]);
  });
});

describe("给读者看的句子", () => {
  const v = (drop: number, up: Restart = 3, from = START.neat) => verdict(findRounds(P, drop, up, from));
  it("完整句子", () => {
    expect(v(0.6)).toEqual({ tone: "messy", text: "识别出 5 个高点，4 个间隔：1,473、557、866、1,428 天。最长的是最短的 2.6 倍，看不出固定的长度。" });
    expect(v(0.64)).toEqual({ tone: "neat", text: "识别出 4 个高点，3 个间隔：1,473、1,423、1,428 天。最长的只比最短的多 3.5%，看上去很整齐。" });
    expect(v(0.7)).toEqual({ tone: "few", text: "识别出 3 个高点，只有 2 个间隔：1,473、1,423 天。两个数凑巧接近并不稀奇，说明不了规律。" });
    expect(v(0.8)).toEqual({ tone: "few", text: "识别出 2 个高点，只有 1 个间隔：1,473 天。一个数看不出规律。" });
    expect(v(0.84, 3, START.neat)).toEqual({ tone: "few", text: "只识别出 1 个高点，没有间隔可比。" });
    expect(v(0.85)).toEqual({ tone: "few", text: "按这个门槛，一轮也没有。" });
  });
  it("规则说明与未定局说明", () => {
    expect(restartLine(0.6, 3)).toBe("规则：从最高点跌掉 60% 以上，记一个高点；再从低点涨到 3 倍，才开始找下一个高点。");
    expect(restartLine(0.45, 2)).toBe("规则：从最高点跌掉 45% 以上，记一个高点；再从低点涨到 2 倍，才开始找下一个高点。");
    expect(restartLine(0.6, "ath")).toBe("规则：从最高点跌掉 60% 以上，记一个高点；要等价格重新创出历史新高，才开始找下一个高点。");
    expect(openLine(findRounds(P, 0.64, 3, START.neat))).toBe("最后一行还没有定局：2026-12-05 只是到 2026-12-23 为止的最低收盘，不等于这一轮的低点。");
    expect(openLine(findRounds(P, 0.8, 3, START.neat))).toBe("");
    expect(openLine([])).toBe("");
  });
  it("扫一遍所有门槛", () => {
    const s = scan(P, 3, START.neat);
    expect(s.map((x) => x.drop)).toEqual(Array.from({ length: 56 }, (_, i) => 30 + i));
    expect(s.filter((x) => x.tone === "neat").map((x) => x.drop)).toEqual([63, 64, 65]);
    expect(scanLine(s)).toBe("30% 到 85% 共 56 档，其中 3 档看上去整齐（63%–65%），33 档看不出固定长度，20 档间隔太少、没法判断。");
    expect(scanLine(scan(P, 3, START.all)).includes("0 档看上去整齐，")).toBe(true);
    expect(scan(P, "ath", START.neat).filter((x) => x.tone === "neat").map((x) => x.drop)).toEqual([54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65]);
  });
  it("扫描结果和单个门槛的结论处处一致", () => {
    for (const up of [2, 3, "ath"] as Restart[]) for (const from of [START.all, START.neat])
      for (const x of scan(P, up, from)) expect(x.tone).toBe(verdict(findRounds(P, x.drop / 100, up, from)).tone);
  });
  it("输入收进合法范围", () => {
    expect([clampDrop(10), clampDrop(99), clampDrop(60.4), clampDrop(NaN)]).toEqual([30, 85, 60, 60]);
  });
  it("日期换算互逆", () => {
    expect(dayToDate(dateToDay("2024-02-29"))).toBe("2024-02-29");
    expect(dateToDay("2010-07-18")).toBe(0);
  });
});
