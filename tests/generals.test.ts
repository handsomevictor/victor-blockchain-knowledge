import { describe, it, expect } from "vitest";
import { runOM1, majority, defaultLies, messageCount, failingScenario, type V, type Tie, type Scenario } from "../src/widgets/generals/generals";

const VALUES: V[] = ["attack", "retreat"];
const TIES: Tie[] = ["retreat", "attack", "commander"];

/** 叛徒所有可能的发法：司令叛徒给每个副官各发一个值；副官叛徒给每个其他副官各转告一个值。 */
function allLies(n: number, traitor: number): Record<number, V>[] {
  const targets = traitor === 0
    ? Array.from({ length: n - 1 }, (_, i) => i + 1)
    : Array.from({ length: n - 1 }, (_, i) => i + 1).filter((x) => x !== traitor);
  const out: Record<number, V>[] = [];
  for (let m = 0; m < 1 << targets.length; m++) {
    const r: Record<number, V> = {};
    targets.forEach((t, i) => (r[t] = (m >> i) & 1 ? "retreat" : "attack"));
    out.push(r);
  }
  return out;
}

function allScenarios(n: 3 | 4, tie: Tie): Scenario[] {
  const out: Scenario[] = [];
  for (const order of VALUES) {
    out.push({ n, traitor: null, order, lies: {}, tie });
    for (let t = 0; t < n; t++) for (const lies of allLies(n, t)) out.push({ n, traitor: t, order, lies, tie });
  }
  return out;
}

describe("majority", () => {
  it("takes the more common value", () => {
    expect(majority(["attack", "attack", "retreat"], "retreat", "retreat")).toBe("attack");
    expect(majority(["retreat", "attack", "retreat"], "attack", "attack")).toBe("retreat");
  });
  it("breaks ties by the chosen rule", () => {
    expect(majority(["attack", "retreat"], "retreat", "attack")).toBe("retreat");
    expect(majority(["attack", "retreat"], "attack", "retreat")).toBe("attack");
    expect(majority(["attack", "retreat"], "commander", "attack")).toBe("attack");
    expect(majority(["attack", "retreat"], "commander", "retreat")).toBe("retreat");
  });
});

describe("OM(1) with n = 4 and one traitor", () => {
  it("always satisfies IC1 (loyal lieutenants agree) and IC2 (obey a loyal commander) — exhaustive", () => {
    for (const tie of TIES) {
      const all = allScenarios(4, tie);
      expect(all.length).toBe(2 * (1 + 8 + 4 * 3));
      for (const s of all) {
        const r = runOM1(s);
        expect(r.ic1, JSON.stringify(s)).toBe(true);
        if (s.traitor !== 0) expect(r.ic2, JSON.stringify(s)).toBe(true);
        else expect(r.ic2).toBeNull();
      }
    }
  });
  it("loyal lieutenants see the same three values when the commander lies", () => {
    const r = runOM1({ n: 4, traitor: 0, order: "attack", lies: { 1: "attack", 2: "retreat", 3: "attack" }, tie: "retreat" });
    expect(r.decisions).toEqual([null, "attack", "attack", "attack"]);
    for (const L of [1, 2, 3]) expect(r.received[L].map((m) => m.value).sort()).toEqual(["attack", "attack", "retreat"]);
  });
  it("a lying lieutenant is outvoted", () => {
    const r = runOM1({ n: 4, traitor: 3, order: "attack", lies: defaultLies(4, 3, "attack"), tie: "retreat" });
    expect(r.decisions).toEqual([null, "attack", "attack", null]);
    expect(r.received[1].map((m) => m.value)).toEqual(["attack", "attack", "retreat"]);
  });
  it("counts 9 messages (3 orders + 6 relays)", () => {
    expect(runOM1({ n: 4, traitor: null, order: "attack", lies: {}, tie: "retreat" }).messages).toBe(9);
  });
});

describe("OM(1) with n = 3 and one traitor", () => {
  it("for every tie-break rule there is a scenario that fails", () => {
    for (const tie of TIES) {
      const failing = allScenarios(3, tie).filter((s) => {
        const r = runOM1(s);
        return !r.ic1 || r.ic2 === false;
      });
      expect(failing.length, tie).toBeGreaterThan(0);
    }
  });
  it("classic case: loyal commander says attack, traitor C relays retreat, tie → retreat ⇒ B retreats (IC2 broken)", () => {
    const r = runOM1({ n: 3, traitor: 2, order: "attack", lies: { 1: "retreat" }, tie: "retreat" });
    expect(r.decisions[1]).toBe("retreat");
    expect(r.ic2).toBe(false);
  });
  it("commander traitor splits the lieutenants when they always obey the commander (IC1 broken)", () => {
    const r = runOM1({ n: 3, traitor: 0, order: "attack", lies: { 1: "attack", 2: "retreat" }, tie: "commander" });
    expect(r.decisions).toEqual([null, "attack", "retreat"]);
    expect(r.ic1).toBe(false);
  });
  it("lieutenant B sees identical messages in the two classic scenarios", () => {
    const a = runOM1({ n: 3, traitor: 2, order: "attack", lies: { 1: "retreat" }, tie: "retreat" });
    const b = runOM1({ n: 3, traitor: 0, order: "attack", lies: { 1: "attack", 2: "retreat" }, tie: "retreat" });
    const seen = (r: typeof a) => r.received[1].map((m) => [m.from, m.value]);
    expect(seen(a)).toEqual(seen(b));
  });
  it("with no traitor everyone obeys", () => {
    for (const order of VALUES) {
      const r = runOM1({ n: 3, traitor: null, order, lies: {}, tie: "retreat" });
      expect(r.decisions).toEqual([null, order, order]);
    }
  });
});

describe("defaultLies / messageCount", () => {
  it("a traitor commander alternates attack / retreat", () => {
    expect(defaultLies(4, 0, "attack")).toEqual({ 1: "attack", 2: "retreat", 3: "attack" });
  });
  it("a traitor lieutenant relays the opposite of what it heard", () => {
    expect(defaultLies(4, 2, "attack")).toEqual({ 1: "retreat", 3: "retreat" });
  });
  it("OM(m) message counts: (n−1) + (n−1)(n−2) + …", () => {
    expect(messageCount(4, 1)).toBe(9);
    expect(messageCount(7, 2)).toBe(6 + 30 + 120);
    expect(messageCount(10, 3)).toBe(9 + 72 + 504 + 3024);
  });
});

describe("failingScenario", () => {
  it("finds a failing scenario for every tie rule when n = 3", () => {
    for (const tie of TIES) {
      const s = failingScenario(3, tie)!;
      expect(s).not.toBeNull();
      expect(s.tie).toBe(tie);
      const r = runOM1(s);
      expect(!r.ic1 || r.ic2 === false).toBe(true);
    }
  });
  it("finds none when n = 4", () => {
    for (const tie of TIES) expect(failingScenario(4, tie)).toBeNull();
  });
});
