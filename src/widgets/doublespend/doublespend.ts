// 双花模拟器的纯逻辑部分。
// 场景：Alice 只有 10 元，却同时发出两笔转账：① 给 Bob 10 元，② 给 Carol 10 元。
// 4 个节点各记一本账；两笔交易经过不同的网络延迟到达各节点，先后顺序可能不同。
//  - 没有统一规则：每个节点“先到先得”，按自己收到的顺序记账 → 账本可能不一致。
//  - 有统一规则：由一个“出块者”把交易排好序打成区块，所有节点只按区块记账 → 账本一致。

export type Person = "Alice" | "Bob" | "Carol";
export type Ledger = Record<Person, number>;
export type TxId = "bob" | "carol";
export type Tx = { id: TxId; from: Person; to: Person; amount: number; label: string };

export const START: Ledger = { Alice: 10, Bob: 0, Carol: 0 };
export const TXS: Record<TxId, Tx> = {
  bob: { id: "bob", from: "Alice", to: "Bob", amount: 10, label: "① Alice→Bob 10 元" },
  carol: { id: "carol", from: "Alice", to: "Carol", amount: 10, label: "② Alice→Carol 10 元" },
};
export const NODE_COUNT = 4;

export type ApplyResult = { ok: true; ledger: Ledger } | { ok: false; reason: string };

/** 在一本账上执行一笔转账；余额不够就拒绝。不修改传入的账本。 */
export function applyTx(ledger: Ledger, tx: Tx): ApplyResult {
  if (ledger[tx.from] < tx.amount) {
    return { ok: false, reason: `${tx.from} 余额不足（只剩 ${ledger[tx.from]} 元）` };
  }
  return { ok: true, ledger: { ...ledger, [tx.from]: ledger[tx.from] - tx.amount, [tx.to]: ledger[tx.to] + tx.amount } };
}

export function sameLedger(a: Ledger, b: Ledger): boolean {
  return a.Alice === b.Alice && a.Bob === b.Bob && a.Carol === b.Carol;
}

/** 可复现的伪随机数（mulberry32），返回 [0, 1)。 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Network = {
  /** 第 i 个节点收到两笔交易的时刻（毫秒）。 */
  arrive: { bob: number; carol: number }[];
  /** 区块从出块者传到第 i 个节点还要多久（出块者自己为 0）。 */
  blockDelay: number[];
  /** 本轮抽中的出块者。 */
  proposer: number;
};

/** 按种子生成一次网络延迟：每笔交易到每个节点 20–180 ms，两笔不会同时到达。 */
export function makeNetwork(seed: number, nodeCount = NODE_COUNT): Network {
  const r = rng(seed);
  const delay = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const arrive = Array.from({ length: nodeCount }, () => {
    const bob = delay(20, 180);
    let carol = delay(20, 180);
    if (carol === bob) carol += 1;
    return { bob, carol };
  });
  const proposer = Math.floor(r() * nodeCount);
  const blockDelay = Array.from({ length: nodeCount }, (_, i) => (i === proposer ? 0 : delay(20, 120)));
  return { arrive, blockDelay, proposer };
}

export type EventKind = "accept" | "reject" | "pending" | "block" | "ignore";
export type NodeEvent = { t: number; kind: EventKind; tx?: TxId; note: string; ledger: Ledger };
export type NodeView = { name: string; events: NodeEvent[]; final: Ledger; winner: TxId | null };
export type SimResult = {
  nodes: NodeView[];
  consistent: boolean;
  proposer: number | null;
  blockTxs: TxId[];
  blockTime: number | null;
  endTime: number;
  tally: { bob: number; carol: number; none: number };
};
export type SimOptions = { doubleSpend: boolean; consensus: boolean; seed: number };

const BLOCK_WAIT = 30; // 出块者收齐交易后再等 30 ms 打包

function winnerOf(l: Ledger): TxId | null {
  if (l.Bob > 0) return "bob";
  if (l.Carol > 0) return "carol";
  return null;
}

/** 在时刻 t（含）节点账本的样子。 */
export function ledgerAt(node: NodeView, t: number): Ledger {
  let l = START;
  for (const e of node.events) {
    if (e.t > t) break;
    l = e.ledger;
  }
  return l;
}

export function simulate({ doubleSpend, consensus, seed }: SimOptions): SimResult {
  const net = makeNetwork(seed);
  const sent: TxId[] = doubleSpend ? ["bob", "carol"] : ["bob"];
  const arrivals = (i: number) =>
    sent.map((id) => ({ t: net.arrive[i][id], id })).sort((a, b) => a.t - b.t);

  let blockTxs: TxId[] = [];
  let blockTime: number | null = null;
  let blockLedger: Ledger = START;

  if (consensus) {
    // 出块者按“自己收到的顺序”打包，冲突的第二笔不合法，不进区块。
    const mine = arrivals(net.proposer);
    blockTime = mine[mine.length - 1].t + BLOCK_WAIT;
    for (const a of mine) {
      const r = applyTx(blockLedger, TXS[a.id]);
      if (r.ok) {
        blockLedger = r.ledger;
        blockTxs.push(a.id);
      }
    }
  }

  const nodes: NodeView[] = net.arrive.map((_, i) => {
    const events: NodeEvent[] = [];
    let ledger: Ledger = START;
    if (!consensus) {
      for (const a of arrivals(i)) {
        const r = applyTx(ledger, TXS[a.id]);
        if (r.ok) {
          ledger = r.ledger;
          events.push({ t: a.t, kind: "accept", tx: a.id, note: `收到 ${TXS[a.id].label}，余额够，记账`, ledger });
        } else {
          events.push({ t: a.t, kind: "reject", tx: a.id, note: `收到 ${TXS[a.id].label}，${r.reason}，拒绝`, ledger });
        }
      }
    } else {
      const tBlock = blockTime! + net.blockDelay[i];
      type Item = { t: number; id?: TxId };
      const items: Item[] = [...arrivals(i), { t: tBlock }].sort((a, b) => a.t - b.t || (a.id ? 1 : -1));
      let haveBlock = false;
      const pending: TxId[] = [];
      for (const it of items) {
        if (!it.id) {
          haveBlock = true;
          ledger = blockLedger;
          const who = i === net.proposer ? "自己打包出区块" : `收到节点 ${net.proposer + 1} 的区块`;
          const inside = blockTxs.map((id) => TXS[id].label).join("、");
          const dropped = pending.filter((id) => !blockTxs.includes(id)).map((id) => TXS[id].label.slice(0, 1));
          const tail = dropped.length ? `；与它冲突的 ${dropped.join("、")} 作废` : "";
          events.push({ t: it.t, kind: "block", note: `${who}，里面是 ${inside}，照着记账${tail}`, ledger });
        } else if (!haveBlock) {
          pending.push(it.id);
          events.push({ t: it.t, kind: "pending", tx: it.id, note: `收到 ${TXS[it.id].label}，放进待确认池（还不算数）`, ledger });
        } else if (blockTxs.includes(it.id)) {
          events.push({ t: it.t, kind: "ignore", tx: it.id, note: `收到 ${TXS[it.id].label}，区块里已有，忽略`, ledger });
        } else {
          events.push({ t: it.t, kind: "reject", tx: it.id, note: `收到 ${TXS[it.id].label}，与区块冲突，作废`, ledger });
        }
      }
    }
    return { name: `节点 ${i + 1}`, events, final: ledger, winner: winnerOf(ledger) };
  });

  const consistent = nodes.every((n) => sameLedger(n.final, nodes[0].final));
  const tally = { bob: 0, carol: 0, none: 0 };
  for (const n of nodes) tally[n.winner ?? "none"] += 1;
  const endTime = Math.max(...nodes.flatMap((n) => n.events.map((e) => e.t)));
  return { nodes, consistent, proposer: consensus ? net.proposer : null, blockTxs, blockTime, endTime, tally };
}

/** 1..max 中，“没有统一规则”时账本会分裂的种子（演示用）。 */
export function splitSeeds(max: number): number[] {
  const out: number[] = [];
  for (let s = 1; s <= max; s++) if (!simulate({ doubleSpend: true, consensus: false, seed: s }).consistent) out.push(s);
  return out;
}
