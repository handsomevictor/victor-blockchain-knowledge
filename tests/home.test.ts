import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import snap from "../src/data/overview-snapshot.json";
import { GRAVES } from "../src/data/graveyard";
import { EVENTS } from "../src/data/events";
import { chapters } from "../src/data/chapters";

const home = readFileSync("src/content/docs/index.mdx", "utf8"), map = readFileSync("src/components/SiteMap.astro", "utf8");
const M = snap.macro, n = (x: number) => Math.round(x).toLocaleString("en-US");
const pct = (a: number[]) => { const v = Math.round((a[2] / a[0] - 1) * 100); return `${v < 0 ? "−" : "+"}${Math.abs(v)}%`; };

describe("首页", () => {
  it("行业小表与快照一致", () => {
    const tvl = M.tvl.at.map((x) => x / 100);
    expect(home).toContain(`| 比特币 （美元） | ${M.price.btc.map(n).join(" | ")} | ${pct(M.price.btc)} |`);
    expect(home).toContain(`| 链上存款 （亿美元） | ${tvl.map(n).join(" | ")} | ${pct(tvl)} |`);
  });
  it("墓地与年表的条数没写错，链接的页面存在", () => {
    expect(home).toContain(`${GRAVES.length} 个倒下或大幅衰落的项目`); expect(home).toContain(`${EVENTS.length} 条大事年表`);
    for (const m of home.matchAll(/\]\((protocols\/[\w/-]+)\/\)/g)) expect(existsSync(`src/content/docs/${m[1]}.mdx`), m[1]).toBe(true);
  });
  it("全景图覆盖全部章节（第 1 章在图注里）", () => {
    const hs = [...map.matchAll(/heights: \[([\d, ]+)\]/g)].flatMap((m) => m[1].split(",").map(Number)).sort((a, b) => a - b);
    expect([1, ...hs]).toEqual(chapters.map((c) => c.height));
  });
});
