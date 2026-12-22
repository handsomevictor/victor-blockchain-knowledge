// “共享存钱罐”合约沙盘的纯逻辑：与第 28.3 节的 Jar.sol 规则相同（三个版本）。
//   safe   先记账、后转账（正文版本）
//   buggy  先转账、后记账（有重入漏洞）
//   locked 顺序同 buggy，但加了一把重入锁
// 金额单位：0.0001 ETH（整数 bigint），不会有小数误差。不计 gas。人物都是虚构的，没有任何地址。
// 与真实合约的对拍（solc 编译 + 本地 EVM 执行）方法见 28.3 节正文。

export type Mode = "safe" | "buggy" | "locked";
export type Who = "alice" | "bob" | "attacker";
export const WHO: Who[] = ["alice", "bob", "attacker"];
export const NAME: Record<Who | "stranger", string> = { alice: "Alice", bob: "Bob", attacker: "攻击者的合约", stranger: "陌生人" };
export const UNIT = 10_000n; // 1 ETH

export type Ev = { name: "Deposited" | "Withdrawn"; who: Who; amount: bigint };
export type State = {
  mode: Mode;
  bal: Record<Who, bigint>; // 合约里的 balanceOf
  total: bigint; // 合约里的 total
  eth: bigint; // 合约账户真正持有的 ETH
  lock: boolean;
  wallets: Record<Who | "stranger", bigint>;
  events: Ev[];
};
export type Err =
  | { name: "ZeroAmount" | "SendFailed" | "Underflow" | "Reentered" }
  | { name: "NotEnough" | "Wallet"; have: bigint; want: bigint };
export type Trace = { depth: number; kind: "call" | "check" | "book" | "pay" | "fail" | "ok"; text: string };
export type TxResult = { ok: boolean; state: State; error?: Err; trace: Trace[] };
export type AttackResult = TxResult & { got: bigint; stolen: bigint; summary: string };

/** 执行过程里的层数标签：最外层不标，被重入的从“第 2 层”数起。 */
export const layer = (t: { depth: number }): string => (t.depth === 0 ? "" : `第 ${t.depth + 1} 层`);

export function initial(mode: Mode): State {
  return {
    mode, total: 0n, eth: 0n, lock: false, events: [],
    bal: { alice: 0n, bob: 0n, attacker: 0n },
    wallets: { alice: 10n * UNIT, bob: 10n * UNIT, attacker: 2n * UNIT, stranger: 5n * UNIT },
  };
}

const clone = (s: State): State => ({ ...s, bal: { ...s.bal }, wallets: { ...s.wallets }, events: [...s.events] });

export function fmt(v: bigint): string {
  if (v === 0n) return "0";
  const a = v < 0n ? -v : v;
  const frac = (a % UNIT).toString().padStart(4, "0").replace(/0+$/, "");
  return `${v < 0n ? "−" : ""}${(a / UNIT).toLocaleString("en-US")}${frac ? "." + frac : ""} ETH`;
}

export function errorText(e: Err): string {
  switch (e.name) {
    case "ZeroAmount": return "ZeroAmount（金额是 0）";
    case "NotEnough": return `NotEnough（名下 ${fmt(e.have)}，要取 ${fmt(e.want)}）`;
    case "SendFailed": return "SendFailed（合约付不出这笔钱）";
    case "Reentered": return "Reentered（锁还没打开）";
    case "Underflow": return "Panic（total 减成负数，编译器自带的检查拦下）";
    case "Wallet": return `钱包里只有 ${fmt(e.have)}，付不出 ${fmt(e.want)}，交易根本发不出去`;
  }
}

export function invariants(s: State) {
  const sum = s.bal.alice + s.bal.bob + s.bal.attacker;
  return { sum, books: sum === s.total, solvent: s.eth >= sum, surplus: s.eth - sum };
}

export function deposit(s0: State, who: Who, amount: bigint): TxResult {
  const trace: Trace[] = [{ depth: 0, kind: "call", text: `${NAME[who]} 调用 deposit()，附带 ${fmt(amount)}` }];
  const fail = (error: Err): TxResult => ({ ok: false, state: s0, error, trace: [...trace, { depth: 0, kind: "fail", text: `回滚：${errorText(error)}` }] });
  if (amount > s0.wallets[who]) return { ok: false, state: s0, error: { name: "Wallet", have: s0.wallets[who], want: amount }, trace: [] };
  if (amount === 0n) return fail({ name: "ZeroAmount" });
  const s = clone(s0);
  s.wallets[who] -= amount;
  s.eth += amount;
  s.bal[who] += amount;
  s.total += amount;
  s.events.push({ name: "Deposited", who, amount });
  trace.push({ depth: 0, kind: "book", text: `记账：${NAME[who]} 名下变成 ${fmt(s.bal[who])}` });
  return { ok: true, state: s, trace };
}

/** 一次 withdraw 调用。直接改 box.s；失败时把 box.s 恢复成进入时的样子（EVM 的回滚只撤销这一层及其内部）。 */
function frame(box: { s: State }, who: Who, amount: bigint, depth: number, trace: Trace[], onReceive?: () => void): Err | null {
  const before = clone(box.s);
  const say = (kind: Trace["kind"], text: string) => trace.push({ depth, kind, text });
  const fail = (e: Err): Err => {
    box.s = before;
    say("fail", `回滚：${errorText(e)}`);
    return e;
  };
  say("call", `${NAME[who]} 调用 withdraw(${fmt(amount)})`);
  if (box.s.mode === "locked") {
    if (box.s.lock) return fail({ name: "Reentered" });
    box.s.lock = true;
  }
  // ① 检查
  if (amount === 0n) return fail({ name: "ZeroAmount" });
  const have = box.s.bal[who];
  if (amount > have) return fail({ name: "NotEnough", have, want: amount });
  say("check", `检查通过：名下 ${fmt(have)} ≥ ${fmt(amount)}`);

  const book = (): Err | null => {
    box.s.bal[who] = have - amount;
    if (box.s.total < amount) return { name: "Underflow" };
    box.s.total -= amount;
    box.s.events.push({ name: "Withdrawn", who, amount });
    say("book", `记账：名下改成 ${fmt(have - amount)}`);
    return null;
  };
  const pay = (): Err | null => {
    if (box.s.eth < amount) return { name: "SendFailed" };
    box.s.eth -= amount;
    box.s.wallets[who] += amount;
    say("pay", `转账：付给${who === "attacker" ? "攻击者" : ` ${NAME[who]}`} ${fmt(amount)}，合约还剩 ${fmt(box.s.eth)}`);
    onReceive?.(); // 收款方如果是合约，它的代码在这里运行
    return null;
  };

  const steps = box.s.mode === "safe" ? [book, pay] : [pay, book];
  for (const f of steps) {
    const e = f();
    if (e) return fail(e);
  }
  if (box.s.mode === "locked") box.s.lock = false;
  return null;
}

export function withdraw(s0: State, who: Who, amount: bigint): TxResult {
  const box = { s: clone(s0) };
  const trace: Trace[] = [];
  const error = frame(box, who, amount, 0, trace);
  return error ? { ok: false, state: s0, error, trace } : { ok: true, state: box.s, trace };
}

/** 攻击者的合约在“收到钱”的那一刻再次调用 withdraw；内层失败就算了，外层继续。 */
export function attack(s0: State, amount: bigint, maxDepth: number): AttackResult {
  const box = { s: clone(s0) };
  const trace: Trace[] = [];
  let left = maxDepth;
  const go = (depth: number): Err | null =>
    frame(box, "attacker", amount, depth, trace, () => {
      if (left <= 1 || box.s.eth < amount) return;
      left--;
      go(depth + 1);
    });
  const error = go(0);
  const state = error ? s0 : box.s;
  const got = state.wallets.attacker - s0.wallets.attacker;
  const credit = s0.bal.attacker;
  // 只比较“拿到的”和“原来名下的”不够：名下可能还剩着没扣掉的数字
  const remains = state.bal.attacker;
  const stolen = got + remains - credit;
  const whose = invariants(s0).surplus > 0n ? "不是它的：先动用罐子里没有主人的钱，不够再动用别人的存款" : "是别人的存款";
  const summary = error
    ? "整笔交易回滚，攻击者什么也没拿到。"
    : stolen > 0n
      ? `攻击者名下只有 ${fmt(credit)}，一笔交易却拿走了 ${fmt(got)}${remains > 0n ? `，名下还剩 ${fmt(remains)}` : ""}；多拿的 ${fmt(stolen)} ${whose}。`
      : `攻击者名下有 ${fmt(credit)}，拿到 ${fmt(got)}，一分没有多拿。`;
  return { ok: !error, state, error: error ?? undefined, trace, got, stolen, summary };
}

/** 陌生人绕过 deposit，把 ETH 强行塞进合约（例如自毁另一个合约）。合约的代码完全不会运行。 */
export function forceSend(s0: State, amount: bigint): TxResult {
  if (amount > s0.wallets.stranger) return { ok: false, state: s0, error: { name: "Wallet", have: s0.wallets.stranger, want: amount }, trace: [] };
  const s = clone(s0);
  s.wallets.stranger -= amount;
  s.eth += amount;
  return { ok: true, state: s, trace: [{ depth: 0, kind: "pay", text: `陌生人把 ${fmt(amount)} 强行塞进合约，合约代码没有运行，也没有事件` }] };
}

export function demo(mode: Mode): State {
  let s = deposit(initial(mode), "alice", 5n * UNIT).state;
  s = deposit(s, "bob", 4n * UNIT).state;
  return deposit(s, "attacker", UNIT).state;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseEth(text: string): Parsed<bigint> {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: "请填金额，例如 1.5。" };
  if (/^-\d/.test(t)) return { ok: false, error: "金额不能是负数：合约里的金额是无符号整数。" };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: "金额要填一个数，例如 1.5。" };
  const [a, b = ""] = t.split(".");
  if (b.length > 4) return { ok: false, error: "这里最多支持 4 位小数。" };
  const v = BigInt(a) * UNIT + BigInt(b.padEnd(4, "0"));
  if (v > 1_000_000n * UNIT) return { ok: false, error: "太大了，请填 1,000,000 以内的数。" };
  return { ok: true, value: v };
}

export function parseDepth(text: string): Parsed<number> {
  const t = text.trim();
  const n = Number(t);
  if (!/^\d+$/.test(t) || n < 1 || n > 50) return { ok: false, error: "层数要填 1 到 50 的整数。" };
  return { ok: true, value: n };
}
