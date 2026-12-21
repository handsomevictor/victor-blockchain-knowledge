import { describe, it, expect } from "vitest";
import {
  binom, tailAtLeast, attackProb, stuckProb, minEntities, tradeoff, parseCount, parsePct, humanProb, ratioText, PRESETS,
} from "../src/widgets/multisig/multisig";

// 穷举：n 把钥匙，前 k 把归同一个运营者（要么一起被攻破/离线，要么都没事），其余各自独立。
// 逐个枚举所有 2^(1 + n − k) 种状态，把“被攻破的钥匙数 ≥ need”的概率加起来。
function brute(n: number, need: number, p: number, k: number): number {
  const rest = n - k;
  let total = 0;
  for (let g = 0; g <= 1; g++) {
    const pg = g ? p : 1 - p;
    for (let mask = 0; mask < 1 << rest; mask++) {
      let cnt = g ? k : 0;
      let pr = pg;
      for (let i = 0; i < rest; i++) {
        if (mask & (1 << i)) { cnt++; pr *= p; } else pr *= 1 - p;
      }
      if (cnt >= need) total += pr;
    }
  }
  return total;
}

describe("binom / tailAtLeast", () => {
  it("binomial coefficients are exact for small values", () => {
    expect(binom(9, 5)).toBe(126);
    expect(binom(19, 13)).toBe(27132);
    expect(binom(15, 11)).toBe(1365);
    expect(binom(5, 0)).toBe(1);
    expect(binom(5, 6)).toBe(0);
  });
  it("P(X ≥ m) matches a hand calculation: n = 4, m = 3, p = 0.1", () => {
    // C(4,3)·0.1³·0.9 + 0.1⁴ = 0.0036 + 0.0001 = 0.0037
    expect(tailAtLeast(4, 3, 0.1)).toBeCloseTo(0.0037, 12);
  });
  it("edge cases: m ≤ 0 is certain, m > n is impossible, p = 0 / 1", () => {
    expect(tailAtLeast(5, 0, 0.3)).toBe(1);
    expect(tailAtLeast(5, 6, 0.3)).toBe(0);
    expect(tailAtLeast(5, 2, 0)).toBe(0);
    expect(tailAtLeast(5, 5, 1)).toBe(1);
  });
  it("agrees with brute-force enumeration (independent keys, k = 1)", () => {
    for (const [n, m] of [[4, 3], [5, 2], [9, 5], [12, 8], [13, 9]] as const) {
      for (const p of [0.01, 0.05, 0.2, 0.5, 0.9]) {
        expect(tailAtLeast(n, m, p)).toBeCloseTo(brute(n, m, p, 1), 12);
      }
    }
  });
});

describe("attackProb with one operator holding k keys", () => {
  it("k = 1 is the plain binomial tail", () => {
    expect(attackProb({ n: 9, m: 5, p: 0.05, k: 1 })).toBeCloseTo(tailAtLeast(9, 5, 0.05), 14);
  });
  it("agrees with brute-force enumeration for correlated keys", () => {
    for (const [n, m, k] of [[9, 5, 4], [9, 5, 5], [12, 8, 3], [5, 2, 2], [4, 3, 2]] as const) {
      for (const p of [0.01, 0.1, 0.3]) {
        expect(attackProb({ n, m, p, k })).toBeCloseTo(brute(n, m, p, k), 12);
      }
    }
  });
  it("when one operator holds ≥ m keys, the attack probability is at least p", () => {
    // Ronin 2022：Sky Mavis 自己 4 把 + 替 Axie DAO 代签 1 把 = 5，正好够 5/9
    const pr = attackProb({ n: 9, m: 5, p: 0.01, k: 5 });
    expect(pr).toBeGreaterThanOrEqual(0.01);
    expect(pr).toBeLessThan(0.0101);
  });
  it("concentration makes things much worse than the independence assumption", () => {
    const indep = attackProb({ n: 9, m: 5, p: 0.01, k: 1 });
    const conc = attackProb({ n: 9, m: 5, p: 0.01, k: 5 });
    expect(indep).toBeCloseTo(1.17e-8, 9); // 约 126·0.01⁵
    expect(conc / indep).toBeGreaterThan(1e5);
  });
});

describe("stuckProb (liveness): ≥ n − m + 1 offline means fewer than m can sign", () => {
  it("is the binomial tail at n − m + 1", () => {
    expect(stuckProb({ n: 19, m: 13, q: 0.05, k: 1 })).toBeCloseTo(tailAtLeast(19, 7, 0.05), 14);
  });
  it("agrees with brute force for correlated keys", () => {
    for (const [n, m, k] of [[9, 5, 4], [12, 8, 3], [4, 3, 2]] as const) {
      for (const q of [0.02, 0.2]) {
        expect(stuckProb({ n, m, q, k })).toBeCloseTo(brute(n, n - m + 1, q, k), 12);
      }
    }
  });
  it("m = n gets stuck whenever any key is offline", () => {
    expect(stuckProb({ n: 3, m: 3, q: 0.1, k: 1 })).toBeCloseTo(1 - 0.9 ** 3, 12);
  });
});

describe("minEntities", () => {
  it("counts how many independent parties an attacker must break", () => {
    expect(minEntities(9, 5, 1)).toBe(5);
    expect(minEntities(9, 5, 4)).toBe(2);
    expect(minEntities(9, 5, 5)).toBe(1);
    expect(minEntities(19, 13, 1)).toBe(13);
    expect(minEntities(5, 2, 1)).toBe(2);
  });
});

describe("tradeoff curve", () => {
  it("raising the threshold lowers attack risk and raises stuck risk", () => {
    const rows = tradeoff(9, 0.05, 0.05, 1);
    expect(rows).toHaveLength(9);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].attack).toBeLessThanOrEqual(rows[i - 1].attack + 1e-15);
      expect(rows[i].stuck).toBeGreaterThanOrEqual(rows[i - 1].stuck - 1e-15);
    }
  });
});

describe("presets", () => {
  it("contain the bridges discussed in the text with valid thresholds", () => {
    const ids = PRESETS.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["ronin", "harmony", "wormhole", "liquid", "hyperliquid"]));
    for (const p of PRESETS) {
      expect(p.m).toBeGreaterThanOrEqual(1);
      expect(p.m).toBeLessThanOrEqual(p.n);
      expect(p.k).toBeGreaterThanOrEqual(1);
      expect(p.k).toBeLessThanOrEqual(p.n);
    }
    const hl = PRESETS.find((p) => p.id === "hyperliquid")!;
    expect([hl.n, hl.m]).toEqual([4, 3]); // 超过 2/3 的权重：4 个里要 3 个
    const wh = PRESETS.find((p) => p.id === "wormhole")!;
    expect([wh.n, wh.m]).toEqual([19, 13]);
  });
});

describe("input parsing (Chinese error messages)", () => {
  it("accepts whole numbers in range", () => {
    expect(parseCount(" 9 ", 1, 100, "签名者数")).toEqual({ ok: true, value: 9 });
  });
  it("rejects empty, decimals, and out-of-range values", () => {
    expect(parseCount("", 1, 100, "签名者数")).toMatchObject({ ok: false });
    expect(parseCount("2.5", 1, 100, "签名者数")).toMatchObject({ ok: false });
    expect(parseCount("abc", 1, 100, "签名者数")).toMatchObject({ ok: false });
    const r = parseCount("101", 1, 100, "签名者数");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/1 到 100/);
  });
  it("parses percentages", () => {
    expect(parsePct("1", "概率")).toEqual({ ok: true, value: 0.01 });
    expect(parsePct("0.5%", "概率")).toEqual({ ok: true, value: 0.005 });
    expect(parsePct("120", "概率")).toMatchObject({ ok: false });
    expect(parsePct("-1", "概率")).toMatchObject({ ok: false });
  });
});

describe("humanProb", () => {
  it("writes probabilities in plain words", () => {
    expect(humanProb(0)).toBe("0");
    expect(humanProb(1)).toBe("约 100%");
    expect(humanProb(0.05)).toBe("约 5.0%");
    expect(humanProb(0.5)).toBe("约 50%");
    expect(humanProb(0.001)).toBe("约 1/1,000");
    expect(humanProb(2.6e-22)).toBe("约 2.6×10⁻²²");
    expect(humanProb(9.96e-8)).toBe("约 1.0×10⁻⁷");
  });

  it("never shows a positive probability that underflows as 0", () => {
    expect(humanProb(1e-310)).toBe("小于 10⁻³⁰⁰");
    expect(humanProb(Number.MIN_VALUE)).toBe("小于 10⁻³⁰⁰");
    expect(humanProb(2e-300)).toBe("约 2.0×10⁻³⁰⁰");
    // 100 把钥匙全要、每把 0.01%：真实概率 10⁻⁴⁰⁰ > 0，超出双精度范围，也不能算成 0
    const tiny = attackProb({ n: 100, m: 100, k: 1, p: 1e-4 });
    expect(tiny).toBeGreaterThan(0);
    expect(humanProb(tiny)).toBe("小于 10⁻³⁰⁰");
    expect(humanProb(attackProb({ n: 100, m: 100, k: 1, p: 0 }))).toBe("0");
  });
});

describe("ratioText", () => {
  it("compares the correlated and independent attack probabilities", () => {
    expect(ratioText(0.01, 0.0099)).toBe(" 1 倍左右（差别不大）");
    expect(ratioText(0.05, 0.01)).toBe(" 5.0 倍");
    expect(ratioText(0.01, 1.2e-8)).toBe(" 约 8.3×10⁵ 倍");
    expect(ratioText(0.01, 0)).toBe("无穷多倍");
    expect(ratioText(0, 0)).toBe("（两者都是 0）");
  });
  it("does not print NaN when the independent probability underflows", () => {
    expect(ratioText(1e-4, Number.MIN_VALUE)).toBe(" 超过 10³⁰⁰ 倍");
    expect(ratioText(Number.MIN_VALUE, Number.MIN_VALUE)).toBe("多少倍算不出来（两者都小于 10⁻³⁰⁰）");
  });
});
