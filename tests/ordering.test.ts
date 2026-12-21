import { describe, it, expect } from "vitest";
import { run, bestOrder, TXS, USER_TXS, OWN_TXS, ARRIVAL, FRONT_USDC, LIQ_BONUS, OWN_GAS, type TxId } from "../src/widgets/ordering/ordering";
import { sandwich, DEFAULT_POOL } from "../src/widgets/sandwich/sandwich";

const tipsTotal = USER_TXS.reduce((s, id) => s + TXS[id].tip, 0);

describe("run", () => {
  it("arrival order with no builder transactions earns only the tips", () => {
    const r = run(ARRIVAL);
    expect(r.rows.every((x) => x.ok)).toBe(true);
    expect(r.tips).toBe(tipsTotal);
    expect(r.total).toBeCloseTo(tipsTotal, 9);
  });
  it("tips do not depend on the order", () => {
    expect(run(["bob", "oracle", "alice"]).tips).toBe(run(["alice", "bob", "oracle"]).tips);
  });
  it("front-run → Alice → back-run is a sandwich whose profit matches the sandwich module", () => {
    const r = run(["front", "alice", "back", "oracle", "bob"]);
    const s = sandwich(DEFAULT_POOL, 30_000, 0.01, FRONT_USDC);
    expect(r.rows.find((x) => x.id === "alice")!.ok).toBe(true);
    expect(r.ownPnl).toBeCloseTo(s.grossProfit, 6);
    expect(r.total).toBeCloseTo(tipsTotal + s.grossProfit - 2 * OWN_GAS, 6);
    expect(r.aliceOut).toBeCloseTo(s.victimOut, 9);
  });
  it("buying after Alice and selling right away only loses pool fees", () => {
    const r = run(["alice", "front", "back", "oracle", "bob"]);
    expect(r.ownPnl).toBeLessThan(0);
    expect(r.ownPnl).toBeGreaterThan(-0.007 * FRONT_USDC);
  });
  it("liquidation before the oracle update fails; after it succeeds", () => {
    const bad = run(["liq", "oracle", "alice", "bob"]);
    expect(bad.rows.find((x) => x.id === "liq")!.ok).toBe(false);
    expect(bad.total).toBeCloseTo(tipsTotal - OWN_GAS, 9);
    const good = run(["oracle", "liq", "alice", "bob"]);
    expect(good.rows.find((x) => x.id === "liq")!.ok).toBe(true);
    expect(good.total).toBeCloseTo(tipsTotal + LIQ_BONUS - OWN_GAS, 9);
  });
  it("back-run without a prior front-run fails (nothing to sell)", () => {
    const r = run(["back", "front", "alice", "oracle", "bob"]);
    expect(r.rows.find((x) => x.id === "back")!.ok).toBe(false);
    // 前置买到的 ETH 没卖掉，按 3000 USDC/ETH 折算计入
    expect(Number.isFinite(r.total)).toBe(true);
  });
  it("rejects orders that drop a user transaction or repeat one", () => {
    expect(() => run(["alice", "oracle"] as TxId[])).toThrow();
    expect(() => run(["alice", "alice", "oracle", "bob"] as TxId[])).toThrow();
  });
});

describe("bestOrder (brute force over all subsets and orders)", () => {
  it("sandwiches Alice and liquidates right after the oracle update", () => {
    const b = bestOrder();
    const pos = (id: TxId) => b.order.indexOf(id);
    for (const id of OWN_TXS) expect(pos(id)).toBeGreaterThanOrEqual(0);
    expect(pos("front")).toBeLessThan(pos("alice"));
    expect(pos("alice")).toBeLessThan(pos("back"));
    expect(pos("oracle")).toBeLessThan(pos("liq"));
  });
  it("beats every order a reader could try", () => {
    const b = bestOrder();
    const tries: TxId[][] = [ARRIVAL, ["alice", "oracle", "bob"], ["oracle", "liq", "alice", "bob"], ["front", "alice", "back", "oracle", "bob"]];
    for (const t of tries) expect(b.total).toBeGreaterThanOrEqual(run(t).total - 1e-9);
    expect(b.total).toBeGreaterThan(LIQ_BONUS + 150);
  });
});
