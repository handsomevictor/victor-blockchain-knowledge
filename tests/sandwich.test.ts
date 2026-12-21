import { describe, it, expect } from "vitest";
import {
  getOut, quote, maxFrontrun, sandwich, bestSandwich, profitCurve, parseNum, accounting, DEFAULT_POOL, type Pool,
} from "../src/widgets/sandwich/sandwich";

// 恒定乘积池（Uniswap v2 式）：手续费 f 从输入里扣，留在池子里。
//   out = (1−f)·in·R_out / (R_in + (1−f)·in)
const P: Pool = { usdc: 3_000_000, eth: 1_000, fee: 0.003 };

// 暴力搜索：在 [0, hi] 上均匀取 n+1 个点，找最大利润
function brute(pool: Pool, u: number, slip: number, hi: number, n = 20_000) {
  let best = { a: 0, profit: 0 };
  for (let i = 0; i <= n; i++) {
    const a = (hi * i) / n;
    const r = sandwich(pool, u, slip, a);
    if (r.victimOk && r.grossProfit > best.profit) best = { a, profit: r.grossProfit };
  }
  return best;
}

describe("getOut / quote", () => {
  it("matches the constant-product formula with a 0.3% fee", () => {
    // 30,000 USDC 买 ETH：0.997·30000·1000 / (3e6 + 0.997·30000) ≈ 9.871580
    expect(quote(P, 30_000)).toBeCloseTo(9.87158, 4);
  });
  it("keeps x·y from decreasing (fees stay in the pool)", () => {
    const out = getOut(30_000, P.usdc, P.eth, P.fee);
    expect((P.usdc + 30_000) * (P.eth - out)).toBeGreaterThanOrEqual(P.usdc * P.eth);
  });
  it("with zero fee keeps x·y exactly constant", () => {
    const out = getOut(30_000, 3_000_000, 1_000, 0);
    expect((3_030_000 * (1_000 - out))).toBeCloseTo(3e9, 3);
  });
  it("default pool is the fictional 1,000 ETH / 3,000,000 USDC pool", () => {
    expect(DEFAULT_POOL).toEqual(P);
  });
});

describe("maxFrontrun (largest front-run that keeps the victim's tx from reverting)", () => {
  it("is 0 when slippage tolerance is 0", () => {
    expect(maxFrontrun(P, 30_000, 0)).toBe(0);
  });
  it("puts the victim exactly at their minimum output", () => {
    for (const slip of [0.001, 0.005, 0.01, 0.03]) {
      const a = maxFrontrun(P, 30_000, slip);
      const r = sandwich(P, 30_000, slip, a);
      expect(r.victimOut / r.minOut).toBeCloseTo(1, 9);
    }
  });
  it("agrees with a bisection search", () => {
    for (const [u, slip] of [[30_000, 0.01], [5_000, 0.005], [200_000, 0.02]] as const) {
      let lo = 0, hi = 1e8;
      for (let k = 0; k < 200; k++) {
        const mid = (lo + hi) / 2;
        if (sandwich(P, u, slip, mid).victimOk) lo = mid; else hi = mid;
      }
      expect(maxFrontrun(P, u, slip) / lo).toBeCloseTo(1, 6);
    }
  });
  it("grows with the slippage tolerance", () => {
    expect(maxFrontrun(P, 30_000, 0.02)).toBeGreaterThan(maxFrontrun(P, 30_000, 0.01));
    expect(maxFrontrun(P, 30_000, 0.01)).toBeGreaterThan(maxFrontrun(P, 30_000, 0.005));
  });
  it("one token above the bound makes the victim's tx revert", () => {
    const a = maxFrontrun(P, 30_000, 0.01);
    expect(sandwich(P, 30_000, 0.01, a * 1.001).victimOk).toBe(false);
  });
});

describe("sandwich (three trades)", () => {
  it("worked example: 30,000 USDC buy, 1% slippage, front-run at the bound", () => {
    const a = maxFrontrun(P, 30_000, 0.01);
    expect(a).toBeCloseTo(15_211.34, 1);
    const r = sandwich(P, 30_000, 0.01, a);
    expect(r.quoteOut).toBeCloseTo(9.87158, 4);
    expect(r.minOut).toBeCloseTo(9.77286, 4);
    expect(r.victimOut).toBeCloseTo(9.77286, 4);
    expect(r.grossProfit).toBeCloseTo(210.49, 1);
    // 用户少拿的 ETH，按初始价 3000 折算约 296 美元
    expect(r.victimLossEth * 3000).toBeCloseTo(296.15, 1);
    // 价格：前置后 > 初始，用户后更高，后置后回落
    expect(r.prices[1]).toBeGreaterThan(r.prices[0]);
    expect(r.prices[2]).toBeGreaterThan(r.prices[1]);
    expect(r.prices[3]).toBeLessThan(r.prices[2]);
  });
  it("no front-run means no loss and no profit", () => {
    const r = sandwich(P, 30_000, 0.01, 0);
    expect(r.victimOut).toBeCloseTo(r.quoteOut, 12);
    expect(r.grossProfit).toBeCloseTo(0, 9);
  });
  it("accounting: the pool ends with the victim's ETH out and the victim's USDC in, minus the attacker's gross profit", () => {
    const Z: Pool = { usdc: 3_000_000, eth: 1_000, fee: 0 };
    const a = maxFrontrun(Z, 30_000, 0.01);
    const r = sandwich(Z, 30_000, 0.01, a);
    // 攻击者买进又卖出同样多的 ETH，所以池子的 ETH 只少了用户拿走的部分；
    // 池子的 USDC 多了用户付的 30,000，再减去攻击者净拿走的 USDC（毛利）。
    expect(r.finalPool.eth).toBeCloseTo(1_000 - r.victimOut, 9);
    expect(r.finalPool.usdc).toBeCloseTo(3_000_000 + 30_000 - r.grossProfit, 6);
  });
});

describe("bestSandwich (attacker's optimum, cross-checked by brute force)", () => {
  const cases: [number, number][] = [[30_000, 0.01], [30_000, 0.005], [30_000, 0.05], [100_000, 0.01], [2_000, 0.03], [30_000, 0.3]];
  for (const [u, slip] of cases) {
    it(`u=${u}, slippage=${slip * 100}%`, () => {
      const best = bestSandwich(P, u, slip, 0);
      const hi = maxFrontrun(P, u, slip);
      const b = brute(P, u, slip, hi);
      expect(best.a).toBeLessThanOrEqual(hi * (1 + 1e-12));
      // 优化结果不比暴力搜索差（允许极小的浮点误差）
      expect(best.gross).toBeGreaterThanOrEqual(b.profit - 1e-6 * Math.max(1, b.profit));
      // 也不会离谱地更好（暴力网格足够细）
      expect(best.gross - b.profit).toBeLessThan(0.01 * Math.max(1, b.profit));
    });
  }
  it("is not worth it when costs exceed the gross profit", () => {
    const r = bestSandwich(P, 30_000, 0.01, 1_000);
    expect(r.worth).toBe(false);
    expect(r.net).toBeLessThan(0);
  });
  it("is worth it with a modest cost", () => {
    const r = bestSandwich(P, 30_000, 0.01, 30);
    expect(r.worth).toBe(true);
    expect(r.net).toBeCloseTo(r.gross - 30, 9);
  });
  it("zero slippage leaves no room at all", () => {
    const r = bestSandwich(P, 30_000, 0, 0);
    expect(r.a).toBe(0);
    expect(r.gross).toBe(0);
    expect(r.worth).toBe(false);
  });
  it("profit grows roughly in proportion to slippage tolerance", () => {
    const p05 = bestSandwich(P, 30_000, 0.005, 0).gross;
    const p1 = bestSandwich(P, 30_000, 0.01, 0).gross;
    const p2 = bestSandwich(P, 30_000, 0.02, 0).gross;
    expect(p1 / p05).toBeGreaterThan(1.9);
    expect(p1 / p05).toBeLessThan(2.1);
    expect(p2 / p1).toBeGreaterThan(1.9);
    expect(p2 / p1).toBeLessThan(2.1);
  });
  it("small trades whose price impact is below two pool fees cannot be sandwiched, whatever the slippage", () => {
    // 5,000 USDC 只把价格推高约 0.33%，不够攻击者付两次 0.3% 手续费
    for (const slip of [0.01, 0.03, 0.1]) {
      const r = bestSandwich(P, 5_000, slip, 0);
      expect(r.gross).toBe(0);
      expect(r.worth).toBe(false);
    }
    // 15,000 USDC（约 1% 价格冲击）就可以
    expect(bestSandwich(P, 15_000, 0.01, 0).gross).toBeGreaterThan(50);
  });
});

describe("profitCurve", () => {
  it("returns non-decreasing best profit as slippage grows", () => {
    const c = profitCurve(P, 30_000, 0, 0.05, 26);
    expect(c).toHaveLength(26);
    expect(c[0].slip).toBe(0);
    expect(c[25].slip).toBeCloseTo(0.05, 12);
    for (let i = 1; i < c.length; i++) expect(c[i].net).toBeGreaterThanOrEqual(c[i - 1].net - 1e-9);
  });
});

describe("parseNum", () => {
  it("accepts plain numbers and commas", () => {
    expect(parseNum("30,000", 1, 1e6, "买入金额")).toEqual({ ok: true, value: 30_000 });
    expect(parseNum(" 0.5 ", 0, 50, "滑点")).toEqual({ ok: true, value: 0.5 });
  });
  it("rejects empty, non-numeric and out-of-range input with Chinese messages", () => {
    for (const t of ["", "abc", "1e", "--1"]) {
      const r = parseNum(t, 0, 50, "滑点");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/滑点/);
    }
    const hi = parseNum("51", 0, 50, "滑点");
    expect(hi.ok).toBe(false);
    if (!hi.ok) expect(hi.error).toMatch(/50/);
    const lo = parseNum("-1", 0, 50, "滑点");
    expect(lo.ok).toBe(false);
  });
});

describe("accounting (victim's loss vs attacker's gross, priced at the post-trade pool price)", () => {
  it("worked example: ≈ 302 USD loss ≈ 210 gross + 92 fees", () => {
    const b = bestSandwich(P, 30_000, 0.01, 0);
    const acc = accounting(P, 30_000, 0.01, b.a);
    // 没人插队时，用户成交后的池价 = 3,030,000 / (1000 − 9.8716) ≈ 3060.2
    expect(acc.postPrice).toBeCloseTo(3_030_000 / (1_000 - quote(P, 30_000)), 9);
    expect(acc.postPrice).toBeCloseTo(3060.2, 1);
    expect(acc.lossUsd).toBeCloseTo(302.09, 1);
    expect(acc.gross).toBeCloseTo(210.49, 1);
    expect(acc.attackerFees).toBeCloseTo(91.8, 0);
    expect(acc.poolNet).toBeCloseTo(acc.lossUsd - acc.gross, 9);
    expect(Math.abs(acc.poolNet - acc.attackerFees) / acc.attackerFees).toBeLessThan(0.01);
  });
  const extremes: [number, number][] = [[1, 0.5], [9_041, 0.01], [100_000, 0.01], [100_000, 0.5], [30_000, 0.5], [50_000, 0.2]];
  for (const [u, slip] of extremes) {
    it(`reserves reconcile exactly and the pool never loses (u=${u}, slippage=${slip * 100}%)`, () => {
      const b = bestSandwich(P, u, slip, 0);
      const r = sandwich(P, u, slip, b.a);
      const acc = accounting(P, u, slip, b.a);
      // 与“没人插队”相比：池子多留了用户少拿的 ETH，少了攻击者拿走的 USDC
      expect(r.finalPool.eth - (P.eth - quote(P, u))).toBeCloseTo(acc.lossEth, 9);
      expect((P.usdc + u) - r.finalPool.usdc).toBeCloseTo(acc.gross, 6);
      expect(acc.poolNet).toBeGreaterThanOrEqual(-1e-9);
      expect(acc.lossUsd).toBeGreaterThanOrEqual(acc.gross - 1e-9);
    });
  }
  it("with modest slippage the pool's net gain ≈ the attacker's two pool fees (within 5%)", () => {
    for (const [u, slip] of [[15_000, 0.01], [30_000, 0.005], [30_000, 0.02], [100_000, 0.01], [60_000, 0.03]] as const) {
      const b = bestSandwich(P, u, slip, 0);
      const acc = accounting(P, u, slip, b.a);
      expect(Math.abs(acc.poolNet - acc.attackerFees) / acc.attackerFees).toBeLessThan(0.05);
    }
  });
});

describe("fee hurdle boundary", () => {
  it("the smallest sandwichable buy in the default pool is about 9,041 USDC (≈0.6% price impact)", () => {
    let lo = 1_000, hi = 20_000;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (bestSandwich(P, mid, 0.01, 0).gross > 0) hi = mid; else lo = mid;
    }
    expect(hi).toBeGreaterThan(9_000);
    expect(hi).toBeLessThan(9_100);
  });
});

describe("boundary: sub-cent profit is not worth it", () => {
  it("at the ~9,041 USDC boundary with zero cost the sandwich is not worth it", async () => {
    const m = await import("../src/widgets/sandwich/sandwich");
    const pool = { eth: 1000, usdc: 3_000_000, fee: 0.003 };
    const b = m.bestSandwich(pool, 9041, 0.01, 0);
    expect(b.net).toBeLessThan(m.MIN_WORTH_USD);
    expect(b.worth).toBe(false);
    expect(m.bestSandwich(pool, 30000, 0.01, 0).worth).toBe(true);
  });
});
