import { describe, expect, it } from "vitest";
import { PRESETS, parsePct, payout, seats, verdict } from "../src/widgets/payoutrun/payoutrun";

describe("payoutrun：先到先得与按比例分", () => {
  it("现金够：想走的都拿到，没走的也没亏", () => {
    expect(payout({ cash: 60, recover: 100, runners: 40 })).toEqual({ served: 40, stuck: 0, left: 60, leftEach: 100, prorata: 100, loss: 0 });
    expect(verdict({ cash: 60, recover: 100, runners: 40 })).toBe("想走的 40 人今天都拿到 100。没走的 60 人也没有亏：借出去的钱收得回来。");
  });
  it("钱借光了但收得回：要等，不会亏", () => {
    expect(payout({ cash: 5, recover: 100, runners: 40 })).toEqual({ served: 5, stuck: 35, left: 95, leftEach: 100, prorata: 100, loss: 0 });
    expect(verdict({ cash: 5, recover: 100, runners: 40 })).toBe("排在最前面的 5 人今天拿到 100，另外 35 人今天取不出，要等借款还回来。账上没有窟窿，等到最后每人仍是 100。");
  });
  it("有窟窿：先跑的拿全额，损失推给后面的人", () => {
    expect(payout({ cash: 30, recover: 40, runners: 40 })).toEqual({ served: 30, stuck: 10, left: 70, leftEach: 40, prorata: 58, loss: 4200 });
    expect(verdict({ cash: 30, recover: 40, runners: 40 })).toBe("排在最前面的 30 人今天拿到 100，剩下的 70 人平均只能分到 40。如果一开始就按比例分，每人都是 58。两种分法的总损失都是 4200，跑得快只是把它推给了后面的人。");
  });
  it("现金没用完又有窟窿：剩下的现金归没走的人", () => {
    // 现金 50 人份，20 人走；剩 30 人份现金 3000 ＋ 50 人份 × 40 = 2000，80 人分，每人 62.5
    expect(payout({ cash: 50, recover: 40, runners: 20 })).toEqual({ served: 20, stuck: 0, left: 80, leftEach: 62.5, prorata: 70, loss: 3000 });
    expect(verdict({ cash: 50, recover: 40, runners: 20 })).toBe("去取的 20 人今天都拿到 100，剩下的 80 人平均只能分到 62.5。如果一开始就按比例分，每人都是 70。两种分法的总损失都是 3000，跑得快只是把它推给了后面的人。");
  });
  it("没有现金、没有人跑、全部是现金", () => {
    expect(verdict({ cash: 0, recover: 50, runners: 30 })).toBe("一点现金都没有，今天谁也取不出。最后每人只能分到 50，总损失 5000。");
    expect(verdict({ cash: 0, recover: 100, runners: 30 })).toBe("一点现金都没有，今天谁也取不出，要等借款还回来。账上没有窟窿，等到最后每人仍是 100。");
    expect(verdict({ cash: 20, recover: 50, runners: 0 })).toBe("今天没有人取款，窟窿还没有显出来。真要分，每人只能拿到 60，总损失 4000。");
    expect(verdict({ cash: 20, recover: 100, runners: 0 })).toBe("今天没有人取款。账上没有窟窿，每人都是 100。");
    expect(verdict({ cash: 100, recover: 0, runners: 100 })).toBe("想走的 100 人今天都拿到 100，池子清空，没有人亏。");
    expect(payout({ cash: 100, recover: 0, runners: 100 }).leftEach).toBeNull();
  });
  it("参数网格：钱守恒，人数守恒，先跑的不比按比例分差", () => {
    for (let cash = 0; cash <= 100; cash += 5) for (let recover = 0; recover <= 100; recover += 5) for (let runners = 0; runners <= 100; runners += 5) {
      const o = payout({ cash, recover, runners });
      const pool = cash * 100 + (100 - cash) * recover;
      expect(o.served * 100 + o.left * (o.leftEach ?? 0)).toBeCloseTo(pool, 6);
      expect(pool + o.loss).toBe(10_000);
      expect(o.served + o.left).toBe(100);
      expect(o.served + o.stuck).toBe(runners);
      if (o.leftEach !== null) expect(o.leftEach).toBeLessThanOrEqual(o.prorata + 1e-9);
      const v = verdict({ cash, recover, runners });
      expect(v).not.toMatch(/NaN|null|undefined|Infinity/);
      expect(/只能/.test(v)).toBe(o.loss > 0);
    }
  });
  it("座位图：前面拿到钱，接着是没取到的，最后是没去排队的", () => {
    const s = seats({ cash: 30, recover: 40, runners: 40 });
    expect(s).toHaveLength(100);
    expect(s.filter((x) => x === "paid")).toHaveLength(30);
    expect(s.slice(30, 40).every((x) => x === "stuck")).toBe(true);
    expect(s.slice(40).every((x) => x === "stay")).toBe(true);
  });
  it("输入检查：空、非数、越界、小数都给中文提示", () => {
    expect(parsePct("40", "今天去取的人")).toEqual({ ok: true, value: 40 });
    expect(parsePct(" 0 ", "现金")).toEqual({ ok: true, value: 0 });
    expect(parsePct("100", "现金")).toEqual({ ok: true, value: 100 });
    for (const bad of ["", "abc", "-1", "101", "3.5", "1e2"]) expect(parsePct(bad, "现金")).toEqual({ ok: false, error: "“现金”要填 0 到 100 的整数。" });
  });
  it("预设就是正文写的三种情形", () => {
    expect(PRESETS.map((p) => [p.label, p.cash, p.recover, p.runners])).toEqual([
      ["现金够", 60, 100, 40], ["钱都借出去了", 5, 100, 40], ["账上有窟窿", 30, 40, 40],
    ]);
  });
});
