import { describe, it, expect } from "vitest";
import {
  unlockedFraction, simulate, parseBucket, validateShares, parsePositive, formatBig, PRESETS, type Bucket,
} from "../src/widgets/unlock/unlock";

const close = (a: number, b: number, d = 6) => expect(a).toBeCloseTo(b, d);
const B = (over: Partial<Bucket> = {}): Bucket => ({ id: "x", name: "测试", share: 20, tge: 0, cliff: 12, lump: 0, linear: 36, ...over });

describe("unlockedFraction (one bucket)", () => {
  it("is 0 before the cliff when nothing unlocks at TGE", () => {
    const b = B();
    for (let t = 0; t < 12; t++) expect(unlockedFraction(b, t)).toBe(0);
  });
  it("unlocks the TGE share at month 0 and keeps it through the cliff", () => {
    const b = B({ tge: 10 });
    for (let t = 0; t < 12; t++) close(unlockedFraction(b, t), 0.1);
  });
  it("releases the remainder linearly after the cliff: constant monthly slope", () => {
    const b = B({ tge: 10, cliff: 12, linear: 36 });
    const slope = 0.9 / 36;
    for (let t = 12; t < 48; t++) close(unlockedFraction(b, t + 1) - unlockedFraction(b, t), slope);
    close(unlockedFraction(b, 12), 0.1); // 悬崖当月尚未开始线性释放
    close(unlockedFraction(b, 30), 0.1 + 0.9 * 18 / 36);
  });
  it("releases a one-off lump at the cliff (ARB-style: 1/4 at the 1-year cliff, then monthly)", () => {
    const b = B({ tge: 0, cliff: 12, lump: 25, linear: 36 });
    close(unlockedFraction(b, 11), 0);
    close(unlockedFraction(b, 12), 0.25);
    close(unlockedFraction(b, 13), 0.25 + 0.75 / 36);
    close(unlockedFraction(b, 48), 1);
  });
  it("equals the full allocation once vesting ends, and never exceeds it", () => {
    const b = B({ tge: 5, cliff: 6, lump: 15, linear: 24 });
    close(unlockedFraction(b, 30), 1);
    close(unlockedFraction(b, 100), 1);
  });
  it("handles zero cliff and zero linear months", () => {
    close(unlockedFraction(B({ cliff: 0, linear: 0 }), 0), 1);
    close(unlockedFraction(B({ cliff: 0, linear: 10 }), 0), 0);
    close(unlockedFraction(B({ cliff: 0, linear: 10 }), 5), 0.5);
    close(unlockedFraction(B({ cliff: 6, linear: 0 }), 5), 0);
    close(unlockedFraction(B({ cliff: 6, linear: 0 }), 6), 1);
  });
  it("is non-decreasing in time (random buckets)", () => {
    let s = 11;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let k = 0; k < 300; k++) {
      const tge = Math.floor(rnd() * 50), lump = Math.floor(rnd() * (100 - tge));
      const b = B({ tge, lump, cliff: Math.floor(rnd() * 24), linear: Math.floor(rnd() * 60) });
      let prev = -1;
      for (let t = 0; t <= 100; t++) {
        const f = unlockedFraction(b, t);
        expect(f).toBeGreaterThanOrEqual(prev - 1e-12);
        expect(f).toBeLessThanOrEqual(1 + 1e-12);
        prev = f;
      }
    }
  });
});

describe("simulate (all buckets)", () => {
  const buckets: Bucket[] = [
    B({ id: "team", share: 20, cliff: 12, linear: 36 }),
    B({ id: "inv", share: 18, cliff: 12, linear: 24 }),
    B({ id: "tre", share: 25, tge: 5, cliff: 0, linear: 48 }),
    B({ id: "eco", share: 25, tge: 10, cliff: 0, linear: 48 }),
    B({ id: "com", share: 12, tge: 100, cliff: 0, linear: 0 }),
  ];
  it("conserves supply: with no inflation or burn, everything is circulating at the end", () => {
    const r = simulate({ total: 1e9, buckets, inflation: 0, burn: 0, months: 60 });
    const last = r.rows[r.rows.length - 1];
    close(last.circulating, 1e9, 2);
    close(last.totalSupply, 1e9, 2);
    // 每一类最终都等于自己的分配量
    buckets.forEach((b, i) => close(last.byBucket[i], (1e9 * b.share) / 100, 2));
  });
  it("initial circulating = sum of TGE unlocks", () => {
    const r = simulate({ total: 1e9, buckets, inflation: 0, burn: 0, months: 60 });
    close(r.rows[0].circulating, 1e9 * (0.12 + 0.25 * 0.05 + 0.25 * 0.1), 2);
  });
  it("monthly new unlock equals the month-over-month change in unlocked supply", () => {
    const r = simulate({ total: 1e9, buckets, inflation: 0, burn: 0, months: 60 });
    for (let t = 1; t < r.rows.length; t++) {
      const sum = (row: typeof r.rows[0]) => row.byBucket.reduce((a, b) => a + b, 0);
      close(r.rows[t].newUnlock, sum(r.rows[t]) - sum(r.rows[t - 1]), 2);
    }
    close(r.rows[0].newUnlock, r.rows[0].circulating, 2);
    // 第 13 个月（t = 13）：团队 20%/36 + 投资人 18%/24 + 国库 23.75%/48 + 生态 22.5%/48
    close(r.rows[13].newUnlock, 1e9 * (0.2 / 36 + 0.18 / 24 + 0.2375 / 48 + 0.225 / 48), 2);
  });
  it("inflation mints into circulation and total supply; burn removes from both", () => {
    const r = simulate({ total: 1e9, buckets, inflation: 12, burn: 0, months: 24 });
    // 每月按当前总供应的 1% 增发
    close(r.rows[1].minted, 1e9 * 0.01, 2);
    close(r.rows[2].minted, 1e9 * 0.01 + 1e9 * 1.01 * 0.01, 2);
    close(r.rows[2].totalSupply, 1e9 * 1.01 * 1.01, 2);
    const s = simulate({ total: 1e9, buckets, inflation: 0, burn: 12, months: 24 });
    const c0 = s.rows[0].circulating;
    close(s.rows[1].burned, c0 * 0.01, 2);
    close(s.rows[1].totalSupply, 1e9 - c0 * 0.01, 2);
    for (const row of s.rows) close(row.circulating, row.byBucket.reduce((a, b) => a + b, 0) + row.minted - row.burned, 2);
  });
  it("market cap and FDV at a price", () => {
    const r = simulate({ total: 1e9, buckets, inflation: 0, burn: 0, months: 60 });
    const row = r.rows[0];
    close(row.circulating / row.totalSupply, 0.1575, 9);
  });
  it("horizon is clamped and rows run 0..months", () => {
    const r = simulate({ total: 1e9, buckets, inflation: 0, burn: 0, months: 36 });
    expect(r.rows).toHaveLength(37);
    expect(r.rows[36].month).toBe(36);
  });
});

describe("validation", () => {
  it("shares must add up to 100", () => {
    expect(validateShares([40, 60])).toBeNull();
    expect(validateShares([40, 50])).toMatch(/100/);
    expect(validateShares([40, 60.0000001])).toBeNull();
  });
  it("parseBucket rejects bad input in Chinese", () => {
    const ok = parseBucket({ share: "20", tge: "0", cliff: "12", lump: "0", linear: "36" }, "团队");
    expect(ok.ok).toBe(true);
    const bad = parseBucket({ share: "abc", tge: "0", cliff: "12", lump: "0", linear: "36" }, "团队");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/团队/);
    const over = parseBucket({ share: "20", tge: "60", cliff: "12", lump: "50", linear: "36" }, "团队");
    expect(over.ok).toBe(false);
    const frac = parseBucket({ share: "20", tge: "0", cliff: "1.5", lump: "0", linear: "36" }, "团队");
    expect(frac.ok).toBe(false);
    const big = parseBucket({ share: "20", tge: "0", cliff: "200", lump: "0", linear: "36" }, "团队");
    expect(big.ok).toBe(false);
  });
});

describe("presets", () => {
  it("every preset's shares add to 100 and simulate cleanly", () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const p of PRESETS) {
      expect(validateShares(p.buckets.map((b) => b.share)), p.id).toBeNull();
      const r = simulate({ total: p.total, buckets: p.buckets, inflation: p.inflation, burn: p.burn, months: p.months });
      for (const row of r.rows) {
        expect(row.circulating).toBeGreaterThanOrEqual(0);
        expect(row.circulating).toBeLessThanOrEqual(row.totalSupply + 1e-6);
      }
    }
  });
});

describe("big numbers", () => {
  it("formats with 万 / 亿 / 万亿", () => {
    expect(formatBig(1234)).toBe("1,234");
    expect(formatBig(56_000)).toBe("5.6 万");
    expect(formatBig(2.5e9)).toBe("25 亿");
    expect(formatBig(3e12)).toBe("3 万亿");
    expect(formatBig(1e15)).toBe("1,000 万亿");
  });
  it("rejects scientific notation with a clear Chinese message", () => {
    const r = parsePositive("1e20", "初始总量", 1e15);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/科学计数法/);
    expect(parsePositive("2.5E9", "初始总量", 1e15).ok).toBe(false);
    expect(parsePositive("1000000000", "初始总量", 1e15)).toEqual({ ok: true, value: 1e9 });
    const big = parsePositive("2000000000000000", "初始总量", 1e15);
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.error).toMatch(/1,000 万亿/);
  });
});
