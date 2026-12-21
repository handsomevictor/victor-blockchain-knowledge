import { describe, it, expect } from "vitest";
import {
  STEPS, SCENARIOS, PRESET_INPUTS, quote, journey, parseNum, type ScenarioId, type Status,
} from "../src/widgets/swapjourney/swapjourney";

const statuses = (sc: ScenarioId, inp = PRESET_INPUTS[sc]) => journey(sc, inp).steps.map((s) => s.status);
const ids = STEPS.map((s) => s.id);

describe("static data", () => {
  it("has the nine links of the chain in order", () => {
    expect(ids).toEqual(["frontend", "wallet", "rpc", "mempool", "builder", "contracts", "events", "indexer", "display"]);
  });
  it("every step says who runs it, whether it can censor and how it fails", () => {
    for (const s of STEPS) {
      expect(s.who.length).toBeGreaterThan(0);
      expect(s.censor.length).toBeGreaterThan(0);
      expect(s.fails.length).toBeGreaterThan(0);
    }
  });
  it("every scenario has preset inputs and a label", () => {
    for (const sc of SCENARIOS) {
      expect(PRESET_INPUTS[sc.id]).toBeDefined();
      expect(sc.label.length).toBeGreaterThan(0);
    }
  });
});

describe("quote and slippage check", () => {
  it("100 USDC at a fictional 2,000 USDC/ETH with a 0.3% fee quotes 0.04985 ETH", () => {
    const q = quote({ amount: 100, slippage: 0.5, move: 0 });
    expect(q.quoteOut).toBeCloseTo(0.04985, 12);
    expect(q.minOut).toBeCloseTo(0.04985 * 0.995, 12);
    expect(q.actualOut).toBeCloseTo(0.04985, 12);
    expect(q.reverts).toBe(false);
  });
  it("reverts exactly when the adverse move is larger than the tolerance", () => {
    expect(quote({ amount: 100, slippage: 0.5, move: 1 }).reverts).toBe(true);
    expect(quote({ amount: 100, slippage: 0.5, move: 0.5 }).reverts).toBe(false); // equal: just enough
    expect(quote({ amount: 100, slippage: 0.5, move: 0.49 }).reverts).toBe(false);
    expect(quote({ amount: 100, slippage: 3, move: 2.9 }).reverts).toBe(false);
  });
  it("a favourable move (negative) never reverts and pays more than the quote", () => {
    const q = quote({ amount: 100, slippage: 0, move: -1 });
    expect(q.reverts).toBe(false);
    expect(q.actualOut).toBeGreaterThan(q.quoteOut);
  });
});

describe("scenario step sequences", () => {
  it("normal: every link ok, the swap lands", () => {
    const j = journey("normal", PRESET_INPUTS.normal);
    expect(j.steps.map((s) => s.id)).toEqual(ids);
    expect(statuses("normal")).toEqual(Array<Status>(9).fill("ok"));
    expect(j.outcome).toMatchObject({ onchain: true, swapped: true, gasPaid: true });
    expect(j.calls.map((c) => c.status)).toEqual(["ok", "ok", "ok", "ok", "ok"]);
  });
  it("frontend blocked: breaks at the first link, nothing is sent, no gas", () => {
    expect(statuses("frontend")).toEqual(["fail", "skip", "skip", "skip", "skip", "skip", "skip", "skip", "skip"]);
    const j = journey("frontend", PRESET_INPUTS.frontend);
    expect(j.outcome).toMatchObject({ onchain: false, swapped: false, gasPaid: false });
    expect(j.outcome.bypass.length).toBeGreaterThanOrEqual(2);
    expect(j.calls).toEqual([]);
  });
  it("RPC refuses: frontend and wallet fine, broken at the RPC", () => {
    expect(statuses("rpc")).toEqual(["ok", "ok", "fail", "skip", "skip", "skip", "skip", "skip", "skip"]);
    expect(journey("rpc", PRESET_INPUTS.rpc).outcome).toMatchObject({ onchain: false, swapped: false, gasPaid: false });
  });
  it("censoring builder: only a delay, the swap still lands", () => {
    expect(statuses("censor")).toEqual(["ok", "ok", "ok", "ok", "delay", "ok", "ok", "ok", "ok"]);
    expect(journey("censor", PRESET_INPUTS.censor).outcome).toMatchObject({ onchain: true, swapped: true, gasPaid: true });
  });
  it("slippage exceeded: lands on chain, router reverts, gas is still paid", () => {
    expect(statuses("slippage")).toEqual(["ok", "ok", "ok", "ok", "ok", "fail", "warn", "ok", "warn"]);
    const j = journey("slippage", PRESET_INPUTS.slippage);
    expect(j.outcome).toMatchObject({ onchain: true, swapped: false, gasPaid: true });
    // 路由算完报价、检查最少可得时失败，后面的调用都没发生（或已撤销）
    expect(j.calls.map((c) => c.status)).toEqual(["ok", "fail", "skip", "skip", "skip"]);
  });
  it("indexer down: the chain is fine, only the display is stale", () => {
    expect(statuses("indexer")).toEqual(["ok", "ok", "ok", "ok", "ok", "ok", "ok", "fail", "warn"]);
    expect(journey("indexer", PRESET_INPUTS.indexer).outcome).toMatchObject({ onchain: true, swapped: true, gasPaid: true });
  });
  it("revert is decided by the inputs, not by the scenario label", () => {
    // 正常场景里把价格变动调到超过容忍度，同样会回滚
    expect(statuses("normal", { amount: 100, slippage: 0.5, move: 2 })[5]).toBe("fail");
    // 滑点场景里把容忍度调高，就成功了
    expect(statuses("slippage", { amount: 100, slippage: 2, move: 1 })[5]).toBe("ok");
    // 被审查又滑点超限：延迟之后仍然回滚
    expect(statuses("censor", { amount: 100, slippage: 0.5, move: 1 })).toEqual(["ok", "ok", "ok", "ok", "delay", "fail", "warn", "ok", "warn"]);
  });
  it("after a hard failure before the chain, every later link is skipped", () => {
    for (const sc of SCENARIOS) {
      const st = statuses(sc.id);
      const k = st.indexOf("fail");
      if (k >= 0 && k < 5) expect(st.slice(k + 1).every((s) => s === "skip")).toBe(true);
    }
  });
});

describe("parseNum", () => {
  it("accepts plain and negative numbers inside the range", () => {
    expect(parseNum("100", 0.01, 1e9, "金额")).toEqual({ ok: true, value: 100 });
    expect(parseNum(" 1,000 ", 0.01, 1e9, "金额")).toEqual({ ok: true, value: 1000 });
    expect(parseNum("-1.5", -50, 50, "价格变动")).toEqual({ ok: true, value: -1.5 });
  });
  it("rejects empty, non-numbers and out-of-range values with Chinese messages", () => {
    for (const t of ["", "abc", "1e3", "--1", "1..2"]) {
      const r = parseNum(t, 0, 100, "滑点容忍度");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/滑点容忍度/);
    }
    const r = parseNum("200", 0, 50, "滑点容忍度");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/0 到 50/);
  });
});
