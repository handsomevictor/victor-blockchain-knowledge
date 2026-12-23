import { describe, it, expect } from "vitest";
import {
  chanceLine,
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

describe("chanceLine (the sentence under the table)", () => {
  const tail = "确认数每加 1，概率大约再乘以一个小于 1 的数（指数下降）。";
  it("is a complete sentence for small, middling, large and zero probabilities", () => {
    expect(chanceLine(0.001)).toBe("按精确公式，这样的攻击平均约 1,000 次里成功 1 次。" + tail);
    expect(chanceLine(0.4)).toBe("按精确公式，这样的攻击成功的可能约 40%，相当常见。" + tail);
    expect(chanceLine(0.627)).toBe("按精确公式，这样的攻击成功的可能约 63%，比失败还常见。" + tail);
    expect(chanceLine(1e-60)).toBe("按精确公式，这样的攻击成功的机会不到十亿分之一。" + tail);
    expect(chanceLine(0)).toBe("攻击者没有算力，追不上。");
  });
  it("tiny probabilities stay positive and never read as no hash power", () => {
    expect(exactP(0.1, 32) / 7.800376845561604e-16).toBeCloseTo(1, 6);
    const wrong: string[] = [];
    for (let q = 1; q < 50; q++) for (let z = 1; z <= 400; z++) {
      const p = exactP(q / 100, z);
      if (z <= 60 && !(p > 0)) wrong.push(`zero ${q}% ${z}`);
      if (chanceLine(p, q / 100).includes("没有算力")) wrong.push(`text ${q}% ${z}`);
    }
    expect(wrong).toEqual([]);
  });
  it("the whitepaper formula is also right when tiny (reference: 80-digit arithmetic)", () => {
    expect(nakamotoP(0.1, 32) / 3.6477426301132e-19).toBeCloseTo(1, 6);
    expect(nakamotoP(0.3, 50) / 5.9029538880344e-7).toBeCloseTo(1, 6);
    expect(nakamotoP(0.45, 60)).toBeCloseTo(0.2278874194583656, 10);
    for (let q = 1; q < 50; q++) for (let z = 1; z <= 60; z++) expect(nakamotoP(q / 100, z), `${q}% ${z}`).toBeGreaterThan(0);
  });
  it("switches wording at one in a billion", () => {
    expect(chanceLine(2e-9)).toContain("平均约 500,000,000 次里成功 1 次");
    expect(chanceLine(5e-10)).toContain("不到十亿分之一");
  });
  it("never leaves a gap over the whole parameter grid", () => {
    for (let q = 1; q < 50; q++) for (const z of [1, 2, 3, 6, 30, 60]) expect(chanceLine(exactP(q / 100, z), q / 100), `${q}% ${z}`).toMatch(/(次里成功 1 次|常见|不到十亿分之一)。/);
  });
});
