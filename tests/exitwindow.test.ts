import { describe, it, expect } from "vitest";
import { exitWindow, stageVerdict, STAGES, SCENARIOS, outcome, parseDays } from "../src/widgets/exitwindow/exitwindow";

describe("exitWindow = upgrade delay − (forced-inclusion delay + withdrawal wait)", () => {
  it("8-day upgrade delay, 1-day forced delay, no extra withdrawal wait → 7 days", () => {
    expect(exitWindow({ upgradeDelayDays: 8, forceHours: 24, withdrawDays: 0 })).toBeCloseTo(7, 9);
  });
  it("optimistic rollup: 14-day delay, 12 h forced delay, 7-day challenge → 6.5 days", () => {
    expect(exitWindow({ upgradeDelayDays: 14, forceHours: 12, withdrawDays: 7 })).toBeCloseTo(6.5, 9);
  });
  it("instant upgrade gives a negative window (no time to leave)", () => {
    expect(exitWindow({ upgradeDelayDays: 0, forceHours: 24, withdrawDays: 7 })).toBeCloseTo(-8, 9);
  });
});

describe("stageVerdict", () => {
  it("< 0: cannot exit; 0–7: too short for Stage 1; ≥ 7: Stage 1 bar; ≥ 30: Stage 2 bar", () => {
    expect(stageVerdict(-1).level).toBe("none");
    expect(stageVerdict(0).level).toBe("short");
    expect(stageVerdict(6.99).level).toBe("short");
    expect(stageVerdict(7).level).toBe("stage1");
    expect(stageVerdict(29.9).level).toBe("stage1");
    expect(stageVerdict(30).level).toBe("stage2");
  });
});

describe("stage × scenario table", () => {
  it("has an outcome for every stage and scenario, with a Chinese explanation", () => {
    for (const s of STAGES) for (const sc of SCENARIOS) {
      const o = outcome(s.id, sc.id);
      expect(["safe", "delay", "risk"]).toContain(o.level);
      expect(o.text).toMatch(/[\u4e00-\u9fff]/);
    }
  });
  it("an invalid state root is caught at Stage 1 and 2 (permissionless proofs) but not guaranteed at Stage 0", () => {
    expect(outcome(0, "badroot").level).toBe("risk");
    expect(outcome(1, "badroot").level).toBe("safe");
    expect(outcome(2, "badroot").level).toBe("safe");
  });
  it("a compromised Security Council is the remaining risk at Stage 1 but is limited at Stage 2", () => {
    expect(outcome(1, "council").level).toBe("risk");
    expect(outcome(2, "council").level).not.toBe("risk");
  });
  it("trust only gets weaker going up the stages", () => {
    const rank = { safe: 0, delay: 1, risk: 2 } as const;
    for (const sc of SCENARIOS) {
      expect(rank[outcome(1, sc.id).level]).toBeLessThanOrEqual(rank[outcome(0, sc.id).level]);
      expect(rank[outcome(2, sc.id).level]).toBeLessThanOrEqual(rank[outcome(1, sc.id).level]);
    }
  });
});

describe("parseDays", () => {
  it("accepts decimals in range", () => {
    expect(parseDays("6.5", 0, 400, "升级延迟")).toEqual({ ok: true, value: 6.5 });
  });
  it("rejects bad input with Chinese messages", () => {
    for (const t of ["", "-3", "abc", "1000"]) {
      const r = parseDays(t, 0, 400, "升级延迟");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
