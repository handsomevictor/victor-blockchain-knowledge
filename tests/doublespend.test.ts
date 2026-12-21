import { describe, it, expect } from "vitest";
import {
  START,
  TXS,
  applyTx,
  makeNetwork,
  simulate,
  ledgerAt,
  sameLedger,
  splitSeeds,
} from "../src/widgets/doublespend/doublespend";

const total = (l: { Alice: number; Bob: number; Carol: number }) => l.Alice + l.Bob + l.Carol;

describe("applyTx (one node checks one transaction against its own ledger)", () => {
  it("moves money when Alice has enough", () => {
    const r = applyTx(START, TXS.bob);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.ledger).toEqual({ Alice: 0, Bob: 10, Carol: 0 });
  });
  it("rejects a payment Alice can no longer afford, with a Chinese reason", () => {
    const after = applyTx(START, TXS.bob);
    if (!after.ok) throw new Error("setup");
    const r = applyTx(after.ledger, TXS.carol);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("余额不足");
  });
  it("does not mutate the input ledger", () => {
    const l = { ...START };
    applyTx(l, TXS.carol);
    expect(l).toEqual(START);
  });
});

describe("makeNetwork (random but reproducible delays)", () => {
  it("is deterministic for a given seed", () => {
    expect(makeNetwork(7)).toEqual(makeNetwork(7));
  });
  it("gives every node distinct arrival times for the two transactions, within 20–180 ms", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const net = makeNetwork(seed);
      expect(net.arrive).toHaveLength(4);
      for (const a of net.arrive) {
        expect(a.bob).not.toBe(a.carol);
        for (const t of [a.bob, a.carol]) {
          expect(t).toBeGreaterThanOrEqual(20);
          expect(t).toBeLessThanOrEqual(181);
        }
      }
      expect(net.proposer).toBeGreaterThanOrEqual(0);
      expect(net.proposer).toBeLessThan(4);
    }
  });
});

describe("simulate: a single payment (no double spend)", () => {
  it("all nodes agree even without a consensus rule", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = simulate({ doubleSpend: false, consensus: false, seed });
      expect(r.consistent).toBe(true);
      for (const n of r.nodes) expect(n.final).toEqual({ Alice: 0, Bob: 10, Carol: 0 });
    }
  });
});

describe("simulate: double spend WITHOUT a shared ordering rule", () => {
  it("each node pays whichever transaction reached it first (first-seen rule)", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const net = makeNetwork(seed);
      const r = simulate({ doubleSpend: true, consensus: false, seed });
      r.nodes.forEach((n, i) => {
        const first = net.arrive[i].bob < net.arrive[i].carol ? "bob" : "carol";
        expect(n.winner).toBe(first);
      });
    }
  });
  it("never creates money on any single node: total stays 10, nobody is paid twice", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = simulate({ doubleSpend: true, consensus: false, seed });
      for (const n of r.nodes) {
        expect(total(n.final)).toBe(10);
        expect(n.final.Alice).toBe(0);
        expect(n.final.Bob + n.final.Carol).toBe(10);
      }
    }
  });
  it("leaves the network inconsistent whenever nodes saw different orders", () => {
    const seeds = splitSeeds(200);
    expect(seeds.length).toBeGreaterThan(100); // 绝大多数随机网络都会分裂
    for (const seed of seeds) {
      const r = simulate({ doubleSpend: true, consensus: false, seed });
      expect(r.consistent).toBe(false);
      expect(r.tally.bob).toBeGreaterThan(0);
      expect(r.tally.carol).toBeGreaterThan(0);
    }
  });
  it("tally counts every node exactly once", () => {
    const r = simulate({ doubleSpend: true, consensus: false, seed: 3 });
    expect(r.tally.bob + r.tally.carol + r.tally.none).toBe(4);
  });
});

describe("simulate: double spend WITH a shared ordering rule (one proposer packs a block)", () => {
  it("every node ends with the identical ledger, for every seed", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = simulate({ doubleSpend: true, consensus: true, seed });
      expect(r.consistent).toBe(true);
      for (const n of r.nodes) expect(sameLedger(n.final, r.nodes[0].final)).toBe(true);
    }
  });
  it("the block contains exactly one of the two conflicting payments: the one the proposer saw first", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const net = makeNetwork(seed);
      const r = simulate({ doubleSpend: true, consensus: true, seed });
      const p = net.arrive[net.proposer];
      const first = p.bob < p.carol ? "bob" : "carol";
      expect(r.proposer).toBe(net.proposer);
      expect(r.blockTxs).toEqual([first]);
      expect(r.nodes[0].winner).toBe(first);
    }
  });
  it("nothing counts before the block: balances stay at the start until the block arrives", () => {
    const r = simulate({ doubleSpend: true, consensus: true, seed: 5 });
    for (const n of r.nodes) {
      const blockEv = n.events.find((e) => e.kind === "block");
      expect(blockEv).toBeDefined();
      expect(ledgerAt(n, blockEv!.t - 1)).toEqual(START);
      expect(ledgerAt(n, blockEv!.t)).toEqual(n.final);
    }
  });
  it("the block is created only after the proposer has heard both payments", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const net = makeNetwork(seed);
      const r = simulate({ doubleSpend: true, consensus: true, seed });
      const p = net.arrive[net.proposer];
      expect(r.blockTime!).toBeGreaterThan(Math.max(p.bob, p.carol));
    }
  });
  it("the block event tells nodes that the conflicting payment is void", () => {
    const r = simulate({ doubleSpend: true, consensus: true, seed: 1 });
    for (const n of r.nodes) {
      const b = n.events.find((e) => e.kind === "block")!;
      const sawBoth = n.events.filter((e) => e.kind === "pending").length === 2;
      if (sawBoth) expect(b.note).toContain("作废");
    }
  });
  it("a single payment with consensus also ends consistent, paid to Bob", () => {
    const r = simulate({ doubleSpend: false, consensus: true, seed: 9 });
    expect(r.consistent).toBe(true);
    expect(r.blockTxs).toEqual(["bob"]);
    expect(r.nodes.every((n) => n.winner === "bob")).toBe(true);
  });
});

describe("events and timeline", () => {
  it("events on every node are sorted by time and endTime covers them all", () => {
    for (const consensus of [false, true]) {
      const r = simulate({ doubleSpend: true, consensus, seed: 11 });
      for (const n of r.nodes) {
        for (let i = 1; i < n.events.length; i++) expect(n.events[i].t).toBeGreaterThanOrEqual(n.events[i - 1].t);
        expect(n.events.at(-1)!.t).toBeLessThanOrEqual(r.endTime);
      }
    }
  });
  it("ledgerAt returns the starting ledger at time 0", () => {
    const r = simulate({ doubleSpend: true, consensus: false, seed: 2 });
    for (const n of r.nodes) expect(ledgerAt(n, 0)).toEqual(START);
  });
  it("every event carries a non-empty Chinese note", () => {
    const r = simulate({ doubleSpend: true, consensus: true, seed: 4 });
    for (const n of r.nodes) for (const e of n.events) expect(e.note.length).toBeGreaterThan(2);
  });
});
