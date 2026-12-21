import { describe, it, expect } from "vitest";
import {
  DEFAULTS, PRESETS, initialState, runTx, totals, swapOut, parseAmount, parseParam, type Step, type State,
} from "../src/widgets/composer/composer";

const LOOP: Step[] = PRESETS.find((p) => p.id === "loop")!.steps;
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

function expectSameState(a: State, b: State) {
  for (const h of Object.keys(a.bal) as (keyof State["bal"])[]) {
    close(a.bal[h].USDC, b.bal[h].USDC);
    close(a.bal[h].ETH, b.bal[h].ETH);
  }
  close(a.collateral, b.collateral);
  close(a.debt, b.debt);
  close(a.flashDebt, b.flashDebt);
}

describe("constant-product swap", () => {
  it("2,000 USDC into a 2,000,000 USDC / 1,000 ETH pool with a 0.3% fee", () => {
    // 1000 × 1994 / (2,000,000 + 1994)
    close(swapOut(2000, 2_000_000, 1000, 0.003), (1000 * 1994) / 2_001_994);
    close(swapOut(2000, 2_000_000, 1000, 0.003), 0.9960070);
  });
  it("never pays out the whole reserve", () => {
    expect(swapOut(1e15, 2_000_000, 1000, 0.003)).toBeLessThan(1000);
  });
});

describe("the leverage loop succeeds", () => {
  const r = runTx(LOOP, DEFAULTS);
  it("executes all five steps and commits", () => {
    expect(r.ok).toBe(true);
    expect(r.failedAt).toBe(-1);
    expect(r.frames.at(-1)!.status).toBe("commit");
  });
  it("ends with ~1.996 ETH collateral, 2,001 USDC debt and nothing owed to the flash lender", () => {
    const out = swapOut(2000, 2_000_000, 1000, 0.003);
    close(r.final.collateral, 1 + out);
    close(r.final.debt, 2001);
    close(r.final.flashDebt, 0);
    close(r.final.bal.you.USDC, 0);
    close(r.final.bal.you.ETH, 0);
    // 闪电贷池多收了 1 USDC 手续费
    close(r.final.bal.flash.USDC, DEFAULTS.flashLiquidity + 1);
  });
  it("conserves every token at every frame", () => {
    const t0 = totals(r.initial);
    for (const f of r.frames) {
      const t = totals(f.state);
      close(t.USDC, t0.USDC);
      close(t.ETH, t0.ETH);
    }
  });
});

describe("atomicity: any failure restores every balance", () => {
  const cases: { id: string; failedAt: number; reason: RegExp }[] = [
    { id: "slippage", failedAt: 1, reason: /滑点/ },
    { id: "overborrow", failedAt: 3, reason: /抵押不足/ },
    { id: "short", failedAt: 4, reason: /不够还/ },
    { id: "noRepay", failedAt: 4, reason: /闪电贷/ }, // 只有 4 步，结束检查算作第 5 步（下标 4）
  ];
  for (const c of cases) {
    it(`${c.id}: fails at step index ${c.failedAt} and rolls back`, () => {
      const p = PRESETS.find((x) => x.id === c.id)!;
      const r = runTx(p.steps, { ...DEFAULTS, ...p.params });
      expect(r.ok).toBe(false);
      expect(r.failedAt).toBe(c.failedAt);
      expect(r.reason).toMatch(c.reason);
      expectSameState(r.final, r.initial);
      expect(r.frames.at(-1)!.status).toBe("rollback");
      // 回滚前的中间状态确实变过（不是一开始就没动）
      if (c.failedAt > 0) expect(r.frames[1].state.bal.you.USDC).not.toBeCloseTo(r.initial.bal.you.USDC, 6);
      // 中间每一帧也守恒
      const t0 = totals(r.initial);
      for (const f of r.frames) {
        close(totals(f.state).USDC, t0.USDC);
        close(totals(f.state).ETH, t0.ETH);
      }
    });
  }
  it("the slippage preset is caused by a trade that landed just before yours", () => {
    const p = PRESETS.find((x) => x.id === "slippage")!;
    expect(p.params?.front).toBeGreaterThan(0);
    // 同样的步骤、没人抢在前面，就成功
    expect(runTx(p.steps, { ...DEFAULTS, ...p.params, front: 0 }).ok).toBe(true);
  });
  it("borrowing exactly the LTV limit is allowed, a hair more is not", () => {
    const out = swapOut(2000, 2_000_000, 1000, 0.003);
    const limit = (1 + out) * DEFAULTS.price * DEFAULTS.ltv;
    const steps = (b: number): Step[] => [LOOP[0], LOOP[1], LOOP[2], { kind: "borrow", amount: b }, LOOP[4]];
    expect(runTx(steps(limit), DEFAULTS).ok).toBe(true);
    expect(runTx(steps(limit + 0.01), DEFAULTS).ok).toBe(false);
  });
  it("spending more than you hold fails", () => {
    const r = runTx([{ kind: "swapEU", amount: 5 }], DEFAULTS);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/余额不足/);
    expectSameState(r.final, r.initial);
  });
  it("an empty transaction is rejected", () => {
    const r = runTx([], DEFAULTS);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/至少/);
  });
  it("a plain swap without flash loan commits", () => {
    const r = runTx([{ kind: "swapEU", amount: 0.5 }], DEFAULTS);
    expect(r.ok).toBe(true);
    close(r.final.bal.you.ETH, 0.5);
    expect(r.final.bal.you.USDC).toBeGreaterThan(990);
  });
});

describe("initial state", () => {
  it("you start with 1 ETH; a front-run moves the pool price up", () => {
    const s = initialState(DEFAULTS);
    expect(s.bal.you).toEqual({ USDC: 0, ETH: 1 });
    const f = initialState({ ...DEFAULTS, front: 40_000 });
    expect(f.bal.pool.USDC / f.bal.pool.ETH).toBeGreaterThan(2000 * 1.03);
  });
});

describe("parsing", () => {
  it("accepts numbers and the word 全部", () => {
    expect(parseAmount("2000")).toEqual({ ok: true, value: 2000 });
    expect(parseAmount("全部")).toEqual({ ok: true, value: "max" });
    expect(parseAmount("MAX")).toEqual({ ok: true, value: "max" });
  });
  it("rejects bad amounts in Chinese", () => {
    for (const t of ["", "-1", "0", "abc", "1e9999"]) {
      const r = parseAmount(t);
      expect(r.ok).toBe(false);
    }
    const r = parseAmount("abc");
    if (!r.ok) expect(r.error).toMatch(/数字|全部/);
  });
  it("parseParam checks ranges", () => {
    expect(parseParam("1", 0, 50, "滑点容忍度")).toEqual({ ok: true, value: 1 });
    const r = parseParam("80", 0, 50, "滑点容忍度");
    expect(r.ok).toBe(false);
  });
});
