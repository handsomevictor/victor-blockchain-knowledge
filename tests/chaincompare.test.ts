import { describe, it, expect } from "vitest";
import { CHAINS, METRICS, SOURCES, sortRows, toggleSelect, barFraction, MIN_SELECT, MAX_SELECT, formatValue } from "../src/widgets/chaincompare/chaincompare";

describe("dataset integrity", () => {
  it("has at least 10 chains and 6 metrics with unique ids", () => {
    expect(CHAINS.length).toBeGreaterThanOrEqual(10);
    expect(METRICS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(CHAINS.map((c) => c.id)).size).toBe(CHAINS.length);
    expect(new Set(METRICS.map((m) => m.id)).size).toBe(METRICS.length);
  });
  it("every chain has every metric: a positive number, or an explicit N/A with a reason; always a known source", () => {
    for (const c of CHAINS) {
      for (const m of METRICS) {
        const cell = c.values[m.id];
        expect(cell, `${c.id}.${m.id} missing`).toBeDefined();
        expect(SOURCES[cell.src], `${c.id}.${m.id} unknown source ${cell.src}`).toBeDefined();
        if (cell.v === null) {
          expect(cell.text, `${c.id}.${m.id}`).toMatch(/N\/A/);
          expect((cell.note ?? "").length, `${c.id}.${m.id} needs a reason`).toBeGreaterThan(3);
        } else {
          expect(Number.isFinite(cell.v) && cell.v > 0, `${c.id}.${m.id} = ${cell.v}`).toBe(true);
        }
      }
    }
  });
  it("every source has a name, a date in 2026 and an https link", () => {
    for (const [k, s] of Object.entries(SOURCES)) {
      expect(s.name.length, k).toBeGreaterThan(2);
      expect(s.asOf, k).toMatch(/^2026-\d\d/);
      expect(s.url, k).toMatch(/^https:\/\//);
    }
  });
  it("metric metadata is complete", () => {
    for (const m of METRICS) {
      expect(["low", "high"]).toContain(m.better);
      expect(m.name.length).toBeGreaterThan(1);
      expect(m.explain.length).toBeGreaterThan(5);
    }
  });
  it("contains no addresses or hashes", () => {
    expect(JSON.stringify({ CHAINS, SOURCES })).not.toMatch(/0x[0-9a-fA-F]{8,}/);
  });
});

describe("sorting", () => {
  const rows = [
    { id: "a", v: 3 as number | null },
    { id: "b", v: null },
    { id: "c", v: 1 },
    { id: "d", v: 2 },
  ];
  it("ascending and descending, N/A always last", () => {
    expect(sortRows(rows, "asc").map((r) => r.id)).toEqual(["c", "d", "a", "b"]);
    expect(sortRows(rows, "desc").map((r) => r.id)).toEqual(["a", "d", "c", "b"]);
  });
  it("does not mutate input", () => {
    const copy = JSON.stringify(rows);
    sortRows(rows, "asc");
    expect(JSON.stringify(rows)).toBe(copy);
  });
});

describe("selection", () => {
  it("toggles chains on and off within 2–4", () => {
    let s = ["eth", "sol"];
    s = toggleSelect(s, "bnb").selected;
    expect(s).toEqual(["eth", "sol", "bnb"]);
    s = toggleSelect(s, "sui").selected;
    const full = toggleSelect(s, "ton");
    expect(full.selected).toEqual(s);
    expect(full.error).toMatch(new RegExp(String(MAX_SELECT)));
    const less = toggleSelect(["eth", "sol"], "sol");
    expect(less.selected).toEqual(["eth", "sol"]);
    expect(less.error).toMatch(new RegExp(String(MIN_SELECT)));
    expect(toggleSelect(["eth", "sol", "bnb"], "sol")).toEqual({ selected: ["eth", "bnb"], error: null });
  });
});

describe("bars", () => {
  it("linear and log scales map into [0, 1] and keep order", () => {
    const vals = [0.2, 12, 600, 3600];
    for (const log of [false, true]) {
      const f = vals.map((v) => barFraction(v, vals, log));
      for (const x of f) expect(x).toBeGreaterThan(0), expect(x).toBeLessThanOrEqual(1);
      for (let i = 1; i < f.length; i++) expect(f[i]).toBeGreaterThan(f[i - 1]);
      expect(f[f.length - 1]).toBeCloseTo(1);
    }
  });
  it("formats numbers readably", () => {
    expect(formatValue(32051700000, "usd")).toBe("320.5 亿美元");
    expect(formatValue(0.45, "s")).toBe("0.45 秒");
    expect(formatValue(768, "s")).toBe("12.8 分钟");
    expect(formatValue(3600, "s")).toBe("60 分钟");
    expect(formatValue(640, "count")).toBe("640");
    expect(formatValue(26700000, "usd")).toBe("0.27 亿美元");
  });
});
