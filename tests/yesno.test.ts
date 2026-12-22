import { describe, it, expect } from "vitest";
import {
  newMarket, submit, settle, toBookSide, yesPrice, feeUnits, audit, explainFill, SCENARIOS, UNIT, validateOrder, depth,
  type Market, type Action, type Fill,
} from "../src/widgets/yesno/yesno";

// 小工具：一个空市场，几个人各有 cash（美元）与成对份额
const mk = (who: Record<string, { cash?: number; yes?: number; no?: number }>, feeRate = 0): Market =>
  newMarket(Object.fromEntries(Object.entries(who).map(([k, v]) => [k, { cash: v.cash ?? 0, yes: v.yes ?? 0, no: v.no ?? 0 }])), feeRate);
const go = (m: Market, who: string, action: Action, cents: number, qty: number) => {
  const r = submit(m, { who, action, cents, qty });
  if (!r.ok) throw new Error(r.error);
  return r;
};
const usd = (u: number) => u / UNIT;

describe("price complement: buying No at p is selling Yes at 1 − p", () => {
  it("maps the four actions onto one Yes book", () => {
    expect(toBookSide("buyYes", 62)).toEqual({ side: "bid", yesCents: 62 });
    expect(toBookSide("sellNo", 38)).toEqual({ side: "bid", yesCents: 62 });
    expect(toBookSide("sellYes", 62)).toEqual({ side: "ask", yesCents: 62 });
    expect(toBookSide("buyNo", 38)).toEqual({ side: "ask", yesCents: 62 });
  });
  it("complement is an involution for every tick", () => {
    for (let c = 1; c <= 99; c++) {
      expect(yesPrice("buyNo", c)).toBe(100 - c);
      expect(yesPrice("buyNo", yesPrice("buyNo", c))).toBe(c);
      expect(yesPrice("sellYes", c)).toBe(c);
    }
  });
});

describe("three ways to match", () => {
  it("buy Yes meets sell Yes: shares change hands, vault unchanged", () => {
    const m = mk({ a: { yes: 100, no: 100 }, b: { cash: 100 } });
    go(m, "a", "sellYes", 62, 50);
    const r = go(m, "b", "buyYes", 62, 50);
    expect(r.fills.map((f) => f.kind)).toEqual(["transfer"]);
    expect(m.vault).toBe(100 * UNIT);
    expect(m.accounts.b.yes).toBe(50);
    expect(m.accounts.a.yes).toBe(50);
    expect(usd(m.accounts.b.cash)).toBeCloseTo(100 - 31, 9);
    expect(usd(m.accounts.a.cash)).toBeCloseTo(31, 9);
  });
  it("buy No meets sell No: also a transfer", () => {
    const m = mk({ a: { yes: 10, no: 10 }, b: { cash: 100 } });
    go(m, "a", "sellNo", 40, 10);
    const r = go(m, "b", "buyNo", 40, 10);
    expect(r.fills.map((f) => f.kind)).toEqual(["transfer"]);
    expect(m.accounts.b.no).toBe(10);
    expect(usd(m.accounts.a.cash)).toBeCloseTo(4, 9);
    expect(m.vault).toBe(10 * UNIT);
  });
  it("buy Yes meets buy No: 1 dollar is locked and a new pair is minted", () => {
    const m = mk({ a: { cash: 100 }, b: { cash: 100 } });
    go(m, "a", "buyNo", 38, 100);
    const r = go(m, "b", "buyYes", 62, 100);
    expect(r.fills.map((f) => f.kind)).toEqual(["mint"]);
    expect(m.vault).toBe(100 * UNIT);
    expect(m.accounts.b.yes).toBe(100);
    expect(m.accounts.a.no).toBe(100);
    expect(usd(m.accounts.b.cash)).toBeCloseTo(38, 9);
    expect(usd(m.accounts.a.cash)).toBeCloseTo(62, 9);
  });
  it("sell Yes meets sell No: a pair is merged and 1 dollar is released", () => {
    const m = mk({ a: { yes: 100 }, b: { no: 100 } });
    expect(m.vault).toBe(100 * UNIT);
    go(m, "a", "sellYes", 62, 40);
    const r = go(m, "b", "sellNo", 38, 40);
    expect(r.fills.map((f) => f.kind)).toEqual(["merge"]);
    expect(m.vault).toBe(60 * UNIT);
    expect(usd(m.accounts.a.cash)).toBeCloseTo(24.8, 9);
    expect(usd(m.accounts.b.cash)).toBeCloseTo(15.2, 9);
  });
  it("both sides of every fill pay complementary prices that add up to 1", () => {
    const m = newMarket(SCENARIOS.start.accounts, 0);
    for (const o of SCENARIOS.start.orders) go(m, o.who, o.action, o.cents, o.qty);
    const r = go(m, "你", "buyYes", 70, 400);
    expect(r.fills.length).toBeGreaterThan(2);
    for (const f of r.fills) expect(f.yesCents + f.noCents).toBe(100);
  });
});

describe("price-time priority and price improvement", () => {
  it("best price first, then earliest; taker pays the resting price", () => {
    const m = mk({ a: { yes: 50, no: 50 }, b: { yes: 50, no: 50 }, c: { cash: 100 }, d: { cash: 200 } });
    go(m, "a", "sellYes", 64, 50);
    go(m, "b", "sellYes", 62, 20);
    go(m, "c", "buyNo", 38, 30); // 等于在 62 卖是，晚于 b
    const r = go(m, "d", "buyYes", 65, 60);
    expect(r.fills.map((f) => [f.maker, f.yesCents, f.qty])).toEqual([["b", 62, 20], ["c", 62, 30], ["a", 64, 10]]);
    expect(usd(m.accounts.d.cash)).toBeCloseTo(200 - (0.62 * 50 + 0.64 * 10), 9);
    expect(m.orders.find((o) => o.who === "a")!.left).toBe(40);
  });
  it("sell orders hit the highest bid first", () => {
    const m = mk({ a: { cash: 100 }, b: { yes: 30, no: 30 }, c: { yes: 60, no: 60 } });
    go(m, "a", "buyYes", 55, 20);
    go(m, "b", "sellNo", 42, 30); // 等于在 58 买是
    const r = go(m, "c", "sellYes", 50, 40);
    expect(r.fills.map((f) => [f.maker, f.yesCents, f.qty, f.kind])).toEqual([["b", 58, 30, "merge"], ["a", 55, 10, "transfer"]]);
  });
  it("orders that do not cross rest on the book", () => {
    const m = mk({ a: { cash: 100 }, b: { cash: 100 } });
    go(m, "a", "buyNo", 38, 10);
    const r = go(m, "b", "buyYes", 61, 10);
    expect(r.fills).toEqual([]);
    expect(r.resting).toBe(10);
    expect(m.orders.length).toBe(2);
    const d = depth(m);
    expect(d.bestBid).toBe(61);
    expect(d.bestAsk).toBe(62);
  });
  it("depth lists the best price first on both sides, earliest first at the same price", () => {
    const m = newMarket(SCENARIOS.start.accounts, 0);
    for (const o of SCENARIOS.start.orders) go(m, o.who, o.action, o.cents, o.qty);
    const d = depth(m);
    expect(d.asks.map((o) => [o.who, o.yesCents])).toEqual([["甲", 62], ["乙", 62], ["丙", 64], ["乙", 65]]);
    expect(d.bids.map((o) => [o.who, o.yesCents])).toEqual([["丁", 60], ["丙", 59], ["丁", 57]]);
    expect(d.bestAsk).toBe(62);
    expect(d.bestBid).toBe(60);
  });
  it("never trades with yourself: matching stops and the rest is cancelled", () => {
    const m = mk({ a: { yes: 50, no: 50 }, me: { cash: 100, yes: 20, no: 20 } });
    go(m, "a", "sellYes", 60, 5);
    go(m, "me", "sellYes", 61, 10);
    go(m, "a", "sellYes", 62, 5);
    const r = go(m, "me", "buyYes", 65, 20);
    expect(r.fills.map((f) => f.qty)).toEqual([5]);
    expect(r.resting).toBe(0);
    expect(r.cancelled).toBe(15);
    expect(m.orders.filter((o) => o.who === "me").length).toBe(1);
  });
});

describe("balances", () => {
  it("rejects orders beyond free cash or shares, counting open orders as reserved", () => {
    const m = mk({ me: { cash: 10, yes: 5, no: 5 } });
    expect(submit(m, { who: "me", action: "buyYes", cents: 50, qty: 21 }).ok).toBe(false);
    go(m, "me", "buyYes", 50, 12); // 占用 6 美元
    const r = submit(m, { who: "me", action: "buyNo", cents: 41, qty: 10 }); // 需 4.1，只剩 4
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("可用");
    expect(submit(m, { who: "me", action: "buyNo", cents: 40, qty: 10 }).ok).toBe(true);
    expect(submit(m, { who: "me", action: "sellYes", cents: 90, qty: 6 }).ok).toBe(false);
    go(m, "me", "sellYes", 90, 3);
    expect(submit(m, { who: "me", action: "sellYes", cents: 91, qty: 3 }).ok).toBe(false);
    expect(submit(m, { who: "me", action: "sellYes", cents: 91, qty: 2 }).ok).toBe(true);
  });
  it("sells need the right kind of share", () => {
    const m = mk({ me: { yes: 5 }, z: { no: 5 } });
    const r = submit(m, { who: "me", action: "sellNo", cents: 50, qty: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("否");
  });
  it("a rejected order leaves the market untouched", () => {
    const m = mk({ me: { cash: 1 } });
    const before = JSON.stringify(m);
    submit(m, { who: "me", action: "buyYes", cents: 99, qty: 1000 });
    expect(JSON.stringify(m)).toBe(before);
  });
  it("buy orders need room for the taker fee too", () => {
    const m = mk({ me: { cash: 5 } }, 0.05);
    expect(submit(m, { who: "me", action: "buyYes", cents: 50, qty: 10 }).ok).toBe(false);
    const free = mk({ me: { cash: 5 } }, 0);
    expect(submit(free, { who: "me", action: "buyYes", cents: 50, qty: 10 }).ok).toBe(true);
  });
  it("validates price and size with Chinese messages", () => {
    expect(validateOrder(0, 10)).toMatch(/价格/);
    expect(validateOrder(100, 10)).toMatch(/价格/);
    expect(validateOrder(50.5, 10)).toMatch(/价格/);
    expect(validateOrder(50, 0)).toMatch(/数量/);
    expect(validateOrder(50, 1.5)).toMatch(/数量/);
    expect(validateOrder(50, 100_001)).toMatch(/数量/);
    expect(validateOrder(NaN, 10)).toMatch(/价格/);
    expect(validateOrder(1, 1)).toBeNull();
    expect(validateOrder(99, 100_000)).toBeNull();
  });
});

describe("taker fee C × rate × p × (1 − p)", () => {
  it("matches the table in the Polymarket docs (100 shares, rate 0.05)", () => {
    for (const [c, f] of [[50, 1.25], [30, 1.05], [70, 1.05], [10, 0.45], [90, 0.45], [20, 0.8], [35, 1.1375]] as const)
      expect(usd(feeUnits(100, c, 0.05))).toBeCloseTo(f, 9);
    expect(usd(feeUnits(100, 50, 0.01))).toBeCloseTo(0.25, 9);
    expect(feeUnits(100, 50, 0)).toBe(0);
  });
  it("only the taker pays, whichever way the pair is formed", () => {
    const m = mk({ a: { cash: 100 }, b: { cash: 100 } }, 0.05);
    go(m, "a", "buyNo", 40, 100);
    const r = go(m, "b", "buyYes", 60, 100);
    expect(usd(r.fee)).toBeCloseTo(1.2, 9);
    expect(usd(m.accounts.b.cash)).toBeCloseTo(100 - 60 - 1.2, 9);
    expect(usd(m.accounts.a.cash)).toBeCloseTo(60, 9);
    expect(usd(m.fees)).toBeCloseTo(1.2, 9);
  });
  it("sellers have the fee taken from the proceeds", () => {
    const m = mk({ a: { cash: 100 }, b: { yes: 100, no: 100 } }, 0.05);
    go(m, "a", "buyYes", 50, 100);
    go(m, "b", "sellYes", 50, 100);
    expect(usd(m.accounts.b.cash)).toBeCloseTo(50 - 1.25, 9);
  });
});

describe("conservation: money and pairs", () => {
  // 固定编号的伪随机数，跑几百笔随机订单
  const rng = (n: number) => () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648);
  it("holds after hundreds of random orders, with and without fees", () => {
    for (const fee of [0, 0.05]) for (const run of [1, 2, 3, 4]) {
      const r = rng(run * 7919);
      const m = newMarket({ a: { cash: 500, yes: 200, no: 200 }, b: { cash: 500, yes: 100, no: 0 }, c: { cash: 500, yes: 0, no: 100 }, d: { cash: 500, yes: 0, no: 0 } }, fee);
      const money0 = Object.values(m.accounts).reduce((s, a) => s + a.cash, 0) + m.vault;
      const kinds = new Set<string>();
      let fills: Fill[] = [];
      for (let i = 0; i < 600; i++) {
        const who = "abcd"[Math.floor(r() * 4)];
        const action = (["buyYes", "buyNo", "sellYes", "sellNo"] as const)[Math.floor(r() * 4)];
        const yes = 40 + Math.floor(r() * 21);
        const cents = action.endsWith("No") ? 100 - yes : yes;
        const res = submit(m, { who, action, cents, qty: 1 + Math.floor(r() * 30) });
        if (res.ok) { fills = fills.concat(res.fills); res.fills.forEach((f) => kinds.add(f.kind)); }
        const a = audit(m);
        expect(a.yesTotal).toBe(a.noTotal);
        expect(m.vault).toBe(a.yesTotal * UNIT);
        expect(a.cashTotal + m.vault + m.fees).toBe(money0);
        for (const x of Object.values(m.accounts)) { expect(x.cash).toBeGreaterThanOrEqual(0); expect(x.yes).toBeGreaterThanOrEqual(0); expect(x.no).toBeGreaterThanOrEqual(0); }
        const d = depth(m);
        if (d.bestBid !== null && d.bestAsk !== null) expect(d.bestBid).toBeLessThan(d.bestAsk);
      }
      expect([...kinds].sort()).toEqual(["merge", "mint", "transfer"]);
      expect(fills.length).toBeGreaterThan(100);
      const minted = fills.filter((f) => f.kind === "mint").reduce((s, f) => s + f.qty, 0);
      const merged = fills.filter((f) => f.kind === "merge").reduce((s, f) => s + f.qty, 0);
      expect(m.vault).toBe((300 + minted - merged) * UNIT);
    }
  });
  it("refuses starting accounts whose Yes and No totals differ", () => {
    expect(() => newMarket({ a: { cash: 1, yes: 5, no: 4 } }, 0)).toThrow();
  });
});

describe("settlement", () => {
  const setup = () => {
    const m = mk({ a: { cash: 100 }, b: { cash: 100 }, c: { cash: 10 } });
    go(m, "a", "buyNo", 38, 100);
    go(m, "b", "buyYes", 62, 100);
    go(m, "c", "buyYes", 10, 5);
    return m;
  };
  it("winning shares redeem for 1, losing for 0, the vault empties, open orders are cancelled", () => {
    const y = setup(); settle(y, 100);
    expect(usd(y.accounts.b.cash)).toBeCloseTo(138, 9);
    expect(usd(y.accounts.a.cash)).toBeCloseTo(62, 9);
    const n = setup(); settle(n, 0);
    expect(usd(n.accounts.b.cash)).toBeCloseTo(38, 9);
    expect(usd(n.accounts.a.cash)).toBeCloseTo(162, 9);
    for (const m of [y, n]) {
      expect(m.vault).toBe(0);
      expect(m.orders).toEqual([]);
      expect(audit(m)).toMatchObject({ yesTotal: 0, noTotal: 0 });
      expect(usd(audit(m).cashTotal)).toBeCloseTo(210, 9);
    }
  });
  it("can settle at a price in between (50/50 or last fair price)", () => {
    const m = setup(); settle(m, 64);
    expect(usd(m.accounts.b.cash)).toBeCloseTo(38 + 64, 9);
    expect(usd(m.accounts.a.cash)).toBeCloseTo(62 + 36, 9);
    expect(m.vault).toBe(0);
  });
  it("rejects orders after settlement", () => {
    const m = setup(); settle(m, 100);
    const r = submit(m, { who: "a", action: "buyYes", cents: 50, qty: 1 });
    expect(r.ok).toBe(false);
  });
});

describe("fees add up across several fills", () => {
  it("result.fee = sum of the fills' fees = what the taker paid = the fee pot", () => {
    const m = mk({ a: { yes: 50, no: 50 }, b: { cash: 100 }, c: { yes: 50, no: 50 }, me: { cash: 200 } }, 0.05);
    go(m, "a", "sellYes", 60, 40);
    go(m, "b", "buyNo", 38, 30);
    go(m, "c", "sellYes", 65, 20);
    const r = go(m, "me", "buyYes", 70, 90);
    expect(r.fills.map((f) => usd(f.fee))).toEqual([0.05 * 40 * 0.6 * 0.4, 0.05 * 30 * 0.62 * 0.38, 0.05 * 20 * 0.65 * 0.35].map((x) => expect.closeTo(x, 9)));
    const total = 0.48 + 0.3534 + 0.2275;
    expect(usd(r.fee)).toBeCloseTo(total, 9);
    expect(usd(m.fees)).toBeCloseTo(total, 9);
    expect(usd(m.accounts.me.cash)).toBeCloseTo(200 - (24 + 18.6 + 13) - total, 9);
    go(m, "a", "buyNo", 50, 10);
    const r2 = go(m, "me", "buyYes", 50, 10); // 手续费池累计两张单子，result.fee 只算这一张
    expect(usd(r2.fee)).toBeCloseTo(0.125, 9);
    expect(usd(m.fees)).toBeCloseTo(total + 0.125, 9);
  });
});

describe("audit totals are really summed from the accounts", () => {
  it("counts cash, Yes and No separately (hand-made, deliberately unequal numbers)", () => {
    const m = mk({ a: {} });
    m.accounts = { a: { cash: 3, yes: 10, no: 1 }, b: { cash: 40, yes: 200, no: 20 }, c: { cash: 500, yes: 3000, no: 300 } };
    expect(audit(m)).toEqual({ cashTotal: 543, yesTotal: 3210, noTotal: 321 });
  });
});

describe("explanations: whole sentences, for either side as the taker", () => {
  const one = (rest: [Action, number], take: [Action, number]) => {
    const m = mk({ 甲: { cash: 100, yes: 50, no: 50 }, 你: { cash: 100, yes: 50, no: 50 } });
    go(m, "甲", rest[0], rest[1], 7);
    const r = go(m, "你", take[0], take[1], 7);
    expect(r.fills.length).toBe(1);
    return explainFill(r.fills[0]);
  };
  it("transfer of Yes", () => {
    expect(one(["sellYes", 62], ["buyYes", 62])).toBe("转手 7 份“是”：甲卖给你，每份 0.62，金库不变。");
    expect(one(["buyYes", 62], ["sellYes", 62])).toBe("转手 7 份“是”：你卖给甲，每份 0.62，金库不变。");
  });
  it("transfer of No shows the No price first", () => {
    expect(one(["sellNo", 40], ["buyNo", 40])).toBe("转手 7 份“否”：甲卖给你，每份 0.40（等于“是” 0.60），金库不变。");
    expect(one(["buyNo", 40], ["sellNo", 40])).toBe("转手 7 份“否”：你卖给甲，每份 0.40（等于“是” 0.60），金库不变。");
  });
  it("mint", () => {
    expect(one(["buyNo", 38], ["buyYes", 62])).toBe("铸造 7 对：你出 0.62 拿“是”，甲出 0.38 拿“否”，每对合计 1 美元进金库。");
    expect(one(["buyYes", 62], ["buyNo", 38])).toBe("铸造 7 对：甲出 0.62 拿“是”，你出 0.38 拿“否”，每对合计 1 美元进金库。");
  });
  it("merge", () => {
    expect(one(["sellNo", 38], ["sellYes", 62])).toBe("合并 7 对：你交出“是”得 0.62，甲交出“否”得 0.38，每对从金库放出 1 美元。");
    expect(one(["sellYes", 62], ["sellNo", 38])).toBe("合并 7 对：甲交出“是”得 0.62，你交出“否”得 0.38，每对从金库放出 1 美元。");
  });
  it("error messages give the needed and the free amounts in that order", () => {
    const m = mk({ me: { cash: 10, yes: 5, no: 3 }, z: { no: 2 } });
    const err = (a: Action, c: number, q: number) => { const r = submit(m, { who: "me", action: a, cents: c, qty: q }); return r.ok ? "" : r.error; };
    expect(err("buyYes", 50, 30)).toBe("可用现金不够：最多需要 15.00 美元，可用 10.00 美元（挂单会占用现金）。");
    expect(err("sellYes", 50, 9)).toBe("可用的“是”不够：要卖 9 份，可用 5 份。");
    expect(err("sellNo", 50, 9)).toBe("可用的“否”不够：要卖 9 份，可用 3 份。");
  });
});

describe("explanations and scenarios", () => {
  it("text says the same thing the fill did", () => {
    for (const key of ["transfer", "mint", "merge"] as const) {
      const s = SCENARIOS.start;
      const m = newMarket(s.accounts, 0);
      for (const o of s.orders) go(m, o.who, o.action, o.cents, o.qty);
      const v0 = m.vault;
      const t = SCENARIOS.start.tries[key];
      const r = go(m, "你", t.action, t.cents, t.qty);
      expect(r.fills[0].kind, key).toBe(key);
      const text = r.fills.map(explainFill).join("");
      if (key === "mint") { expect(m.vault).toBeGreaterThan(v0); expect(text).toMatch(/铸造/); expect(text).not.toMatch(/合并/); }
      if (key === "merge") { expect(m.vault).toBeLessThan(v0); expect(text).toMatch(/合并/); expect(text).not.toMatch(/铸造/); }
      if (key === "transfer") { expect(m.vault).toBe(v0); expect(text).toMatch(/转手/); expect(text).not.toMatch(/铸造|合并/); }
      expect(text).toContain((r.fills[0].yesCents / 100).toFixed(2));
    }
  });
});
