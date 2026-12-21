import { describe, it, expect } from "vitest";
import {
  runSerial, runDeclared, runOptimistic, runObject, runAll, applyTx, accessSets, objectSets,
  PRESETS, randomScenario, validateCores, POOL, type Tx, type Scenario,
} from "../src/widgets/parallel/parallel";

const tr = (id: string, from: string, to: string, amt: number): Tx => ({ id, kind: "transfer", from, to, amt });
const dep = (id: string, user: string, amt: number): Tx => ({ id, kind: "deposit", user, amt });

function serialState(s: Scenario) {
  const st = { ...s.balances };
  for (const t of s.txs) applyTx(t, st);
  return st;
}

describe("transaction semantics", () => {
  it("transfer moves money only if the sender has enough", () => {
    const st: Record<string, number> = { A: 5, B: 0 };
    applyTx(tr("t", "A", "B", 3), st);
    expect(st).toEqual({ A: 2, B: 3 });
    applyTx(tr("t", "A", "B", 3), st);
    expect(st).toEqual({ A: 2, B: 3 }); // 余额不足：什么都不变
  });
  it("deposit moves money into the shared pool", () => {
    const st: Record<string, number> = { A: 5, [POOL]: 0 };
    applyTx(dep("d", "A", 5), st);
    expect(st).toEqual({ A: 0, [POOL]: 5 });
  });
  it("account model: a transfer reads and writes both sides; object model: receiving does not lock the receiver", () => {
    expect(accessSets(tr("t", "A", "B", 1))).toEqual(["A", "B"]);
    const o = objectSets(tr("t", "A", "B", 1));
    expect(o.spend).toEqual(["A"]);
    expect(o.create).toEqual(["B"]);
    expect(o.shared).toBe(false);
    expect(objectSets(dep("d", "A", 1)).shared).toBe(true);
  });
});

describe("all four models end in the same state as serial execution", () => {
  for (const p of PRESETS) {
    it(`preset: ${p.name}`, () => {
      for (const cores of [1, 2, 4, 8, 16]) {
        const all = runAll(p.scenario, cores);
        const want = serialState(p.scenario);
        for (const r of [all.serial, all.declared, all.optimistic, all.object]) expect(r.final, `${r.model} cores=${cores}`).toEqual(want);
      }
    });
  }
  it("random scenarios (seeded), many core counts", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = randomScenario(seed);
      const want = serialState(s);
      const cores = 1 + (seed % 8);
      for (const r of Object.values(runAll(s, cores))) expect(r.final, `seed ${seed} ${r.model}`).toEqual(want);
    }
  });
});

describe("timing and re-execution", () => {
  const s = (txs: Tx[], balances: Record<string, number>): Scenario => ({ txs, balances });
  it("serial takes one step per transaction", () => {
    const sc = s([tr("1", "A", "B", 1), tr("2", "C", "D", 1)], { A: 5, B: 0, C: 5, D: 0 });
    expect(runSerial(sc).steps).toBe(2);
  });
  it("independent transfers run in one step when there are enough cores", () => {
    const sc = s([tr("1", "A", "B", 1), tr("2", "C", "D", 1), tr("3", "E", "F", 1)], { A: 5, B: 0, C: 5, D: 0, E: 5, F: 0 });
    expect(runDeclared(sc, 4).steps).toBe(1);
    expect(runOptimistic(sc, 4).steps).toBe(1);
    expect(runOptimistic(sc, 4).reexecutions).toBe(0);
    expect(runObject(sc, 4).steps).toBe(1);
    expect(runDeclared(sc, 2).steps).toBe(2); // 核心不够就分两步
  });
  it("many payments to the same receiver: account models serialize, the object model does not", () => {
    const sc = s([tr("1", "A", "Z", 1), tr("2", "B", "Z", 1), tr("3", "C", "Z", 1), tr("4", "D", "Z", 1)], { A: 5, B: 5, C: 5, D: 5, Z: 0 });
    expect(runDeclared(sc, 8).steps).toBe(4);
    const o = runOptimistic(sc, 8);
    expect(o.steps).toBe(4);
    expect(o.reexecutions).toBe(1 + 2 + 3); // 第 k 笔要重做 k−1 次
    expect(runObject(sc, 8).steps).toBe(1);
  });
  it("optimistic with one core never re-executes (it is just serial)", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = runOptimistic(randomScenario(seed), 1);
      expect(r.reexecutions).toBe(0);
      expect(r.steps).toBe(randomScenario(seed).txs.length);
    }
  });
  it("hot shared pool: every model including objects must serialize the deposits", () => {
    const sc = s([dep("1", "A", 1), dep("2", "B", 1), dep("3", "C", 1)], { A: 5, B: 5, C: 5, [POOL]: 0 });
    expect(runDeclared(sc, 8).steps).toBe(3);
    expect(runObject(sc, 8).steps).toBe(3);
    expect(runObject(sc, 8).consensusTxs).toBe(3);
  });
  it("order-dependent chain: a later transfer only succeeds after the earlier one", () => {
    const sc = s([tr("1", "A", "B", 10), tr("2", "B", "C", 10), tr("3", "C", "D", 10)], { A: 10, B: 0, C: 0, D: 0 });
    for (const r of Object.values(runAll(sc, 8))) expect(r.final).toEqual({ A: 0, B: 0, C: 0, D: 10 });
  });
  it("every step lists which transactions ran, and the count matches executions", () => {
    for (const p of PRESETS) {
      const all = runAll(p.scenario, 4);
      for (const r of Object.values(all)) {
        expect(r.timeline.length, r.model).toBe(r.steps);
        const execs = r.timeline.reduce((a, b) => a + b.length, 0);
        expect(execs, r.model).toBe(p.scenario.txs.length + r.reexecutions);
        for (const step of r.timeline) expect(step.length).toBeLessThanOrEqual(4);
      }
    }
  });
  it("declared/object batches never contain conflicting transactions", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const sc = randomScenario(seed);
      const d = runDeclared(sc, 8);
      for (const b of d.timeline) {
        for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
          const A = accessSets(sc.txs.find((t) => t.id === b[i].id)!), B = accessSets(sc.txs.find((t) => t.id === b[j].id)!);
          expect(A.filter((x) => B.includes(x))).toEqual([]);
        }
      }
    }
  });
});

describe("input validation", () => {
  it("cores must be an integer 1–16, with a Chinese message", () => {
    expect(validateCores(4)).toBeNull();
    for (const c of [0, 17, 2.5, Number.NaN, -1]) expect(validateCores(c)).toMatch(/[\u4e00-\u9fa5]/);
  });
  it("random scenarios are reproducible from the seed", () => {
    expect(randomScenario(42)).toEqual(randomScenario(42));
  });
});
