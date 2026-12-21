import { describe, it, expect } from "vitest";
import { UPGRADES, byTag, TAGS } from "../src/widgets/upgrades/upgrades";

describe("upgrade timeline data", () => {
  it("activated upgrades have ISO dates in ascending order", () => {
    const done = UPGRADES.filter((u) => u.status === "done");
    for (const u of done) expect(u.date, u.name).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const dates = done.map((u) => u.date!);
    expect([...dates].sort()).toEqual(dates);
  });
  it("key dates match ethereum.org's fork history", () => {
    const d = (name: string) => UPGRADES.find((u) => u.name.startsWith(name))?.date;
    expect(d("Frontier")).toBe("2015-07-30");
    expect(d("Homestead")).toBe("2016-03-14");
    expect(d("DAO")).toBe("2016-07-20");
    expect(d("Byzantium")).toBe("2017-10-16");
    expect(d("London")).toBe("2021-08-05");
    expect(d("The Merge")).toBe("2022-09-15");
    expect(d("Shapella")).toBe("2023-04-12");
    expect(d("Dencun")).toBe("2024-03-13");
    expect(d("Pectra")).toBe("2025-05-07");
    expect(d("Fusaka")).toBe("2025-12-03");
    expect(d("Muir")).toBe("2020-01-02");
  });
  it("Glamsterdam is not yet activated on mainnet (as of 2026-12) and comes last", () => {
    const g = UPGRADES[UPGRADES.length - 1];
    expect(g.name).toContain("Glamsterdam");
    expect(g.status).toBe("planned");
  });
  it("every entry explains what changed and why", () => {
    for (const u of UPGRADES) {
      expect(u.what.length, u.name).toBeGreaterThan(0);
      expect(u.why.length, u.name).toBeGreaterThan(0);
      for (const t of u.tags) expect(TAGS.map((x) => x.id)).toContain(t);
    }
  });
  it("the Glacier entry lists all three bomb delays with their dates", () => {
    const g = UPGRADES.find((u) => u.name.includes("Glacier"))!;
    const text = g.what.join(" ");
    for (const s of ["2020-01-02", "2021-12-09", "2022-06-30", "EIP-2384", "EIP-4345", "EIP-5133"]) expect(text).toContain(s);
  });
  it("byTag filters, and 'all' returns everything", () => {
    expect(byTag("all")).toHaveLength(UPGRADES.length);
    const fee = byTag("fee");
    expect(fee.some((u) => u.name.startsWith("London"))).toBe(true);
    expect(fee.every((u) => u.tags.includes("fee"))).toBe(true);
  });
});
