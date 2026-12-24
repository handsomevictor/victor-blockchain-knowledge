import { describe, it, expect } from "vitest";
import { chapters, parts } from "../src/data/chapters";

describe("chapter registry", () => {
  it("has 32 chapters with consecutive heights 1–32", () => {
    expect(chapters).toHaveLength(32);
    expect(chapters.map((c) => c.height)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
  });
  it("has unique slugs", () => {
    expect(new Set(chapters.map((c) => c.slug)).size).toBe(32);
  });
  it("assigns parts per the spec: 1–9 foundations, 10–17 chains, 18–32 protocols", () => {
    for (const c of chapters) {
      const want = c.height <= 9 ? "foundations" : c.height <= 17 ? "chains" : "protocols";
      expect(c.part, `chapter ${c.height}`).toBe(want);
    }
  });
  it("gives every chapter a title and a core question", () => {
    for (const c of chapters) {
      expect(c.title.length).toBeGreaterThan(1);
      expect(c.question.endsWith("？")).toBe(true);
    }
  });
  it("lists the three parts plus Q&A", () => {
    expect(parts.map((p) => p.id)).toEqual(["foundations", "chains", "protocols", "qa"]);
  });
});

import { chapterLabelForHref } from "../src/data/chapters";

describe("chapterLabelForHref (pagination labels)", () => {
  it("names a chapter overview by number and title", () => {
    expect(chapterLabelForHref("/victor-blockchain-knowledge/foundations/03-hashes-merkle/")).toBe("第 3 章　哈希函数与 Merkle 树");
  });
  it("returns null for section pages", () => {
    expect(chapterLabelForHref("/victor-blockchain-knowledge/foundations/02-math-toolbox/01-modular-arithmetic/")).toBeNull();
  });
  it("returns null for unrelated pages", () => {
    expect(chapterLabelForHref("/victor-blockchain-knowledge/qa/")).toBeNull();
  });
});
