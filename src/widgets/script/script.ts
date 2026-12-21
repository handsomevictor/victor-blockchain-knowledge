// 比特币脚本单步执行器（教学简化版）的纯逻辑。
// 签名、公钥都用符号表示（⟨sig_Alice⟩、⟨pubKey_Alice⟩），不是任何真实的密钥或签名。
// “签名有效”在这里简化为：签名者和公钥的主人是同一个人。
// 哈希是对占位文字（如“示意公钥：Alice”）真算的 HASH160 = RIPEMD-160(SHA-256(·))，只用来演示对得上、对不上。
// 执行顺序和真实节点一致：先执行解锁脚本，再拿它留下的栈执行锁定脚本；
// P2SH 通过第一关后，把 redeemScript 展开，用剩下的栈再执行一遍。
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export type Who = "Alice" | "Bob" | "Carol" | "Mallory";
export type Item =
  | { kind: "sig"; who: Who }
  | { kind: "pub"; who: Who }
  | { kind: "hash"; hex: string }
  | { kind: "bool"; v: boolean }
  | { kind: "num"; v: number }
  | { kind: "script"; text: string }
  | { kind: "data"; text: string };

export type OpName =
  | "PUSH" | "OP_0" | "OP_1" | "OP_2" | "OP_3" | "OP_DUP" | "OP_HASH160" | "OP_EQUAL" | "OP_EQUALVERIFY"
  | "OP_CHECKSIG" | "OP_CHECKMULTISIG" | "OP_RETURN";
export type Op = { name: OpName; push?: Item };
export type Phase = "unlock" | "lock" | "redeem";

export type Scenario = {
  id: string;
  group: "p2pkh" | "p2sh" | "opreturn";
  title: string;
  desc: string;
  unlock: Op[];
  lock: Op[];
  redeem?: Op[];
  expect: "ok" | "fail";
};

export type State = {
  phase: Phase;
  pc: number;
  stack: Item[];
  status: "running" | "ok" | "fail";
  msg: string;
  /** 刚刚执行的那条指令（用于高亮） */
  cur?: { phase: Phase; idx: number };
  failedOp?: OpName;
  saved?: Item[];
};

export const hash160Hex = (text: string) => bytesToHex(ripemd160(sha256(new TextEncoder().encode(text))));
const pubText = (who: Who) => `示意公钥：${who}`;
const short = (hex: string) => `${hex.slice(0, 8)}…`;

export function itemLabel(it: Item): string {
  switch (it.kind) {
    case "sig": return `⟨sig_${it.who}⟩`;
    case "pub": return `⟨pubKey_${it.who}⟩`;
    case "hash": return short(it.hex);
    case "bool": return it.v ? "TRUE" : "FALSE";
    case "num": return it.v === 0 ? "空（0）" : String(it.v);
    case "script": return "⟨redeemScript⟩";
    case "data": return `⟨“${it.text}”⟩`;
  }
}

export const opLabel = (op: Op) => (op.name === "PUSH" && op.push ? (op.push.kind === "hash" ? `⟨${short(op.push.hex)}⟩` : itemLabel(op.push)) : op.name);

// ───────────── 场景 ─────────────

const push = (item: Item): Op => ({ name: "PUSH", push: item });
const sig = (who: Who): Op => push({ kind: "sig", who });
const pub = (who: Who): Op => push({ kind: "pub", who });
const op = (name: OpName): Op => ({ name });

const p2pkhLock = (owner: Who): Op[] => [
  op("OP_DUP"), op("OP_HASH160"), push({ kind: "hash", hex: hash160Hex(pubText(owner)) }), op("OP_EQUALVERIFY"), op("OP_CHECKSIG"),
];

export const MULTISIG_TEXT = "OP_2 ⟨pubKey_Alice⟩ ⟨pubKey_Bob⟩ ⟨pubKey_Carol⟩ OP_3 OP_CHECKMULTISIG";
const MULTISIG_OPS: Op[] = [op("OP_2"), pub("Alice"), pub("Bob"), pub("Carol"), op("OP_3"), op("OP_CHECKMULTISIG")];
const p2shLock: Op[] = [op("OP_HASH160"), push({ kind: "hash", hex: hash160Hex(MULTISIG_TEXT) }), op("OP_EQUAL")];
const redeemPush = (text: string) => push({ kind: "script", text });

export const SCENARIOS: Scenario[] = [
  {
    id: "p2pkh-ok", group: "p2pkh", title: "Alice 正常花钱",
    desc: "Alice 出示自己的签名和公钥。",
    unlock: [sig("Alice"), pub("Alice")], lock: p2pkhLock("Alice"), expect: "ok",
  },
  {
    id: "p2pkh-wrongkey", group: "p2pkh", title: "Mallory 用自己的钥匙",
    desc: "Mallory 用自己的私钥签名，出示自己的公钥。",
    unlock: [sig("Mallory"), pub("Mallory")], lock: p2pkhLock("Alice"), expect: "fail",
  },
  {
    id: "p2pkh-wrongsig", group: "p2pkh", title: "Mallory 冒用 Alice 的公钥",
    desc: "Alice 的公钥是公开的，Mallory 抄来出示；但签名只能用自己的私钥做。",
    unlock: [sig("Mallory"), pub("Alice")], lock: p2pkhLock("Alice"), expect: "fail",
  },
  {
    id: "p2sh-ok", group: "p2sh", title: "2-of-3：Alice + Carol 签名",
    desc: "三人里任意两人签名即可。签名要按公钥的顺序排：先 Alice 后 Carol。",
    unlock: [op("OP_0"), sig("Alice"), sig("Carol"), redeemPush(MULTISIG_TEXT)], lock: p2shLock, redeem: MULTISIG_OPS, expect: "ok",
  },
  {
    id: "p2sh-order", group: "p2sh", title: "2-of-3：顺序放反",
    desc: "还是 Alice 和 Carol 的签名，但先放 Carol、后放 Alice。",
    unlock: [op("OP_0"), sig("Carol"), sig("Alice"), redeemPush(MULTISIG_TEXT)], lock: p2shLock, redeem: MULTISIG_OPS, expect: "fail",
  },
  {
    id: "p2sh-onesig", group: "p2sh", title: "2-of-3：只有一个真签名",
    desc: "Alice 签了，另一个签名是 Mallory 做的。",
    unlock: [op("OP_0"), sig("Alice"), sig("Mallory"), redeemPush(MULTISIG_TEXT)], lock: p2shLock, redeem: MULTISIG_OPS, expect: "fail",
  },
  {
    id: "p2sh-wrongscript", group: "p2sh", title: "换一段脚本冒充",
    desc: "Mallory 出示一段“只要 Mallory 一个签名”的脚本，想蒙混过关。",
    unlock: [sig("Mallory"), redeemPush("OP_1 ⟨pubKey_Mallory⟩ OP_1 OP_CHECKMULTISIG")], lock: p2shLock, expect: "fail",
  },
  {
    id: "opreturn", group: "opreturn", title: "OP_RETURN 数据输出",
    desc: "锁定脚本以 OP_RETURN 开头，后面跟一段数据。无论出示什么都花不掉。",
    unlock: [sig("Alice")], lock: [op("OP_RETURN"), push({ kind: "data", text: "hello" })], expect: "fail",
  },
];

// ───────────── 执行 ─────────────

const same = (a: Item, b: Item) => JSON.stringify(a) === JSON.stringify(b);
const truthy = (it: Item | undefined) =>
  !!it && ((it.kind === "bool" && it.v) || (it.kind === "num" && it.v !== 0) || (it.kind !== "bool" && it.kind !== "num"));
const sigOk = (s: Item | undefined, p: Item | undefined) => s?.kind === "sig" && p?.kind === "pub" && s.who === p.who;
const PHASE_NAME: Record<Phase, string> = { unlock: "解锁脚本", lock: "锁定脚本", redeem: "redeemScript " };

const opsOf = (s: Scenario, ph: Phase) => (ph === "unlock" ? s.unlock : ph === "lock" ? s.lock : s.redeem ?? []);

export function initial(s: Scenario): State {
  return {
    phase: "unlock", pc: 0, stack: [], status: "running",
    msg: "开始：栈是空的。先执行花钱的人给出的解锁脚本，再用它留下的栈执行锁定脚本。",
  };
}

export function step(s: Scenario, st: State): State {
  if (st.status !== "running") return st;
  const ops = opsOf(s, st.phase);
  const o = ops[st.pc];
  const stack = [...st.stack];
  const cur = { phase: st.phase, idx: st.pc };
  const fail = (msg: string): State => ({ ...st, stack, cur, status: "fail", msg: `✗ ${msg}`, failedOp: o.name, pc: st.pc + 1 });
  const need = (k: number) => stack.length >= k;
  let msg = "";

  switch (o.name) {
    case "PUSH":
      stack.push(o.push!);
      msg = `把 ${itemLabel(o.push!)} 压到栈顶。`;
      break;
    case "OP_0": case "OP_1": case "OP_2": case "OP_3": {
      const v = Number(o.name.slice(3));
      stack.push({ kind: "num", v });
      msg = v === 0 ? "OP_0：压入一个空值。（多签的历史遗留：OP_CHECKMULTISIG 会多拿走一个元素，这里先垫一个。）" : `${o.name}：压入数字 ${v}。`;
      break;
    }
    case "OP_DUP":
      if (!need(1)) return fail("OP_DUP：栈是空的，没东西可复制。");
      stack.push(stack[stack.length - 1]);
      msg = `OP_DUP：把栈顶的 ${itemLabel(stack[stack.length - 1])} 复制一份。`;
      break;
    case "OP_HASH160": {
      if (!need(1)) return fail("OP_HASH160：栈是空的。");
      const it = stack.pop()!;
      const text = it.kind === "pub" ? pubText(it.who) : it.kind === "script" ? it.text : itemLabel(it);
      const h: Item = { kind: "hash", hex: hash160Hex(text) };
      stack.push(h);
      msg = `OP_HASH160：取出 ${itemLabel(it)}，算它的 HASH160，得到 ${itemLabel(h)}，放回栈顶。`;
      break;
    }
    case "OP_EQUAL":
    case "OP_EQUALVERIFY": {
      if (!need(2)) return fail(`${o.name}：栈里不足两个元素。`);
      const b = stack.pop()!, a = stack.pop()!;
      const eq = same(a, b);
      if (o.name === "OP_EQUAL") {
        stack.push({ kind: "bool", v: eq });
        msg = eq
          ? `OP_EQUAL：${itemLabel(a)} 和 ${itemLabel(b)} 相同，压入 TRUE。`
          : `OP_EQUAL：${itemLabel(a)} 和 ${itemLabel(b)} 不同，压入 FALSE。`;
      } else {
        if (!eq) return fail(`OP_EQUALVERIFY：${itemLabel(a)} ≠ ${itemLabel(b)}。出示的公钥算出来的哈希，和锁上写的对不上：这不是锁上指定的那把公钥。脚本失败。`);
        msg = `OP_EQUALVERIFY：${itemLabel(a)} = ${itemLabel(b)}，公钥对得上。两者都移出栈，继续。`;
      }
      break;
    }
    case "OP_CHECKSIG": {
      if (!need(2)) return fail("OP_CHECKSIG：栈里不足两个元素。");
      const p = stack.pop()!, sg = stack.pop()!;
      const ok = sigOk(sg, p);
      stack.push({ kind: "bool", v: ok });
      msg = ok
        ? `OP_CHECKSIG：取出 ${itemLabel(p)} 和 ${itemLabel(sg)}，验证签名（第 6 章）：有效，压入 TRUE。`
        : `OP_CHECKSIG：取出 ${itemLabel(p)} 和 ${itemLabel(sg)}，验证签名：这个签名不是这把公钥对应的私钥做的，压入 FALSE。`;
      break;
    }
    case "OP_CHECKMULTISIG": {
      const nItem = stack.pop();
      if (nItem?.kind !== "num") return fail("OP_CHECKMULTISIG：栈顶应当是公钥个数。");
      if (!need(nItem.v)) return fail("OP_CHECKMULTISIG：公钥不够。");
      const keys = stack.splice(stack.length - nItem.v, nItem.v);
      const mItem = stack.pop();
      if (mItem?.kind !== "num") return fail("OP_CHECKMULTISIG：缺少“需要几个签名”的数字。");
      if (!need(mItem.v + 1)) return fail("OP_CHECKMULTISIG：签名不够（或者少了开头那个空值）。");
      const sigs = stack.splice(stack.length - mItem.v, mItem.v);
      stack.pop(); // 历史遗留：多拿走的那个元素（规定必须是空值）
      let ki = 0, matched = 0;
      for (const sg of sigs) {
        while (ki < keys.length && !sigOk(sg, keys[ki])) ki++;
        if (ki === keys.length) break;
        matched++;
        ki++;
      }
      const ok = matched === sigs.length;
      stack.push({ kind: "bool", v: ok });
      const sigList = sigs.map(itemLabel).join("、");
      msg = ok
        ? `OP_CHECKMULTISIG：要 ${mItem.v} 个签名、共 ${nItem.v} 把公钥。按公钥顺序逐个核对 ${sigList}：都有效，压入 TRUE。`
        : `OP_CHECKMULTISIG：要 ${mItem.v} 个签名、共 ${nItem.v} 把公钥。按公钥顺序逐个核对 ${sigList}：没能全部对上（签名必须按公钥的先后顺序排，且每个都有效），压入 FALSE。`;
      break;
    }
    case "OP_RETURN":
      return fail("OP_RETURN：一执行到它，脚本立刻判定失败。所以这个输出永远花不掉，节点可以把它从 UTXO 集合里直接剔除。后面的数据只是“刻”在链上。");
  }

  let next: State = { ...st, stack, cur, msg, pc: st.pc + 1 };
  if (next.pc < ops.length) return next;

  // 这一段脚本执行完了
  if (st.phase === "unlock") {
    return { ...next, phase: "lock", pc: 0, saved: stack, msg: `${msg}　解锁脚本执行完，接着执行锁定脚本。` };
  }
  const top = stack[stack.length - 1];
  if (st.phase === "lock" && s.group === "p2sh") {
    if (!truthy(top)) {
      return { ...next, status: "fail", failedOp: o.name, msg: `${msg}　✗ 第一关没过：出示的 redeemScript 的哈希和锁上写的不一样。脚本失败。` };
    }
    const rest = [...(st.saved ?? [])];
    rest.pop();
    return {
      ...next, phase: "redeem", pc: 0, stack: rest,
      msg: `${msg}　第一关通过：脚本的“指纹”对上了。第二关：把 redeemScript 展开成指令，用剩下的栈执行它。`,
    };
  }
  if (truthy(top)) return { ...next, status: "ok", msg: `${msg}　✓ ${PHASE_NAME[st.phase]}执行完，栈顶是 TRUE：解锁成功，这笔钱可以花。` };
  return { ...next, status: "fail", failedOp: o.name, msg: `${msg}　✗ 执行完了，但栈顶不是 TRUE：解锁失败。` };
}

/** 从头执行到结束，返回每一步之后的快照（第 0 个是初始状态）。 */
export function trace(s: Scenario): State[] {
  const out = [initial(s)];
  for (let i = 0; i < 60 && out[out.length - 1].status === "running"; i++) out.push(step(s, out[out.length - 1]));
  return out;
}
