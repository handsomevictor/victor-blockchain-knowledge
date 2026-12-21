import { describe, it, expect } from "vitest";
import { swap, arbitrage, spot, marginalOut, makePool, parseAmount, DEFAULT_AMM, type AmmPool } from "../src/widgets/amm/amm";
import { getOut, DEFAULT_POOL } from "../src/widgets/sandwich/sandwich";

// 恒定乘积池：x = USDC 储备，y = ETH 储备，手续费 f 从输入里扣、留在池子里。
const P: AmmPool = { x: 3_000_000, y: 1_000, fee: 0.003 };

// 可复现的伪随机数（只用来断言性质，不写死任何随机结果）
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

describe("swap agrees with the sandwich widget (chapter 12) formula", () => {
  it("default pool is the same fictional pool as 12.2", () => {
    expect(DEFAULT_AMM).toEqual({ x: DEFAULT_POOL.usdc, y: DEFAULT_POOL.eth, fee: DEFAULT_POOL.fee });
  });
  it("buy output equals getOut from sandwich.ts", () => {
    for (const u of [1, 500, 30_000, 250_000, 2_000_000]) {
      expect(swap(P, "buy", u).out).toBeCloseTo(getOut(u, P.x, P.y, P.fee), 10);
    }
  });
  it("sell output equals getOut with the reserves swapped", () => {
    for (const e of [0.01, 1, 10, 300]) {
      expect(swap(P, "sell", e).out).toBeCloseTo(getOut(e, P.y, P.x, P.fee), 8);
    }
  });
  it("worked example: 30,000 USDC buys about 9.8716 ETH", () => {
    const r = swap(P, "buy", 30_000);
    expect(r.out).toBeCloseTo(9.87158, 4);
    expect(r.avgPrice).toBeCloseTo(30_000 / 9.87158, 1);
  });
});

describe("k never decreases", () => {
  it("is exactly constant with zero fee", () => {
    const p0 = { ...P, fee: 0 };
    const r = swap(p0, "buy", 30_000);
    expect(r.pool.x * r.pool.y / (p0.x * p0.y)).toBeCloseTo(1, 12);
  });
  it("only grows when a fee is charged (random trades, both directions)", () => {
    const rand = rng(7);
    let pool: AmmPool = { ...P };
    for (let i = 0; i < 500; i++) {
      const dir = rand() < 0.5 ? "buy" : "sell";
      const amt = dir === "buy" ? rand() * pool.x * 0.3 : rand() * pool.y * 0.3;
      const k0 = pool.x * pool.y;
      const r = swap(pool, dir, amt);
      expect(r.pool.x * r.pool.y).toBeGreaterThanOrEqual(k0 * (1 - 1e-12));
      pool = r.pool;
    }
  });
});

describe("price impact and pool-price move", () => {
  it("impact = effective input / (reserve of that token + effective input)", () => {
    const r = swap(P, "buy", 30_000);
    const a = 0.997 * 30_000;
    expect(r.impact).toBeCloseTo(a / (3_000_000 + a), 12);
    expect(r.impact).toBeCloseTo(0.00987, 4);
    const s = swap(P, "sell", 10);
    const b = 0.997 * 10;
    expect(s.impact).toBeCloseTo(b / (1_000 + b), 12);
  });
  it("pool price after a buy = before × (x+Δx)(x+γΔx)/x², about twice the impact for small trades", () => {
    const r = swap(P, "buy", 30_000);
    const ratio = r.spotAfter / r.spotBefore;
    expect(ratio).toBeCloseTo((3_030_000 * (3_000_000 + 0.997 * 30_000)) / 3_000_000 ** 2, 12);
    const small = swap(P, "buy", 300);
    expect((small.spotAfter / small.spotBefore - 1) / small.impact).toBeCloseTo(2, 2);
  });
  it("a tiny buy pays spot / (1 − fee) per ETH", () => {
    const r = swap(P, "buy", 0.001);
    expect(r.avgPrice / (spot(P) / 0.997)).toBeCloseTo(1, 6);
  });
  it("marginal price is y/x ETH per USDC (= x/y USDC per ETH) at zero size", () => {
    expect(marginalOut({ ...P, fee: 0 }, "buy", 0)).toBeCloseTo(P.y / P.x, 15);
    expect(spot(P)).toBe(3000);
  });
  it("rejects trades that would empty the pool or are non-positive", () => {
    expect(swap(P, "buy", 0).out).toBe(0);
    expect(swap(P, "buy", -5).out).toBe(0);
    expect(swap(P, "buy", 1e15).out).toBeLessThan(P.y);
  });
});

describe("arbitrage pulls the pool price back to the outside price", () => {
  it("with zero fee lands exactly on the outside price and earns (√(P·y) − √x)²", () => {
    const p0 = { ...P, fee: 0 };
    for (const ext of [2500, 2900, 3100, 3600]) {
      const a = arbitrage(p0, ext);
      expect(a.spotAfter / ext).toBeCloseTo(1, 10);
      expect(a.profit).toBeCloseTo((Math.sqrt(ext * p0.y) - Math.sqrt(p0.x)) ** 2, 6);
    }
  });
  it("buys from the pool when the pool is cheaper, sells into it when dearer", () => {
    expect(arbitrage(P, 3300).dir).toBe("buy");
    expect(arbitrage(P, 2700).dir).toBe("sell");
  });
  it("with a fee stops where the next unit is no longer profitable", () => {
    for (const ext of [2400, 2800, 3200, 3900]) {
      const a = arbitrage(P, ext);
      expect(a.profit).toBeGreaterThan(0);
      // 一次成交里，做多 1% 或少 1% 都赚得更少：它停在“最后一单位刚好不赚”的地方
      const prof = (amt: number) => a.dir === "buy" ? swap(P, "buy", amt).out * ext - amt : swap(P, "sell", amt).out - amt * ext;
      expect(prof(a.amountIn * 1.01)).toBeLessThan(a.profit);
      expect(prof(a.amountIn * 0.99)).toBeLessThan(a.profit);
      // 套利后的池子里，新开一单的第一单位已经不赚钱
      const m = marginalOut(a.pool, a.dir!, 0);
      if (a.dir === "buy") expect(m * ext).toBeLessThanOrEqual(1 + 1e-12);
      else expect(m / ext).toBeLessThanOrEqual(1 + 1e-12);
      // 再多做一点都会亏
      const extra = a.dir === "buy" ? 1000 : 0.3;
      const more = swap(a.pool, a.dir!, extra);
      const gain = a.dir === "buy" ? more.out * ext - extra : more.out - extra * ext;
      expect(gain).toBeLessThan(0);
    }
  });
  it("does nothing when the outside price is inside the fee band", () => {
    const a = arbitrage(P, 3000 * 1.002);
    expect(a.dir).toBeNull();
    expect(a.profit).toBe(0);
  });
  it("profit is never negative (random pools and prices)", () => {
    const rand = rng(11);
    for (let i = 0; i < 300; i++) {
      const pool = makePool(10 + rand() * 5000, 3000, rand() * 0.01);
      const ext = 3000 * (0.2 + rand() * 4);
      expect(arbitrage(pool, ext).profit).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("makePool", () => {
  it("builds a pool at the given price", () => {
    const p = makePool(500, 3000, 0.003);
    expect(p).toEqual({ x: 1_500_000, y: 500, fee: 0.003 });
  });
});

describe("parseAmount：交易数量的输入校验", () => {
  const p = DEFAULT_AMM;
  it("0 和负数都提示“要大于 0”", () => {
    for (const t of ["0", "-5", "-0.5", "-30000"]) {
      const r = parseAmount(t, p, "buy");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("买入金额要大于 0。");
    }
    const s = parseAmount("-1", p, "sell");
    expect(s.ok).toBe(false);
    if (!s.ok) expect(s.error).toBe("卖出数量要大于 0。");
  });
  it("非数字和空白给出对应提示", () => {
    const a = parseAmount("abc", p, "buy");
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.error).toContain("普通数字");
    const e = parseAmount("  ", p, "buy");
    expect(e.ok).toBe(false);
    if (!e.ok) expect(e.error).toContain("请填写");
  });
  it("超过池子同种币 5 倍时拒绝，边界值可以", () => {
    expect(parseAmount(String(p.x * 5), p, "buy").ok).toBe(true);
    const r = parseAmount(String(p.x * 5 + 1), p, "buy");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("5 倍");
    expect(parseAmount(String(p.y * 5 + 1), p, "sell").ok).toBe(false);
  });
  it("正常数值原样返回（含千分位逗号）", () => {
    const r = parseAmount("30,000", p, "buy");
    expect(r).toEqual({ ok: true, value: 30000 });
  });
});
