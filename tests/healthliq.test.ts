import { describe, it, expect } from "vitest";
import { metrics, liqPriceFor, uniformDropToLiq, liquidate, checkConservation, DEFAULT_ACCOUNT, type Account, type LiqParams } from "../src/widgets/healthliq/healthliq";

// 例子：2 ETH（1,500）+ 20 SOL（58）+ 1,000 USDC，借 2,500 USDC
const acct = (over: Partial<Account> = {}): Account => ({
  collaterals: [
    { id: "ETH", qty: 2, price: 1500, ltv: 0.8, lt: 0.83 },
    { id: "SOL", qty: 20, price: 58, ltv: 0.7, lt: 0.75 },
    { id: "USDC", qty: 1000, price: 1, ltv: 0.75, lt: 0.78 },
  ],
  debt: 2500,
  ...over,
});
const withPrice = (a: Account, id: string, price: number): Account => ({ ...a, collaterals: a.collaterals.map((c) => (c.id === id ? { ...c, price } : c)) });

describe("health factor", () => {
  it("HF = Σ(qty × price × LT) / debt; borrow limit = Σ(qty × price × LTV)", () => {
    const m = metrics(acct());
    expect(m.collValue).toBeCloseTo(3000 + 1160 + 1000, 9);
    expect(m.weighted).toBeCloseTo(2490 + 870 + 780, 9);
    expect(m.borrowLimit).toBeCloseTo(2400 + 812 + 750, 9);
    expect(m.hf).toBeCloseTo(4140 / 2500, 12);
    expect(m.ltvNow).toBeCloseTo(2500 / 5160, 12);
  });
  it("no debt → HF is infinite", () => {
    expect(metrics(acct({ debt: 0 })).hf).toBe(Infinity);
  });
  it("liquidation price of one asset makes HF exactly 1, others held fixed", () => {
    const a = acct({ debt: 3500 });
    const p = liqPriceFor(a, "ETH")!;
    // 2 × p × 0.83 + 870 + 780 = 3500
    expect(p).toBeCloseTo((3500 - 870 - 780) / (2 * 0.83), 9);
    expect(metrics(withPrice(a, "ETH", p)).hf).toBeCloseTo(1, 12);
  });
  it("liquidation price is null when the other collateral alone covers the debt", () => {
    expect(liqPriceFor(acct({ debt: 1000 }), "ETH")).toBeNull();
  });
  it("uniform drop of all non-stable collateral to HF = 1", () => {
    const a = acct({ debt: 3500 });
    const k = uniformDropToLiq(a)!;
    const b: Account = { ...a, collaterals: a.collaterals.map((c) => (c.id === "USDC" ? c : { ...c, price: c.price * k })) };
    expect(metrics(b).hf).toBeCloseTo(1, 12);
    expect(k).toBeCloseTo((3500 - 780) / (2490 + 870), 12);
  });
});

const fixed: LiqParams = { mode: "fixed", bonus: 0.05, closeRule: "aave", protocolShare: 0.1, order: ["ETH", "SOL", "USDC"], fullBelow: 2000 };
const ramp: LiqParams = { mode: "ramp", minBonus: 0.02, maxBonus: 0.1, stepFrac: 0.2, protocolShare: 0.1, order: ["ETH", "SOL", "USDC"], fullBelow: 0, badDebtBonus: 0.0099, fullAboveLtv: 0.95 };

describe("liquidation", () => {
  const unhealthy = withPrice(withPrice(acct({ debt: 3500 }), "ETH", 1000), "SOL", 40); // HF = (1660+600+780)/3500
  it("does nothing when HF ≥ 1", () => {
    const r = liquidate(acct(), fixed);
    expect(r.steps.length).toBe(0);
    expect(r.badDebt).toBe(0);
  });
  it("Aave rule: HF ≥ 0.95 → at most 50% of the debt in one call", () => {
    const a = withPrice(acct({ debt: 4000 }), "ETH", 1350); // HF = (2241+870+780)/4000 = 0.97275
    expect(metrics(a).hf).toBeGreaterThan(0.95);
    const r = liquidate(a, { ...fixed, fullBelow: 0 });
    expect(r.steps[0].repaid).toBeCloseTo(2000, 9);
    expect(r.steps[0].seizedValue).toBeCloseTo(2000 * 1.05, 9);
    expect(r.steps[0].hfAfter).toBeGreaterThan(1);
  });
  it("Aave rule: HF < 0.95 → up to 100% of the debt (limited by that collateral)", () => {
    expect(metrics(unhealthy).hf).toBeLessThan(0.95);
    const r = liquidate(unhealthy, { ...fixed, fullBelow: 0 });
    // ETH 只有 2,000 美元，一次最多还 2000 / 1.05
    expect(r.steps[0].repaid).toBeCloseTo(2000 / 1.05, 9);
    expect(r.steps[0].seizedValue).toBeCloseTo(2000, 9);
  });
  it("fixed 50% close factor rule with fixed bonus seizes repay × (1 + bonus)", () => {
    const r = liquidate(unhealthy, { ...fixed, closeRule: 0.5 });
    for (const s of r.steps) expect(s.seizedValue).toBeCloseTo(s.repaid * (1 + s.bonus), 9);
  });
  it("conserves value: borrower change + liquidator + protocol − bad debt = 0", () => {
    for (const p of [fixed, { ...fixed, closeRule: 0.5 as const }, ramp]) {
      for (const eth of [1300, 1000, 700, 300]) {
        const a = withPrice(acct({ debt: 3500 }), "ETH", eth);
        const r = liquidate(a, p);
        expect(checkConservation(a, r)).toBeCloseTo(0, 6);
      }
    }
  });
  it("bad debt appears when collateral is worth less than the debt", () => {
    const a = withPrice(withPrice(acct({ debt: 3500 }), "ETH", 600), "SOL", 20); // 1200 + 400 + 1000 = 2600 < 3500
    for (const p of [fixed, ramp]) {
      const r = liquidate(a, p);
      expect(r.final.collaterals.every((c) => c.qty * c.price < 1e-6)).toBe(true);
      expect(r.final.debt).toBe(0);
      expect(r.badDebt).toBeGreaterThan(3500 - 2600 - 1e-6);
      expect(checkConservation(a, r)).toBeCloseTo(0, 6);
    }
  });
  it("ramp mode: each step repays at most stepFrac of the debt, bonus stays within [min, max] and ≤ 1 − LTV, stops once HF ≥ 1", () => {
    const r = liquidate(unhealthy, ramp);
    expect(r.steps.length).toBeGreaterThan(0);
    for (const s of r.steps) {
      expect(s.repaid).toBeLessThanOrEqual(0.2 * s.debtBefore + 1e-9);
      expect(s.bonus).toBeGreaterThanOrEqual(0.02 - 1e-12);
      expect(s.bonus).toBeLessThanOrEqual(0.1 + 1e-12);
      expect(s.hfBefore).toBeLessThan(1);
    }
    expect(metrics(r.final).hf).toBeGreaterThanOrEqual(1 - 1e-9);
  });
  it("ramp bonus follows Kamino's worked example (min 2%, max 8%, liquidation LTV 75%)", () => {
    // 单一抵押品：LT = 75%，债务 / 抵押 = 目标 LTV
    const p: LiqParams = { ...ramp, minBonus: 0.02, maxBonus: 0.08, stepFrac: 0.0001 };
    const one = (ltv: number): Account => ({ collaterals: [{ id: "SOL", qty: 100, price: 1, ltv: 0.7, lt: 0.75 }], debt: 100 * ltv });
    const expected: [number, number][] = [[0.7501, 0.02], [0.8, 0.05], [0.83, 0.08], [0.94, 0.06], [0.96, 0.04], [0.99, 0.01]];
    for (const [ltv, b] of expected) expect(liquidate(one(ltv), p).steps[0].bonus).toBeCloseTo(b, 9);
  });
  it("ramp mode: close factor becomes 100% once LTV > 95%", () => {
    const one: Account = { collaterals: [{ id: "SOL", qty: 100, price: 1, ltv: 0.7, lt: 0.75 }], debt: 96 };
    const r = liquidate(one, ramp);
    expect(r.steps[0].closeFactor).toBe(1);
  });
  it("ramp bonus never lets one step push collateral/debt down (1 + bonus ≤ C/D)", () => {
    for (const eth of [1300, 1100, 1000, 900, 800]) {
      const a = withPrice(acct({ debt: 3500 }), "ETH", eth);
      const r = liquidate(a, ramp);
      let cur = a;
      for (const s of r.steps) {
        const m = metrics(cur);
        if (m.ltvNow < 0.99) expect(1 + s.bonus).toBeLessThanOrEqual(m.collValue / cur.debt + 1e-12);
        cur = { ...cur, debt: cur.debt - s.repaid, collaterals: cur.collaterals.map((c) => (c.id === s.asset ? { ...c, qty: Math.max(0, c.qty - s.seizedQty) } : c)) };
      }
    }
  });
  it("ramp mode takes less from the borrower than one big fixed 50% call in a mild case", () => {
    const a = withPrice(acct({ debt: 4000 }), "ETH", 1350);
    const big = liquidate(a, { ...fixed, closeRule: 0.5, fullBelow: 0 });
    const soft = liquidate(a, { ...ramp, minBonus: 0.02 });
    expect(soft.borrowerLoss).toBeLessThan(big.borrowerLoss);
    expect(soft.totalRepaid).toBeLessThan(big.totalRepaid);
  });
  it("a fixed bonus makes HF worse when collateral/debt < 1 + bonus (single collateral)", () => {
    const one: Account = { collaterals: [{ id: "ETH", qty: 2, price: 1000, ltv: 0.8, lt: 0.83 }], debt: 1950 }; // C/D ≈ 1.026 < 1.05
    const r = liquidate(one, { ...fixed, closeRule: 0.5, fullBelow: 0 });
    expect(r.steps[0].hfAfter).toBeLessThan(r.steps[0].hfBefore);
  });
  it("liquidator profit = bonus part of seized value minus protocol share", () => {
    const r = liquidate(unhealthy, fixed);
    const bonusValue = r.steps.reduce((s, x) => s + x.seizedValue - x.repaid, 0);
    expect(r.liquidatorProfit + r.protocolFee).toBeCloseTo(bonusValue, 9);
    expect(r.protocolFee).toBeCloseTo(bonusValue * 0.1, 9);
  });
  it("default account is healthy", () => {
    expect(metrics(DEFAULT_ACCOUNT).hf).toBeGreaterThan(1);
  });
});

describe("Aave v3.3 per-asset close factor and dust rule (LiquidationLogic.sol)", () => {
  const aave: LiqParams = { mode: "fixed", bonus: 0.05, closeRule: "aave", protocolShare: 0.1, order: ["ETH", "SOL", "USDC"], fullBelow: 2000 };
  const at = (k: number): Account => ({ ...DEFAULT_ACCOUNT, collaterals: DEFAULT_ACCOUNT.collaterals.map((c) => (c.id === "USDC" ? c : { ...c, price: c.price * k })) });
  it("seized collateral asset below $2,000 → 100% allowed (default −35%: ETH only 1,950)", () => {
    const r = liquidate(at(0.65), aave);
    const s = r.steps[0];
    expect(s.closeFactor).toBe(1);
    expect(s.repaid).toBeCloseTo(1950 / 1.05, 9); // ≈ 1,857.14，拿走全部 ETH
    expect(s.seizedQty).toBeCloseTo(2, 12);
    expect(r.borrowerLoss).toBeCloseTo((1950 / 1.05) * 0.05, 9); // ≈ 92.86
    expect(r.protocolFee).toBeCloseTo((1950 / 1.05) * 0.05 * 0.1, 9); // ≈ 9.29
    expect(r.liquidatorProfit).toBeCloseTo((1950 / 1.05) * 0.05 * 0.9, 9); // ≈ 83.57
    expect(metrics(r.final).hf).toBeCloseTo((754 * 0.75 + 780) / (3000 - 1950 / 1.05), 9); // ≈ 1.177
    expect(r.steps.length).toBe(1);
  });
  it("only limits to 50% when collateral asset ≥ 2,000 AND debt ≥ 2,000 AND HF > 0.95", () => {
    const big: Account = { collaterals: [{ id: "ETH", qty: 4, price: 1000, ltv: 0.8, lt: 0.83 }], debt: 3460 }; // HF ≈ 0.9595
    const r = liquidate(big, aave);
    expect(r.steps[0].closeFactor).toBe(0.5);
    expect(r.steps[0].repaid).toBeCloseTo(1730, 9);
    const smallDebt: Account = { collaterals: [{ id: "ETH", qty: 4, price: 1000, ltv: 0.8, lt: 0.83 }, { id: "USDC", qty: 0, price: 1, ltv: 0.75, lt: 0.78 }], debt: 1990 };
    const r2 = liquidate({ ...smallDebt, collaterals: [{ id: "ETH", qty: 2.39, price: 1000, ltv: 0.8, lt: 0.83 }] }, aave); // HF ≈ 0.9968, debt < 2,000
    expect(r2.steps[0].closeFactor).toBe(1);
  });
  it("dust rule at the 50% cap: repay is first capped, then reduced so both leftovers stay ≥ $1,000 (MustNotLeaveDust)", () => {
    // ETH 2,700、债务 4,000、HF ≈ 0.973 > 0.95 → 上限 50%（2,000）；全额会让 ETH 只剩 600，只能少还：(2,700 − 1,000) ÷ 1.05
    const a: Account = { collaterals: [{ id: "ETH", qty: 2, price: 1350, ltv: 0.8, lt: 0.83 }, { id: "SOL", qty: 20, price: 58, ltv: 0.7, lt: 0.75 }, { id: "USDC", qty: 1000, price: 1, ltv: 0.75, lt: 0.78 }], debt: 4000 };
    expect(metrics(a).hf).toBeCloseTo(0.97275, 9);
    const r = liquidate(a, aave);
    const s = r.steps[0];
    expect(s.closeFactor).toBe(0.5);
    expect(s.repaid).toBeCloseTo(1700 / 1.05, 9); // ≈ 1,619.05
    expect(s.debtBefore - s.repaid).toBeCloseTo(4000 - 1700 / 1.05, 9); // ≈ 2,380.95
    expect(s.seizedValue).toBeCloseTo(1700, 9); // ETH 剩 1,000
    // ETH 2,500 + USDC 1,100、债务 3,000：50% = 1,500 会让 ETH 只剩 925 → 最多还 1,500 ÷ 1.05
    const b: Account = { collaterals: [{ id: "ETH", qty: 2, price: 1250, ltv: 0.8, lt: 0.83 }, { id: "USDC", qty: 1100, price: 1, ltv: 0.75, lt: 0.78 }], debt: 3000 };
    expect(liquidate(b, aave).steps[0].repaid).toBeCloseTo(1500 / 1.05, 9); // ≈ 1,428.57
  });
  it("at the 50% cap every step repays ≤ 50% of the debt and leaves no dust", () => {
    const cases: Account[] = [
      { collaterals: [{ id: "ETH", qty: 2, price: 1350, ltv: 0.8, lt: 0.83 }, { id: "SOL", qty: 20, price: 58, ltv: 0.7, lt: 0.75 }, { id: "USDC", qty: 1000, price: 1, ltv: 0.75, lt: 0.78 }], debt: 4000 },
      { collaterals: [{ id: "ETH", qty: 2, price: 1250, ltv: 0.8, lt: 0.83 }, { id: "USDC", qty: 1100, price: 1, ltv: 0.75, lt: 0.78 }], debt: 3000 },
      { collaterals: [{ id: "ETH", qty: 4, price: 1000, ltv: 0.8, lt: 0.83 }], debt: 3460 },
      { collaterals: [{ id: "ETH", qty: 3, price: 1000, ltv: 0.8, lt: 0.83 }, { id: "SOL", qty: 50, price: 58, ltv: 0.7, lt: 0.75 }], debt: 4800 },
    ];
    for (const a of cases) {
      for (const st of liquidate(a, aave).steps) {
        if (st.closeFactor === 0.5) {
          expect(st.repaid).toBeLessThanOrEqual(0.5 * st.debtBefore + 1e-9);
          const debtLeft = st.debtBefore - st.repaid;
          expect(debtLeft).toBeGreaterThanOrEqual(1000 - 1e-9);
        }
      }
    }
  });
  it("conservation still holds for −35%, −50%, −60% under the per-asset rule", () => {
    for (const k of [0.65, 0.5, 0.4]) expect(checkConservation(at(k), liquidate(at(k), aave))).toBeCloseTo(0, 6);
  });
});

describe("Kamino seizes the collateral with the lowest liquidation threshold first", () => {
  it("default −35%: takes SOL (LT 75%) first, repays 20% = 600 at 2% bonus, HF ≈ 1.044", () => {
    const a: Account = { ...DEFAULT_ACCOUNT, collaterals: DEFAULT_ACCOUNT.collaterals.map((c) => (c.id === "USDC" ? c : { ...c, price: c.price * 0.65 })) };
    const r = liquidate(a, { ...ramp, minBonus: 0.02, maxBonus: 0.08, order: ["ETH", "SOL", "USDC"], lowestLtFirst: true });
    expect(r.steps[0].asset).toBe("SOL");
    expect(r.steps[0].repaid).toBeCloseTo(600, 9);
    expect(r.steps[0].bonus).toBeCloseTo(0.02, 12);
    expect(metrics(r.final).hf).toBeCloseTo((1618.5 + (754 - 612) * 0.75 + 780) / 2400, 9);
  });
});
