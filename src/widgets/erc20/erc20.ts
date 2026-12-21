// 玩具 ERC-20 授权沙盒的纯逻辑。
// 角色只有名字：Alice、Bob、DEX 合约、骗子合约；没有任何真实地址。
// 规则与 ERC-20 标准及 OpenZeppelin 的常见实现一致：
//   - approve 是“覆盖”而不是“累加”；
//   - transferFrom 需要 余额 ≥ 金额 且 授权额度 ≥ 金额，成功后额度减少；
//   - 额度为 2²⁵⁶ − 1（“无限授权”）时不再减少（OpenZeppelin 等实现的约定，标准本身没有要求）。
// 为了好读，金额用整数“枚”表示；真实代币有小数位（多数 18 位，USDC/USDT 为 6 位）。

export const MAX_UINT = 2n ** 256n - 1n;

export type Actor = "Alice" | "Bob" | "DEX" | "Scam";
export const ACTORS: Actor[] = ["Alice", "Bob", "DEX", "Scam"];
export const NAME: Record<Actor, string> = { Alice: "Alice", Bob: "Bob", DEX: "DEX 合约", Scam: "骗子合约" };

export type Event = { name: "Transfer" | "Approval"; from: Actor; to: Actor; amount: bigint; note: string };

export type State = {
  balances: Record<Actor, bigint>;
  /** allowances[owner][spender] */
  allowances: Record<Actor, Record<Actor, bigint>>;
  events: Event[];
};

export type Action =
  | { kind: "transfer"; from: Actor; to: Actor; amount: bigint }
  | { kind: "approve"; owner: Actor; spender: Actor; amount: bigint }
  | { kind: "transferFrom"; spender: Actor; from: Actor; to: Actor; amount: bigint };

export type Result = { ok: true; state: State } | { ok: false; error: string };

const zeroRow = (): Record<Actor, bigint> => ({ Alice: 0n, Bob: 0n, DEX: 0n, Scam: 0n });

export function initial(): State {
  return {
    balances: { ...zeroRow(), Alice: 1000n },
    allowances: { Alice: zeroRow(), Bob: zeroRow(), DEX: zeroRow(), Scam: zeroRow() },
    events: [],
  };
}

const clone = (s: State): State => ({
  balances: { ...s.balances },
  allowances: Object.fromEntries(ACTORS.map((a) => [a, { ...s.allowances[a] }])) as State["allowances"],
  events: [...s.events],
});

export const fmtAmount = (v: bigint) => (v === MAX_UINT ? "无限（2²⁵⁶ − 1）" : v.toLocaleString("en-US"));

export function apply(s: State, a: Action): Result {
  if (a.amount < 0n || a.amount > MAX_UINT) return { ok: false, error: "金额超出范围。" };
  const n = clone(s);
  switch (a.kind) {
    case "transfer": {
      if (n.balances[a.from] < a.amount) return { ok: false, error: `余额不足：${NAME[a.from]} 只有 ${fmtAmount(n.balances[a.from])} 枚。交易回滚。` };
      n.balances[a.from] -= a.amount;
      n.balances[a.to] += a.amount;
      n.events.push({ name: "Transfer", from: a.from, to: a.to, amount: a.amount, note: `${NAME[a.from]} 调用 transfer` });
      return { ok: true, state: n };
    }
    case "approve": {
      n.allowances[a.owner][a.spender] = a.amount;
      n.events.push({ name: "Approval", from: a.owner, to: a.spender, amount: a.amount, note: a.amount === 0n ? "撤销授权" : `${NAME[a.owner]} 调用 approve` });
      return { ok: true, state: n };
    }
    case "transferFrom": {
      const allow = n.allowances[a.from][a.spender];
      if (allow < a.amount) return { ok: false, error: `授权额度不足：${NAME[a.from]} 只允许 ${NAME[a.spender]} 动用 ${fmtAmount(allow)} 枚。交易回滚。` };
      if (n.balances[a.from] < a.amount) return { ok: false, error: `余额不足：${NAME[a.from]} 只有 ${fmtAmount(n.balances[a.from])} 枚。交易回滚。` };
      if (allow !== MAX_UINT) n.allowances[a.from][a.spender] = allow - a.amount;
      n.balances[a.from] -= a.amount;
      n.balances[a.to] += a.amount;
      n.events.push({ name: "Transfer", from: a.from, to: a.to, amount: a.amount, note: `${NAME[a.spender]} 调用 transferFrom` });
      return { ok: true, state: n };
    }
  }
}

export type ParsedAmount = { ok: true; value: bigint } | { ok: false; error: string };

export function parseAmount(text: string): ParsedAmount {
  const t = text.trim().replace(/,/g, "");
  if (t === "") return { ok: false, error: "请输入数量（整数），或写“无限”。" };
  if (t === "无限") return { ok: true, value: MAX_UINT };
  if (t.startsWith("-")) return { ok: false, error: "数量不能是负数。" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "这里只接受整数（本沙盒不用小数位），或写“无限”。" };
  const v = BigInt(t);
  if (v > MAX_UINT) return { ok: false, error: "超过 2²⁵⁶ − 1，EVM 的一个字装不下。" };
  return { ok: true, value: v };
}
