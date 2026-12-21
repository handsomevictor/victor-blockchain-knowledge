import { describe, it, expect } from "vitest";
import {
  points, weightOf, allocate, gini, makeAddresses, parseRuleNumber, DEFAULT_RULES, type Addr, type Rules,
} from "../src/widgets/airdrop/airdrop";

const close = (a: number, b: number, d = 6) => expect(a).toBeCloseTo(b, d);

// 手工小数据：两个真实用户 + 一个 4 地址的女巫簇
const small: Addr[] = [
  { id: 1, tx: 50, volume: 10000, months: 10, cluster: null, sybil: false },
  { id: 2, tx: 10, volume: 1000, months: 3, cluster: null, sybil: false },
  { id: 3, tx: 5, volume: 200, months: 2, cluster: "F1", sybil: true },
  { id: 4, tx: 5, volume: 200, months: 2, cluster: "F1", sybil: true },
  { id: 5, tx: 5, volume: 200, months: 2, cluster: "F1", sybil: true },
  { id: 6, tx: 5, volume: 200, months: 2, cluster: "F1", sybil: true },
];
const R = (over: Partial<Rules> = {}): Rules => ({
  minTx: 0, minVolume: 0, minMonths: 0, curve: "linear", capPct: 100, clusterMode: "none", ...over,
});

describe("points and weight curves", () => {
  it("points = tx + 10 × active months + volume / 100", () => {
    expect(points({ tx: 50, volume: 10000, months: 10 })).toBe(250);
    expect(points({ tx: 5, volume: 200, months: 2 })).toBe(27);
  });
  it("curves", () => {
    expect(weightOf(100, "equal")).toBe(1);
    expect(weightOf(100, "linear")).toBe(100);
    expect(weightOf(100, "sqrt")).toBe(10);
    close(weightOf(100, "log"), Math.log(101));
  });
});

describe("gini", () => {
  it("matches hand-computed values", () => {
    close(gini([1, 1, 1, 1]), 0);
    close(gini([0, 0, 0, 1]), 0.75);
    close(gini([1, 2, 3]), 8 / 36);
    close(gini([]), 0);
    close(gini([5]), 0);
  });
  it("is between 0 and (n−1)/n", () => {
    let s = 3;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let k = 0; k < 200; k++) {
      const n = 1 + Math.floor(rnd() * 30);
      const xs = Array.from({ length: n }, () => rnd() * 100);
      const g = gini(xs);
      expect(g).toBeGreaterThanOrEqual(-1e-12);
      expect(g).toBeLessThanOrEqual((n - 1) / n + 1e-12);
    }
  });
});

describe("allocate", () => {
  it("linear, no rules: proportional to points, total conserved", () => {
    const r = allocate(small, R(), 1_000_000);
    // 点数 250、50、27×4 = 408
    close(r.perAddress.get(1)!, (1e6 * 250) / 408, 4);
    close(r.perAddress.get(3)!, (1e6 * 27) / 408, 4);
    close(r.toReal + r.toSybil + r.returned, 1e6, 4);
    close(r.returned, 0, 6);
    close(r.toSybil, (1e6 * 108) / 408, 4);
    expect(r.recipients).toBe(6);
  });
  it("equal split: everyone eligible gets the same", () => {
    const r = allocate(small, R({ curve: "equal" }), 600);
    for (const a of small) close(r.perAddress.get(a.id)!, 100, 9);
  });
  it("thresholds exclude addresses", () => {
    const r = allocate(small, R({ minMonths: 3 }), 1000);
    expect(r.recipients).toBe(2);
    close(r.toSybil, 0);
    close(r.perAddress.get(1)!, (1000 * 250) / 300, 6);
    expect(r.perAddress.get(3) ?? 0).toBe(0);
  });
  it("cluster merge: a cluster counts as one recipient with summed tx/volume and max months", () => {
    // 合并后簇：tx 20、金额 800、月数 2 → 20 + 20 + 8 = 48
    const r = allocate(small, R({ clusterMode: "merge" }), 348);
    expect(r.recipients).toBe(3);
    close(r.toSybil, 48, 6);
    close(r.perAddress.get(1)!, 250, 6);
    // 簇的份额平均记到 4 个地址上
    close(r.perAddress.get(3)!, 12, 6);
  });
  it("cluster drop removes the whole cluster", () => {
    const r = allocate(small, R({ clusterMode: "drop" }), 300);
    close(r.toSybil, 0);
    expect(r.recipients).toBe(2);
    close(r.toReal, 300, 6);
  });
  it("sqrt rewards splitting unless clusters are merged", () => {
    const split = allocate(small, R({ curve: "sqrt" }), 1e6).toSybil;
    const lin = allocate(small, R({ curve: "linear" }), 1e6).toSybil;
    const merged = allocate(small, R({ curve: "sqrt", clusterMode: "merge" }), 1e6).toSybil;
    expect(split).toBeGreaterThan(lin);
    expect(merged).toBeLessThan(split);
  });
  it("cap: nobody gets more than cap, excess is redistributed, total conserved", () => {
    const r = allocate(small, R({ capPct: 30 }), 1000);
    for (const v of r.perAddress.values()) expect(v).toBeLessThanOrEqual(300 + 1e-6);
    close(r.perAddress.get(1)!, 300, 6);
    close(r.toReal + r.toSybil + r.returned, 1000, 6);
    close(r.returned, 0, 6);
    // 剩下 700 按 50 : 27 : 27 : 27 : 27 分，地址 2 拿 700 × 50/158 ≈ 221.5 < 300，不再触顶
    close(r.perAddress.get(2)!, (700 * 50) / 158, 6);
  });
  it("cap so tight that the pool cannot be fully distributed returns the rest", () => {
    const r = allocate(small, R({ capPct: 10 }), 1000);
    for (const v of r.perAddress.values()) close(v, 100, 6);
    close(r.returned, 400, 6);
  });
  it("nobody eligible → everything returned", () => {
    const r = allocate(small, R({ minTx: 1000 }), 1000);
    expect(r.recipients).toBe(0);
    close(r.returned, 1000);
    close(r.gini, 0);
  });
  it("conservation and cap hold on the generated dataset under random rules", () => {
    const data = makeAddresses();
    let s = 5;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const curves = ["equal", "linear", "sqrt", "log"] as const;
    const modes = ["none", "merge", "drop"] as const;
    for (let k = 0; k < 300; k++) {
      const rules = R({
        minTx: Math.floor(rnd() * 20), minVolume: Math.floor(rnd() * 2000), minMonths: Math.floor(rnd() * 6),
        curve: curves[Math.floor(rnd() * 4)], capPct: 0.5 + rnd() * 99.5, clusterMode: modes[Math.floor(rnd() * 3)],
      });
      const r = allocate(data, rules, 1e6);
      close(r.toReal + r.toSybil + r.returned, 1e6, 3);
      expect(r.returned).toBeGreaterThanOrEqual(-1e-6);
      expect(r.maxRecipient).toBeLessThanOrEqual((1e6 * rules.capPct) / 100 + 1e-6);
      expect(r.gini).toBeGreaterThanOrEqual(-1e-9);
      expect(r.gini).toBeLessThan(1);
    }
  });
});

describe("dataset and defaults", () => {
  it("is deterministic and mixes real users with sybil farms", () => {
    const a = makeAddresses(), b = makeAddresses();
    expect(a).toEqual(b);
    expect(a.filter((x) => x.sybil).length).toBeGreaterThan(10);
    expect(a.filter((x) => !x.sybil).length).toBeGreaterThan(30);
    // 至少有一个没被识别成簇的女巫（检测不完美），和一个被误判成簇的真实用户组
    expect(a.some((x) => x.sybil && x.cluster === null)).toBe(true);
    expect(a.some((x) => !x.sybil && x.cluster !== null)).toBe(true);
  });
  it("default rules run", () => {
    const r = allocate(makeAddresses(), DEFAULT_RULES, 1e6);
    close(r.toReal + r.toSybil + r.returned, 1e6, 3);
  });
  it("parseRuleNumber gives Chinese errors", () => {
    expect(parseRuleNumber("12", "最少交易次数", 0, 1000)).toEqual({ ok: true, value: 12 });
    const e = parseRuleNumber("-3", "最少交易次数", 0, 1000);
    expect(e.ok).toBe(false);
    if (!e.ok) expect(e.error).toMatch(/最少交易次数/);
    expect(parseRuleNumber("abc", "单地址上限", 0.1, 100).ok).toBe(false);
    expect(parseRuleNumber("", "单地址上限", 0.1, 100).ok).toBe(false);
    expect(parseRuleNumber("0.05", "单地址上限", 0.1, 100).ok).toBe(false);
  });
});
