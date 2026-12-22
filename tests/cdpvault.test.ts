import { describe, it, expect } from "vitest";
import { liqPriceFor } from "../src/widgets/healthliq/healthliq";
import {
  vaultMetrics, accrue, redemptionOrder, redeem, baseRateFee, validateVault, DEFAULT_TROVES, REDEEM_SKIP_BELOW, type Trove,
} from "../src/widgets/cdpvault/cdpvault";

describe("vault metrics", () => {
  it("CR = q·p / debt, liquidation price = debt·MCR / q, max debt = q·p / MCR", () => {
    const m = vaultMetrics({ qty: 10, price: 1500, debt: 6000, mcr: 1.5 });
    expect(m.cr).toBeCloseTo(15000 / 6000, 12);
    expect(m.liqPrice).toBeCloseTo((6000 * 1.5) / 10, 12);
    expect(m.maxDebt).toBeCloseTo(15000 / 1.5, 12);
    expect(m.dropToLiq).toBeCloseTo(1 - 900 / 1500, 12);
  });
  it("liquidation price agrees with chapter 22 (healthliq) when LT = 1 / MCR", () => {
    for (const [qty, price, debt, mcr] of [[10, 1500, 6000, 1.5], [3, 1500, 3000, 1.1], [1, 45100, 20000, 1.3]]) {
      const ours = vaultMetrics({ qty, price, debt, mcr }).liqPrice;
      const ch22 = liqPriceFor({ collaterals: [{ id: "ETH", qty, price, ltv: 1 / mcr, lt: 1 / mcr }], debt }, "ETH");
      expect(ours).toBeCloseTo(ch22!, 9);
    }
  });
  it("no debt → no liquidation price", () => {
    const m = vaultMetrics({ qty: 10, price: 1500, debt: 0, mcr: 1.5 });
    expect(m.liqPrice).toBeNull();
    expect(m.cr).toBe(Infinity);
  });
});

describe("stability fee accrual", () => {
  it("compounds at the annual rate: one year at 5% turns 10,000 into 10,500", () => {
    expect(accrue(10_000, 0.05, 365)).toBeCloseTo(10_500, 9);
    expect(accrue(10_000, 0.05, 0)).toBe(10_000);
    expect(accrue(10_000, 0.05, 730)).toBeCloseTo(11_025, 9);
  });
  it("accrued debt raises the liquidation price", () => {
    const d1 = accrue(6000, 0.08, 180);
    expect(vaultMetrics({ qty: 10, price: 1500, debt: d1, mcr: 1.5 }).liqPrice!).toBeGreaterThan(900);
  });
});

const T = (id: string, coll: number, debt: number, rate: number): Trove => ({ id, coll, debt, rate });

describe("redemption order", () => {
  const troves = [T("a", 10, 9000, 0.06), T("b", 5, 6000, 0.02), T("c", 8, 9000, 0.015), T("d", 1, 1500, 0.01)];
  it("Liquity v1: lowest collateral ratio first, skipping troves under MCR", () => {
    // 价格 1,500：a 166.7%、b 125%、c 133.3%、d 100%（低于 110%，跳过）
    const o = redemptionOrder(troves, 1500, "cr", 1.1).map((t) => t.id);
    expect(o).toEqual(["b", "c", "a"]);
  });
  it("Liquity v2: lowest interest rate first", () => {
    // 利率：d 1%（低于 110%，跳过）、c 1.5%、b 2%、a 6%——和按抵押率排的顺序不同
    const o = redemptionOrder(troves, 1500, "rate", 1.1).map((t) => t.id);
    expect(o).toEqual(["c", "b", "a"]);
  });
});

describe("which troves are skipped", () => {
  it("v1 skips troves under 110% (MCR); v2 only skips troves under 100% (TroveManager: ICR < 100%)", () => {
    expect(REDEEM_SKIP_BELOW.cr).toBe(1.1);
    expect(REDEEM_SKIP_BELOW.rate).toBe(1.0);
    const t: Trove[] = [
      { id: "a", coll: 7, debt: 10000, rate: 0.02 }, // 105% at 1500
      { id: "b", coll: 6, debt: 10000, rate: 0.01 }, // 90% at 1500
      { id: "c", coll: 20, debt: 10000, rate: 0.05 }, // 300%
    ];
    expect(redemptionOrder(t, 1500, "cr", REDEEM_SKIP_BELOW.cr).map((x) => x.id)).toEqual(["c"]);
    expect(redemptionOrder(t, 1500, "rate", REDEEM_SKIP_BELOW.rate).map((x) => x.id)).toEqual(["a", "c"]);
  });
});

describe("redemption", () => {
  const troves = [T("a", 10, 9000, 0.06), T("b", 5, 6000, 0.02), T("c", 8, 9000, 0.04)];
  it("conservation: X stablecoins burned = X of debt repaid = X dollars of collateral removed", () => {
    for (const mode of ["cr", "rate"] as const) {
      const r = redeem(troves, { amount: 10_000, price: 1500, mode, fee: 0.005, mcr: 1.1, feeTo: "stakers" });
      const paid = r.steps.reduce((a, s) => a + s.debtPaid, 0);
      const taken = r.steps.reduce((a, s) => a + s.collTaken, 0);
      expect(paid).toBeCloseTo(10_000, 9);
      expect(taken * 1500).toBeCloseTo(10_000, 9);
      expect(r.redeemerColl * 1500).toBeCloseTo(10_000 * (1 - 0.005), 9);
      expect(r.feeColl * 1500).toBeCloseTo(10_000 * 0.005, 9);
      expect(r.redeemerColl + r.feeColl).toBeCloseTo(taken, 12);
      expect(r.unfilled).toBe(0);
    }
  });
  it("walks the queue: fully repays the first trove, then partially the next", () => {
    const r = redeem(troves, { amount: 10_000, price: 1500, mode: "cr", fee: 0, mcr: 1.1, feeTo: "stakers" });
    expect(r.steps.map((s) => s.id)).toEqual(["b", "c"]);
    expect(r.steps[0].debtPaid).toBeCloseTo(6000, 9);
    expect(r.steps[1].debtPaid).toBeCloseTo(4000, 9);
    const b = r.troves.find((t) => t.id === "b")!;
    expect(b.debt).toBeCloseTo(0, 9);
    expect(b.coll).toBeCloseTo(5 - 4, 9); // 6,000 美元的 ETH = 4 ETH 被拿走，剩 1 ETH 还给借款人
  });
  it("a redeemed borrower's net value (collateral − debt) is unchanged when the fee goes to stakers", () => {
    const r = redeem(troves, { amount: 10_000, price: 1500, mode: "rate", fee: 0.005, mcr: 1.1, feeTo: "stakers" });
    for (const t0 of troves) {
      const t1 = r.troves.find((t) => t.id === t0.id)!;
      expect(t1.coll * 1500 - t1.debt).toBeCloseTo(t0.coll * 1500 - t0.debt, 6);
    }
  });
  it("when the fee stays with redeemed troves, their net value rises by exactly the fee", () => {
    const r = redeem(troves, { amount: 10_000, price: 1500, mode: "rate", fee: 0.005, mcr: 1.1, feeTo: "troves" });
    let gain = 0;
    for (const t0 of troves) {
      const t1 = r.troves.find((t) => t.id === t0.id)!;
      gain += t1.coll * 1500 - t1.debt - (t0.coll * 1500 - t0.debt);
    }
    expect(gain).toBeCloseTo(10_000 * 0.005, 6);
    expect(r.redeemerColl * 1500).toBeCloseTo(10_000 * 0.995, 9);
  });
  it("redeeming more than all eligible debt leaves the rest unfilled", () => {
    const r = redeem(troves, { amount: 50_000, price: 1500, mode: "cr", fee: 0, mcr: 1.1, feeTo: "stakers" });
    expect(r.unfilled).toBeCloseTo(50_000 - 24_000, 9);
  });
  it("buying at a discount and redeeming is profitable only below 1 − fee", () => {
    const r = redeem(troves, { amount: 10_000, price: 1500, mode: "cr", fee: 0.005, mcr: 1.1, feeTo: "stakers" });
    const value = r.redeemerColl * 1500;
    expect(value - 10_000 * 0.99).toBeGreaterThan(0); // 0.99 买入：赚
    expect(value - 10_000 * 0.996).toBeLessThan(0); // 0.996 买入：亏
  });
});

describe("Liquity v1 style dynamic fee", () => {
  it("fee = 0.5% + base rate, where base rate grows by half of the redeemed share of supply", () => {
    const f = baseRateFee({ baseRate: 0, amount: 1_000_000, supply: 100_000_000 });
    expect(f.newBaseRate).toBeCloseTo(0.005, 12);
    expect(f.fee).toBeCloseTo(0.01, 12);
    const g = baseRateFee({ baseRate: 0.02, amount: 0, supply: 100_000_000 });
    expect(g.fee).toBeCloseTo(0.025, 12);
  });
  it("never exceeds 100%", () => {
    expect(baseRateFee({ baseRate: 0.9, amount: 1e9, supply: 1e9 }).fee).toBe(1);
  });
});

describe("defaults and validation", () => {
  it("default troves are all above 110% at ETH = 1,500", () => {
    for (const t of DEFAULT_TROVES) expect((t.coll * 1500) / t.debt).toBeGreaterThan(1.1);
  });
  it("rejects MCR ≤ 100% and debt above the max", () => {
    expect(validateVault({ qty: 10, price: 1500, debt: 6000, mcr: 1 })).toMatch(/抵押率/);
    expect(validateVault({ qty: 10, price: 1500, debt: 20000, mcr: 1.5 })).toMatch(/最多/);
    expect(validateVault({ qty: 10, price: 1500, debt: 6000, mcr: 1.5 })).toBeNull();
  });
});
