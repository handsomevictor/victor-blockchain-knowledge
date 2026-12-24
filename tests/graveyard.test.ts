import { describe, it, expect } from "vitest";
import { GRAVES, type Grave } from "../src/data/graveyard";
import { filterGraves, sortGraves, years, fmtYi, countLine, causeLine, fundsLine, sortNote, causeRows, type Query } from "../src/widgets/graveyard/graveyard";

const all: Query = { cause: "all", cat: "all", year: "all", state: "all", q: "" };
const ids = (a: Grave[]) => a.map((x) => x.id);
const f = (o: Partial<Query>) => filterGraves(GRAVES, { ...all, ...o });

describe("筛选", () => {
  it("默认全部", () => expect(f({})).toHaveLength(70));
  it("主因：只看主因，不看次因", () => {
    expect(f({ cause: "reg" }).map((x) => x.id)).toEqual(["diem", "bittrex", "busd"]);
    expect(ids(f({ cause: "fraud" }))).toEqual(["bitconnect", "quadriga", "celsius", "ftx"]);
  });
  it("类别、年份、状态", () => {
    expect(ids(f({ cat: "stable", year: "2025" }))).toEqual(["stream", "elixir"]);
    expect(ids(f({ year: "2023" }))).toEqual(["bittrex", "multichain", "busd"]);
    expect(ids(f({ state: "pivot" }))).toEqual(["opensea", "karak", "magiceden"]);
    expect(ids(f({ cause: "hack", cat: "chain" }))).toEqual(["kinto", "harmony"]);
  });
  it("搜索：中文、英文不分大小写、多个词都要有、去空格", () => {
    expect(ids(f({ q: " harmony " }))).toEqual(["harmony"]);
    expect(ids(f({ q: "HARMONY" }))).toEqual(["harmony"]);
    expect(ids(f({ q: "三箭" }))).toContain("3ac");
    expect(ids(f({ q: "朝鲜" }))).toEqual([]);
    expect(ids(f({ q: "solana 看板" }))).toEqual(["step"]);
    expect(ids(f({ q: "稳定币与高息盘" }))).toHaveLength(9);
    expect(ids(f({ q: "名存实亡" }))).toHaveLength(10);
    expect(f({ q: "查无此项目" })).toEqual([]);
  });
  it("筛选不改原数组", () => { const b = ids(GRAVES); f({ cause: "hack" }); sortGraves(GRAVES, "peak"); expect(ids(GRAVES)).toEqual(b); });
});

describe("排序", () => {
  it("从新到旧、从旧到新", () => {
    expect(sortGraves(GRAVES, "new")[0].id).toBe("drift");
    expect(ids(sortGraves(GRAVES, "old")).slice(0, 3)).toEqual(["mtgox", "bitconnect", "eos"]);
  });
  it("按最高规模：没有数字的排最后，按时间从新到旧", () => {
    const s = sortGraves(GRAVES, "peak");
    expect(ids(s).slice(0, 6)).toEqual(["busd", "terra", "multichain", "fantom", "sushi", "balancer"]);
    expect(s.findIndex((x) => x.peakYi === null)).toBe(38);
    expect(ids(s.slice(38)).slice(0, 2)).toEqual(["coinex", "eigenda"]);
    expect(s.at(-1)!.id).toBe("mtgox");
  });
  it("年份从新到旧", () => expect(years(GRAVES)).toEqual(["2026", "2025", "2024", "2023", "2022", "2021", "2019", "2018", "2014"]));
});

describe("给读者看的句子", () => {
  it("金额", () => expect([fmtYi(234.9), fmtYi(0.201), fmtYi(33), fmtYi(0.394), fmtYi(null)]).toEqual(["234.9 亿", "2,010 万", "33 亿", "3,940 万", "没有可比数字"]));
  it("合计", () => {
    expect(countLine(70, 70)).toBe("共 70 个项目。");
    expect(countLine(70, 3)).toBe("70 个里，符合条件的有 3 个。");
    expect(countLine(70, 0)).toBe("70 个里没有符合条件的。换个词，或者把筛选改回“全部”。");
  });
  it("死因", () => {
    expect(causeLine(GRAVES)).toBe("按主因数：激励停了，人就走 13 个；没有收入 13 个；被盗 12 个；挤兑、脱锚 10 个；被更好的取代 9 个；团队散了 6 个；挪用或欺诈 4 个；被监管叫停 3 个。");
    expect(causeLine(f({ year: "2023" }))).toBe("按主因数：被监管叫停 2 个；团队散了 1 个。");
    expect(causeLine(f({ cause: "reg" }))).toBe("主因都是“被监管叫停”。");
    expect(causeLine([])).toBe("");
  });
  it("用户的钱", () => {
    expect(fundsLine(GRAVES)).toBe("用户的钱：大体能拿回 22 个；只拿回一部分，或还在等 27 个；大多没拿回 5 个；没人欠钱，亏在币价上 16 个。");
    expect(fundsLine(f({ year: "2023" }))).toBe("用户的钱：大体能拿回 2 个；大多没拿回 1 个。");
    expect(fundsLine([])).toBe("");
  });
  it("按规模排序的说明", () => {
    expect(sortNote(GRAVES, "peak")).toBe("38 个有可比的规模（存款、锁仓或流通量），排在前面；其余 32 个没有，按时间排在后面。");
    expect(sortNote(f({ cause: "reg" }), "peak")).toBe("1 个有可比的规模（存款、锁仓或流通量），排在前面；其余 2 个没有，按时间排在后面。");
    expect(sortNote(f({ q: "nifty" }), "peak")).toBe("这些项目都没有可比的规模数字，按时间从新到旧排。");
    expect(sortNote(f({ q: "wonderland" }), "peak")).toBe("");
    expect(sortNote(GRAVES, "new")).toBe("");
  });
  it("各死因的个数之和等于总数", () => {
    const r = causeRows(GRAVES);
    expect(r.reduce((s, x) => s + x.main, 0)).toBe(70);
    expect(r.map((x) => [x.id, x.main, x.any])).toEqual([["incentive", 13, 20], ["revenue", 13, 28], ["hack", 12, 19], ["run", 10, 17], ["replaced", 9, 21], ["team", 6, 12], ["fraud", 4, 13], ["reg", 3, 8]]);
  });
});
