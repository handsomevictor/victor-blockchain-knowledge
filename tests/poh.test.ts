import { describe, it, expect } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import {
  newChain,
  advance,
  record,
  verify,
  tamper,
  rewriteFrom,
  splitWork,
  TICK_HASHES,
  MAX_HASHES,
  START_TEXT,
} from "../src/widgets/poh/poh";

const hashN = (h: Uint8Array, n: number) => {
  let x = h;
  for (let i = 0; i < n; i++) x = sha256(x);
  return x;
};

describe("PoH chain", () => {
  it("starts from sha256 of a public demo text", () => {
    const c = newChain();
    expect(bytesToHex(c.start)).toBe(bytesToHex(sha256(utf8ToBytes(START_TEXT))));
    expect(c.count).toBe(0);
    expect(c.entries).toHaveLength(0);
  });
  it("advance(n) is n sequential SHA-256 calls and emits a tick every TICK_HASHES", () => {
    const r = advance(newChain(), TICK_HASHES * 2 + 7);
    if (!r.ok) throw new Error(r.error);
    const c = r.chain;
    expect(c.count).toBe(TICK_HASHES * 2 + 7);
    expect(bytesToHex(c.last)).toBe(bytesToHex(hashN(c.start, TICK_HASHES * 2 + 7)));
    expect(c.entries.map((e) => e.kind)).toEqual(["tick", "tick"]);
    expect(c.entries[0].numHashes).toBe(TICK_HASHES);
    expect(bytesToHex(c.entries[1].hash)).toBe(bytesToHex(hashN(c.start, TICK_HASHES * 2)));
    expect(c.pending).toBe(7);
  });
  it("record mixes the event hash into the next step: h' = sha256(h ‖ sha256(event))", () => {
    const a = advance(newChain(), 5);
    if (!a.ok) throw new Error(a.error);
    const r = record(a.chain, "Alice 转给 Bob 1 SOL");
    if (!r.ok) throw new Error(r.error);
    const e = r.chain.entries[r.chain.entries.length - 1];
    const expected = sha256(concatBytes(hashN(a.chain.start, 5), sha256(utf8ToBytes("Alice 转给 Bob 1 SOL"))));
    expect(e.kind).toBe("event");
    expect(e.numHashes).toBe(6);
    expect(e.endCount).toBe(6);
    expect(bytesToHex(e.hash)).toBe(bytesToHex(expected));
    expect(r.chain.count).toBe(6);
    expect(r.chain.pending).toBe(0);
  });
  it("rejects empty or overlong events and runs past the cap", () => {
    expect(record(newChain(), "  ").ok).toBe(false);
    expect(record(newChain(), "x".repeat(201)).ok).toBe(false);
    const big = advance(newChain(), MAX_HASHES + 1);
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.error).toMatch(/[\u4e00-\u9fff]/);
    expect(advance(newChain(), -3).ok).toBe(false);
  });
});

function demoChain() {
  let c = newChain();
  const step = (r: ReturnType<typeof advance>) => {
    if (!r.ok) throw new Error(r.error);
    c = r.chain;
  };
  step(advance(c, 130));
  step(record(c, "交易 A"));
  step(advance(c, 75));
  step(record(c, "交易 B"));
  step(record(c, "交易 C"));
  step(advance(c, 260));
  return c;
}

describe("verification", () => {
  it("entry counts add up to the total", () => {
    const c = demoChain();
    expect(c.entries.reduce((s, e) => s + e.numHashes, 0) + c.pending).toBe(c.count);
  });
  it("any number of cores gives the same verdict and splits all the work", () => {
    const c = demoChain();
    for (const cores of [1, 2, 3, 4, 8]) {
      const v = verify(c.start, c.entries, cores);
      expect(v.ok, String(cores)).toBe(true);
      expect(v.bad).toEqual([]);
      expect(v.work.reduce((s, w) => s + w, 0)).toBe(c.count - c.pending);
      expect(v.work).toHaveLength(Math.min(cores, c.entries.length));
    }
  });
  it("more cores → less work for the busiest core", () => {
    const c = demoChain();
    const w1 = Math.max(...verify(c.start, c.entries, 1).work);
    const w4 = Math.max(...verify(c.start, c.entries, 4).work);
    expect(w4).toBeLessThan(w1);
  });
  it("changing an event's content is caught at exactly that entry", () => {
    const c = demoChain();
    const idx = c.entries.findIndex((e) => e.event === "交易 B");
    const t = tamper(c.entries, idx, "交易 B（改过）");
    const v = verify(c.start, t, 4);
    expect(v.ok).toBe(false);
    expect(v.bad).toEqual([idx]);
  });
  it("re-hashing the tampered entry just moves the failure to the next one; fixing all costs a full sequential redo", () => {
    const c = demoChain();
    const idx = c.entries.findIndex((e) => e.event === "交易 A");
    const t = tamper(c.entries, idx, "交易 A（改过）");
    const fixedOne = t.map((e, i) => (i === idx ? { ...e, hash: rewriteFrom(c.start, t, idx).entries[idx].hash } : e));
    expect(verify(c.start, fixedOne, 4).bad).toEqual([idx + 1]);
    const all = rewriteFrom(c.start, t, idx);
    expect(verify(c.start, all.entries, 4).ok).toBe(true);
    const tail = c.entries.slice(idx).reduce((s, e) => s + e.numHashes, 0);
    expect(all.hashes).toBe(tail);
  });
});

describe("splitWork", () => {
  it("splits contiguous entries so that each core gets a nearly equal share", () => {
    const sizes = [10, 10, 10, 10, 10, 10, 10, 10];
    const parts = splitWork(sizes, 4);
    expect(parts.map((p) => p.hashes)).toEqual([20, 20, 20, 20]);
    expect(parts[0].from).toBe(0);
    expect(parts[3].to).toBe(7);
  });
  it("never creates more parts than entries", () => {
    expect(splitWork([5, 5], 8)).toHaveLength(2);
    expect(splitWork([], 4)).toHaveLength(0);
  });
});
