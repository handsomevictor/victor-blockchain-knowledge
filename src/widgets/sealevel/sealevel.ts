// Sealevel 并行调度器的纯逻辑（教学简化版）。
// 规则：每笔交易事先声明要“读”或“写”哪些账户。两笔交易冲突，当且仅当它们碰到同一个账户、且至少有一方要写它。
// 调度：按交易到达的顺序逐笔放入批次。一笔交易必须排在所有与它冲突的、更早到达的交易之后；
// 在此前提下放进最早的、还有空闲核心的批次。同一批里的交易互不冲突，可以同时在不同核心上执行。
// 真实的 Agave / Firedancer 调度器更复杂（按优先费排序、按 CU 估算耗时、线程间加锁），这里只保留核心思想。

export type Access = "r" | "w";
export type Tx = {
  id: string;
  label: string;
  payer: string; // 付手续费的账户：必须签名，也必须可写
  accounts: { name: string; mode: Access }[];
  swap?: boolean; // 是不是一笔“在池子里换币”的交易（热点演示用）
};

export const HOT_POOL = "热门 meme 池";
export const MAX_TXS = 16;
export const MAX_CORES = 64;

/** 两笔交易因为哪些账户而冲突（空数组 = 不冲突，可以并行）。 */
export function conflictAccounts(a: Tx, b: Tx): string[] {
  const modeB = new Map<string, Access>();
  for (const x of b.accounts) if (modeB.get(x.name) !== "w") modeB.set(x.name, x.mode);
  const modeA = new Map<string, Access>();
  for (const x of a.accounts) if (modeA.get(x.name) !== "w") modeA.set(x.name, x.mode);
  const out: string[] = [];
  for (const [name, ma] of modeA) {
    const mb = modeB.get(name);
    if (mb && (ma === "w" || mb === "w")) out.push(name);
  }
  return out;
}

export type Reason = { after: string; accounts: string[] } | null;
export type Schedule =
  | { ok: true; batches: Tx[][]; reasons: Record<string, Reason> }
  | { ok: false; error: string };

export function schedule(txs: Tx[], cores: number): Schedule {
  if (!Number.isInteger(cores) || cores < 1 || cores > MAX_CORES)
    return { ok: false, error: `核心数要是 1 到 ${MAX_CORES} 之间的整数。` };
  const batches: Tx[][] = [];
  const batchOf: number[] = [];
  const reasons: Record<string, Reason> = {};
  txs.forEach((t, i) => {
    let min = 0;
    let reason: Reason = null;
    for (let j = 0; j < i; j++) {
      const c = conflictAccounts(txs[j], t);
      if (c.length && batchOf[j] + 1 > min) {
        min = batchOf[j] + 1;
        reason = { after: txs[j].id, accounts: c };
      }
    }
    let b = min;
    while (batches[b] && batches[b].length >= cores) b++;
    if (!batches[b]) batches[b] = [];
    batches[b].push(t);
    batchOf[i] = b;
    reasons[t.id] = reason;
  });
  // 由于“核心已满就顺延”，中间不会留下空批次；保险起见仍过滤一次
  return { ok: true, batches: batches.filter((b) => b && b.length), reasons };
}

const W = (name: string) => ({ name, mode: "w" as const });
const R = (name: string) => ({ name, mode: "r" as const });

/** 一组示例交易：转账、换币、预言机、借贷。名字都是虚构的，不对应任何真实地址。 */
export function presetTxs(): Tx[] {
  return [
    { id: "T1", label: "Alice 转 SOL 给 Bob", payer: "Alice", accounts: [W("Alice"), W("Bob"), R("系统程序")] },
    { id: "T2", label: "Carol 在 SOL/USDC 池换币", payer: "Carol", swap: true, accounts: [W("Carol"), W("Carol 的 USDC"), W("SOL/USDC 池"), R("DEX 程序"), R("Token 程序")] },
    { id: "T3", label: "Dave 在 BONK 池换币", payer: "Dave", swap: true, accounts: [W("Dave"), W("Dave 的 BONK"), W("BONK 池"), R("DEX 程序"), R("Token 程序")] },
    { id: "T4", label: "Eve 转 USDC 给 Frank", payer: "Eve", accounts: [W("Eve"), W("Eve 的 USDC"), W("Frank 的 USDC"), R("Token 程序")] },
    { id: "T5", label: "预言机更新 SOL 价格", payer: "喂价机器人", accounts: [W("喂价机器人"), W("预言机"), R("预言机程序")] },
    { id: "T6", label: "Grace 在 SOL/USDC 池换币", payer: "Grace", swap: true, accounts: [W("Grace"), W("Grace 的 USDC"), W("SOL/USDC 池"), R("DEX 程序"), R("Token 程序")] },
    { id: "T7", label: "Heidi 按预言机价格借 USDC", payer: "Heidi", accounts: [W("Heidi"), W("Heidi 的借贷仓位"), R("预言机"), R("借贷程序")] },
    { id: "T8", label: "Ivan 转 SOL 给 Alice", payer: "Ivan", accounts: [W("Ivan"), W("Alice"), R("系统程序")] },
    { id: "T9", label: "Judy 在 JUP 池换币", payer: "Judy", swap: true, accounts: [W("Judy"), W("Judy 的 JUP"), W("JUP 池"), R("DEX 程序"), R("Token 程序")] },
  ];
}

const isPool = (name: string) => name.endsWith("池");

/** 热点：所有换币交易都改去同一个热门池子（比如一个刚开盘的 meme 币）。 */
export function withHotspot(txs: Tx[]): Tx[] {
  return txs.map((t) =>
    t.swap
      ? {
          ...t,
          label: t.label.replace(/在 .+ 池换币$/, "抢购 meme 币"),
          accounts: t.accounts.map((a) => (isPool(a.name) ? { ...a, name: HOT_POOL } : a)),
        }
      : t,
  );
}

const EXTRA = ["Ken", "Lena", "Mike", "Nina", "Oscar", "Peggy", "Quinn", "Rita", "Sam", "Tina"];

/** 再加一笔抢 meme 的交易（最多 MAX_TXS 笔；满了就原样返回）。 */
export function addMemeSwap(txs: Tx[]): Tx[] {
  if (txs.length >= MAX_TXS) return txs;
  const used = new Set(txs.map((t) => t.payer));
  const name = EXTRA.find((n) => !used.has(n)) ?? `用户${txs.length + 1}`;
  let k = txs.length + 1;
  const ids = new Set(txs.map((t) => t.id));
  while (ids.has(`T${k}`)) k++;
  return [
    ...txs,
    {
      id: `T${k}`,
      label: `${name} 抢购 meme 币`,
      payer: name,
      swap: true,
      accounts: [W(name), W(`${name} 的 meme 币`), W(HOT_POOL), R("DEX 程序"), R("Token 程序")],
    },
  ];
}

/** 把某笔交易对某个账户的权限在“读 / 写”之间切换。付费账户必须可写，不能切换（原样返回）。 */
export function toggleMode(txs: Tx[], id: string, account: string): Tx[] {
  const t = txs.find((x) => x.id === id);
  if (!t || t.payer === account) return txs;
  return txs.map((x) =>
    x.id === id
      ? { ...x, accounts: x.accounts.map((a) => (a.name === account ? { ...a, mode: a.mode === "w" ? ("r" as const) : ("w" as const) } : a)) }
      : x,
  );
}
