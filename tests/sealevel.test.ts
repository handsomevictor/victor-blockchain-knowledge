import { describe, it, expect } from "vitest";
import {
  conflictAccounts,
  schedule,
  presetTxs,
  withHotspot,
  toggleMode,
  addMemeSwap,
  HOT_POOL,
  MAX_TXS,
  type Tx,
} from "../src/widgets/sealevel/sealevel";

const tx = (id: string, w: string[], r: string[] = []): Tx => ({
  id,
  label: id,
  payer: w[0],
  accounts: [...w.map((name) => ({ name, mode: "w" as const })), ...r.map((name) => ({ name, mode: "r" as const }))],
});

/** 独立检查：同一批里任意两笔交易都不冲突；有冲突的两笔，先来的排在更早的批次。 */
function assertValid(txs: Tx[], batches: Tx[][], cores: number) {
  const batchOf = new Map<string, number>();
  batches.forEach((b, i) => b.forEach((t) => batchOf.set(t.id, i)));
  expect(batchOf.size).toBe(txs.length);
  for (const b of batches) {
    expect(b.length).toBeGreaterThan(0);
    expect(b.length).toBeLessThanOrEqual(cores);
    for (let i = 0; i < b.length; i++)
      for (let j = i + 1; j < b.length; j++) expect(conflictAccounts(b[i], b[j]), `${b[i].id} vs ${b[j].id}`).toEqual([]);
  }
  for (let i = 0; i < txs.length; i++)
    for (let j = i + 1; j < txs.length; j++)
      if (conflictAccounts(txs[i], txs[j]).length) expect(batchOf.get(txs[i].id)!).toBeLessThan(batchOf.get(txs[j].id)!);
}

describe("conflict rule", () => {
  it("two writes to the same account conflict", () => {
    expect(conflictAccounts(tx("a", ["X"]), tx("b", ["X"]))).toEqual(["X"]);
  });
  it("write vs read of the same account conflicts (either direction)", () => {
    expect(conflictAccounts(tx("a", ["X"]), tx("b", ["Y"], ["X"]))).toEqual(["X"]);
    expect(conflictAccounts(tx("a", ["Y"], ["X"]), tx("b", ["X"]))).toEqual(["X"]);
  });
  it("two reads of the same account do not conflict", () => {
    expect(conflictAccounts(tx("a", ["A"], ["P"]), tx("b", ["B"], ["P"]))).toEqual([]);
  });
  it("lists every shared account that causes a conflict", () => {
    expect(conflictAccounts(tx("a", ["X", "Y"]), tx("b", ["Y", "X"])).sort()).toEqual(["X", "Y"]);
  });
});

describe("schedule", () => {
  it("puts non-conflicting transactions into one batch", () => {
    const txs = [tx("1", ["A"]), tx("2", ["B"]), tx("3", ["C"], ["P"]), tx("4", ["D"], ["P"])];
    const r = schedule(txs, 8);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.batches).toHaveLength(1);
    assertValid(txs, r.batches, 8);
  });
  it("a chain of writes to one account forces one batch per transaction", () => {
    const txs = [tx("1", ["A", "H"]), tx("2", ["B", "H"]), tx("3", ["C", "H"]), tx("4", ["D", "H"])];
    const r = schedule(txs, 8);
    if (!r.ok) throw new Error(r.error);
    expect(r.batches.map((b) => b.map((t) => t.id))).toEqual([["1"], ["2"], ["3"], ["4"]]);
    expect(r.reasons["2"]).toEqual({ after: "1", accounts: ["H"] });
    expect(r.reasons["1"]).toBeNull();
  });
  it("respects the number of cores", () => {
    const txs = Array.from({ length: 7 }, (_, i) => tx(String(i), [`A${i}`]));
    const r = schedule(txs, 3);
    if (!r.ok) throw new Error(r.error);
    expect(r.batches.map((b) => b.length)).toEqual([3, 3, 1]);
    assertValid(txs, r.batches, 3);
  });
  it("one core means fully serial", () => {
    const txs = presetTxs();
    const r = schedule(txs, 1);
    if (!r.ok) throw new Error(r.error);
    expect(r.batches).toHaveLength(txs.length);
  });
  it("empty list gives zero batches", () => {
    const r = schedule([], 4);
    expect(r.ok && r.batches.length).toBe(0);
  });
  it("rejects a bad core count with a Chinese message", () => {
    for (const c of [0, -1, 1.5, 65, Number.NaN]) {
      const r = schedule(presetTxs(), c);
      expect(r.ok, String(c)).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe("preset scenario", () => {
  it("preset: valid schedule, 2 batches with plenty of cores", () => {
    const txs = presetTxs();
    const r = schedule(txs, 8);
    if (!r.ok) throw new Error(r.error);
    assertValid(txs, r.batches, 8);
    expect(r.batches).toHaveLength(2);
  });
  it("every fee payer is writable", () => {
    for (const t of presetTxs()) expect(t.accounts.find((a) => a.name === t.payer)?.mode).toBe("w");
  });
  it("hot spot: every swap now writes the same pool, so swaps go one per batch", () => {
    const txs = withHotspot(presetTxs());
    const swaps = txs.filter((t) => t.accounts.some((a) => a.name === HOT_POOL && a.mode === "w"));
    expect(swaps.length).toBeGreaterThanOrEqual(3);
    const r = schedule(txs, 8);
    if (!r.ok) throw new Error(r.error);
    assertValid(txs, r.batches, 8);
    expect(r.batches.length).toBe(swaps.length);
    const before = schedule(presetTxs(), 8);
    expect(before.ok && r.batches.length > before.batches.length).toBe(true);
  });
  it("adding meme swaps adds batches one by one, up to MAX_TXS", () => {
    let txs = withHotspot(presetTxs());
    const r0 = schedule(txs, 8);
    txs = addMemeSwap(txs);
    const r1 = schedule(txs, 8);
    if (!r0.ok || !r1.ok) throw new Error("bad");
    expect(r1.batches.length).toBe(r0.batches.length + 1);
    while (txs.length < MAX_TXS) txs = addMemeSwap(txs);
    expect(addMemeSwap(txs)).toBe(txs);
    const ids = new Set(txs.map((t) => t.id));
    expect(ids.size).toBe(txs.length);
    const r = schedule(txs, 8);
    if (!r.ok) throw new Error(r.error);
    assertValid(txs, r.batches, 8);
  });
  it("toggling the oracle write to read removes that conflict", () => {
    const txs = presetTxs();
    const writer = txs.find((t) => t.accounts.some((a) => a.name === "预言机" && a.mode === "w"))!;
    const t2 = toggleMode(txs, writer.id, "预言机");
    expect(t2.find((t) => t.id === writer.id)!.accounts.find((a) => a.name === "预言机")!.mode).toBe("r");
    const r = schedule(t2, 8);
    if (!r.ok) throw new Error(r.error);
    assertValid(t2, r.batches, 8);
  });
  it("the fee payer cannot be toggled to read-only", () => {
    const txs = presetTxs();
    const t = txs[0];
    expect(toggleMode(txs, t.id, t.payer)).toBe(txs);
  });
});
