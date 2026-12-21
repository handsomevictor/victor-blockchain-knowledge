import { describe, it, expect } from "vitest";
import { parseStakes, nakamoto, cumulativeShares, THRESHOLDS, PRESETS, MAX_ENTRIES } from "../src/widgets/nakamoto/nakamoto";

const third = THRESHOLDS.find((t) => t.id === "third")!;
const half = THRESHOLDS.find((t) => t.id === "half")!;
const twoThirds = THRESHOLDS.find((t) => t.id === "twothirds")!;
const fifth = THRESHOLDS.find((t) => t.id === "fifth")!;

/** 独立的暴力检查：最少几个验证者（任意组合，不限于最大的）合计“严格超过”阈值。小数组才用。 */
function bruteForce(stakes: number[], num: number, den: number): number | null {
  const n = stakes.length;
  const total = stakes.reduce((a, b) => a + b, 0);
  let best: number | null = null;
  for (let mask = 1; mask < 1 << n; mask++) {
    let s = 0, k = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) { s += stakes[i]; k++; }
    if (s * den > total * num && (best === null || k < best)) best = k;
  }
  return best;
}

describe("parseStakes", () => {
  it("accepts commas, Chinese commas, spaces and newlines", () => {
    const r = parseStakes("10, 20，30\n40  50");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.stakes).toEqual([10, 20, 30, 40, 50]);
  });
  it("rejects empty input in Chinese", () => {
    const r = parseStakes("  ");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fa5]/);
  });
  it("rejects non-numbers, negatives and infinities", () => {
    for (const s of ["10, abc", "10, -5", "1e999", "NaN", "10,,20"]) {
      const r = parseStakes(s);
      expect(r.ok, s).toBe(false);
    }
  });
  it("rejects all-zero stakes", () => {
    expect(parseStakes("0 0 0").ok).toBe(false);
  });
  it("drops zero entries but keeps the rest", () => {
    const r = parseStakes("0, 5, 0, 7");
    expect(r.ok && r.stakes).toEqual([5, 7]);
  });
  it("rejects too many entries", () => {
    expect(parseStakes(Array(MAX_ENTRIES + 1).fill("1").join(" ")).ok).toBe(false);
  });
});

describe("nakamoto coefficient", () => {
  it("27 equal validators: exactly 1/3 is not enough, so 10; 1/2 → 14; 2/3 → 19", () => {
    const eq = Array(27).fill(1);
    expect(nakamoto(eq, third).count).toBe(10);
    expect(nakamoto(eq, half).count).toBe(14);
    expect(nakamoto(eq, twoThirds).count).toBe(19);
  });
  it("one validator with a majority", () => {
    expect(nakamoto([60, 20, 20], third).count).toBe(1);
    expect(nakamoto([60, 20, 20], twoThirds).count).toBe(2);
  });
  it("exact with decimals (0.1 × 27 equal stakes)", () => {
    expect(nakamoto(Array(27).fill(0.1), third).count).toBe(10);
  });
  it("order of input does not matter", () => {
    const a = [5, 1, 9, 3, 7, 2];
    expect(nakamoto(a, third).count).toBe(nakamoto([...a].reverse(), third).count);
  });
  it("matches brute force on random small sets (greedy by size is optimal)", () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let trial = 0; trial < 200; trial++) {
      const n = 1 + Math.floor(rnd() * 9);
      const st = Array.from({ length: n }, () => 1 + Math.floor(rnd() * 50));
      for (const t of [third, half, twoThirds, fifth]) {
        expect(nakamoto(st, t).count, `${st} ${t.id}`).toBe(bruteForce(st, t.num, t.den));
      }
    }
  });
  it("reports the share the top-k actually reach", () => {
    const r = nakamoto([40, 30, 20, 10], half);
    expect(r.count).toBe(2);
    expect(r.share).toBeCloseTo(0.7, 10);
  });
});

describe("cumulativeShares", () => {
  it("is sorted, increasing and ends at 1", () => {
    const c = cumulativeShares([1, 3, 2, 4]);
    expect(c[0]).toBeCloseTo(0.4);
    expect(c[c.length - 1]).toBeCloseTo(1);
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
  });
});

describe("presets (self-sampled snapshots)", () => {
  it("every preset has positive stakes, a date, a method and no identifiers", () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const p of PRESETS) {
      expect(p.stakes.length, p.id).toBeGreaterThan(0);
      expect(p.stakes.every((x) => Number.isFinite(x) && x > 0), p.id).toBe(true);
      expect(p.asOf, p.id).toMatch(/^2026-12/);
      expect(p.method.length, p.id).toBeGreaterThan(10);
      expect(p.unit.length, p.id).toBeGreaterThan(0);
      // 只存数字，不存地址、公钥、节点 ID
      expect(JSON.stringify(p)).not.toMatch(/0x[0-9a-fA-F]{8,}|NodeID|valoper|[1-9A-HJ-NP-Za-km-z]{32,}/);
    }
  });
  it("preset coefficients stay consistent with the counts quoted in the text", () => {
    const get = (id: string) => PRESETS.find((p) => p.id === id)!;
    expect(get("hyperliquid").stakes).toHaveLength(27);
    expect(nakamoto(get("hyperliquid").stakes, third).count).toBe(3);
    expect(nakamoto(get("hyperliquid-entity").stakes, third).count).toBe(1);
    expect(nakamoto(get("solana").stakes, third).count).toBe(18);
    expect(nakamoto(get("solana").stakes, fifth).count).toBe(8);
    expect(nakamoto(get("cosmoshub").stakes, third).count).toBe(3);
    expect(nakamoto(get("sui").stakes, third).count).toBe(17);
    expect(nakamoto(get("tron27").stakes, third).count).toBe(10);
    expect(nakamoto(get("bnb21").stakes, third).count).toBe(8);
    expect(nakamoto(get("aptos").stakes, third).count).toBe(13);
    expect(nakamoto(get("near").stakes, third).count).toBe(9);
    expect(nakamoto(get("avalanche").stakes, third).count).toBe(29);
  });
});
