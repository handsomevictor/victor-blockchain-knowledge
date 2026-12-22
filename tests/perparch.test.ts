import { describe, it, expect } from "vitest";
import { fillBook, fillPool, fillVamm, settle, vammRoundTrip, vammPool, compareAll, DEFAULT_ARCH, type Fill } from "../src/widgets/perparch/perparch";
import { swap, spot, makePool } from "../src/widgets/amm/amm";

const C = DEFAULT_ARCH;
const ok = (f: Fill | { error: string }): Fill => {
  if ("error" in f) throw new Error(f.error);
  return f;
};

describe("order book fill", () => {
  it("a tiny order fills at the best ask = index × (1 + half spread)", () => {
    const f = ok(fillBook(C.index, 1, C));
    expect(f.avg).toBeCloseTo(C.index * (1 + C.book.halfSpread), 9);
    expect(f.qty).toBe(1);
  });
  it("walks the ladder level by level: average = Σ price × size / qty", () => {
    const { index } = C;
    const levelQty = (i: number) => C.book.levelUsd / (index * (1 + C.book.halfSpread + i * C.book.step));
    const q = levelQty(0) + levelQty(1) + levelQty(2) / 2;
    const f = ok(fillBook(index, q, C));
    const px = (i: number) => index * (1 + C.book.halfSpread + i * C.book.step);
    const cost = levelQty(0) * px(0) + levelQty(1) * px(1) + (levelQty(2) / 2) * px(2);
    expect(f.avg).toBeCloseTo(cost / q, 9);
    expect(f.worst).toBeCloseTo(px(2), 9);
  });
  it("refuses orders larger than the whole ladder, in Chinese", () => {
    const r = fillBook(C.index, 1e9, C);
    expect("error" in r).toBe(true);
    if ("error" in r) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
  });
});

describe("oracle-priced pool fill", () => {
  it("fills at the oracle price; the price impact fee is quadratic in size (rate ∝ size)", () => {
    const f1 = ok(fillPool(C.index, 100, C));
    const f2 = ok(fillPool(C.index, 200, C));
    expect(f1.avg).toBe(C.index);
    expect(f2.impactFee / f1.impactFee).toBeCloseTo(4, 9);
    expect(f1.impactFee).toBeCloseTo((100 * C.index) ** 2 / C.pool.impactScale, 9);
  });
  it("refuses positions above the open-interest cap", () => {
    const r = fillPool(C.index, C.pool.oiCapUsd / C.index + 1, C);
    expect("error" in r).toBe(true);
    // 中文金额用“万”：2,000 万美元，而不是“20 百万美元”
    if ("error" in r) { expect(r.error).toContain("2,000 万美元"); expect(r.error).not.toContain("百万"); }
  });
});

describe("vAMM fill agrees with the chapter-20 x·y = k swap (amm.ts)", () => {
  it("cost of buying qty from the virtual pool equals the amm.ts swap input that yields qty", () => {
    const pool = vammPool(C);
    expect(spot(pool)).toBeCloseTo(C.index, 9);
    for (const q of [10, 1_000, 20_000]) {
      const f = ok(fillVamm(C.index, q, C));
      const r = swap(pool, "buy", f.cost);
      expect(r.out).toBeCloseTo(q, 6);
      expect(f.priceAfter).toBeCloseTo(r.spotAfter, 6);
      // 恒定乘积：x·y 不变（虚拟池不收池内手续费）
      expect(r.kAfter).toBeCloseTo(r.kBefore, 0);
    }
  });
  it("closed form: cost = x·q / (y − q)", () => {
    const pool = makePool(C.vamm.baseQty, C.index, 0);
    const q = 3_000;
    expect(ok(fillVamm(C.index, q, C)).cost).toBeCloseTo((pool.x * q) / (pool.y - q), 6);
  });
  it("round trip: trader opens, arbitrageur moves the vAMM to the new price, trader closes, arbitrageur closes → pool restored, PnLs cancel", () => {
    for (const move of [-0.2, -0.05, 0.05, 0.2]) {
      const r = vammRoundTrip(C.index, 1_000, C.index * (1 + move), C);
      expect(r.restored).toBe(true);
      expect(r.traderPnl + r.arbPnl).toBeCloseTo(0, 4);
      if (move > 0) expect(r.traderPnl).toBeGreaterThan(0);
    }
  });
});

describe("zero-sum accounting", () => {
  it("trader PnL + counterparty PnL + fees = 0 for every venue and every later price", () => {
    for (const q of [10, 500, 2_000]) {
      const all = compareAll(C.index, q, C);
      for (const v of ["book", "pool", "vamm"] as const) {
        const f = all[v];
        if ("error" in f) continue;
        for (const move of [-0.2, -0.07, 0, 0.03, 0.2]) {
          const s = settle(f, C.index * (1 + move), C.fee);
          expect(s.trader + s.counterparty + s.fees).toBeCloseTo(0, 6);
        }
      }
    }
  });
  it("when the price later rises, the trader gains and the counterparty (LP pool) loses, and vice versa", () => {
    const f = ok(fillPool(C.index, 1_000, C));
    const up = settle(f, C.index * 1.1, C.fee);
    const down = settle(f, C.index * 0.9, C.fee);
    expect(up.trader).toBeGreaterThan(0);
    expect(up.counterparty).toBeLessThan(0);
    expect(down.trader).toBeLessThan(0);
    expect(down.counterparty).toBeGreaterThan(0);
  });
  it("the LP pool keeps fees even if the price does not move", () => {
    const f = ok(fillPool(C.index, 1_000, C));
    const s = settle(f, C.index, C.fee);
    expect(s.counterparty).toBeCloseTo(0, 9);
    expect(s.fees).toBeGreaterThan(0);
    expect(s.trader).toBeCloseTo(-s.fees, 9);
  });
});
