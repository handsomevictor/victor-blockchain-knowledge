import { describe, it, expect } from "vitest";
import { validate, solve, dist, notes, lossShare, DEFAULTS, type Params } from "../src/widgets/spreadrisk/spreadrisk";

const P = (o: Partial<Params> = {}): Params => ({ ...DEFAULTS, ...o });
// 不共用实现的算法：枚举每个协议“出事/不出事”的所有组合
function brute(p: Params) {
  const s = (p.p * p.shared), q = s >= 1 ? 0 : (p.p - s) / (1 - s), out = Array(p.n + 1).fill(0);
  for (let m = 0; m < 2 ** p.n; m++) { const k = m.toString(2).replace(/0/g, "").length; out[k] += (1 - s) * q ** k * (1 - q) ** (p.n - k); }
  out[p.n] += s;
  return out;
}

describe("distribution of the number of failures", () => {
  it.each([[1, 0], [2, 0], [5, 0], [10, 0], [5, 0.3], [10, 0.5], [4, 1]])("n = %i, shared = %f matches full enumeration", (n, shared) => {
    const p = P({ n, shared, p: 0.07 }), a = dist(p), b = brute(p);
    expect(a).toHaveLength(n + 1);
    a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 12));
    expect(a.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
  });
  it("p = 0 and p = 1", () => {
    expect(dist(P({ n: 3, p: 0 }))).toEqual([1, 0, 0, 0]);
    expect(dist(P({ n: 3, p: 1 }))).toEqual([0, 0, 0, 1]);
    expect(dist(P({ n: 3, p: 1, shared: 1 }))).toEqual([0, 0, 0, 1]);
  });
});

describe("results", () => {
  it("24.8 formula: 1 − (1 − p)^n; expected loss does not depend on n", () => {
    const one = solve(P({ n: 1 })), ten = solve(P({ n: 10 }));
    expect(one.any).toBeCloseTo(0.05, 12);
    expect(ten.any).toBeCloseTo(1 - 0.95 ** 10, 12); // 40.13%
    expect(one.expected).toBeCloseTo(500, 9);
    expect(ten.expected).toBeCloseTo(500, 9);
    expect(ten.each).toBe(1000);
    expect(ten.half).toBeCloseTo([5, 6, 7, 8, 9, 10].reduce((s, k) => s + [252, 210, 120, 45, 10, 1][k - 5] * 0.05 ** k * 0.95 ** (10 - k), 0), 12);
    expect(one.half).toBeCloseTo(0.05, 12);
    expect(ten.sd).toBeCloseTo(one.sd / Math.sqrt(10), 9); // 独立时标准差按 √n 缩小
  });
  it("shared risk keeps each protocol's own probability but brings the tail back", () => {
    const a = solve(P({ n: 10, shared: 0 })), b = solve(P({ n: 10, shared: 0.5 })), c = solve(P({ n: 10, shared: 1 }));
    for (const x of [a, b, c]) expect(x.expected).toBeCloseTo(500, 9);
    expect(a.half).toBeLessThan(b.half);
    expect(b.half).toBeLessThan(c.half);
    expect(c.any).toBeCloseTo(0.05, 12);
    expect(c.half).toBeCloseTo(0.05, 12);
  });
  it("grid: probabilities in range, mean from the distribution equals p × money", () => {
    for (const n of [1, 2, 7, 20]) for (const p of [0, 0.01, 0.2, 1]) for (const shared of [0, 0.4, 1]) {
      const x = P({ n, p, shared }), r = solve(x), d = dist(x);
      expect(d.reduce((s, q, k) => s + q * k * (x.money / n), 0)).toBeCloseTo(p * x.money, 6);
      for (const v of [r.any, r.half]) { expect(v).toBeGreaterThanOrEqual(-1e-12); expect(v).toBeLessThanOrEqual(1 + 1e-12); }
      expect(r.half).toBeLessThanOrEqual(r.any + 1e-12);
    }
  });
});

describe("sentences", () => {
  it("default: 10 protocols, independent", () => {
    expect(notes(P({ n: 10 }))).toEqual([
      "每个协议放 1,000 元，任何一个出事，就亏掉这 1,000 元。",
      "一年内至少一个出事的概率约 40.1%；只放一个协议时是 5.0%。出事变得更常见。",
      "亏掉一半或更多的概率约 0.0064%；只放一个协议时是 5.0%。大亏变得更少见。",
      "平均每年亏 500 元，和放几个协议无关。分散改变的是“怎样亏”，不是“平均亏多少”。",
    ]);
  });
  it("one protocol: nothing to compare", () => {
    expect(notes(P({ n: 1 }))).toEqual([
      "10,000 元全放在一个协议里，它出事就全部亏掉。",
      "一年内出事的概率是 5.0%，平均每年亏 500 元。",
    ]);
  });
  it("two protocols: losing one is already half", () => {
    const t = notes(P({ n: 2 }));
    expect(t[2]).toBe("亏掉一半或更多的概率约 9.8%；只放一个协议时是 5.0%。两个里坏一个就是一半，所以这一项反而更高。");
  });
  it("fully shared: spreading does nothing", () => {
    const t = notes(P({ n: 10, shared: 1 }));
    expect(t[1]).toBe("一年内至少一个出事的概率约 5.0%；只放一个协议时是 5.0%。两者一样：它们总是一起出事。");
    expect(t[2]).toBe("亏掉一半或更多的概率约 5.0%；只放一个协议时是 5.0%。两者一样：分散没有起作用。");
  });
  it("very likely failures without shared risk: near-certain, not “always together”", () => {
    const t = notes(P({ n: 10, p: 0.9999 }));
    expect(t[1]).toBe("一年内至少一个出事的概率约 100.0%；只放一个协议时是 100.0%。两者都接近必然。");
    expect(t[2]).toBe("亏掉一半或更多的概率约 100.0%；只放一个协议时是 100.0%。两者都接近必然，分散帮不上忙。");
    const s = notes(P({ n: 10, p: 0.9999, shared: 1 })); // 共同风险 100%：原因是“一起”，不是“必然”
    expect(s[1]).toContain("两者一样：它们总是一起出事。"); expect(s[2]).toContain("两者一样：分散没有起作用。");
    for (const p of [0.9, 0.9996, 0.99999]) for (const shared of [0, 0.5, 0.9]) expect(notes(P({ n: 20, p, shared }))[1], `${p} ${shared}`).not.toContain("总是一起出事");
  });
  it("an odd count at exactly 50% ties by coincidence: say so without blaming shared risk", () => {
    for (const n of [3, 5, 7]) expect(notes(P({ n, p: 0.5 }))[2]).toBe("亏掉一半或更多的概率约 50.0%；只放一个协议时是 50.0%。两者一样：在这个概率下，分散没有减少大亏。");
  });
  it("tiny probabilities are not written as strings of zeros or exponents", () => {
    const t = notes(P({ n: 20, p: 0.001 }));
    expect(t[2]).toBe("亏掉一半或更多的概率不到 0.0001%；只放一个协议时是 0.1%。大亏变得更少见。");
    expect(notes(P({ n: 10, p: 1e-8 })).slice(1, 3)).toEqual([
      "一年内至少一个出事的概率不到 0.0001%；只放一个协议时也不到 0.0001%。两者都极小。",
      "亏掉一半或更多的概率不到 0.0001%；只放一个协议时也不到 0.0001%。两者都极小。",
    ]);
    expect(notes(P({ n: 1, p: 1e-8 }))[1]).toBe("一年内出事的概率不到 0.0001%，平均每年亏不到 0.01 元。");
    for (const p of [1e-9, 1e-7, 1e-6, 1e-4]) for (const n of [1, 3, 20]) expect(notes(P({ n, p })).join("")).not.toMatch(/e-|0\.00000/);
  });
  it("p = 0 and p = 1", () => {
    expect(notes(P({ n: 5, p: 0 }))[1]).toBe("按这个假设，没有一个会出事。真实世界里不要假设概率是 0。");
    expect(notes(P({ n: 5, p: 1 }))[1]).toBe("按这个假设，每一个都会出事，分散没有用。");
  });
  it("direction words match the numbers over a grid", () => {
    for (const n of [2, 3, 5, 10, 20]) for (const p of [0.01, 0.05, 0.2, 0.5, 0.8]) for (const shared of [0, 0.3, 0.7, 1]) {
      const x = P({ n, p, shared }), r = solve(x), t = notes(x);
      if (t[1].includes("更常见")) expect(r.any).toBeGreaterThan(p); else expect(Math.abs(r.any - p)).toBeLessThan(1e-3);
      if (t[2].includes("更少见")) expect(r.half).toBeLessThan(p);
      else if (t[2].includes("更高")) expect(r.half).toBeGreaterThan(p);
      else expect(Math.abs(r.half - p)).toBeLessThan(1e-3);
    }
  });
});

describe("loss share label", () => {
  it("share of the principal, never wider than a few characters", () => {
    expect([lossShare(0, 10), lossShare(1, 10), lossShare(1, 3), lossShare(2, 3), lossShare(20, 20), lossShare(1, 20)]).toEqual(["不亏", "亏 10%", "亏 33%", "亏 67%", "亏 100%", "亏 5%"]);
  });
});

describe("input checks", () => {
  it.each([
    [{ n: 0 }, "协议个数要是 1 到 20 之间的整数。"], [{ n: 21 }, "协议个数要是 1 到 20 之间的整数。"], [{ n: 2.5 }, "协议个数要是 1 到 20 之间的整数。"],
    [{ p: -0.01 }, "出事概率要在 0% 到 100% 之间。"], [{ p: 1.01 }, "出事概率要在 0% 到 100% 之间。"], [{ p: NaN }, "出事概率要在 0% 到 100% 之间。"],
    [{ money: 0 }, "本金要在 1 到 1,000,000,000 之间。"], [{ money: 2e9 }, "本金要在 1 到 1,000,000,000 之间。"],
    [{ shared: 1.1 }, "共同风险要在 0% 到 100% 之间。"],
  ] as const)("%o", (o, msg) => expect(validate(P(o))).toBe(msg));
  it("limits themselves are fine", () => { for (const o of [{ n: 1 }, { n: 20 }, { p: 0 }, { p: 1 }, { money: 1 }, { money: 1e9 }, { shared: 0 }, { shared: 1 }]) expect(validate(P(o))).toBeNull(); });
});
