import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDist } from "../scripts/check-build-lib.mjs";

let dist: string;
const page = (rel: string, html: string) => {
  mkdirSync(join(dist, rel), { recursive: true });
  writeFileSync(join(dist, rel, "index.html"), html);
};

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "kb-dist-"));
  page("", "<a href=\"/victor-blockchain-knowledge/ch/\">ok</a>");
  page("ch", "<a href=\"sec/\">ok</a><a href=\"#top\">anchor</a>");
  page("ch/sec", "<p>leaf</p>");
});

describe("checkDist", () => {
  it("passes a site whose links all resolve", () => {
    expect(checkDist(dist)).toEqual([]);
  });
  it("reports a relative link to a missing page", () => {
    page("ch2", "<a href=\"sec-typo/\">bad</a>");
    expect(checkDist(dist).join("\n")).toMatch(/dead link.*sec-typo/);
  });
  it("reports an absolute in-base link to a missing page", () => {
    page("ch3", "<a href=\"/victor-blockchain-knowledge/nope/\">bad</a>");
    expect(checkDist(dist).join("\n")).toMatch(/dead link.*nope/);
  });
  it("reports a root-relative link missing the base path", () => {
    page("ch4", "<a href=\"/ch/\">bad</a>");
    expect(checkDist(dist).join("\n")).toMatch(/without base/);
  });
  it("reports leftover KaTeX errors", () => {
    page("ch5", "<span class=\"katex-error\">x</span>");
    expect(checkDist(dist).join("\n")).toMatch(/katex-error/);
  });
  it("ignores external links and query/hash suffixes on valid targets", () => {
    page("ch6", "<a href=\"https://example.org/x\">ext</a><a href=\"../ch/sec/#a\">ok</a><a href=\"../ch/?q=1\">ok</a>");
    expect(checkDist(dist)).toEqual([]);
  });
  it("reports math inside a heading (it garbles the on-page table of contents)", () => {
    page("ch7", "<h2 id=\"x\"><span class=\"katex\">2</span> 次</h2>");
    expect(checkDist(dist).join("\n")).toMatch(/math in heading/);
  });
  it("allows math in body text", () => {
    page("ch8", "<h2 id=\"y\">标题</h2><p><span class=\"katex\">2</span></p>");
    expect(checkDist(dist)).toEqual([]);
  });
});
