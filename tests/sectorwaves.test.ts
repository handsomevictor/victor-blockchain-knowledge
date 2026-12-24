import { describe, it, expect } from "vitest";
import { statSync, readFileSync } from "node:fs";
import data from "../src/data/sector-waves.json";
import snap from "../src/data/overview-snapshot.json";
import { SECTORS, MONTHS, LAST, usd, pct, shareText, peakOf, norm, firstBelowHalf, story, readout, orderText, aboveHalfText, toggle, badges, segments, linePath, areaPath, yearTicks, xOf, monthAt, tableRows, type Sector } from "../src/widgets/sectorwaves/sectorwaves";

const by = (id: string) => SECTORS.find((s) => s.id === id)!;
const at = (id: string, m: string) => by(id).values[MONTHS.indexOf(m)];
const fake = (values: (number | null)[], over: Partial<Sector> = {}): Sector =>
  ({ id: "x", name: "甲", what: "测试", from: MONTHS[0], flow: true, src: ["https://example.com"], values, ...over });
/** 前面补 null，凑满全部月份 */
const tail = (...v: number[]) => [...Array(MONTHS.length - v.length).fill(null), ...v];

describe("sector-waves data", () => {
  it("71 full months without gaps, 10 sectors, no half-finished December", () => {
    expect(MONTHS).toHaveLength(71);
    expect([MONTHS[0], MONTHS.at(-1), LAST]).toEqual(["2021-01", "2026-11", 70]);
    MONTHS.forEach((m, i) => expect(m).toBe(`${2021 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`));
    expect(SECTORS).toHaveLength(10);
    expect(new Set(SECTORS.map((s) => s.id)).size).toBe(10);
    expect(data.readAt).toMatch(/^2026-12-\d\d$/);
  });
  it("null exactly before the start month, non-negative numbers after it", () => {
    for (const s of SECTORS) {
      expect(s.values, s.id).toHaveLength(71);
      s.values.forEach((v, i) => { if (MONTHS[i] < s.from) expect(v, `${s.id} ${MONTHS[i]}`).toBeNull(); else expect(v, `${s.id} ${MONTHS[i]}`).toBeGreaterThanOrEqual(0); });
      for (const u of s.src) expect(u).toMatch(/^https:\/\/defillama\.com\//);
    }
  });
  it("DEX and stablecoins agree with the chapter snapshot", () => {
    for (const [id, key] of [["dex", "dex"], ["stable", "stables"]] as const) MONTHS.forEach((m, i) => {
      const v = snap.macro.monthly[key][snap.macro.monthly.months.indexOf(m)]!;
      expect(Math.abs(by(id).values[i]! / v - 1), `${id} ${m}`).toBeLessThan(6e-4);
    });
  });
  it("small file without addresses or hashes", () => {
    expect(statSync("src/data/sector-waves.json").size).toBeLessThan(20_000);
    expect(readFileSync("src/data/sector-waves.json", "utf8")).not.toMatch(/NaN|0x[0-9a-fA-F]{10,}/);
  });
  it("sectors come in order of their peaks", () => {
    const p = SECTORS.map((s) => peakOf(s).i);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
    expect(SECTORS.map((s) => s.id)).toEqual(["game", "nft", "social", "rune", "ai", "meme", "dex", "stable", "rwa", "predict"]);
  });
});

describe("number wording", () => {
  it("usd: 亿 / 万 / 美元", () => {
    expect([564_800, 309_800, 26_100, 372.7, 100, 38.41, 17.47, 5.984, 0.672, 0.0876, 0.0008347, 0].map(usd)).toEqual(
      ["5,648 亿美元", "3,098 亿美元", "261 亿美元", "3.73 亿美元", "1.00 亿美元", "3,841 万美元", "1,747 万美元", "598 万美元", "67 万美元", "8.8 万美元", "约 835 美元", "0"]);
    expect(usd(1500)).toBe("15.0 亿美元");
    expect(usd(0.01)).toBe("1.0 万美元");
  });
  it("pct never says 100% below the peak and never says 0% above zero", () => {
    expect([1, 0.997, 0.5, 0.104, 0.0995, 0.0994, 0.0174, 0.001, 0.0009, 0].map(pct)).toEqual(["100%", "99%", "50%", "10%", "10%", "9.9%", "1.7%", "0.1%", "不到 0.1%", "0%"]);
    expect(shareText(0.0002)).toBe("不到最高点的 0.1%");
    expect(shareText(0.36)).toBe("相当于最高点的 36%");
  });
});

describe("peak and fall", () => {
  it("norm: 1 at the peak, null stays null, never above 1", () => {
    for (const s of SECTORS) {
      const n = norm(s), p = peakOf(s);
      expect(n[p.i]).toBe(1);
      n.forEach((x, i) => { if (s.values[i] === null) expect(x).toBeNull(); else { expect(x!).toBeLessThanOrEqual(1); expect(x!).toBeCloseTo(s.values[i]! / p.v, 12); } });
    }
  });
  it("first month of a tie is the peak", () => expect(peakOf(fake(tail(1, 5, 5, 2)))).toEqual({ i: 68, v: 5 }));
  it("firstBelowHalf: strictly below, only after the peak", () => {
    expect(firstBelowHalf(fake(tail(1, 10, 5, 4.9)))).toBe(70);
    expect(firstBelowHalf(fake(tail(1, 10, 5, 5)))).toBeNull();
  });
});

describe("story: the full sentence for every sector", () => {
  const want: Record<string, string> = {
    game: "链游在 2021-08 到顶，当月 3.73 亿美元。4 个月后（2021-12）第一次跌破最高点的一半；2026-11 是 8.8 万美元，不到最高点的 0.1%。",
    nft: "NFT 在 2022-01 到顶，当月 3.88 亿美元。5 个月后（2022-06）第一次跌破最高点的一半；2026-11 是 67 万美元，相当于最高点的 0.2%。",
    social: "社交代币在 2023-09 到顶，当月 2,568 万美元。1 个月后（2023-10）第一次跌破最高点的一半；2026-11 是约 835 美元，不到最高点的 0.1%。",
    rune: "铭文与符文在 2023-12 到顶，当月 3.26 亿美元。1 个月后（2024-01）第一次跌破最高点的一半；2026-11 是 598 万美元，相当于最高点的 1.8%。",
    ai: "AI 代理币在 2025-01 到顶，当月 1,666 万美元。1 个月后（2025-02）第一次跌破最高点的一半；2026-11 是 8.8 万美元，相当于最高点的 0.5%。",
    meme: "Meme 发射台在 2025-01 到顶，当月 1.50 亿美元。1 个月后（2025-02）第一次跌破最高点的一半；2026-11 是 3,841 万美元，相当于最高点的 26%。",
    dex: "DEX 在 2025-10 到顶，当月 5,648 亿美元。5 个月后（2026-03）第一次跌破最高点的一半；2026-11 是 2,028 亿美元，相当于最高点的 36%。",
    stable: "稳定币在 2026-05 到顶，当月 1 日 3,098 亿美元。之后回落，但没有一个月跌破一半；2026-11 是 2,951 亿美元，相当于最高点的 95%。",
    rwa: "链上国债在 2026-08 到顶，当月 1,747 万美元。之后回落，但没有一个月跌破一半；2026-11 是 1,248 万美元，相当于最高点的 71%。",
    predict: "预测市场到 2026-11 还在创新高，当月 261 亿美元。这只是到目前为止的最高点，以后怎样，图上看不出来。",
  };
  for (const s of SECTORS) it(s.id, () => expect(story(s)).toBe(want[s.id]));
  it("rebounded above half says so", () => expect(story(fake(tail(10, 4, 6)))).toBe("甲在 2026-09 到顶，当月 1,000 万美元。之后曾跌破一半（2026-10），又回升；2026-11 是 600 万美元，相当于最高点的 60%。"));
});

describe("month readout, all sectors × all months", () => {
  it("matches the data and the direction", () => {
    let nulls = 0;
    for (const s of SECTORS) MONTHS.forEach((m, i) => {
      const t = readout(s, i), v = s.values[i];
      if (v === null) { nulls++; expect(t).toBe("还没开始"); return; }
      const r = v / Math.max(...s.values.map((x) => x ?? 0));
      expect(t).toBe(`${usd(v)}（${pct(r)}）`);
      if (r === 1) expect(t).toContain("（100%）"); else expect(t).not.toContain("（100%）");
    });
    expect(nulls).toBe(31 + 24 + 45 + 38 + 30);
  });
  it("aboveHalfText counts and names exactly the sectors at half or more", () => {
    const all = SECTORS.map((s) => s.id);
    MONTHS.forEach((m, i) => {
      const names = SECTORS.filter((s) => s.values[i] !== null && s.values[i]! >= peakOf(s).v / 2).map((s) => s.name);
      expect(aboveHalfText(all, i)).toBe(names.length ? `${m}，选中的 10 个赛道里有 ${names.length} 个在自己最高点的一半以上：${names.join("、")}。` : `${m}，选中的 10 个赛道没有一个在自己最高点的一半以上。`);
    });
    expect(aboveHalfText(all, 0)).toBe("2021-01，选中的 10 个赛道没有一个在自己最高点的一半以上。");
    expect(aboveHalfText(all, 70)).toBe("2026-11，选中的 10 个赛道里有 3 个在自己最高点的一半以上：稳定币、链上国债、预测市场。");
    expect(aboveHalfText([], 3)).toBe("");
    expect(aboveHalfText(["game", "stable"], 70)).toBe("2026-11，选中的 2 个赛道里有 1 个在自己最高点的一半以上：稳定币。"); // 没选中的不能出现
  });
});

describe("selection", () => {
  it("orderText follows peak order, whatever the click order", () => {
    expect(orderText(["predict", "game", "ai", "meme"])).toBe("最高点的先后：链游（2021-08）→ AI 代理币（2025-01）→ Meme 发射台（2025-01）→ 预测市场（2026-11）。");
    expect(orderText(["game"])).toBe("");
    expect(orderText([])).toBe("");
  });
  it("toggle adds, removes, keeps the others", () => {
    expect(toggle(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    expect(toggle(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });
  it("tableRows: one row per sector with peak and latest", () => {
    expect(tableRows()).toHaveLength(10);
    expect(tableRows()[0]).toEqual({ id: "game", name: "链游", what: "Axie Infinity 一款游戏的手续费", peak: "2021-08，3.73 亿美元", now: "8.8 万美元", share: "不到 0.1%" });
  });
});

describe("geometry", () => {
  const W = 320;
  it("xOf / monthAt are inverse and clamp", () => {
    expect([xOf(0, W), xOf(70, W)]).toEqual([0, W]);
    MONTHS.forEach((_, i) => expect(monthAt(xOf(i, W), W)).toBe(i));
    expect([monthAt(-50, W), monthAt(9999, W)]).toEqual([0, 70]);
  });
  it("segments split at null; paths stay inside the box and touch the top at the peak", () => {
    expect(segments([null, 1, 0.5, null, 0.2])).toEqual([[1, 2], [4, 4]]);
    for (const s of SECTORS) {
      const d = linePath(norm(s), W, 40);
      expect(d).not.toContain("NaN");
      const ys = [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
      expect(ys).toHaveLength(s.values.filter((v) => v !== null).length);
      ys.forEach(([x, y]) => { expect(x).toBeLessThanOrEqual(W); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(40); });
      expect(Math.min(...ys.map((p) => p[1]))).toBe(0);
      expect(areaPath(norm(s), W, 40)).toMatch(/^M[\d.]+,40L.*L[\d.]+,40Z$/);
    }
  });
  it("yearTicks: one per January, at the January position", () => { expect(yearTicks(W).map((t) => t.label)).toEqual(["2021", "2022", "2023", "2024", "2025", "2026"]); expect(yearTicks(70).map((t) => t.x)).toEqual([0, 12, 24, 36, 48, 60]); });
  it("badges never overlap: same level at least 22 px apart", () => {
    for (const w of [300, 640]) {
      const b = badges(SECTORS.map((s) => s.id), w);
      expect(b.map((x) => x.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      for (const p of b) for (const q of b) if (p.n < q.n && p.level === q.level) expect(Math.abs(p.x - q.x)).toBeGreaterThanOrEqual(22);
      expect(b[0].level).toBe(0);
      for (const p of b) { expect(p.x).toBeGreaterThanOrEqual(10); expect(p.x).toBeLessThanOrEqual(w - 10); }
    }
    expect(badges(["ai", "meme"], 640).map((x) => x.level)).toEqual([0, 1]);
    expect(badges(["game", "predict"], 640).map((x) => x.level)).toEqual([0, 0]);
  });
});

describe("page 31.9 quotes the same numbers as the chart", () => {
  const page = readFileSync("src/content/docs/protocols/31-industry-overview/09-hype-sectors.mdx", "utf8");
  it.each([["game", "2021-08"], ["game", "2026-11"], ["social", "2023-09"], ["social", "2026-11"], ["rune", "2023-12"], ["rune", "2024-04"], ["rune", "2026-11"], ["ai", "2025-01"], ["ai", "2026-11"], ["predict", "2026-11"], ["stable", "2026-11"]])("%s %s", (id, m) => {
    expect(page).toContain(usd(at(id, m)!).replace(/ (亿美元|万美元|美元)$/, " ").replace(/ $/, ""));
  });
  it("counts in the bullet list hold", () => {
    const first6 = SECTORS.slice(0, 6).map((s) => firstBelowHalf(s)! - peakOf(s).i);
    expect(first6).toEqual([4, 5, 1, 1, 1, 1]); // “四行在下一个月跌破一半，最慢的 NFT 用了五个月”
    expect(at("predict", "2024-11")).toBe(1772); // “2024-11 约 17.7 亿”，两年约 15 倍
    expect(Math.round(at("predict", "2026-11")! / at("predict", "2024-11")!)).toBe(15);
    expect((1 - at("nft", "2026-11")! / at("nft", "2022-01")!) * 100).toBeCloseTo(99.8, 1);
  });
});
