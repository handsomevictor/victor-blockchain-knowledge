// 四种执行模型的教学模拟：同一组交易，分别用
//   1. 串行（以太坊 EVM 的传统做法）：一笔接一笔；
//   2. 声明式并行（Solana Sealevel）：交易事先声明要碰哪些账户，调度器把互不冲突的放进同一批；
//   3. 乐观并行（Aptos Block-STM、Monad 等）：不声明，先按预定顺序并行地“试着执行”，
//      事后检查读到的值是否过期，过期就重做；
//   4. 对象模型（Sui）：钱是一个个“对象”，收钱 = 新建一个归你的对象，不改你已有的对象；
//      只碰自己对象的交易不必等共识排序，碰共享对象（这里的“池子”）的交易要排序。
// 四种方式的最终余额必须和串行完全相同，测试会逐一检查。
//
// 简化：每笔交易执行耗时都算 1 个时间步；同一时间步最多同时执行“核心数”笔；不计调度、验证本身的开销。
// 乐观并行按“轮”推进：待执行的交易按编号每“核心数”笔一组依次执行，每笔读取“编号比它小、且已经执行过的交易”
// 写下的最新值；然后按编号顺序验证，读到的值与按顺序执行应得的值不符、或读写了更早的无效交易要写的账户，就作废重做。
// 真实的 Block-STM 是流水线式的（边执行边验证、按依赖提前暂停），这里只保留“先做、再查、错了重做”的核心思想。

export const POOL = "池子";
export const MAX_CORES = 16;

export type Tx =
  | { id: string; kind: "transfer"; from: string; to: string; amt: number }
  | { id: string; kind: "deposit"; user: string; amt: number };

export type Scenario = { txs: Tx[]; balances: Record<string, number> };
export type State = Record<string, number>;
export type StepItem = { id: string; redo: boolean };
export type Model = "serial" | "declared" | "optimistic" | "object";
export type RunResult = {
  model: Model;
  steps: number;
  timeline: StepItem[][];
  reexecutions: number;
  final: State;
  consensusTxs?: number; // 仅对象模型：需要共识排序的交易数
};

export function txLabel(t: Tx): string {
  return t.kind === "transfer" ? `${t.from} → ${t.to} ${t.amt}` : `${t.user} 存 ${t.amt} 进${POOL}`;
}

/** 账户模型下一笔交易读写的账户（这两类交易都是“读出余额、改了再写回”，读集 = 写集）。 */
export function accessSets(t: Tx): string[] {
  return t.kind === "transfer" ? [t.from, t.to] : [t.user, POOL];
}

/** 对象模型：spend = 要消耗/修改的对象的主人；create = 新建对象给谁；shared = 是否碰共享对象。 */
export function objectSets(t: Tx): { spend: string[]; create: string[]; shared: boolean } {
  return t.kind === "transfer" ? { spend: [t.from], create: [t.to], shared: false } : { spend: [t.user, POOL], create: [], shared: true };
}

/** 执行一笔交易（原地修改 state）。余额不足时什么都不变（交易失败但仍算执行过）。 */
export function applyTx(t: Tx, s: State): void {
  const src = t.kind === "transfer" ? t.from : t.user;
  const dst = t.kind === "transfer" ? t.to : POOL;
  const have = s[src] ?? 0;
  if (have >= t.amt) {
    s[src] = have - t.amt;
    s[dst] = (s[dst] ?? 0) + t.amt;
  }
}

/** 用给定的“读到的值”执行，返回要写的值（不改动任何共享状态）。 */
function execWith(t: Tx, read: (acct: string) => number): Map<string, number> {
  const local: State = {};
  for (const a of accessSets(t)) local[a] = read(a);
  applyTx(t, local);
  return new Map(accessSets(t).map((a) => [a, local[a]]));
}

export function validateCores(c: number): string | null {
  if (!Number.isFinite(c) || !Number.isInteger(c) || c < 1 || c > MAX_CORES) return `核心数要是 1 到 ${MAX_CORES} 之间的整数。`;
  return null;
}

export function runSerial(sc: Scenario): RunResult {
  const s: State = { ...sc.balances };
  for (const t of sc.txs) applyTx(t, s);
  return { model: "serial", steps: sc.txs.length, timeline: sc.txs.map((t) => [{ id: t.id, redo: false }]), reexecutions: 0, final: s };
}

/** 按到达顺序贪心分批：每笔排在所有与它冲突的更早交易之后，放进最早的、还有空核心的批次。 */
function batchSchedule(txs: Tx[], cores: number, conflict: (a: Tx, b: Tx) => boolean): Tx[][] {
  const batches: Tx[][] = [];
  const batchOf: number[] = [];
  txs.forEach((t, i) => {
    let b = 0;
    for (let j = 0; j < i; j++) if (conflict(txs[j], t)) b = Math.max(b, batchOf[j] + 1);
    while (batches[b] && batches[b].length >= cores) b++;
    (batches[b] ??= []).push(t);
    batchOf[i] = b;
  });
  return batches.filter((x) => x && x.length);
}

function runBatches(sc: Scenario, batches: Tx[][]): State {
  const s: State = { ...sc.balances };
  // 同一批内互不冲突，按什么顺序执行结果都一样；这里故意倒序执行，测试借此确认“批内顺序无关”。
  for (const b of batches) for (const t of [...b].reverse()) applyTx(t, s);
  return s;
}

const overlap = (a: string[], b: string[]) => a.some((x) => b.includes(x));

export function runDeclared(sc: Scenario, cores: number): RunResult {
  const batches = batchSchedule(sc.txs, cores, (a, b) => overlap(accessSets(a), accessSets(b)));
  return {
    model: "declared",
    steps: batches.length,
    timeline: batches.map((b) => b.map((t) => ({ id: t.id, redo: false }))),
    reexecutions: 0,
    final: runBatches(sc, batches),
  };
}

export function runObject(sc: Scenario, cores: number): RunResult {
  // 冲突：一方要消耗/修改的对象主人，出现在另一方的“消耗/修改”或“新建”里。两个“新建给同一人”互不冲突。
  const conflict = (a: Tx, b: Tx) => {
    const A = objectSets(a), B = objectSets(b);
    return overlap(A.spend, [...B.spend, ...B.create]) || overlap(B.spend, A.create);
  };
  const batches = batchSchedule(sc.txs, cores, conflict);
  return {
    model: "object",
    steps: batches.length,
    timeline: batches.map((b) => b.map((t) => ({ id: t.id, redo: false }))),
    reexecutions: 0,
    final: runBatches(sc, batches),
    consensusTxs: sc.txs.filter((t) => objectSets(t).shared).length,
  };
}

type Exec = { reads: Map<string, number>; writes: Map<string, number> };

export function runOptimistic(sc: Scenario, cores: number): RunResult {
  const n = sc.txs.length;
  const results: (Exec | null)[] = Array(n).fill(null);
  const execCount = Array(n).fill(0);
  const timeline: StepItem[][] = [];
  let pending = sc.txs.map((_, i) => i);
  let final: State = { ...sc.balances };
  let guard = 0;

  while (pending.length) {
    if (++guard > n + 1) throw new Error("optimistic execution did not converge");
    // 执行：按编号每 cores 笔一组；组内同时执行，读到的是之前各组/各轮已写下的值。
    for (let k = 0; k < pending.length; k += cores) {
      const chunk = pending.slice(k, k + cores);
      const snapshot = results.slice();
      const out = chunk.map((i) => {
        const reads = new Map<string, number>();
        const read = (a: string) => {
          let v = sc.balances[a] ?? 0;
          for (let j = i - 1; j >= 0; j--) {
            const r = snapshot[j];
            if (r && r.writes.has(a)) { v = r.writes.get(a)!; break; }
          }
          reads.set(a, v);
          return v;
        };
        const writes = execWith(sc.txs[i], read);
        return { i, exec: { reads, writes } };
      });
      for (const { i, exec } of out) results[i] = exec;
      timeline.push(chunk.map((i) => ({ id: sc.txs[i].id, redo: execCount[i]++ > 0 })));
    }
    // 验证：按编号顺序重放“应得的值”。
    const S: State = { ...sc.balances };
    const dirty = new Set<string>();
    const invalid: number[] = [];
    for (let i = 0; i < n; i++) {
      const r = results[i]!;
      const accts = accessSets(sc.txs[i]);
      const stale = accts.some((a) => dirty.has(a)) || [...r.reads].some(([a, v]) => (S[a] ?? 0) !== v);
      if (stale) {
        invalid.push(i);
        for (const a of accts) dirty.add(a);
      } else {
        for (const [a, v] of r.writes) S[a] = v;
      }
    }
    pending = invalid;
    final = S;
  }
  const reexecutions = execCount.reduce((a, b) => a + b, 0) - n;
  return { model: "optimistic", steps: timeline.length, timeline, reexecutions, final };
}

export function runAll(sc: Scenario, cores: number): Record<Model, RunResult> {
  return {
    serial: runSerial(sc),
    declared: runDeclared(sc, cores),
    optimistic: runOptimistic(sc, cores),
    object: runObject(sc, cores),
  };
}

const T = (id: string, from: string, to: string, amt: number): Tx => ({ id, kind: "transfer", from, to, amt });
const D = (id: string, user: string, amt: number): Tx => ({ id, kind: "deposit", user, amt });

export type Preset = { id: string; name: string; hint: string; scenario: Scenario };

export const PRESETS: Preset[] = [
  {
    id: "independent", name: "各转各的",
    hint: "8 笔转账，两两之间不碰同一个人：三种并行方式都能一步做完（核心够的话）。",
    scenario: {
      balances: { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10, H: 10, I: 0, J: 0, K: 0, L: 0, M: 0, N: 0, O: 0, P: 0 },
      txs: [T("T1", "A", "I", 3), T("T2", "B", "J", 3), T("T3", "C", "K", 3), T("T4", "D", "L", 3), T("T5", "E", "M", 3), T("T6", "F", "N", 3), T("T7", "G", "O", 3), T("T8", "H", "P", 3)],
    },
  },
  {
    id: "payday", name: "大家都给 Bob 转钱",
    hint: "6 个人同时给 Bob 付款。账户模型里大家都要改 Bob 的余额，只能排队；对象模型里每笔都是新建一个归 Bob 的“钱对象”，互不冲突。",
    scenario: {
      balances: { A: 10, C: 10, D: 10, E: 10, F: 10, G: 10, Bob: 0 },
      txs: [T("T1", "A", "Bob", 2), T("T2", "C", "Bob", 2), T("T3", "D", "Bob", 2), T("T4", "E", "Bob", 2), T("T5", "F", "Bob", 2), T("T6", "G", "Bob", 2)],
    },
  },
  {
    id: "hotpool", name: "热门池子",
    hint: "6 笔都往同一个共享池子里存钱，另有 2 笔普通转账。池子是“热点”：哪种模型都得让这 6 笔排队；对象模型里它们还要先经过共识排序。",
    scenario: {
      balances: { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10, H: 0, [POOL]: 100 },
      txs: [D("T1", "A", 5), D("T2", "B", 5), T("T3", "G", "H", 4), D("T4", "C", 5), D("T5", "D", 5), D("T6", "E", 5), T("T7", "H", "A", 1), D("T8", "F", 5)],
    },
  },
  {
    id: "relay", name: "接力（顺序很重要）",
    hint: "A 给 B 10 块，B 再把这 10 块转给 C……后一笔只有在前一笔完成后才有钱可转。顺序一乱结果就不同，所以哪种方式都得按顺序来。",
    scenario: {
      balances: { A: 10, B: 0, C: 0, D: 0, E: 0, X: 5, Y: 0 },
      txs: [T("T1", "A", "B", 10), T("T2", "B", "C", 10), T("T3", "X", "Y", 5), T("T4", "C", "D", 10), T("T5", "D", "E", 10)],
    },
  },
];

/** 可复现的随机场景（线性同余发生器），用于“随机一组”按钮与测试。 */
export function randomScenario(seed: number): Scenario {
  let x = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
  const people = ["A", "B", "C", "D", "E", "F"];
  const balances: State = { [POOL]: 50 };
  for (const p of people) balances[p] = Math.floor(rnd() * 8);
  const n = 6 + Math.floor(rnd() * 5);
  const txs: Tx[] = [];
  for (let i = 1; i <= n; i++) {
    const amt = 1 + Math.floor(rnd() * 5);
    const a = people[Math.floor(rnd() * people.length)];
    if (rnd() < 0.25) txs.push(D(`T${i}`, a, amt));
    else {
      let b = people[Math.floor(rnd() * people.length)];
      if (b === a) b = people[(people.indexOf(a) + 1) % people.length];
      txs.push(T(`T${i}`, a, b, amt));
    }
  }
  return { txs, balances };
}
