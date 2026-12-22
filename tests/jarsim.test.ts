import { describe, it, expect } from "vitest";
import {
  initial, deposit, withdraw, attack, forceSend, invariants, demo, parseEth, parseDepth, fmt, UNIT, errorText, layer,
  type Mode, type State, type Who,
} from "../src/widgets/jarsim/jarsim";

const E = UNIT; // 1 ETH
const MODES: Mode[] = ["safe", "buggy", "locked"];
const sum = (s: State) => s.bal.alice + s.bal.bob + s.bal.attacker;
/** 世界上的 ETH 总数：只会换口袋，不会变多变少。 */
const world = (s: State) => s.eth + s.wallets.alice + s.wallets.bob + s.wallets.attacker + s.wallets.stranger;

describe("plain deposits and withdrawals (same rules as Jar.sol)", () => {
  it("deposit adds to the caller, the total and the contract, and emits one event", () => {
    const r = deposit(initial("safe"), "alice", 5n * E);
    expect(r.ok).toBe(true);
    expect(r.state.bal).toEqual({ alice: 5n * E, bob: 0n, attacker: 0n });
    expect(r.state.total).toBe(5n * E);
    expect(r.state.eth).toBe(5n * E);
    expect(r.state.wallets.alice).toBe(initial("safe").wallets.alice - 5n * E);
    expect(r.state.events).toEqual([{ name: "Deposited", who: "alice", amount: 5n * E }]);
  });
  it("withdraw takes only the caller's own share", () => {
    let s = deposit(initial("safe"), "alice", 5n * E).state;
    s = deposit(s, "bob", 3n * E).state;
    const r = withdraw(s, "alice", 2n * E);
    expect(r.ok).toBe(true);
    expect(r.state.bal).toEqual({ alice: 3n * E, bob: 3n * E, attacker: 0n });
    expect([r.state.total, r.state.eth]).toEqual([6n * E, 6n * E]);
    expect(r.state.wallets.alice).toBe(s.wallets.alice + 2n * E);
    expect(r.state.events.at(-1)).toEqual({ name: "Withdrawn", who: "alice", amount: 2n * E });
  });
  it("exact balance can be withdrawn; one unit more is NotEnough and changes nothing", () => {
    const s = deposit(initial("safe"), "alice", 5n * E).state;
    expect(withdraw(s, "alice", 5n * E).ok).toBe(true);
    const r = withdraw(s, "alice", 5n * E + 1n);
    expect(r.ok).toBe(false);
    expect(r.error).toEqual({ name: "NotEnough", have: 5n * E, want: 5n * E + 1n });
    expect(r.state).toEqual(s);
  });
  it("zero amounts revert with ZeroAmount in every version", () => {
    for (const m of MODES) {
      const s = deposit(initial(m), "bob", E).state;
      expect(deposit(s, "bob", 0n).error).toEqual({ name: "ZeroAmount" });
      expect(withdraw(s, "bob", 0n).error).toEqual({ name: "ZeroAmount" });
      expect(withdraw(s, "bob", 0n).state).toEqual(s);
    }
  });
  it("cannot deposit more than the wallet holds: the transaction is never sent", () => {
    const s = initial("safe");
    const r = deposit(s, "bob", s.wallets.bob + 1n);
    expect(r.error).toEqual({ name: "Wallet", have: s.wallets.bob, want: s.wallets.bob + 1n });
    expect(r.state).toEqual(s);
    expect(deposit(s, "bob", s.wallets.bob).ok).toBe(true);
  });
  it("a missing-money contract cannot pay: SendFailed, and the books roll back", () => {
    for (const m of MODES) {
      const s = { ...deposit(initial(m), "alice", 5n * E).state, eth: E };
      const r = withdraw(s, "alice", 2n * E);
      expect(r.error).toEqual({ name: "SendFailed" });
      expect(r.state).toEqual(s);
    }
  });
});

describe("forced ETH", () => {
  it("raises the contract balance only: solvent, books still match, nobody owns it", () => {
    const s = deposit(initial("safe"), "alice", 5n * E).state;
    const r = forceSend(s, E / 2n);
    expect(r.state.eth).toBe(s.eth + E / 2n);
    expect(r.state.total).toBe(s.total);
    expect(sum(r.state)).toBe(sum(s));
    expect(r.state.events).toEqual(s.events);
    expect(invariants(r.state)).toMatchObject({ books: true, solvent: true, surplus: E / 2n });
  });
});

describe("re-entrancy", () => {
  const start = (m: Mode) => {
    let s = deposit(initial(m), "alice", 5n * E).state;
    s = deposit(s, "bob", 4n * E).state;
    return deposit(s, "attacker", E).state;
  };
  it("safe version: every nested call is refused, attacker gets exactly their own 1 ETH", () => {
    const s = start("safe");
    const r = attack(s, E, 10);
    expect(r.ok).toBe(true);
    expect(r.got).toBe(E);
    expect(r.state.eth).toBe(9n * E);
    expect(invariants(r.state)).toMatchObject({ books: true, solvent: true });
    expect(r.state.events.length).toBe(s.events.length + 1);
    expect(r.trace.filter((t) => t.kind === "fail").map((t) => t.text)).toEqual(["回滚：NotEnough（名下 0，要取 1 ETH）"]);
  });
  it("buggy version: 1 ETH of credit takes all 10 ETH; both checks fail", () => {
    const r = attack(start("buggy"), E, 10);
    expect(r.got).toBe(10n * E);
    expect(r.state.eth).toBe(0n);
    expect(r.state.total).toBe(0n);
    expect(r.state.bal).toEqual({ alice: 5n * E, bob: 4n * E, attacker: 0n });
    expect(invariants(r.state)).toEqual({ sum: 9n * E, books: false, solvent: false, surplus: -9n * E });
    expect(r.summary).toBe("攻击者名下只有 1 ETH，一笔交易却拿走了 10 ETH；多拿的 9 ETH 是别人的存款。");
    // 事后 Alice 取不出来
    expect(withdraw(r.state, "alice", E).error).toEqual({ name: "SendFailed" });
  });
  it("buggy version stops at the requested depth", () => {
    for (const d of [1, 2, 3, 7]) {
      const r = attack(start("buggy"), E, d);
      expect(r.got).toBe(BigInt(d) * E);
      expect(r.state.events.length).toBe(3 + d);
    }
    expect(attack(start("buggy"), E, 1).summary).toBe("攻击者名下有 1 ETH，拿到 1 ETH，一分没有多拿。");
  });
  it("a lock blocks the nested call even though the order is wrong", () => {
    const r = attack(start("locked"), E, 10);
    expect(r.got).toBe(E);
    expect(invariants(r.state)).toMatchObject({ books: true, solvent: true });
    expect(r.trace.filter((t) => t.kind === "fail").map((t) => t.text)).toEqual(["回滚：Reentered（锁还没打开）"]);
  });
  it("the lock opens again after a normal withdrawal, so the next one works", () => {
    const a = withdraw(start("locked"), "alice", E);
    const b = withdraw(a.state, "alice", E);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(b.state.bal.alice).toBe(3n * E);
    expect(b.state.lock).toBe(false);
  });
  it("draining stops exactly when the contract is empty: no failing call in the trace", () => {
    const r = attack(start("buggy"), E, 50);
    expect(r.got).toBe(10n * E);
    expect(r.trace.filter((t) => t.kind === "call").length).toBe(10);
    expect(r.trace.some((t) => t.kind === "fail")).toBe(false);
    expect(r.trace[2].text).toBe("转账：付给攻击者 1 ETH，合约还剩 9 ETH");
  });
  it("with forced ETH inside, taking more than `total` underflows and undoes nested frames", () => {
    const s = forceSend(start("buggy"), E).state; // eth 11, total 10
    const r = attack(s, E, 11);
    expect(r.ok).toBe(false);
    expect(r.error).toEqual({ name: "Underflow" });
    expect(r.state).toEqual(s);
    expect(r.summary).toBe("整笔交易回滚，攻击者什么也没拿到。");
    const t = attack(forceSend(s, E).state, E, 12); // 第 2 层下溢，只剩第 1 层
    expect(t.got).toBe(E);
    expect(t.ok).toBe(true);
  });
  it("attacker without credit gets nothing in any version", () => {
    for (const m of MODES) {
      const s = deposit(initial(m), "alice", 5n * E).state;
      const r = attack(s, E, 5);
      expect(r.ok).toBe(false);
      expect(r.got).toBe(0n);
      expect(r.state).toEqual(s);
    }
  });
});

describe("properties over random runs", () => {
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  it("ETH is conserved everywhere; invariants always hold in safe and locked versions; events replay to balances", () => {
    let brokenInBuggy = 0;
    for (let run = 0; run < 300; run++) {
      const m = MODES[run % 3];
      let s = initial(m);
      const w0 = world(s);
      for (let i = 0; i < 12; i++) {
        const who = (["alice", "bob", "attacker"] as Who[])[rnd(3)];
        const amt = BigInt(rnd(40000));
        const k = rnd(8);
        const before = s;
        const r = k < 4 ? deposit(s, who, amt) : k < 6 ? withdraw(s, who, amt) : k === 6 ? attack(s, amt, 1 + rnd(8)) : forceSend(s, amt);
        if (!r.ok) expect(r.state).toEqual(before);
        s = r.state;
        expect(world(s)).toBe(w0);
        const inv = invariants(s);
        if (m !== "buggy") {
          expect(inv.books).toBe(true);
          expect(inv.solvent).toBe(true);
          for (const p of ["alice", "bob", "attacker"] as Who[]) {
            const net = s.events.filter((e) => e.who === p).reduce((a, e) => a + (e.name === "Deposited" ? e.amount : -e.amount), 0n);
            expect(net).toBe(s.bal[p]);
          }
        } else if (!inv.solvent) brokenInBuggy++;
      }
    }
    expect(brokenInBuggy).toBeGreaterThan(0);
  });
});

describe("demo, parsing and text", () => {
  it("demo sets up 5 / 4 / 1 in the chosen version", () => {
    const s = demo("buggy");
    expect(s.mode).toBe("buggy");
    expect(s.bal).toEqual({ alice: 5n * E, bob: 4n * E, attacker: E });
    expect(s.eth).toBe(10n * E);
  });
  it("parses amounts with at most four decimals", () => {
    expect(parseEth("1.5")).toEqual({ ok: true, value: (3n * E) / 2n });
    expect(parseEth("0.0001")).toEqual({ ok: true, value: 1n });
    expect(parseEth("0")).toEqual({ ok: true, value: 0n });
    expect(parseEth(" 1,000 ")).toEqual({ ok: true, value: 1000n * E });
    expect(parseEth("")).toEqual({ ok: false, error: "请填金额，例如 1.5。" });
    expect(parseEth("-1")).toEqual({ ok: false, error: "金额不能是负数：合约里的金额是无符号整数。" });
    expect(parseEth("0.00001")).toEqual({ ok: false, error: "这里最多支持 4 位小数。" });
    expect(parseEth("abc")).toEqual({ ok: false, error: "金额要填一个数，例如 1.5。" });
    expect(parseEth("1000001")).toEqual({ ok: false, error: "太大了，请填 1,000,000 以内的数。" });
    expect(parseEth("1000000").ok).toBe(true);
  });
  it("parses depth 1–50", () => {
    expect(parseDepth("10")).toEqual({ ok: true, value: 10 });
    expect(parseDepth("1").ok && parseDepth("50").ok).toBe(true);
    for (const bad of ["0", "51", "1.5", "", "x"]) expect(parseDepth(bad)).toEqual({ ok: false, error: "层数要填 1 到 50 的整数。" });
  });
  it("formats and explains errors in Chinese", () => {
    expect(fmt(0n)).toBe("0");
    expect(fmt(E)).toBe("1 ETH");
    expect(fmt(15000n)).toBe("1.5 ETH");
    expect(fmt(-1n)).toBe("−0.0001 ETH");
    expect(fmt(12345678n)).toBe("1,234.5678 ETH");
    expect(errorText({ name: "NotEnough", have: E, want: 2n * E })).toBe("NotEnough（名下 1 ETH，要取 2 ETH）");
    expect(errorText({ name: "SendFailed" })).toBe("SendFailed（合约付不出这笔钱）");
    expect(errorText({ name: "ZeroAmount" })).toBe("ZeroAmount（金额是 0）");
    expect(errorText({ name: "Underflow" })).toBe("Panic（total 减成负数，编译器自带的检查拦下）");
    expect(errorText({ name: "Wallet", have: E, want: 2n * E })).toBe("钱包里只有 1 ETH，付不出 2 ETH，交易根本发不出去");
  });
});

/** 三个人先存好（Alice 5、Bob 4、攻击者 credit），可再硬塞一点无主的钱。 */
const setup = (m: Mode, credit: bigint, surplus = 0n): State => {
  let s = deposit(initial(m), "alice", 5n * E).state;
  s = deposit(s, "bob", 4n * E).state;
  s = { ...s, wallets: { ...s.wallets, attacker: 10n * E } };
  s = deposit(s, "attacker", credit).state;
  return surplus > 0n ? forceSend(s, surplus).state : s;
};

describe("the verdict sentence matches what happened", () => {
  it("credit 2, take 1 twice in the buggy version: one ETH is stolen even though got = credit", () => {
    const r = attack(setup("buggy", 2n * E), E, 2);
    expect([r.got, r.state.bal.attacker, r.stolen]).toEqual([2n * E, E, E]);
    expect(r.summary).toBe("攻击者名下只有 2 ETH，一笔交易却拿走了 2 ETH，名下还剩 1 ETH；多拿的 1 ETH 是别人的存款。");
  });
  it("credit 2, take 1 once in the safe version: nothing stolen, one left", () => {
    const r = attack(setup("safe", 2n * E), E, 1);
    expect([r.got, r.state.bal.attacker, r.stolen]).toEqual([E, E, 0n]);
    expect(r.summary).toBe("攻击者名下有 2 ETH，拿到 1 ETH，一分没有多拿。");
  });
  it("credit 2, take 1 up to five times in the safe version: legally gets both, still nothing stolen", () => {
    const r = attack(setup("safe", 2n * E), E, 5);
    expect([r.got, r.stolen]).toEqual([2n * E, 0n]);
    expect(r.summary).toBe("攻击者名下有 2 ETH，拿到 2 ETH，一分没有多拿。");
  });
  it("with ownerless ETH inside, it does not claim that everything stolen was a deposit", () => {
    const r = attack(setup("buggy", E, E / 2n), E / 5n, 6);
    expect(r.stolen).toBe(E);
    expect(r.summary).toBe("攻击者名下只有 1 ETH，一笔交易却拿走了 1.2 ETH，名下还剩 0.8 ETH；多拿的 1 ETH 不是它的：先动用罐子里没有主人的钱，不够再动用别人的存款。");
  });
  it("grid: text says 多拿 ⇔ stolen > 0 ⇔ the books break", () => {
    let yes = 0, no = 0;
    for (const m of MODES) for (const surplus of [0n, E / 2n, E]) for (let c = 0n; c <= 8n; c++) for (let a = 1n; a <= 8n; a++) for (let d = 1; d <= 12; d++) {
      const s = setup(m, (c * E) / 2n, surplus);
      const r = attack(s, (a * E) / 2n, d);
      const says = r.summary.includes("多拿的");
      expect(says).toBe(r.stolen > 0n);
      expect(!invariants(r.state).books).toBe(r.stolen > 0n);
      if (surplus === 0n) expect(!invariants(r.state).solvent).toBe(r.stolen > 0n);
      expect(r.summary.includes("一分没有多拿")).toBe(r.ok && r.stolen === 0n);
      if (!r.ok) expect(r.stolen).toBe(0n);
      if (m !== "buggy") expect(r.stolen).toBe(0n);
      if (says) yes++; else no++;
    }
    expect(yes).toBeGreaterThan(200);
    expect(no).toBeGreaterThan(200);
  });
});

describe("full execution traces, written out by hand", () => {
  const lines = (r: { trace: { depth: number; kind: string; text: string }[] }) => r.trace.map((t) => `${layer(t)}|${t.kind}|${t.text}`);
  it("safe: book, then pay; layer 2 is refused at the check", () => {
    expect(lines(attack(setup("safe", E), E, 2))).toEqual([
      "|call|攻击者的合约 调用 withdraw(1 ETH)",
      "|check|检查通过：名下 1 ETH ≥ 1 ETH",
      "|book|记账：名下改成 0",
      "|pay|转账：付给攻击者 1 ETH，合约还剩 9 ETH",
      "第 2 层|call|攻击者的合约 调用 withdraw(1 ETH)",
      "第 2 层|fail|回滚：NotEnough（名下 0，要取 1 ETH）",
    ]);
  });
  it("buggy: pay first; layer 2 and 3 still see the old number; books are written on the way out", () => {
    expect(lines(attack(setup("buggy", E), E, 3))).toEqual([
      "|call|攻击者的合约 调用 withdraw(1 ETH)",
      "|check|检查通过：名下 1 ETH ≥ 1 ETH",
      "|pay|转账：付给攻击者 1 ETH，合约还剩 9 ETH",
      "第 2 层|call|攻击者的合约 调用 withdraw(1 ETH)",
      "第 2 层|check|检查通过：名下 1 ETH ≥ 1 ETH",
      "第 2 层|pay|转账：付给攻击者 1 ETH，合约还剩 8 ETH",
      "第 3 层|call|攻击者的合约 调用 withdraw(1 ETH)",
      "第 3 层|check|检查通过：名下 1 ETH ≥ 1 ETH",
      "第 3 层|pay|转账：付给攻击者 1 ETH，合约还剩 7 ETH",
      "第 3 层|book|记账：名下改成 0",
      "第 2 层|book|记账：名下改成 0",
      "|book|记账：名下改成 0",
    ]);
  });
  it("locked: keeps the wrong order (pay, then book) and refuses layer 2 at the door", () => {
    expect(lines(attack(setup("locked", E), E, 2))).toEqual([
      "|call|攻击者的合约 调用 withdraw(1 ETH)",
      "|check|检查通过：名下 1 ETH ≥ 1 ETH",
      "|pay|转账：付给攻击者 1 ETH，合约还剩 9 ETH",
      "第 2 层|call|攻击者的合约 调用 withdraw(1 ETH)",
      "第 2 层|fail|回滚：Reentered（锁还没打开）",
      "|book|记账：名下改成 0",
    ]);
  });
  it("ordinary deposit, second deposit, withdrawal, forced ETH", () => {
    const a = deposit(initial("safe"), "alice", 2n * E);
    expect(lines(a)).toEqual(["|call|Alice 调用 deposit()，附带 2 ETH", "|book|记账：Alice 名下变成 2 ETH"]);
    const b = deposit(a.state, "alice", E / 2n);
    expect(lines(b)).toEqual(["|call|Alice 调用 deposit()，附带 0.5 ETH", "|book|记账：Alice 名下变成 2.5 ETH"]);
    expect(lines(withdraw(b.state, "alice", E))).toEqual([
      "|call|Alice 调用 withdraw(1 ETH)",
      "|check|检查通过：名下 2.5 ETH ≥ 1 ETH",
      "|book|记账：名下改成 1.5 ETH",
      "|pay|转账：付给 Alice 1 ETH，合约还剩 1.5 ETH",
    ]);
    expect(lines(forceSend(b.state, E / 2n))).toEqual(["|pay|陌生人把 0.5 ETH 强行塞进合约，合约代码没有运行，也没有事件"]);
    expect(lines(deposit(b.state, "bob", 0n))).toEqual(["|call|Bob 调用 deposit()，附带 0", "|fail|回滚：ZeroAmount（金额是 0）"]);
  });
});
