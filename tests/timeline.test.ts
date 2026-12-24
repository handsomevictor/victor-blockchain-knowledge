import { describe, it, expect } from "vitest";
import { EVENTS, type Ev } from "../src/data/events";
import { BTC_CLOSES } from "../src/data/btc-closes";
import { filterEvents, months, monthLabel, whenText, groupByMonth, countLine, hiddenLine, catCounts, layout, nearest, readout, MARKS, markRows, type Query } from "../src/widgets/timeline/timeline";

const ev = (id: string, date: string, cat: Ev["cat"], w: Ev["w"], title: string, why = "", see: string[] = [], when?: string): Ev => ({ id, date, cat, w, title, why, see, src: [{ label: "某报", url: "https://example.com/" }], ...(when ? { when } : {}) });
const A: Ev[] = [
  ev("b", "2025-02-20", "hack", 3, "交易所被盗", "钥匙没丢", ["29.4"]),
  ev("a", "2025-02-03", "price", 2, "关税大跌", "爆仓"),
  ev("c", "2025-03-15", "policy", 1, "某国通过法案", "税率", [], "2025-03"),
  ev("d", "2026-01-06", "policy", 3, "Coinbase 撤回支持", "分歧"),
];
const all: Query = { month: "all", cat: "all", min: 1, q: "" };
const ids = (a: Ev[]) => a.map((x) => x.id);

describe("筛选", () => {
  it("默认按时间从早到晚，可反过来，不改动原数组", () => {
    expect(ids(filterEvents(A, all))).toEqual(["a", "b", "c", "d"]);
    expect(ids(filterEvents(A, all, "new"))).toEqual(["d", "c", "b", "a"]);
    expect(ids(A)).toEqual(["b", "a", "c", "d"]);
  });
  it("月份、年份、类别、重要程度可以叠加", () => {
    expect(ids(filterEvents(A, { ...all, month: "2025-02" }))).toEqual(["a", "b"]);
    expect(ids(filterEvents(A, { ...all, month: "2025" }))).toEqual(["a", "b", "c"]);
    expect(ids(filterEvents(A, { ...all, cat: "policy" }))).toEqual(["c", "d"]);
    expect(ids(filterEvents(A, { ...all, min: 3 }))).toEqual(["b", "d"]);
    expect(ids(filterEvents(A, { ...all, min: 2, month: "2025-02" }))).toEqual(["a", "b"]);
    expect(ids(filterEvents(A, { ...all, month: "2025", cat: "policy", min: 3 }))).toEqual([]);
  });
  it("搜索：不分大小写，查标题、说明、类别名、小节号，忽略首尾空格；多个词要同时出现", () => {
    expect(ids(filterEvents(A, { ...all, q: " coinbase " }))).toEqual(["d"]);
    expect(ids(filterEvents(A, { ...all, q: "COINBASE" }))).toEqual(["d"]);
    expect(ids(filterEvents(A, { ...all, q: "钥匙" }))).toEqual(["b"]);
    expect(ids(filterEvents(A, { ...all, q: "政策" }))).toEqual(["c", "d"]);
    expect(ids(filterEvents(A, { ...all, q: "29.4" }))).toEqual(["b"]);
    expect(ids(filterEvents(A, { ...all, q: "被盗 钥匙" }))).toEqual(["b"]);
    expect(ids(filterEvents(A, { ...all, q: "被盗　关税" }))).toEqual([]);
    expect(ids(filterEvents(A, { ...all, q: "ＣＯＩＮＢＡＳＥ" })), "全角字母").toEqual(["d"]);
    expect(ids(filterEvents(A, { ...all, q: "２９．４" })), "全角数字").toEqual(["b"]);
    expect(ids(filterEvents([ev("w", "2025-01-01", "token", 3, "ＳＯＬ 上线")], { ...all, q: "sol" })), "正文里的全角").toEqual(["w"]);
  });
  it("搜索时不受重要程度限制，但仍受月份和类别限制", () => {
    expect(ids(filterEvents(A, { ...all, min: 3, q: "法案" }))).toEqual(["c"]);
    expect(ids(filterEvents(A, { ...all, min: 3, q: "法案", month: "2025-02" }))).toEqual([]);
    expect(ids(filterEvents(A, { ...all, min: 3, q: "   " }))).toEqual(["b", "d"]);
  });
});

describe("分组与文字", () => {
  it("月份列表从早到晚，不重复", () => { expect(months(A)).toEqual(["2025-02", "2025-03", "2026-01"]); });
  it("月份与日期写成中文", () => {
    expect(monthLabel("2025-02")).toBe("2025 年 2 月");
    expect(whenText(A[0])).toBe("2 月 20 日");
    expect(whenText(A[2])).toBe("2025-03");
  });
  it("按月分组，组的顺序跟着列表走", () => {
    expect(groupByMonth(filterEvents(A, all)).map((g) => [g.month, ids(g.items)])).toEqual([["2025-02", ["a", "b"]], ["2025-03", ["c"]], ["2026-01", ["d"]]]);
    expect(groupByMonth(filterEvents(A, all, "new")).map((g) => g.month)).toEqual(["2026-01", "2025-03", "2025-02"]);
  });
  it("计数句", () => {
    expect(countLine(A, all)).toBe("共 4 条，全部符合条件。");
    expect(countLine(A, { ...all, min: 3 })).toBe("共 4 条，现在显示最重要的 2 条。");
    expect(countLine(A, { ...all, min: 2 })).toBe("共 4 条，现在显示重要的 3 条。");
    expect(countLine(A, { ...all, month: "2025-02", min: 3 })).toBe("共 4 条，符合条件的有 1 条。");
    expect(countLine(A, { ...all, q: "法案", min: 3 })).toBe("在全部 4 条里搜索“法案”，找到 1 条。");
    expect(countLine(A, { ...all, q: "没有这个词" })).toBe("在全部 4 条里搜索“没有这个词”，没有找到。换个词试试，比如“稳定币”或“起诉”。");
    expect(countLine(A, { ...all, q: "法案", month: "2025-02" })).toBe("在选定的月份和类别里搜索“法案”，没有找到。可以把月份和类别改回“全部”。");
    expect(countLine(A, { ...all, month: "2025-02", cat: "policy" })).toBe("共 4 条，没有符合条件的。把月份或类别改回“全部”试试。");
  });
  it("有小事被隐藏时要说出来，搜索时和没有隐藏时不说", () => {
    expect(hiddenLine(A, { ...all, min: 3, month: "2025-02" })).toBe("这个范围里还有 1 条较小的事没有显示。");
    expect(hiddenLine(A, { ...all, min: 3 })).toBe("这个范围里还有 2 条较小的事没有显示。");
    expect(hiddenLine(A, all)).toBe("");
    expect(hiddenLine(A, { ...all, min: 3, q: "法案" })).toBe("");
    expect(hiddenLine(A, { ...all, min: 3, month: "2026-01" })).toBe("");
  });
  it("月份无结果但有被隐藏的小事时，不说“没有符合条件的”", () => {
    expect(countLine(A, { ...all, min: 3, month: "2025-03" })).toBe("共 4 条，符合条件的都是较小的事，暂时没有显示。");
  });
  it("各类条数", () => { expect(catCounts(A)).toMatchObject({ policy: 2, hack: 1, price: 1, token: 0 }); });
});

describe("价格图", () => {
  const box = { w: 520, h: 300, l: 46, r: 14, t: 24, b: 30 };
  const L = layout(BTC_CLOSES, box);
  it("数据按日期递增，头尾是 2024-11-01 与 2026-12-24", () => {
    const d = BTC_CLOSES.map((x) => x[0]);
    expect([...d].sort()).toEqual(d);
    expect(new Set(d).size).toBe(d.length);
    expect([d[0], d.at(-1)]).toEqual(["2024-11-01", "2026-12-24"]);
    expect(Math.max(...BTC_CLOSES.map((x) => x[1]))).toBe(124659);
  });
  it("最早的点贴左边，最晚的贴右边；价格越高越靠上；按真实天数排", () => {
    expect(L.x("2024-11-01")).toBeCloseTo(46, 6);
    expect(L.x("2026-12-24")).toBeCloseTo(506, 6);
    expect(L.x("2025-11-28")).toBeCloseTo(46 + 460 * (392 / 783), 6);
    expect(L.y(0)).toBeCloseTo(270, 6);
    expect(L.y(140000)).toBeCloseTo(24, 6);
    expect(L.y(70000)).toBeCloseTo(147, 6);
  });
  it("所有点都在画框内，路径点数等于数据点数", () => {
    for (const [d, c] of BTC_CLOSES) { expect(L.x(d)).toBeGreaterThanOrEqual(46); expect(L.x(d)).toBeLessThanOrEqual(506.001); expect(L.y(c)).toBeGreaterThan(24); expect(L.y(c)).toBeLessThan(270); }
    expect(L.path.match(/[ML]/g)!.length).toBe(BTC_CLOSES.length);
  });
  it("鼠标位置找最近的点", () => {
    expect(nearest(BTC_CLOSES, L, 0)[0]).toBe("2024-11-01");
    expect(nearest(BTC_CLOSES, L, 999)[0]).toBe("2026-12-24");
    expect(nearest(BTC_CLOSES, L, L.x("2025-10-10") + 0.1)[0]).toBe("2025-10-10");
  });
  it("读数句", () => { expect(readout(["2025-10-06", 124659])).toBe("2025-10-06 收盘 124,659 美元"); });
  it("每个标注都有数据点，都对应年表里的一条，编号从 1 连续，数字圈互不重叠且不出框", () => {
    const rows = markRows(BTC_CLOSES);
    expect(rows.length).toBe(MARKS.length);
    rows.forEach((r, i) => { expect(r.n).toBe(i + 1); expect(EVENTS.some((e) => e.id === r.id)).toBe(true); expect(r.close).toBe(BTC_CLOSES.find((x) => x[0] === r.date)![1]); });
    const c = rows.map((r) => L.badge(r));
    rows.forEach((r, i) => expect((L.y(r.close) - c[i].y) * r.side, `${r.n} 的数字圈不能盖住数据点`).toBeGreaterThan(15));
    for (const p of c) { expect(p.x).toBeGreaterThan(46 + 9); expect(p.x).toBeLessThan(520 - 10); expect(p.y).toBeGreaterThan(10); expect(p.y).toBeLessThan(270 - 10); }
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) expect(Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y), `${i + 1} 与 ${j + 1}`).toBeGreaterThan(22);
  });
  it("标注的文字锁定：写错一个数字会误导读图的人", () => {
    expect(MARKS.map((m) => m.label)).toEqual(["特朗普胜选", "首次突破 10 万", "特朗普就职", "关税暴跌后的收盘低点", "再创新高", "历史最高的那天", "“10-10”大清算", "盘中跌到 8 万附近", "当晚触及 6 万", "上半年反弹的盘中高点", "下半年最高", "Binance 被盗", "三天跌三成"]);
  });
  it("收盘价没有被改动：点数与总和（2026-12-24 与币安日线逐点核对过）", () => {
    expect([BTC_CLOSES.length, BTC_CLOSES.reduce((s, p) => s + p[1], 0)]).toEqual([130, 11258567]);
  });
  it("标注的日期和收盘价锁定", () => {
    expect(markRows(BTC_CLOSES).map((r) => [r.id, r.date, r.close])).toEqual([
      ["election", "2024-11-05", 69372], ["btc-100k", "2024-12-05", 96946], ["inauguration", "2025-01-20", 102260], ["tariff-2", "2025-04-08", 76322],
      ["btc-may-high", "2025-05-22", 111696], ["btc-ath", "2025-10-06", 124659], ["1010", "2025-10-10", 112774], ["btc-80k", "2025-11-21", 85129],
      ["feb-crash", "2026-02-05", 62910], ["btc-may26", "2026-05-06", 81447], ["btc-sep", "2026-09-21", 86620], ["binance-hack", "2026-10-29", 77992], ["dec-crash", "2026-12-05", 43079],
    ]);
  });
});
