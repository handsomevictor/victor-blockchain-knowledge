import { describe, it, expect } from "vitest";
import { makeProgram, honestTrace, liarTrace, runDispute, roundsNeeded, parseSteps } from "../src/widgets/bisect/bisect";

describe("toy program and traces", () => {
  it("program is deterministic for a variant number and has N steps with small additions", () => {
    const p = makeProgram(16, 7);
    expect(p.length).toBe(16);
    expect(makeProgram(16, 7)).toEqual(p);
    for (const a of p) expect(a).toBeGreaterThanOrEqual(1), expect(a).toBeLessThanOrEqual(9);
  });
  it("honest trace: s0 = start, s_i = s_{i-1} + a_i", () => {
    const p = [3, 1, 4, 1, 5];
    expect(honestTrace(p, 10)).toEqual([10, 13, 14, 18, 19, 24]);
  });
  it("consistent liar: correct before the cheat step, every later state off by the same amount", () => {
    const p = [3, 1, 4, 1, 5];
    const h = honestTrace(p, 10);
    const l = liarTrace(p, 10, 3, "consistent");
    expect(l.slice(0, 3)).toEqual(h.slice(0, 3));
    for (let i = 3; i <= 5; i++) expect(l[i]).not.toBe(h[i]);
  });
  it("sneaky liar: wrong only at the cheat step and at the final claim", () => {
    const p = [3, 1, 4, 1, 5, 9, 2, 6];
    const h = honestTrace(p, 0);
    const l = liarTrace(p, 0, 3, "sneaky");
    expect(l[0]).toBe(h[0]);
    expect(l[3]).not.toBe(h[3]);
    expect(l[8]).not.toBe(h[8]);
    expect(l[5]).toBe(h[5]);
  });
});

describe("roundsNeeded", () => {
  it("is ⌈log₂ N⌉", () => {
    expect(roundsNeeded(2)).toBe(1);
    expect(roundsNeeded(8)).toBe(3);
    expect(roundsNeeded(9)).toBe(4);
    expect(roundsNeeded(1024)).toBe(10);
    expect(roundsNeeded(1_000_000_000)).toBe(30);
  });
});

describe("runDispute", () => {
  it("consistent cheater is caught exactly at the cheat step, in at most ⌈log₂ N⌉ rounds, for every cheat step", () => {
    for (const N of [2, 5, 8, 13, 64, 100]) {
      const p = makeProgram(N, 1);
      for (let c = 1; c <= N; c++) {
        const d = runDispute(p, 0, c, "consistent", "sequencer");
        expect(d.step).toBe(c);
        expect(d.rounds.length).toBeLessThanOrEqual(roundsNeeded(N));
        expect(d.loser).toBe("sequencer");
      }
    }
  });
  it("each round halves the disputed interval and keeps 'agree at lo, disagree at hi'", () => {
    const p = makeProgram(64, 3);
    const d = runDispute(p, 0, 37, "consistent", "sequencer");
    let len = 64;
    for (const r of d.rounds) {
      expect(r.hi - r.lo).toBe(len);
      len = r.agree ? r.hi - r.mid : r.mid - r.lo;
    }
    expect(len).toBe(1);
    expect(d.lo + 1).toBe(d.step);
  });
  it("L1 executes exactly one step: agreed pre-state + a_step, compared with the liar's claim", () => {
    const p = makeProgram(32, 9);
    const d = runDispute(p, 100, 20, "consistent", "sequencer");
    const h = honestTrace(p, 100);
    expect(d.preState).toBe(h[d.step - 1]);
    expect(d.l1Result).toBe(h[d.step]);
    expect(d.claimed).not.toBe(d.l1Result);
  });
  it("a sneaky liar who pretends to agree at midpoints still loses (at some step at or after the cheat)", () => {
    for (const c of [1, 5, 17, 31]) {
      const p = makeProgram(32, 2);
      const d = runDispute(p, 0, c, "sneaky", "sequencer");
      expect(d.loser).toBe("sequencer");
      expect([c, c + 1, 32]).toContain(d.step);
      expect(d.claimed).not.toBe(d.l1Result);
    }
  });
  it("if the challenger is the liar (sequencer honest), the challenger loses", () => {
    const p = makeProgram(16, 4);
    const d = runDispute(p, 0, 6, "consistent", "challenger");
    expect(d.loser).toBe("challenger");
    expect(d.step).toBe(6);
  });
});

describe("parseSteps", () => {
  it("accepts integers in range", () => {
    expect(parseSteps("64", 2, 1024)).toEqual({ ok: true, value: 64 });
  });
  it("rejects bad input with Chinese messages", () => {
    for (const t of ["", "1", "2000", "3.5", "x", "-4"]) {
      const r = parseSteps(t, 2, 1024);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
