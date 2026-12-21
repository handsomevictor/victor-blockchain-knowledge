import { describe, it, expect } from "vitest";
import { pickWinner, outcome, steps, parseBid, SCENARIOS, LOCAL_VALUE, type ScenarioId } from "../src/widgets/pbs/pbs";

const BIDS = [0.05, 0.08, 0.06];

describe("pickWinner", () => {
  it("picks the highest bid", () => {
    expect(pickWinner([0.05, 0.08, 0.06])).toBe(1);
    expect(pickWinner([0.3, 0.08, 0.06])).toBe(0);
  });
  it("breaks ties by the earliest builder", () => {
    expect(pickWinner([0.07, 0.07, 0.01])).toBe(0);
  });
});

describe("outcome", () => {
  it("MEV-Boost, honest relay: block lands, proposer gets the top bid", () => {
    const o = outcome("boost-ok", BIDS);
    expect(o.slot).toBe("full");
    expect(o.proposerGets).toBe(0.08);
    expect(o.winner).toBe(1);
  });
  it("MEV-Boost, relay down before signing: proposer falls back to a local block", () => {
    const o = outcome("boost-offline", BIDS);
    expect(o.slot).toBe("local");
    expect(o.proposerGets).toBe(LOCAL_VALUE);
    expect(o.proposerGets).toBeLessThan(Math.max(...BIDS));
  });
  it("MEV-Boost, relay withholds after the proposer signed: empty slot, proposer gets nothing", () => {
    const o = outcome("boost-withhold", BIDS);
    expect(o.slot).toBe("empty");
    expect(o.proposerGets).toBe(0);
  });
  it("ePBS, honest builder: block lands, proposer paid by protocol", () => {
    const o = outcome("epbs-ok", BIDS);
    expect(o.slot).toBe("full");
    expect(o.proposerGets).toBe(0.08);
    expect(o.builderLoss).toBe(0);
  });
  it("ePBS, builder withholds: payload empty but proposer still paid, builder loses the bid", () => {
    const o = outcome("epbs-withhold", BIDS);
    expect(o.slot).toBe("empty");
    expect(o.proposerGets).toBe(0.08);
    expect(o.builderLoss).toBe(0.08);
  });
  it("if every bid is below what the proposer could build locally, MEV-Boost uses the local block", () => {
    const o = outcome("boost-ok", [0.001, 0.002, 0.003]);
    expect(o.slot).toBe("local");
    expect(o.proposerGets).toBe(LOCAL_VALUE);
  });
});

describe("steps", () => {
  const ids = SCENARIOS.map((s) => s.id) as ScenarioId[];
  it("every scenario has 5–7 steps, each with a title, text and at least one active actor", () => {
    for (const id of ids) {
      const st = steps(id, BIDS);
      expect(st.length).toBeGreaterThanOrEqual(5);
      expect(st.length).toBeLessThanOrEqual(7);
      for (const s of st) {
        expect(s.title.length).toBeGreaterThan(0);
        expect(s.text.length).toBeGreaterThan(0);
        expect(s.active.length).toBeGreaterThan(0);
      }
    }
  });
  it("the proposer only sees headers and bids before signing in MEV-Boost (blind)", () => {
    const st = steps("boost-ok", BIDS);
    const sign = st.findIndex((s) => s.proposerSigned);
    expect(sign).toBeGreaterThan(0);
    for (let i = 0; i < sign; i++) expect(st[i].proposerSeesContents).toBe(false);
    expect(st[st.length - 1].proposerSeesContents).toBe(true);
  });
  it("ePBS scenarios never involve the relay", () => {
    for (const id of ["epbs-ok", "epbs-withhold"] as ScenarioId[]) {
      for (const s of steps(id, BIDS)) expect(s.active).not.toContain("relay");
    }
  });
  it("the last step reports the same outcome as outcome()", () => {
    for (const id of ids) {
      const last = steps(id, BIDS).at(-1)!;
      expect(last.final).toEqual(outcome(id, BIDS));
    }
  });
});

describe("parseBid", () => {
  it("accepts ETH amounts between 0 and 10", () => {
    expect(parseBid("0.08")).toEqual({ ok: true, value: 0.08 });
    expect(parseBid(" 1 ")).toEqual({ ok: true, value: 1 });
    expect(parseBid("0")).toEqual({ ok: true, value: 0 });
  });
  it("rejects bad input with a Chinese message", () => {
    for (const t of ["", "x", "-0.1", "11", "1e3"]) {
      const r = parseBid(t);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/出价/);
    }
  });
});
