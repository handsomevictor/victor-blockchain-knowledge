import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import snap from "../src/data/overview-snapshot.json";
import { amount, cell, diffText, ethNote, money, order, partsOf, sentence, spanOf, verdict, visible, type Data, type Group, type Row, type Span, type View } from "../src/widgets/thennow/thennow";
import { thenNowData } from "../src/widgets/thennow/data";

const D: Data = thenNowData();
const find = (g: Group, n: string) => D.rows[g].find((r) => r.n === n)!;
const GROUPS: Group[] = ["chain", "protocol", "sector"], SPANS: Span[] = ["all", "y1", "y2"];
const say = (g: Group, n: string, view: View, span: Span) => sentence(find(g, n), view, span, D);

describe("numbers as text", () => {
  it("money picks 亿 or 万 and keeps the sign out", () => {
    expect([116851.6, 987.4, 45.1, 9.4, 0.83, 0.1, 0.001, 0].map(money)).toEqual(["1,168.5 亿", "9.9 亿", "0.45 亿", "940 万", "83 万", "10 万", "不到 1 万", "0"]);
  });
  it("cell is a bare number in 亿 (or 万枚 ETH)", () => {
    expect([116851.6, 987.4, 45.1, 0.83, 0].map((v) => cell(v))).toEqual(["1,168.5", "9.9", "0.45", "≈0", "0"]);
    expect([4524, -10844.7, -0.6, 0].map((v) => cell(v, true))).toEqual(["+45.2", "−108.4", "≈0", "0"]);
  });
  it("dollars to ETH uses the price of that day", () => {
    expect(D.eth).toEqual([3417.4, 2963.4, 1524.4]);
    const lido = find("protocol", "Lido");
    expect(amount(lido, 0, "eth", D)).toBeCloseTo(33368.1e6 / 3417.4 / 1e4, 6);
    expect(amount(lido, 2, "eth", D)).toBeCloseTo(14739.7e6 / 1524.4 / 1e4, 6);
    expect(amount(lido, 2, "usd", D)).toBeCloseTo(147.397, 6);
  });
});

describe("change column", () => {
  it.each([[100, 50, "−50%"], [100, 150, "+50%"], [100, 100, "±0%"], [100, 99.9, "±0%"], [100, 103, "+3%"], [1, 60, "60 倍"], [100, 0, "归零"], [0, 5, "新出现"], [0, 0, "—"], [1000, 1, "−99.9%"], [1000, 0.2, "−99.98%"], [1000, 0.01, "−99.99% 以上"]])("%d → %d is %s", (a, b, t) => expect(diffText(a, b)).toBe(t));
});

describe("verdict on a price / quantity split (toy numbers)", () => {
  it.each([
    [100, 60, [-39, -1, 0], "数量几乎没变，少的主要是币价。"],
    [100, 130, [29, 1, 0], "数量几乎没变，多的主要是币价。"],
    [100, 130, [-20, 50, 0], "币价在跌，数量在涨：存进来的币真的在增加。"],
    [100, 40, [-2, -58, 0], "几乎全是数量：币真的走了。"],
    [100, 40, [-10, -50, 0], "主要是数量：币真的走了，币价只是小头。"],
    [100, 40, [-50, -10, 0], "主要是币价，数量也少了一些。"],
    [100, 40, [-30, -30, 0], "两边都有：币在跌价，也有人在走。"],
    [100, 160, [1, 59, 0], "几乎全是数量：存进来的币真的在增加。"],
    [100, 80, [20, -40, 0], "币价在涨，数量在减：有人取走了币。"],
    [100, 160, [30, 30, 0], "币价和数量都在涨。"],
    [100, 98, [-1, -1, 0], "币价和数量都几乎没有影响。"],
    [100, 40, [-20, -10, -30], "说不清的部分最大，先别下结论。"],
    [100, 99, [6, -3, -4], "几股力量互相抵消，看不出主因。"],
    [0, 40, [0, 40, 0], "起点时它还不存在（或没有数据），所以全部算作数量。"],
    [100, 0, [-20, -80, 0], "已经归零：不管币价怎样，币都走光了。"],
  ])("%d → %d %j", (a, b, p, t) => expect(verdict(p as [number, number, number], a as number, b as number)).toBe(t));
});

describe("real data: rows", () => {
  it("only carries what the widget needs, and it is small", () => {
    expect(JSON.stringify(D).length).toBeLessThan(26_000);
    expect(D.rows.chain[0].n).toBe("全网合计");
    expect(D.rows.chain).toHaveLength(snap.chains.length + 1);
    expect(D.rows.protocol).toHaveLength(snap.topTvl.length);
    expect(D.rows.sector.map((r) => r.n)).not.toContain("RWA");
    expect(D.rows.sector).toHaveLength(snap.sectors.length - 1);
  });
  it("the three parts add up to the change, for every row and span that has a split", () => {
    let n = 0;
    for (const g of GROUPS) for (const r of D.rows[g]) for (const s of SPANS) {
      const p = partsOf(r, s), [i, j] = spanOf(s);
      if (!p) continue;
      n++;
      expect(Math.abs(p[0] + p[1] + p[2] - (r.v[j] - r.v[i])), `${r.n} ${s}`).toBeLessThan(0.35);
    }
    expect(n).toBeGreaterThan(150);
  });
  it("sectors with a misleading number carry a flag", () => {
    expect(D.rows.sector.filter((r) => r.flag).map((r) => r.n).sort()).toEqual(["桥与包装币", "流动性质押", "质押服务", "永续与衍生品"].sort());
    expect(find("sector", "质押服务").flag).toBe("2026 年的数里有 81.5 亿来自 2026-02 才开始收录的 SSV Network，不是突然长出来的；扣掉它是 15.0 亿。");
  });
  it("hides rows that are zero at both ends, and rows without a split in the split view", () => {
    expect(visible(D.rows.chain, "usd", "y1").some((r) => r.n === "Robinhood Chain")).toBe(false);
    expect(visible(D.rows.chain, "usd", "all").some((r) => r.n === "Robinhood Chain")).toBe(true);
    expect(visible(D.rows.chain, "usd", "y2").some((r) => r.n === "Blast")).toBe(true); // 终点归零的也要留下
    expect(visible(D.rows.chain, "split", "all").some((r) => r.n === "Solana")).toBe(false);
    expect(visible(D.rows.sector, "split", "all")).toEqual([]);
  });
});

describe("ordering", () => {
  const names = (g: Group, v: View, s: Span, k: Parameters<typeof order>[3]) => order(visible(D.rows[g], v, s), v, s, k, D).map((r) => r.n);
  it("keeps the total on top and sorts by the end of the chosen span", () => {
    expect(names("chain", "usd", "all", "now").slice(0, 4)).toEqual(["全网合计", "Ethereum", "Base", "Solana"]);
    expect(names("chain", "usd", "all", "then").slice(0, 4)).toEqual(["全网合计", "Ethereum", "Solana", "TRON"]);
    expect(names("chain", "usd", "y1", "now").slice(0, 4)).toEqual(["全网合计", "Ethereum", "Solana", "Bitcoin"]);
  });
  it("the total stays on top even when it would sort last", () => {
    for (const k of ["now", "then", "up", "down"] as const) expect(names("chain", "usd", "all", k)[0], k).toBe("全网合计");
  });
  it("up and down are by amount, so tiny starting points do not win", () => {
    expect(names("protocol", "usd", "all", "up")[0]).toBe("Morpho");
    expect(names("protocol", "usd", "all", "down").slice(0, 2)).toEqual(["Lido", "EigenCloud"]);
    expect(names("protocol", "split", "all", "up").slice(0, 3)).toEqual(["Morpho", "币安质押 ETH", "Aave"]);
    expect(names("protocol", "split", "all", "down").slice(0, 3)).toEqual(["EigenCloud", "Pendle", "Babylon"]);
  });
  it("every ordering is a permutation and really monotonic", () => {
    for (const g of GROUPS) for (const v of ["usd", "eth", "split"] as View[]) for (const s of SPANS) for (const k of ["now", "then", "up", "down"] as const) {
      const base = visible(D.rows[g], v, s), out = order(base, v, s, k, D).filter((r) => r.n !== "全网合计"), [i, j] = spanOf(s);
      expect(out.length).toBe(base.filter((r) => r.n !== "全网合计").length);
      const key = (r: Row) => k === "now" ? amount(r, j, v, D) : k === "then" ? amount(r, i, v, D) : (k === "up" ? 1 : -1) * (v === "split" ? partsOf(r, s)![1] : amount(r, j, v, D) - amount(r, i, v, D));
      out.forEach((r, x) => { if (x) expect(key(r)).toBeLessThanOrEqual(key(out[x - 1]) + 1e-9); });
    }
  });
});

describe("the ETH view warns about stablecoins", () => {
  it("core = everything but stablecoins in the part with token details", () => {
    // 手算（百万美元）：45991.8+20264.7+3071.3+17419.6，41131.7+22457.5+1941.8+9539.4，16422.1+9788.8+824.1+7956.1
    [86747.4, 75070.4, 34991.1].forEach((x, k) => expect(D.core[k]).toBeCloseTo(x, 1));
  });
  it("full sentence for each span: the coins did not grow", () => {
    const head = "稳定币多的，折成 ETH 会虚增，因为它不跟着币价跌。拿全网来说，只看查得到币种的部分（约占八成多），去掉稳定币，";
    expect(ethNote("all", D)).toBe(`${head}2024-12-24 折合 2,538 万枚 ETH，2026-12-24 折合 2,295 万枚，少了 10%。`);
    expect(ethNote("y1", D)).toBe(`${head}2024-12-24 折合 2,538 万枚 ETH，2025-12-24 折合 2,533 万枚，几乎没变。`);
    expect(ethNote("y2", D)).toBe(`${head}2025-12-24 折合 2,533 万枚 ETH，2026-12-24 折合 2,295 万枚，少了 9%。`);
  });
  it("the component shows the note in the ETH view only", () => {
    expect(readFileSync("src/widgets/thennow/ThenNow.svelte", "utf8")).toMatch(/\{#if view === "eth"\}<p class="note"[^>]*>\{ethNote\(span, data\)\}<\/p>\{\/if\}/);
  });
});

describe("what the reader sees", () => {
  it("full sentences", () => {
    expect(say("chain", "全网合计", "usd", "all")).toBe("全网合计：2024-12-24 是 1,168.5 亿美元，2026-12-24 是 608.2 亿美元，少了 48%。这是美元数，里面混着币价。");
    expect(say("chain", "全网合计", "eth", "all")).toBe("全网合计：2024-12-24 折合 3,419 万枚 ETH，2026-12-24 折合 3,990 万枚 ETH，多了 17%。同期 ETH 的美元价跌了 55%。");
    expect(say("chain", "全网合计", "split", "all")).toBe("全网合计：2024-12-24 到 2026-12-24，从 1,168.5 亿到 608.2 亿美元，少了 560.3 亿。其中币价 −406.8 亿，数量 −70.0 亿，说不清 −83.5 亿。主要是币价，数量也少了一些。");
    expect(say("protocol", "Lido", "split", "all")).toBe("Lido：2024-12-24 到 2026-12-24，从 333.7 亿到 147.4 亿美元，少了 186.3 亿。其中币价 −184.5 亿，数量 −1.8 亿，说不清 +260 万。数量几乎没变，少的主要是币价。");
    expect(say("protocol", "Morpho", "split", "all")).toBe("Morpho：2024-12-24 到 2026-12-24，从 31.8 亿到 88.1 亿美元，多了 56.2 亿。其中币价 −32.3 亿，数量 +89.0 亿，说不清 −0.56 亿。币价在跌，数量在涨：存进来的币真的在增加。");
    expect(say("protocol", "Babylon", "split", "y2")).toBe("Babylon：2025-12-24 到 2026-12-24，从 53.9 亿到 0.86 亿美元，少了 53.0 亿。其中币价 −12.8 亿，数量 −40.2 亿，说不清 0。主要是数量：币真的走了，币价只是小头。");
    expect(say("chain", "Blast", "usd", "y2")).toBe("Blast：2025-12-24 是 0.42 亿美元，2026-12-24 是 0，归零了。");
    expect(say("chain", "Robinhood Chain", "usd", "all")).toBe("Robinhood Chain：2024-12-24 还没有（或没有数据），2026-12-24 是 9.9 亿美元。");
    expect(say("sector", "质押服务", "usd", "all")).toContain("扣掉它是 15.0 亿。");
    expect(say("sector", "永续与衍生品", "eth", "y1")).toContain("不能代表整个永续行业。");
    expect(say("chain", "Solana", "split", "all")).toBe("Solana：能查到可靠代币明细的部分不够，这里不给分解结果。");
    expect(say("sector", "借贷", "split", "all")).toBe("借贷：赛道没有做分解，请换成“链”或“协议”。");
  });
  it("a row that went to zero still shows its note", () => {
    expect(sentence({ n: "甲", v: [100, 100, 0], flag: "注。" }, "usd", "all", D)).toBe("甲：2024-12-24 是 1.0 亿美元，2026-12-24 是 0，归零了。注。");
  });
  it("every row, view and span: the direction in words equals the direction of the numbers", () => {
    let n = 0;
    for (const g of GROUPS) for (const v of ["usd", "eth", "split"] as View[]) for (const s of SPANS) for (const r of visible(D.rows[g], v, s)) {
      const [i, j] = spanOf(s), a = amount(r, i, v, D), b = amount(r, j, v, D), t = sentence(r, v, s, D);
      n++;
      expect(t, r.n).not.toMatch(/NaN|undefined|Infinity|null/);
      expect(t.startsWith(`${r.n}：`)).toBe(true);
      if (a > 0 && b > 0 && Math.abs(b / a - 1) > 0.005) { expect(t.includes("多了"), t).toBe(b > a); expect(t.includes("少了"), t).toBe(b < a || (v === "split" && /数量也少了/.test(t))); }
      if (v === "split") { const p = partsOf(r, s)!; for (const [w, x] of [["币价", p[0]], ["数量", p[1]]] as const) if (Math.abs(x) >= 0.01) expect(t, t).toMatch(new RegExp(`${w} ${x > 0 ? "\\+" : "−"}`)); }
    }
    expect(n).toBeGreaterThan(400);
  });
});
