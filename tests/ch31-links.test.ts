// 第 31 章的来源链接清单：正文按页、墓地按 id 锁定（“文字 | 网址”）。2026-12-24 逐条核对过标题与网址是否对应。
// 换链接前先打开新网址，确认它讲的就是这件事，再同步 tests/helpers/ch31-links.json。
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { GRAVES } from "../src/data/graveyard";
import want from "./helpers/ch31-links.json";

const DIR = "src/content/docs/protocols/31-industry-overview/";
const linksOf = (f: string) => [...readFileSync(DIR + f, "utf8").matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)].map((m) => `${m[1]} | ${m[2]}`);

describe("第 31 章来源链接", () => {
  it("清单覆盖全部有外链的页面和全部 70 个项目", () => {
    expect(readdirSync(DIR).filter((f) => linksOf(f).length).map((f) => f.replace(".mdx", "")).sort()).toEqual(Object.keys(want.pages).sort());
    expect(Object.keys(want.graves)).toEqual(GRAVES.map((g) => g.id));
  });
  it.each(Object.entries(want.pages))("%s", (p, list) => expect(linksOf(`${p}.mdx`)).toEqual(list));
  it.each(GRAVES.map((g) => [g.id, g] as const))("墓地 %s", (id, g) => expect(g.src.map((s) => `${s.label} | ${s.url}`)).toEqual((want.graves as Record<string, string[]>)[id]));
});
