import { describe, it, expect } from "vitest";
import snap from "../src/data/overview-snapshot.json";
import { column, links, sentence, status, summary, type List } from "../src/widgets/rankshift/rankshift";
import { rankData } from "../src/widgets/rankshift/data";

const L = rankData(), get = (id: string) => L.find((x) => x.id === id)!;
const toy: List = { id: "t", label: "玩具", unit: "TVL", n: 2, dates: ["2024-12-24", "2025-12-24", "2026-12-24"], rows: [
  { n: "甲", r: [1, 1, 2], v: [100, 90, 50] }, { n: "乙", r: [2, 3, 5], v: [80, 20, 1] }, { n: "丙", r: [null, 2, 1], v: [0, 40, 60] }] };

describe("toy list", () => {
  it("column k holds ranks 1..n in order", () => {
    expect([0, 1, 2].map((k) => column(toy, k).map((r) => r.n))).toEqual([["甲", "乙"], ["甲", "丙"], ["丙", "甲"]]);
  });
  it("status compares the first and last list", () => {
    expect(toy.rows.map((r) => status(toy, r))).toEqual(["stay", "out", "in"]);
  });
  it("links join neighbours that are both on the list", () => {
    expect(links(toy, 0)).toEqual([{ n: "甲", a: 1, b: 1 }]);
    expect(links(toy, 1)).toEqual([{ n: "甲", a: 1, b: 2 }, { n: "丙", a: 2, b: 1 }]);
  });
  it("sentences", () => {
    expect(sentence(toy, "乙")).toBe("乙：第 2 名 → 第 3 名 → 第 5 名，已掉出前 2。TVL（美元）0.80 亿 → 0.20 亿 → 100 万。");
    expect(sentence(toy, "丙")).toBe("丙：无 → 第 2 名 → 第 1 名，两年前不在前 2。TVL（美元）0 → 0.40 亿 → 0.60 亿。");
    expect(sentence(toy, "甲")).toBe("甲：第 1 名 → 第 1 名 → 第 2 名，退了 1 名。TVL（美元）1.0 亿 → 0.90 亿 → 0.50 亿。");
  });
});

describe("real lists", () => {
  it("five lists; every column is full, every rank appears once", () => {
    expect(L.map((x) => [x.id, x.n])).toEqual([["tvl", 30], ["chain", 30], ["fees", 15], ["dex", 15], ["oi", 10]]);
    for (const l of L) for (let k = 0; k < 3; k++) expect(column(l, k).map((r) => r.r[k])).toEqual(Array.from({ length: l.n }, (_, i) => i + 1));
    expect(JSON.stringify(L).length).toBeLessThan(16_000);
  });
  it("summary sentence, with 'in' and 'out' always equal", () => {
    expect(summary(get("tvl"))).toBe("两年前的前 30 名里，21 个还在，9 个掉出去了，换进来 9 个新名字。");
    expect(summary(get("chain"))).toBe("两年前的前 30 名里，17 个还在，13 个掉出去了，换进来 13 个新名字。");
    expect(summary(get("fees"))).toBe("两年前的前 15 名里，8 个还在，7 个掉出去了，换进来 7 个新名字。");
    expect(summary(get("dex"))).toBe("两年前的前 15 名里，10 个还在，5 个掉出去了，换进来 5 个新名字。");
    for (const l of L) { const s = l.rows.map((r) => status(l, r)); expect(s.filter((x) => x === "in").length, l.id).toBe(s.filter((x) => x === "out").length); }
  });
  it("dropouts and newcomers of the TVL list are the ones in the data notes", () => {
    const l = get("tvl"), by = (s: string) => l.rows.filter((r) => status(l, r) === s).map((r) => r.n).sort();
    expect(by("out")).toEqual(["Avalon Labs", "Babylon", "Kelp", "Magpie Ecosystem", "Pendle", "Solv Protocol", "Symbiotic", "Zircuit Staking", "mETH Protocol"].sort());
    expect(by("in")).toEqual(["Falcon Finance", "Fluid", "Kinetiq", "Lighter", "Lista DAO", "Maple", "Sanctum", "Stakewise", "USDD"].sort());
  });
  it("sentences on real rows; Hyperliquid's incomplete 2024 fee window is always announced", () => {
    expect(sentence(get("tvl"), "Morpho")).toBe("Morpho：第 13 名 → 第 8 名 → 第 3 名，升了 10 名。TVL（美元）31.8 亿 → 56.0 亿 → 88.1 亿。");
    expect(sentence(get("fees"), "Hyperliquid")).toBe("Hyperliquid：数据不全 → 第 5 名 → 第 4 名。30 天费用（美元）数据不全 → 0.65 亿 → 1.1 亿。2024-12-24 那一栏的 30 天里只有 1 天有数据，不能拿来比。");
    expect(sentence(get("fees"), "Polymarket")).toContain("数据不全 → 无 → 第 3 名");
    expect(sentence(get("chain"), "Anubis")).toContain("存疑");
    expect(sentence(get("chain"), "Bitcoin")).toBe("Bitcoin：第 4 名 → 第 3 名 → 第 13 名，退了 9 名。TVL（美元）64.7 亿 → 65.6 亿 → 4.5 亿。");
  });
  it("every row of every list: words match numbers", () => {
    let n = 0;
    for (const l of L) for (const r of l.rows) {
      const t = sentence(l, r.n), [a, , c] = r.r;
      n++;
      expect(t).not.toMatch(/NaN|undefined|null/);
      if (r.part?.[0]) { expect(t).not.toMatch(/升了|退了|名次没变|不在前/); continue; }
      const onA = a !== null && a > 0 && a <= l.n, onC = c !== null && c > 0 && c <= l.n;
      if (onA && onC) expect(t, t).toContain(c < a ? `升了 ${a - c} 名` : c > a ? `退了 ${c - a} 名` : "名次没变");
      if (onA && !onC) expect(t, t).toContain(`已掉出前 ${l.n}`);
      if (!onA && onC) expect(t, t).toContain(`两年前不在前 ${l.n}`);
      if (!onA && !onC) expect(t, t).toContain(`两头都不在前 ${l.n}`);
    }
    expect(n).toBeGreaterThan(130);
  });
  it("chains outside the detailed list say 30 名外, not a made-up rank", () => {
    expect(sentence(get("chain"), "Rootstock")).toBe("Rootstock：第 28 名 → 第 28 名 → 30 名外，已掉出前 30。TVL（美元）2.3 亿 → 1.6 亿 → 没有收录。");
  });
  it("values equal the snapshot", () => {
    for (const r of snap.topTvl) expect(get("tvl").rows.find((x) => x.n === r.name)!.v).toEqual(r.at);
  });
});
