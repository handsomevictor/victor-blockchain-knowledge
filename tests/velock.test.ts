import { describe, it, expect } from "vitest";
import {
  MAX_LOCK_DAYS, MAX_LOCK_WEEKS, vePower, powerCurve, allocateEmissions, bribeDeal, parseAmount, parseWeeks, parsePercents,
} from "../src/widgets/velock/velock";

const close = (a: number, b: number, d = 6) => expect(a).toBeCloseTo(b, d);

describe("vePower (Curve-style linear decay)", () => {
  it("constants: max time is 4 × 365 days; locks are whole weeks, at most 208", () => {
    expect(MAX_LOCK_DAYS).toBe(1460);
    expect(MAX_LOCK_WEEKS).toBe(208);
  });
  it("power = amount × remaining days / 1460", () => {
    close(vePower(1000, 208, 0), (1000 * 208 * 7) / 1460); // ≈ 997.26：锁满也略小于 1000
    close(vePower(1000, 52, 0), (1000 * 364) / 1460); // 锁 1 年 ≈ 249.3
    close(vePower(1000, 104, 0), (1000 * 728) / 1460);
  });
  it("decays linearly to zero at unlock", () => {
    const p0 = vePower(1000, 100, 0);
    for (let w = 0; w < 100; w++) close(vePower(1000, 100, w) - vePower(1000, 100, w + 1), p0 / 100);
    close(vePower(1000, 100, 100), 0);
    close(vePower(1000, 100, 150), 0);
  });
  it("is proportional to amount", () => {
    close(vePower(3000, 80, 10), 3 * vePower(1000, 80, 10));
  });
  it("powerCurve samples weekly from 0 to the lock length", () => {
    const c = powerCurve(500, 10);
    expect(c).toHaveLength(11);
    close(c[0], vePower(500, 10, 0));
    close(c[10], 0);
  });
});

describe("allocateEmissions", () => {
  it("splits emissions in proportion to votes and conserves the total", () => {
    const r = allocateEmissions([100, 300, 600], 1_000_000);
    close(r[0], 100_000);
    close(r[1], 300_000);
    close(r[2], 600_000);
  });
  it("conserves for random votes; zero votes → zero emissions", () => {
    let s = 9;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let k = 0; k < 300; k++) {
      const v = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => (rnd() < 0.2 ? 0 : rnd() * 1e6));
      const e = allocateEmissions(v, 123456);
      const sum = e.reduce((a, b) => a + b, 0);
      if (v.some((x) => x > 0)) close(sum, 123456, 4);
      v.forEach((x, i) => { if (x === 0) expect(e[i]).toBe(0); });
    }
    expect(allocateEmissions([0, 0], 1000)).toEqual([0, 0]);
  });
});

describe("bribeDeal", () => {
  it("computes the briber's cost, the extra emissions bought and the ratio", () => {
    // 其他人给目标池 100 万票，全场 1,000 万票；你有 100 万票全投目标池；每票贿赂 0.02 美元
    // 本周排放 100 万枚，价格 0.5 美元
    const d = bribeDeal({ othersToTarget: 1e6, othersTotal: 1e7, yourVotes: 1e6, bribePerVote: 0.02, emission: 1e6, price: 0.5 });
    close(d.bribePaid, 2e4);
    close(d.emissionWithout, 1e6 * (1e6 / 1e7));
    close(d.emissionWith, 1e6 * (2e6 / 1.1e7));
    close(d.extraEmission, d.emissionWith - d.emissionWithout);
    close(d.extraValue, d.extraEmission * 0.5);
    close(d.valuePerDollar, d.extraValue / d.bribePaid);
  });
  it("zero bribe → ratio is reported as null", () => {
    const d = bribeDeal({ othersToTarget: 0, othersTotal: 100, yourVotes: 10, bribePerVote: 0, emission: 1000, price: 1 });
    expect(d.valuePerDollar).toBeNull();
  });
});

describe("parsers", () => {
  it("amount", () => {
    expect(parseAmount("1000")).toEqual({ ok: true, value: 1000 });
    expect(parseAmount("1,000")).toEqual({ ok: true, value: 1000 });
    expect(parseAmount("0").ok).toBe(false);
    expect(parseAmount("abc").ok).toBe(false);
  });
  it("weeks: integer 1..208", () => {
    expect(parseWeeks("52")).toEqual({ ok: true, value: 52 });
    expect(parseWeeks("0").ok).toBe(false);
    expect(parseWeeks("209").ok).toBe(false);
    expect(parseWeeks("3.5").ok).toBe(false);
  });
  it("percents must add up to at most 100", () => {
    expect(parsePercents(["50", "30", "20"])).toEqual({ ok: true, value: [50, 30, 20] });
    expect(parsePercents(["50", "", "0"])).toEqual({ ok: true, value: [50, 0, 0] });
    const e = parsePercents(["70", "40"]);
    expect(e.ok).toBe(false);
    if (!e.ok) expect(e.error).toMatch(/100/);
    expect(parsePercents(["-5", "10"]).ok).toBe(false);
  });
});
