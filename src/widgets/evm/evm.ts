// 玩具 EVM 单步执行器的纯逻辑（教学简化版）。
// 只实现 12 条指令：STOP、ADD、MUL、SUB、PUSH0、PUSH1、DUP1、MLOAD、MSTORE、SLOAD、SSTORE、REVERT。
// gas 按截至 2026-12 以太坊主网的规则（Glamsterdam 之前）：
//   - 基础交易费 21000（没有调用数据、不建新账户的交易）；
//   - 冷/热访问（EIP-2929）：一笔交易里第一次碰某个存储槽要多付 2100，之后算“热”的；
//   - SSTORE（EIP-2200 + EIP-2929）：0 → 非 0 为 20000，非 0 → 另一个非 0 为 2900，写回同样的值或已经改过的槽为 100；
//     SSTORE 还要求剩余 gas 必须大于 2300；
//   - 内存扩展：w 个 32 字节字的总费用为 3w + ⌊w²/512⌋，每次只付新增的部分。
// 简化：不算退款（本组件的例子都不产生退款），不算调用数据费用，被调用的合约地址视为已“热”。

export const WORD = 32;
export const INTRINSIC_GAS = 21000;
export const TX_GAS_CAP = 16_777_216; // 2^24，Fusaka 的 EIP-7825：单笔交易 gas 上限
const MOD = 2n ** 256n;
const COLD_SLOAD = 2100;
const WARM_READ = 100;
const SSTORE_SET = 20000;
const SSTORE_RESET = 2900; // 5000 − 2100
const SSTORE_STIPEND = 2300;

export type OpName = "STOP" | "ADD" | "MUL" | "SUB" | "PUSH0" | "PUSH1" | "DUP1" | "MLOAD" | "MSTORE" | "SLOAD" | "SSTORE" | "REVERT";
export type Instr = { op: OpName; arg?: number };

export const OPCODES: Record<OpName, number> = {
  STOP: 0x00, ADD: 0x01, MUL: 0x02, SUB: 0x03, MLOAD: 0x51, MSTORE: 0x52, SLOAD: 0x54, SSTORE: 0x55,
  PUSH0: 0x5f, PUSH1: 0x60, DUP1: 0x80, REVERT: 0xfd,
};

/** 每条指令的大白话说明（组件里显示） */
export const OP_DESC: Record<OpName, string> = {
  STOP: "正常结束，保留所有改动",
  ADD: "弹出两个数，压入它们的和",
  MUL: "弹出两个数，压入它们的积",
  SUB: "弹出 a（栈顶）和 b，压入 a − b",
  PUSH0: "把 0 压入栈",
  PUSH1: "把紧跟着的 1 字节常数压入栈",
  DUP1: "复制栈顶",
  MLOAD: "弹出位置，从内存读 32 字节压入栈",
  MSTORE: "弹出位置和数值，把数值写进内存",
  SLOAD: "弹出槽号，从存储读出数值压入栈",
  SSTORE: "弹出槽号和数值，把数值写进存储（永久保存）",
  REVERT: "主动失败：撤销本次所有改动，退还剩余 gas",
};

export type Program = {
  id: string;
  title: string;
  desc: string;
  code: Instr[];
  storage: [bigint, bigint][]; // 交易开始前合约存储里已有的值
  defaultGas: number;
};

const I = (op: OpName, arg?: number): Instr => (arg === undefined ? { op } : { op, arg });

export const PROGRAMS: Program[] = [
  {
    id: "counter0", title: "计数器 +1（原来是 0）",
    desc: "读出 0 号存储槽，加 1，写回去。这就是一个最小的“计数器合约”。槽里原来是 0。",
    code: [I("PUSH0"), I("SLOAD"), I("PUSH1", 1), I("ADD"), I("PUSH0"), I("SSTORE"), I("STOP")],
    storage: [[0n, 0n]], defaultGas: 50000,
  },
  {
    id: "counter5", title: "计数器 +1（原来是 5）",
    desc: "同一段程序，但槽里原来已经是 5。比较一下 SSTORE 的价格。",
    code: [I("PUSH0"), I("SLOAD"), I("PUSH1", 1), I("ADD"), I("PUSH0"), I("SSTORE"), I("STOP")],
    storage: [[0n, 5n]], defaultGas: 50000,
  },
  {
    id: "calc", title: "算 (2 + 3) × 4",
    desc: "只用栈做算术，不碰内存和存储。",
    code: [I("PUSH1", 2), I("PUSH1", 3), I("ADD"), I("PUSH1", 4), I("MUL"), I("STOP")],
    storage: [], defaultGas: 30000,
  },
  {
    id: "memory", title: "内存 vs 存储",
    desc: "把 42（十六进制 0x2A）先写进内存，再写进存储。看两者价格差多少。",
    code: [I("PUSH1", 0x2a), I("PUSH0"), I("MSTORE"), I("PUSH1", 0x2a), I("PUSH0"), I("SSTORE"), I("STOP")],
    storage: [], defaultGas: 50000,
  },
  {
    id: "revert", title: "写完再 REVERT",
    desc: "先把 7 写进存储，然后主动失败（就像 Solidity 里 require 不满足）。看存储最后变没变、gas 扣了多少。",
    code: [I("PUSH1", 7), I("PUSH0"), I("SSTORE"), I("PUSH0"), I("PUSH0"), I("REVERT")],
    storage: [], defaultGas: 50000,
  },
  {
    id: "wrap", title: "0 − 1 = ?",
    desc: "EVM 的数是 256 位的，像里程表一样会“绕回去”。",
    code: [I("PUSH1", 1), I("PUSH0"), I("SUB"), I("STOP")],
    storage: [], defaultGas: 30000,
  },
];

export const bytecodeHex = (code: Instr[]) =>
  code.map((c) => OPCODES[c.op].toString(16).padStart(2, "0") + (c.op === "PUSH1" ? (c.arg ?? 0).toString(16).padStart(2, "0") : "")).join("");

export const instrSize = (c: Instr) => (c.op === "PUSH1" ? 2 : 1);

/** w 个字的内存总费用 */
export const memoryCost = (words: number) => 3 * words + Math.floor((words * words) / 512);

export function sstoreCost(a: { original: bigint; current: bigint; next: bigint; cold: boolean }): number {
  let c: number;
  if (a.next === a.current) c = WARM_READ;
  else if (a.original === a.current) c = a.original === 0n ? SSTORE_SET : SSTORE_RESET;
  else c = WARM_READ;
  return c + (a.cold ? COLD_SLOAD : 0);
}

export type Status = "ready" | "running" | "stopped" | "reverted" | "oog" | "error";

export type Step = {
  /** 这一步执行的指令序号（初始快照为 −1） */
  idx: number;
  pcBefore: number;
  pc: number;
  stack: bigint[];
  memory: number[];
  storage: Map<bigint, bigint>;
  warm: Set<bigint>;
  cost: number;
  gasLeft: number;
  status: Status;
  msg: string;
  failedOp?: OpName;
};

export type TxResult = {
  steps: Step[];
  /** 执行阶段实际消耗的 gas（失败时为全部预算） */
  execGas: number;
  /** 整笔交易扣的 gas（含 21000 基础费） */
  totalGas: number;
  finalStorage: Map<bigint, bigint>;
};

const hexWord = (v: bigint) => "0x" + v.toString(16);
export const fmtWord = (v: bigint) => (v < 1_000_000n ? v.toString() : v === MOD - 1n ? "2²⁵⁶ − 1" : hexWord(v));

function readWord(mem: number[], off: number): bigint {
  let v = 0n;
  for (let i = 0; i < WORD; i++) v = (v << 8n) | BigInt(mem[off + i] ?? 0);
  return v;
}

/** 执行一笔调用这个程序的交易。gasLimit 包含 21000 基础费。 */
export function runTx(p: Program, gasLimit: number): TxResult {
  const original = new Map(p.storage);
  let storage = new Map(p.storage);
  let stack: bigint[] = [];
  let memory: number[] = [];
  const warm = new Set<bigint>();
  let pc = 0;
  let gasLeft = gasLimit - INTRINSIC_GAS;
  const steps: Step[] = [{
    idx: -1, pcBefore: 0, pc: 0, stack: [], memory: [], storage: new Map(storage), warm: new Set(), cost: 0, gasLeft,
    status: "ready", msg: `交易开始：先扣 ${INTRINSIC_GAS.toLocaleString("en-US")} 基础费，剩 ${gasLeft.toLocaleString("en-US")} gas 给程序执行。`,
  }];
  const snap = (idx: number, pcBefore: number, cost: number, status: Status, msg: string, failedOp?: OpName) =>
    steps.push({ idx, pcBefore, pc, stack: [...stack], memory: [...memory], storage: new Map(storage), warm: new Set(warm), cost, gasLeft, status, msg, failedOp });

  const finish = (execGas: number, ok: boolean): TxResult => ({
    steps, execGas, totalGas: INTRINSIC_GAS + execGas, finalStorage: ok ? new Map(storage) : new Map(original),
  });

  for (let idx = 0; idx < p.code.length; idx++) {
    const ins = p.code[idx];
    const pcBefore = pc;
    const need = (n: number) => {
      if (stack.length < n) throw new Error(`栈里不够 ${n} 个数`);
    };
    // 先算价格
    let cost = 0;
    let memWordsAfter = memory.length / WORD;
    const growTo = (end: number) => {
      const w = Math.ceil(end / WORD);
      if (w > memWordsAfter) memWordsAfter = w;
    };
    try {
      switch (ins.op) {
        case "STOP": case "REVERT": cost = 0; break;
        case "ADD": case "SUB": case "PUSH1": case "DUP1": cost = 3; break;
        case "MUL": cost = 5; break;
        case "PUSH0": cost = 2; break;
        case "MLOAD": need(1); growTo(Number(stack[stack.length - 1]) + WORD); cost = 3; break;
        case "MSTORE": need(2); growTo(Number(stack[stack.length - 1]) + WORD); cost = 3; break;
        case "SLOAD": { need(1); const k = stack[stack.length - 1]; cost = warm.has(k) ? WARM_READ : COLD_SLOAD; break; }
        case "SSTORE": {
          need(2);
          const k = stack[stack.length - 1], v = stack[stack.length - 2];
          cost = sstoreCost({ original: original.get(k) ?? 0n, current: storage.get(k) ?? 0n, next: v, cold: !warm.has(k) });
          break;
        }
      }
      cost += memoryCost(memWordsAfter) - memoryCost(memory.length / WORD);
    } catch (e) {
      snap(idx, pcBefore, 0, "error", `出错：${(e as Error).message}`, ins.op);
      return finish(gasLimit - INTRINSIC_GAS, false);
    }

    const sentry = ins.op === "SSTORE" && gasLeft <= SSTORE_STIPEND;
    if (cost > gasLeft || sentry) {
      const why = sentry
        ? `SSTORE 要求剩余 gas 大于 ${SSTORE_STIPEND}，现在只剩 ${gasLeft}。`
        : `${ins.op} 要 ${cost.toLocaleString("en-US")} gas，只剩 ${gasLeft.toLocaleString("en-US")}。`;
      gasLeft = 0;
      storage = new Map(original);
      snap(idx, pcBefore, cost, "oog", `gas 用完（out of gas）！${why}所有改动撤销，gas limit 全部扣光。`, ins.op);
      return finish(gasLimit - INTRINSIC_GAS, false);
    }
    gasLeft -= cost;
    pc += instrSize(ins);

    const pop = () => stack.pop()!;
    let msg = `${ins.op}：${OP_DESC[ins.op]}（${cost.toLocaleString("en-US")} gas）`;
    switch (ins.op) {
      case "STOP":
        snap(idx, pcBefore, cost, "stopped", "STOP：程序正常结束，存储的改动生效。");
        return finish(gasLimit - INTRINSIC_GAS - gasLeft, true);
      case "REVERT":
        storage = new Map(original);
        snap(idx, pcBefore, cost, "reverted", "REVERT：主动失败。存储改动全部撤销，但已经用掉的 gas 不退；没用完的退回。");
        return finish(gasLimit - INTRINSIC_GAS - gasLeft, false);
      case "ADD": { const a = pop(), b = pop(); stack.push((a + b) % MOD); break; }
      case "MUL": { const a = pop(), b = pop(); stack.push((a * b) % MOD); break; }
      case "SUB": { const a = pop(), b = pop(); stack.push((((a - b) % MOD) + MOD) % MOD); break; }
      case "PUSH0": stack.push(0n); break;
      case "PUSH1": stack.push(BigInt(ins.arg ?? 0)); break;
      case "DUP1": stack.push(stack[stack.length - 1]); break;
      case "MLOAD": {
        const off = Number(pop());
        while (memory.length < memWordsAfter * WORD) memory.push(0);
        stack.push(readWord(memory, off));
        break;
      }
      case "MSTORE": {
        const off = Number(pop()), v = pop();
        while (memory.length < memWordsAfter * WORD) memory.push(0);
        for (let i = 0; i < WORD; i++) memory[off + i] = Number((v >> BigInt(8 * (WORD - 1 - i))) & 0xffn);
        if (cost > 3) msg += `：其中 3 是指令本身，${cost - 3} 是内存扩展费`;
        break;
      }
      case "SLOAD": {
        const k = pop();
        const cold = !warm.has(k);
        warm.add(k);
        stack.push(storage.get(k) ?? 0n);
        msg += cold ? `：这一笔交易第一次碰 ${k} 号槽，算“冷”读` : "：这个槽已经热了";
        break;
      }
      case "SSTORE": {
        const k = pop(), v = pop();
        const cold = !warm.has(k);
        const before = storage.get(k) ?? 0n;
        warm.add(k);
        storage.set(k, v);
        msg += `：${k} 号槽 ${fmtWord(before)} → ${fmtWord(v)}` + (cold ? "，冷槽另加 2,100" : "");
        break;
      }
    }
    snap(idx, pcBefore, cost, "running", msg);
  }
  // 程序跑完没有 STOP，等同于 STOP
  return finish(gasLimit - INTRINSIC_GAS - gasLeft, true);
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function validateGasLimit(text: string): Parsed {
  const t = text.replace(/[,\s，]/g, "");
  if (t === "") return { ok: false, error: "请输入 gas limit（一个整数）。" };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, error: "gas limit 只能是整数，例如 50000。" };
  if (t.includes(".")) return { ok: false, error: "gas limit 必须是整数，不能有小数。" };
  const v = Number(t);
  if (v < INTRINSIC_GAS) return { ok: false, error: `gas limit 至少要 ${INTRINSIC_GAS.toLocaleString("en-US")}：这是每笔交易的基础费，连它都不够，交易根本进不了区块。` };
  if (v > TX_GAS_CAP) return { ok: false, error: `单笔交易的 gas limit 最多 ${TX_GAS_CAP.toLocaleString("en-US")}（2²⁴，Fusaka 升级的 EIP-7825 规定）。` };
  return { ok: true, value: v };
}
