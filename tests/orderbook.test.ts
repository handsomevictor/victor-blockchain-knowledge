import { describe, it, expect } from "vitest";
import {
  emptyBook,
  addResting,
  submit,
  orderBlock,
  runBlock,
  bookDepth,
  feeFor,
  parsePrice,
  parseSize,
  presetBook,
  type Book,
  type Action,
} from "../src/widgets/orderbook/orderbook";

// 价格一律用整数“跳”（tick）表示，1 跳 = 0.1 美元；数量是整数个币。
function sampleBook(): Book {
  let b = emptyBook();
  b = addResting(b, { id: "A1", owner: "做市商甲", side: "sell", price: 1001, size: 3 });
  b = addResting(b, { id: "A2", owner: "做市商乙", side: "sell", price: 1001, size: 2 });
  b = addResting(b, { id: "A3", owner: "做市商甲", side: "sell", price: 1003, size: 5 });
  b = addResting(b, { id: "B1", owner: "做市商甲", side: "buy", price: 999, size: 4 });
  b = addResting(b, { id: "B2", owner: "做市商乙", side: "buy", price: 998, size: 6 });
  return b;
}
const total = (b: Book, side: "buy" | "sell") => (side === "buy" ? b.bids : b.asks).reduce((s, o) => s + o.size, 0);

describe("book ordering", () => {
  it("asks ascending by price, bids descending, ties by arrival", () => {
    const b = sampleBook();
    expect(b.asks.map((o) => o.id)).toEqual(["A1", "A2", "A3"]);
    expect(b.bids.map((o) => o.id)).toEqual(["B1", "B2"]);
  });
  it("aggregates depth by price level", () => {
    expect(bookDepth(sampleBook()).asks).toEqual([
      { price: 1001, size: 5, count: 2 },
      { price: 1003, size: 5, count: 1 },
    ]);
  });
});

describe("submit: matching", () => {
  it("price priority: a buy fills the cheapest asks first", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "limit", tif: "GTC", price: 1003, size: 7 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fills.map((f) => [f.makerId, f.price, f.size])).toEqual([
      ["A1", 1001, 3],
      ["A2", 1001, 2],
      ["A3", 1003, 2],
    ]);
    // 均价 = (1001×5 + 1003×2) / 7
    expect(r.avgPrice).toBeCloseTo((1001 * 5 + 1003 * 2) / 7, 10);
    expect(r.book.asks.map((o) => [o.id, o.size])).toEqual([["A3", 3]]);
  });
  it("time priority: at the same price the earlier order fills first", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "limit", tif: "GTC", price: 1001, size: 4 });
    if (!r.ok) throw new Error();
    expect(r.fills.map((f) => [f.makerId, f.size])).toEqual([["A1", 3], ["A2", 1]]);
    expect(r.book.asks[0]).toMatchObject({ id: "A2", size: 1 });
  });
  it("conserves size: filled + rested + cancelled = order size; book loses exactly the filled amount", () => {
    const before = sampleBook();
    for (const size of [1, 5, 9, 10, 11, 30]) {
      for (const tif of ["GTC", "IOC"] as const) {
        const r = submit(before, { id: "T", owner: "你", side: "buy", type: "limit", tif, price: 1002, size });
        if (!r.ok) throw new Error(r.error);
        expect(r.filled + r.rested + r.cancelled).toBe(size);
        expect(r.fills.reduce((s, f) => s + f.size, 0)).toBe(r.filled);
        expect(total(before, "sell") - total(r.book, "sell")).toBe(r.filled);
        expect(total(r.book, "buy") - total(before, "buy")).toBe(r.rested);
      }
    }
  });
  it("GTC partial fill rests the remainder at its limit price (becomes a maker)", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "limit", tif: "GTC", price: 1002, size: 8 });
    if (!r.ok) throw new Error();
    expect(r.filled).toBe(5);
    expect(r.rested).toBe(3);
    expect(r.book.bids[0]).toMatchObject({ id: "T", price: 1002, size: 3 });
  });
  it("IOC partial fill cancels the remainder", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "limit", tif: "IOC", price: 1002, size: 8 });
    if (!r.ok) throw new Error();
    expect([r.filled, r.rested, r.cancelled]).toEqual([5, 0, 3]);
    expect(r.book.bids.find((o) => o.id === "T")).toBeUndefined();
  });
  it("a non-crossing GTC just rests; a non-crossing IOC is fully cancelled", () => {
    const g = submit(sampleBook(), { id: "T", owner: "你", side: "sell", type: "limit", tif: "GTC", price: 1002, size: 2 });
    if (!g.ok) throw new Error();
    expect(g.fills).toEqual([]);
    expect(g.book.asks.map((o) => o.id)).toEqual(["A1", "A2", "T", "A3"]);
    const i = submit(sampleBook(), { id: "T", owner: "你", side: "sell", type: "limit", tif: "IOC", price: 1002, size: 2 });
    if (!i.ok) throw new Error();
    expect([i.filled, i.cancelled]).toEqual([0, 2]);
  });
  it("ALO (post-only) is rejected if it would cross, otherwise rests", () => {
    const bad = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "limit", tif: "ALO", price: 1001, size: 1 });
    expect(bad.ok).toBe(true);
    if (!bad.ok) return;
    expect(bad.fills).toEqual([]);
    expect(bad.cancelled).toBe(1);
    expect(bad.note).toMatch(/只挂单/);
    const good = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "limit", tif: "ALO", price: 1000, size: 1 });
    if (!good.ok) throw new Error();
    expect(good.rested).toBe(1);
  });
  it("market sell walks down the bids; unfilled part is cancelled when the book runs out", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "sell", type: "market", size: 12 });
    if (!r.ok) throw new Error();
    expect(r.fills.map((f) => [f.makerId, f.price, f.size])).toEqual([["B1", 999, 4], ["B2", 998, 6]]);
    expect([r.filled, r.cancelled]).toEqual([10, 2]);
    expect(r.book.bids).toEqual([]);
  });
  it("slippage is measured against the best opposite price before the order", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "market", size: 10 });
    if (!r.ok) throw new Error();
    // 均价 (1001×5 + 1003×5)/10 = 1002；最优卖价 1001；滑点 = 1/1001
    expect(r.avgPrice).toBe(1002);
    expect(r.slippage).toBeCloseTo(1 / 1001, 12);
  });
  it("market order into an empty side fills nothing and says so", () => {
    const r = submit(emptyBook(), { id: "T", owner: "你", side: "buy", type: "market", size: 1 });
    if (!r.ok) throw new Error();
    expect(r.filled).toBe(0);
    expect(r.avgPrice).toBeNull();
    expect(r.note).toMatch(/没有/);
  });
  it("rejects invalid orders with Chinese messages", () => {
    for (const o of [
      { id: "T", owner: "你", side: "buy" as const, type: "limit" as const, tif: "GTC" as const, price: 0, size: 1 },
      { id: "T", owner: "你", side: "buy" as const, type: "limit" as const, tif: "GTC" as const, price: 1000, size: 0 },
      { id: "T", owner: "你", side: "buy" as const, type: "limit" as const, tif: "GTC" as const, price: 1000.5, size: 1 },
    ]) {
      const r = submit(sampleBook(), o);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe("fees", () => {
  it("taker pays taker rate on its notional; makers pay (or receive) the maker rate", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "market", size: 10 });
    if (!r.ok) throw new Error();
    // 名义价值 = 10 个币 × 100.2 美元 = 1002 美元；吃单 0.045% → 0.4509 美元
    const f = feeFor(r.fills, { takerBps: 4.5, makerBps: 1.5 });
    expect(f.notionalUsd).toBeCloseTo(1002, 9);
    expect(f.takerUsd).toBeCloseTo(0.4509, 9);
    expect(f.makerUsd).toBeCloseTo(0.1503, 9);
  });
  it("a negative maker rate is a rebate", () => {
    const r = submit(sampleBook(), { id: "T", owner: "你", side: "buy", type: "market", size: 3 });
    if (!r.ok) throw new Error();
    const f = feeFor(r.fills, { takerBps: 4.5, makerBps: -0.2 });
    expect(f.makerUsd).toBeCloseTo(-0.2 * 1e-4 * 300.3, 12);
  });
});

describe("in-block ordering (Hyperliquid rule)", () => {
  const actions: Action[] = [
    { kind: "order", order: { id: "S", owner: "抢单者", side: "buy", type: "limit", tif: "IOC", price: 1001, size: 3 } },
    { kind: "cancel", owner: "做市商甲", targetId: "A1" },
    { kind: "order", order: { id: "M", owner: "做市商甲", side: "sell", type: "limit", tif: "ALO", price: 1004, size: 3 } },
  ];
  it("puts non-GTC/IOC actions first, then cancels, then GTC/IOC; stable within a class", () => {
    expect(orderBlock(actions, "rule").map((a) => (a.kind === "cancel" ? "cancel" : a.order.id))).toEqual(["M", "cancel", "S"]);
    expect(orderBlock(actions, "proposer").map((a) => (a.kind === "cancel" ? "cancel" : a.order.id))).toEqual(["S", "cancel", "M"]);
    const two: Action[] = [
      { kind: "order", order: { id: "X", owner: "x", side: "buy", type: "market", size: 1 } },
      { kind: "order", order: { id: "Y", owner: "y", side: "buy", type: "limit", tif: "GTC", price: 999, size: 1 } },
    ];
    expect(orderBlock(two, "rule").map((a) => (a.kind === "order" ? a.order.id : ""))).toEqual(["X", "Y"]);
  });
  it("in proposer order the sniper hits the stale ask; under the rule the cancel lands first", () => {
    const byProposer = runBlock(sampleBook(), actions, "proposer");
    const sniperP = byProposer.steps.find((s) => s.action.kind === "order" && s.action.order.id === "S")!;
    expect(sniperP.fills?.map((f) => f.makerId)).toEqual(["A1"]);
    const byRule = runBlock(sampleBook(), actions, "rule");
    const sniperR = byRule.steps.find((s) => s.action.kind === "order" && s.action.order.id === "S")!;
    expect(sniperR.fills?.map((f) => [f.makerId, f.size])).toEqual([["A2", 2]]);
    expect(byRule.book.asks.find((o) => o.id === "A1")).toBeUndefined();
  });
  it("cancelling an order that is already gone is reported, not a crash", () => {
    const r = runBlock(sampleBook(), [{ kind: "cancel", owner: "x", targetId: "ZZ" }], "rule");
    expect(r.steps[0].note).toMatch(/找不到|已/);
  });
});

describe("parsers and preset", () => {
  it("parsePrice converts dollars to 0.1 ticks and validates", () => {
    expect(parsePrice("100.1")).toEqual({ ok: true, value: 1001 });
    expect(parsePrice(" 99 ")).toEqual({ ok: true, value: 990 });
    for (const bad of ["", "abc", "-1", "0", "100.15", "1e3", "100000"]) {
      const r = parsePrice(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
  it("parseSize accepts positive integers up to 1000", () => {
    expect(parseSize("12")).toEqual({ ok: true, value: 12 });
    for (const bad of ["", "0", "1.5", "-2", "x", "1001"]) expect(parseSize(bad).ok, bad).toBe(false);
  });
  it("preset book is not crossed", () => {
    const b = presetBook();
    expect(b.bids[0].price).toBeLessThan(b.asks[0].price);
  });
});
