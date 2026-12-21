import { describe, it, expect } from "vitest";
import {
  nakamotoP, exactP, catchUpFromBehind, monteCarlo, minConfirmations, validateInputs,
} from "../src/widgets/catchup/catchup";

// 白皮书第 11 节给出的数值表（中本聪用 C 程序算出，保留 7 位小数）。
const WP_Q01: [number, number][] = [
  [0, 1.0], [1, 0.2045873], [2, 0.0509779], [3, 0.0131722], [4, 0.0034552], [5, 0.0009137],
  [6, 0.0002428], [7, 0.0000647], [8, 0.0000173], [9, 0.0000046], [10, 0.0000012],
];
const WP_Q03: [number, number][] = [
  [0, 1.0], [5, 0.1773523], [10, 0.0416605], [15, 0.0101008], [20, 0.0024804], [25, 0.0006132],
  [30, 0.0001522], [35, 0.0000379], [40, 0.0000095], [45, 0.0000024], [50, 0.0000006],
];
// 白皮书“要让 P < 0.1%，需要多少确认”表。
const WP_MIN: [number, number][] = [
  [0.1, 5], [0.15, 8], [0.2, 11], [0.25, 15], [0.3, 24], [0.35, 41], [0.4, 89], [0.45, 340],
];

describe("nakamotoP（白皮书第 11 节公式：泊松 + 赌徒破产）", () => {
  it("reproduces the whitepaper table for q = 0.1", () => {
    for (const [z, p] of WP_Q01) expect(Math.abs(nakamotoP(0.1, z) - p), `z=${z}`).toBeLessThan(5e-8);
  });
  it("reproduces the whitepaper table for q = 0.3", () => {
    for (const [z, p] of WP_Q03) expect(Math.abs(nakamotoP(0.3, z) - p), `z=${z}`).toBeLessThan(5e-8);
  });
  it("reproduces the 'P < 0.1%' table", () => {
    for (const [q, z] of WP_MIN) expect(minConfirmations(q, 0.001, nakamotoP), `q=${q}`).toBe(z);
  });
  it("is 1 when the attacker has at least half the hash power", () => {
    expect(nakamotoP(0.5, 6)).toBe(1);
    expect(nakamotoP(0.6, 100)).toBe(1);
  });
  it("is 0 for an attacker with no hash power (z ≥ 1)", () => {
    expect(nakamotoP(0, 1)).toBe(0);
    expect(nakamotoP(0, 6)).toBe(0);
  });
  it("decreases as z grows (q < 0.5)", () => {
    for (let z = 1; z < 30; z++) expect(nakamotoP(0.3, z + 1)).toBeLessThan(nakamotoP(0.3, z));
  });
});

describe("catchUpFromBehind（赌徒破产：落后 z 块，最终追平的概率）", () => {
  it("is (q/p)^z", () => {
    expect(catchUpFromBehind(0.25, 3)).toBeCloseTo((0.25 / 0.75) ** 3, 14);
    expect(catchUpFromBehind(0.1, 0)).toBe(1);
  });
  it("is 1 when q ≥ p", () => {
    expect(catchUpFromBehind(0.5, 10)).toBe(1);
    expect(catchUpFromBehind(0.7, 10)).toBe(1);
  });
});

describe("exactP（不用泊松近似：攻击者块数服从负二项分布）", () => {
  it("matches independently computed values", () => {
    // python3：1 − Σ_{m<z} C(m+z−1, m)(p^z q^m − q^z p^m)
    expect(exactP(0.1, 1)).toBeCloseTo(0.2, 10);
    expect(exactP(0.1, 6)).toBeCloseTo(0.0005914, 7);
    expect(exactP(0.3, 6)).toBeCloseTo(0.1564496, 7);
    expect(exactP(0.3, 10)).toBeCloseTo(0.0651067, 7);
  });
  it("is somewhat larger than the whitepaper's Poisson approximation", () => {
    for (const z of [2, 6, 10]) expect(exactP(0.1, z)).toBeGreaterThan(nakamotoP(0.1, z));
  });
  it("is 1 when q ≥ 0.5, and stays finite for large z", () => {
    expect(exactP(0.5, 6)).toBe(1);
    const v = exactP(0.45, 400);
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(0.01);
  });
});

describe("monteCarlo（逐块模拟攻击者与诚实链的比赛）", () => {
  it("is reproducible for a seed", () => {
    expect(monteCarlo(0.3, 5, 2000, 7)).toEqual(monteCarlo(0.3, 5, 2000, 7));
  });
  it("agrees with the exact formula within sampling error", () => {
    const r = monteCarlo(0.3, 5, 20000, 1);
    expect(r.trials).toBe(20000);
    const p = exactP(0.3, 5);
    const se = Math.sqrt((p * (1 - p)) / 20000);
    expect(Math.abs(r.successes / r.trials - p)).toBeLessThan(4 * se);
  });
  it("always succeeds when q ≥ 0.5", () => {
    const r = monteCarlo(0.55, 6, 300, 3);
    expect(r.successes).toBe(300);
  });
});

describe("validateInputs（非法输入给中文提示）", () => {
  it("accepts normal values", () => {
    expect(validateInputs(0.1, 6)).toBeNull();
    expect(validateInputs(0.5, 400)).toBeNull();
  });
  it("rejects q outside [0, 1), z outside 1–400, non-integers and NaN", () => {
    for (const [q, z] of [[-0.1, 6], [1, 6], [NaN, 6], [0.1, 0], [0.1, 401], [0.1, 2.5], [0.1, NaN]] as [number, number][]) {
      expect(validateInputs(q, z), `${q},${z}`).toMatch(/[\u4e00-\u9fa5]/);
    }
  });
});
