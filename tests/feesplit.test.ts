import { describe, it, expect } from "vitest";
import { split, PRESETS, parseShare, parseBase, parseRate } from "../src/widgets/feesplit/feesplit";

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe("split", () => {
  it("Uniswap v3 0.30% pool after the fee switch: 1/6 to the protocol, all burned", () => {
    const r = split({ mode: "trade", base: 1e9, rate: 0.3, protocolShare: 100 / 6, holderShare: 100, frontFee: 0 });
    close(r.fees, 3e6);
    close(r.revenue, 5e5);
    close(r.supplySide, 2.5e6);
    close(r.holders, 5e5);
    close(r.treasury, 0);
    close(r.userCost, 3e6);
  });
  it("lending: interest × reserve factor", () => {
    // 借出 10 亿、年利率 5%、储备因子 15%：利息 5,000 万，协议 750 万，存款人 4,250 万
    const r = split({ mode: "lend", base: 1e9, rate: 5, protocolShare: 15, holderShare: 0, frontFee: 0.25 });
    close(r.fees, 5e7);
    close(r.revenue, 7.5e6);
    close(r.supplySide, 4.25e7);
    close(r.holders, 0);
    close(r.treasury, 7.5e6);
    close(r.frontend, 0); // 借贷模式不收前端费
  });
  it("the frontend fee is extra and is not part of the protocol's fees", () => {
    const r = split({ mode: "trade", base: 1e8, rate: 0.3, protocolShare: 0, holderShare: 0, frontFee: 0.25 });
    close(r.fees, 3e5);
    close(r.frontend, 2.5e5);
    close(r.userCost, 5.5e5);
    close(r.revenue, 0);
  });
  it("LP + treasury + holders always add up to the fees (random inputs)", () => {
    let lcg = 7;
    const rnd = () => ((lcg = (lcg * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 500; i++) {
      const inp = {
        mode: (rnd() < 0.5 ? "trade" : "lend") as "trade" | "lend",
        base: rnd() * 1e10, rate: rnd() * 20, protocolShare: rnd() * 100, holderShare: rnd() * 100, frontFee: rnd(),
      };
      const r = split(inp);
      expect(r.supplySide + r.treasury + r.holders).toBeCloseTo(r.fees, 4);
      expect(r.holders).toBeLessThanOrEqual(r.revenue + 1e-6);
      expect(r.userCost).toBeCloseTo(r.fees + r.frontend, 4);
      for (const v of [r.fees, r.revenue, r.supplySide, r.holders, r.treasury, r.frontend]) expect(v).toBeGreaterThanOrEqual(0);
    }
  });
  it("every preset satisfies the identity", () => {
    for (const p of PRESETS) {
      const r = split(p.inputs);
      close(r.supplySide + r.treasury + r.holders, r.fees);
    }
  });
});

describe("parsing", () => {
  it("shares accept percentages and fractions", () => {
    expect(parseShare("15", "协议分成")).toEqual({ ok: true, value: 15 });
    const r = parseShare("1/6", "协议分成");
    expect(r.ok).toBe(true);
    if (r.ok) close(r.value, 100 / 6);
    expect(parseShare("1/0", "协议分成").ok).toBe(false);
    expect(parseShare("120", "协议分成").ok).toBe(false);
    expect(parseShare("7/6", "协议分成").ok).toBe(false);
    expect(parseShare("abc", "协议分成").ok).toBe(false);
    expect(parseShare("", "协议分成").ok).toBe(false);
  });
  it("base and rate ranges", () => {
    expect(parseBase("1,000,000")).toEqual({ ok: true, value: 1e6 });
    expect(parseBase("-5").ok).toBe(false);
    expect(parseBase("1e20").ok).toBe(false);
    expect(parseRate("0.3", "费率", 0, 10)).toEqual({ ok: true, value: 0.3 });
    const r = parseRate("50", "费率", 0, 10);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/费率/);
  });
});
