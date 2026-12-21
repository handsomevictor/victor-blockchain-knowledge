import { describe, it, expect } from "vitest";
import { maintRate, liqPrice, bankruptPrice, positionState, liqPriceDocs, parseNum } from "../src/widgets/margin/margin";

describe("maintenance rate", () => {
  it("is half the initial margin rate at max leverage", () => {
    expect(maintRate(40)).toBeCloseTo(0.0125, 12);
    expect(maintRate(25)).toBeCloseTo(0.02, 12);
    expect(maintRate(3)).toBeCloseTo(1 / 6, 12);
  });
});

describe("isolated liquidation price", () => {
  it("long 10x on a 40x-max asset: liq = entry × (1 − 1/10) / (1 − 1/80)", () => {
    const p = liqPrice({ side: 1, entry: 100_000, size: 1, margin: 10_000, maxLev: 40 });
    expect(p).toBeCloseTo((100_000 * 0.9) / (1 - 1 / 80), 6);
    expect(p).toBeCloseTo(91139.2405, 3);
  });
  it("short 10x: liq = entry × (1 + 1/10) / (1 + 1/80)", () => {
    const p = liqPrice({ side: -1, entry: 100_000, size: 1, margin: 10_000, maxLev: 40 });
    expect(p).toBeCloseTo((100_000 * 1.1) / (1 + 1 / 80), 6);
  });
  it("at the liquidation price, equity exactly equals maintenance margin", () => {
    for (const side of [1, -1] as const) {
      for (const lev of [1.5, 3, 10, 25]) {
        const entry = 3000, size = 2.5, maxLev = 25;
        const margin = (entry * size) / lev;
        const p = liqPrice({ side, entry, size, margin, maxLev });
        if (p === null) continue;
        const s = positionState({ side, entry, size, margin, maxLev, mark: p });
        expect(s.equity).toBeCloseTo(s.maint, 8);
      }
    }
  });
  it("matches the docs' formula written from the current mark price", () => {
    const base = { side: 1 as const, entry: 3000, size: 4, margin: 1200, maxLev: 25 };
    for (const mark of [2800, 3000, 3100]) {
      expect(liqPriceDocs({ ...base, mark })).toBeCloseTo(liqPrice(base)!, 8);
      expect(liqPriceDocs({ ...base, side: -1, mark })).toBeCloseTo(liqPrice({ ...base, side: -1 })!, 8);
    }
  });
  it("a long with margin ≥ notional (1x) can never be liquidated", () => {
    expect(liqPrice({ side: 1, entry: 100, size: 1, margin: 100, maxLev: 40 })).toBeNull();
  });
  it("bankruptcy price is where equity hits zero, beyond the liquidation price", () => {
    const pos = { side: 1 as const, entry: 100, size: 10, margin: 100, maxLev: 20 };
    expect(bankruptPrice(pos)).toBeCloseTo(90, 12);
    expect(liqPrice(pos)!).toBeGreaterThan(90);
    const sh = { side: -1 as const, entry: 100, size: 10, margin: 100, maxLev: 20 };
    expect(bankruptPrice(sh)).toBeCloseTo(110, 12);
    expect(liqPrice(sh)!).toBeLessThan(110);
  });
});

describe("position state and liquidation stages", () => {
  const pos = { side: 1 as const, entry: 100, size: 10, margin: 100, maxLev: 20 }; // 10x，维持保证金率 2.5%
  it("equity and pnl follow the mark", () => {
    const s = positionState({ ...pos, mark: 105 });
    expect(s.pnl).toBeCloseTo(50, 12);
    expect(s.equity).toBeCloseTo(150, 12);
    expect(s.maint).toBeCloseTo(0.025 * 1050, 12);
    expect(s.stage).toBe("safe");
  });
  it("stages: safe → book liquidation → backstop (below 2/3 of maintenance) → bankrupt", () => {
    const liq = liqPrice(pos)!; // (100 − 10)/(1 − 0.025) ≈ 92.3077
    expect(positionState({ ...pos, mark: liq + 0.01 }).stage).toBe("safe");
    expect(positionState({ ...pos, mark: liq - 0.01 }).stage).toBe("market");
    // 权益 < 2/3 维持保证金：10(P − 90) < (2/3)(0.025 × 10P) → P < 90/(1 − 0.025×2/3)
    const backstop = 90 / (1 - (0.025 * 2) / 3);
    expect(positionState({ ...pos, mark: backstop + 0.001 }).stage).toBe("market");
    expect(positionState({ ...pos, mark: backstop - 0.001 }).stage).toBe("backstop");
    expect(positionState({ ...pos, mark: 89.9 }).stage).toBe("bankrupt");
  });
  it("margin ratio = maintenance / equity", () => {
    const s = positionState({ ...pos, mark: 100 });
    expect(s.ratio).toBeCloseTo(25 / 100, 12);
  });
});

describe("parseNum", () => {
  it("accepts positive decimals with commas within range", () => {
    expect(parseNum("100,000", 1, 1e7, "入场价")).toEqual({ ok: true, value: 100000 });
    expect(parseNum("2.5", 0.001, 1e6, "数量")).toEqual({ ok: true, value: 2.5 });
  });
  it("rejects bad input in Chinese", () => {
    for (const bad of ["", "abc", "-3", "0", "1e5", "1.2.3"]) {
      const r = parseNum(bad, 0.001, 1e7, "入场价");
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

import { waterfall } from "../src/widgets/margin/margin";

describe("liquidation waterfall", () => {
  // 100 ETH 多头，入场 1500，10 倍 → 保证金 15,000；最大 25 倍 → 维持率 2%
  const pos = { side: 1 as const, entry: 1500, size: 100, margin: 15_000, maxLev: 25 };
  it("no liquidation above the liquidation price", () => {
    const w = waterfall({ pos, gap: 1400, bookAbsorbs: true, unwind: 1400 });
    expect(w.final).toBe("safe");
    expect(w.traderBack).toBeCloseTo(15_000 - 100 * 100, 9);
  });
  it("book liquidation: trader keeps what is left; HLP not involved", () => {
    const w = waterfall({ pos, gap: 1375, bookAbsorbs: true, unwind: 1300 });
    expect(w.final).toBe("book");
    expect(w.traderBack).toBeCloseTo(15_000 - 100 * 125, 9); // 2,500
    expect(w.hlpPnl).toBe(0);
    expect(w.traderBack + w.traderLoss).toBeCloseTo(15_000, 9);
  });
  it("backstop when the book cannot absorb: trader gets 0, HLP's pnl = equity at its unwind price", () => {
    const w = waterfall({ pos, gap: 1375, bookAbsorbs: false, unwind: 1360 });
    expect(w.final).toBe("backstop");
    // 接管价 = 后备线 1350 / (1 − 0.02 × 2/3)
    expect(w.takeover).toBeCloseTo(1350 / (1 - (0.02 * 2) / 3), 9);
    expect(w.traderBack).toBe(0);
    expect(w.traderLoss).toBe(15_000);
    expect(w.hlpPnl).toBeCloseTo(15_000 + 100 * (1360 - 1500), 9); // +1,000
    const bad = waterfall({ pos, gap: 1375, bookAbsorbs: false, unwind: 1340 });
    expect(bad.hlpPnl).toBeCloseTo(-1000, 9);
  });
  it("a gap below the backstop line goes straight to the liquidator even if the book is deep", () => {
    const w = waterfall({ pos, gap: 1360, bookAbsorbs: true, unwind: 1360 });
    expect(w.final).toBe("backstop");
    expect(w.takeover).toBe(1360);
  });
  it("a gap below the bankruptcy price makes the account negative → ADL covers the hole", () => {
    const w = waterfall({ pos, gap: 1300, bookAbsorbs: true, unwind: 1300 });
    expect(w.final).toBe("adl");
    expect(w.deficit).toBeCloseTo(5_000, 9);
    expect(w.traderLoss).toBe(15_000);
    expect(w.hlpPnl).toBe(0);
  });
});

describe("widget edge cases", () => {
  it("pnl at the entry price is +0, never −0 (shorts included)", () => {
    const s = positionState({ side: -1, entry: 100, size: 3, margin: 30, maxLev: 20, mark: 100 });
    expect(Object.is(s.pnl, 0)).toBe(true);
  });
  it("a zero entry price says it must be greater than 0", () => {
    const r = parseNum("0", 0.0001, 1e7, "入场价");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("入场价要大于 0。");
    const r2 = parseNum("0.00", 0.0001, 1e7, "入场价");
    if (!r2.ok) expect(r2.error).toBe("入场价要大于 0。");
  });
});
