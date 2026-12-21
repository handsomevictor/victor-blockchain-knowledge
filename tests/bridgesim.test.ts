import { describe, it, expect } from "vitest";
import { simulate, SCENARIOS, DEFAULTS, parseAmount, type Mode, type Params } from "../src/widgets/bridgesim/bridgesim";

const P: Params = { ...DEFAULTS }; // amount 100, existing 1000, forged 500, poolB 1000, fee 0.001
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
const MODES: Mode[] = ["lockmint", "burnmint", "pool", "intent"];

describe("every mode has a normal path and at least two incident scenarios", () => {
  for (const mode of MODES) {
    it(mode, () => {
      const ids = SCENARIOS[mode].map((s) => s.id);
      expect(ids[0]).toBe("normal");
      expect(ids.length).toBeGreaterThanOrEqual(3);
      for (const id of ids) {
        const r = simulate(mode, id, P);
        expect(r.steps.length).toBeGreaterThanOrEqual(3);
        expect(r.losses.length).toBeGreaterThanOrEqual(1);
      }
    });
  }
});

describe("normal paths conserve assets at every step and never create unbacked claims", () => {
  for (const mode of MODES) {
    it(mode, () => {
      const r = simulate(mode, "normal", P);
      const t0 = r.steps[0].total;
      for (const s of r.steps) {
        expect(s.total).toBeCloseTo(t0, 9);
        expect(s.unbacked).toBeCloseTo(0, 9);
      }
      // 最后一步：你在 B 链拿到了钱
      const last = r.steps[r.steps.length - 1];
      expect(last.b["你"]).toBeGreaterThan(0);
      expect(r.losses.every((l) => Math.abs(l.amount) < 1e-9)).toBe(true);
    });
  }
});

describe("lock-and-mint", () => {
  it("normal: locked balance on A equals wrapped supply on B at the end", () => {
    const r = simulate("lockmint", "normal", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.a["桥合约"]).toBe(P.existing + P.amount);
    expect(sum(last.b)).toBe(P.existing + P.amount); // B 链上全是包装币
    expect(sum(last.a)).toBe(sum(r.steps[0].a)); // 原生币从没离开 A 链
  });
  it("forged message: exactly `forged` unbacked wrapped tokens, attacker drains the lock", () => {
    const r = simulate("lockmint", "forge", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.unbacked).toBe(P.forged);
    // 攻击者把假包装币赎回成了真币
    expect(last.a["攻击者"]).toBe(P.forged);
    expect(last.a["桥合约"]).toBe(P.existing + P.amount - P.forged);
    // A 链原生币总量不变（只是从桥合约流到了攻击者手里）
    for (const s of r.steps) expect(sum(s.a)).toBe(sum(r.steps[0].a));
    // 包装币持有人合计少了 forged 的支撑；按比例，你少 amount·forged/(existing+amount)
    const you = r.losses.find((l) => l.who === "你")!;
    expect(you.amount).toBeCloseTo((P.amount * P.forged) / (P.existing + P.amount), 9);
    const holders = r.losses.filter((l) => l.who === "你" || l.who === "其他持有人").reduce((a, l) => a + l.amount, 0);
    expect(holders).toBeCloseTo(P.forged, 9);
  });
  it("forged more than the lock holds: attacker can only take what is there; unbacked is still `forged`", () => {
    const big = { ...P, forged: 5000 };
    const r = simulate("lockmint", "forge", big);
    const last = r.steps[r.steps.length - 1];
    expect(last.a["桥合约"]).toBe(0);
    expect(last.a["攻击者"]).toBe(P.existing + P.amount);
    expect(last.unbacked).toBe(5000);
  });
  it("stalled validators: nothing is lost but your coins are stuck in the lock", () => {
    const r = simulate("lockmint", "stall", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.pending).toBe(P.amount);
    expect(last.b["你"] ?? 0).toBe(0);
    expect(last.unbacked).toBe(0);
  });
});

describe("burn-and-mint", () => {
  it("normal: total supply across both chains is unchanged", () => {
    const r = simulate("burnmint", "normal", P);
    const s0 = sum(r.steps[0].a) + sum(r.steps[0].b);
    const last = r.steps[r.steps.length - 1];
    expect(sum(last.a) + sum(last.b)).toBe(s0);
  });
  it("forged attestation: supply grows by `forged`, all of it unbacked", () => {
    const r = simulate("burnmint", "forge", P);
    const last = r.steps[r.steps.length - 1];
    const s0 = sum(r.steps[0].a) + sum(r.steps[0].b);
    expect(sum(last.a) + sum(last.b)).toBe(s0 + P.forged);
    expect(last.unbacked).toBe(P.forged);
    expect(last.total - last.unbacked).toBe(r.steps[0].total);
  });
  it("attestation service down: burned on A, waiting on B, nothing lost", () => {
    const r = simulate("burnmint", "stall", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.pending).toBe(P.amount);
    expect(last.unbacked).toBe(0);
    expect(last.total).toBe(r.steps[0].total);
  });
});

describe("liquidity pools", () => {
  it("normal: you receive amount·(1 − fee); the fee stays with LPs", () => {
    const r = simulate("pool", "normal", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.b["你"]).toBeCloseTo(P.amount * (1 - P.fee), 9);
    expect(last.a["A 池"] + last.b["B 池"]).toBeCloseTo(P.existing + P.poolB + P.amount * P.fee, 9);
  });
  it("forged message drains pool B; LPs bear the loss; real assets still conserved", () => {
    const r = simulate("pool", "forge", P);
    const last = r.steps[r.steps.length - 1];
    const taken = Math.min(P.forged, P.poolB);
    expect(last.b["攻击者"]).toBe(taken);
    expect(last.unbacked).toBe(taken); // LP 份额里没有资产支撑的部分
    expect(r.losses.find((l) => l.who === "流动性提供者")!.amount).toBe(taken);
    for (const s of r.steps) expect(s.total).toBeCloseTo(r.steps[0].total, 9);
  });
  it("pool B too shallow: your transfer waits; nothing is lost", () => {
    const r = simulate("pool", "drain", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.b["你"] ?? 0).toBe(0);
    expect(last.pending).toBeGreaterThan(0);
    expect(r.losses.every((l) => Math.abs(l.amount) < 1e-9)).toBe(true);
  });
});

describe("intents / solvers", () => {
  it("normal: the solver fronts amount·(1 − fee) and is repaid amount; solver earns the fee", () => {
    const r = simulate("intent", "normal", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.b["你"]).toBeCloseTo(P.amount * (1 - P.fee), 9);
    expect(last.a["求解者"] + last.b["求解者"]).toBeCloseTo(
      sum({ x: r.steps[0].a["求解者"] ?? 0, y: r.steps[0].b["求解者"] ?? 0 }) + P.amount * P.fee, 9);
    expect(last.a["托管合约"]).toBe(0);
  });
  it("nobody fills: you are refunded on A after the deadline", () => {
    const r = simulate("intent", "nofill", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.a["你"]).toBe(P.amount);
    expect(last.b["你"] ?? 0).toBe(0);
  });
  it("settlement fails: you are paid; the solver is out amount·(1 − fee)", () => {
    const r = simulate("intent", "nosettle", P);
    const last = r.steps[r.steps.length - 1];
    expect(last.b["你"]).toBeCloseTo(P.amount * (1 - P.fee), 9);
    expect(r.losses.find((l) => l.who === "求解者")!.amount).toBeCloseTo(P.amount * (1 - P.fee), 9);
    expect(r.losses.find((l) => l.who === "你")!.amount).toBe(0);
    for (const s of r.steps) expect(s.total).toBeCloseTo(r.steps[0].total, 9);
  });
});

describe("parseAmount", () => {
  it("accepts positive numbers and rejects bad input in Chinese", () => {
    expect(parseAmount("100", 1, 1e6, "金额")).toEqual({ ok: true, value: 100 });
    expect(parseAmount("1,000", 1, 1e6, "金额")).toEqual({ ok: true, value: 1000 });
    expect(parseAmount("", 1, 1e6, "金额")).toMatchObject({ ok: false });
    expect(parseAmount("abc", 1, 1e6, "金额")).toMatchObject({ ok: false });
    expect(parseAmount("0", 1, 1e6, "金额")).toMatchObject({ ok: false });
  });
});
