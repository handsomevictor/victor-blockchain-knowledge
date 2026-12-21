// 历史证明（PoH）演示的纯逻辑：真实的 SHA-256（@noble/hashes），按 Solana 的方式记录“条目”（entry）。
//   空转一步：h ← sha256(h)
//   插入事件：h ← sha256(h ‖ sha256(事件内容))   （Solana 里叫 mixin）
// 每 TICK_HASHES 步空转记一个“tick”条目；插入事件时记一个“事件”条目。
// 每个条目记下：从上一个条目到这里一共算了几步（numHashes）和算完后的哈希。
// 验证时，只要知道上一个条目的哈希，每个条目都能单独重算，所以可以把条目分给多个核心同时验证。
// 演示的步数远小于真实值（主网每个 tick 要算上万次哈希），只为在浏览器里跑得动。
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";

export const START_TEXT = "PoH 演示起点";
export const TICK_HASHES = 100;
export const MAX_HASHES = 50_000;
export const MAX_EVENT_CHARS = 200;

export type Entry = {
  kind: "tick" | "event";
  numHashes: number;
  endCount: number;
  event?: string;
  hash: Uint8Array;
};

export type Chain = {
  start: Uint8Array;
  entries: Entry[];
  count: number; // 一共算了多少次哈希
  last: Uint8Array; // 当前哈希
  pending: number; // 上一个条目之后又空转了几步（还没记成条目）
};

export type Result = { ok: true; chain: Chain } | { ok: false; error: string };

export function newChain(): Chain {
  const start = sha256(utf8ToBytes(START_TEXT));
  return { start, entries: [], count: 0, last: start, pending: 0 };
}

/** 空转 n 步；每凑满 TICK_HASHES 步记一个 tick 条目。 */
export function advance(c: Chain, n: number): Result {
  if (!Number.isInteger(n) || n < 0) return { ok: false, error: "步数要是非负整数。" };
  if (c.count + n > MAX_HASHES) return { ok: false, error: `演示最多算 ${MAX_HASHES.toLocaleString("en-US")} 次哈希，请点“重来”。` };
  let h = c.last;
  let pending = c.pending;
  const entries = c.entries.slice();
  let count = c.count;
  for (let i = 0; i < n; i++) {
    h = sha256(h);
    count++;
    pending++;
    if (pending === TICK_HASHES) {
      entries.push({ kind: "tick", numHashes: pending, endCount: count, hash: h });
      pending = 0;
    }
  }
  return { ok: true, chain: { ...c, entries, count, last: h, pending } };
}

export function eventHash(text: string): Uint8Array {
  return sha256(utf8ToBytes(text));
}

/** 把一个事件（例如一笔交易）混进下一步哈希，并记一个事件条目。 */
export function record(c: Chain, text: string): Result {
  const t = text.trim();
  if (!t) return { ok: false, error: "请先写一点事件内容，例如“Alice 转给 Bob 1 SOL”。" };
  if (t.length > MAX_EVENT_CHARS) return { ok: false, error: `事件内容最多 ${MAX_EVENT_CHARS} 个字。` };
  if (c.count + 1 > MAX_HASHES) return { ok: false, error: `演示最多算 ${MAX_HASHES.toLocaleString("en-US")} 次哈希，请点“重来”。` };
  const h = sha256(concatBytes(c.last, eventHash(t)));
  const count = c.count + 1;
  const entry: Entry = { kind: "event", numHashes: c.pending + 1, endCount: count, event: t, hash: h };
  return { ok: true, chain: { ...c, entries: [...c.entries, entry], count, last: h, pending: 0 } };
}

/** 从上一个条目的哈希出发，重算一个条目，返回算出来的哈希。 */
export function computeEntry(prev: Uint8Array, e: Pick<Entry, "kind" | "numHashes" | "event">): Uint8Array {
  let h = prev;
  if (e.kind === "tick") {
    for (let i = 0; i < e.numHashes; i++) h = sha256(h);
    return h;
  }
  for (let i = 0; i < e.numHashes - 1; i++) h = sha256(h);
  return sha256(concatBytes(h, eventHash(e.event ?? "")));
}

const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export type Part = { from: number; to: number; hashes: number };

/** 把连续的条目切成至多 cores 段，让每段的哈希次数尽量接近。 */
export function splitWork(sizes: number[], cores: number): Part[] {
  const k = Math.max(0, Math.min(cores, sizes.length));
  if (k === 0) return [];
  const total = sizes.reduce((s, x) => s + x, 0);
  const parts: Part[] = [];
  let from = 0;
  let acc = 0;
  let cum = 0;
  for (let i = 0; i < sizes.length; i++) {
    acc += sizes[i];
    cum += sizes[i];
    const left = sizes.length - 1 - i; // 后面还剩几个条目
    const partsLeft = k - parts.length - 1; // 这一段之后还要切几段
    const goal = (total * (parts.length + 1)) / k;
    if (partsLeft > 0 && (cum >= goal || left === partsLeft)) {
      parts.push({ from, to: i, hashes: acc });
      from = i + 1;
      acc = 0;
    }
  }
  parts.push({ from, to: sizes.length - 1, hashes: acc });
  return parts;
}

export type Verdict = { ok: boolean; bad: number[]; work: number[]; parts: Part[] };

/** 并行验证：把条目切给 cores 个核心，每个核心从“上一个条目记录的哈希”出发各自重算。 */
export function verify(start: Uint8Array, entries: Entry[], cores: number): Verdict {
  const parts = splitWork(entries.map((e) => e.numHashes), cores);
  const bad: number[] = [];
  entries.forEach((e, i) => {
    const prev = i === 0 ? start : entries[i - 1].hash;
    if (!eq(computeEntry(prev, e), e.hash)) bad.push(i);
  });
  return { ok: bad.length === 0, bad, work: parts.map((p) => p.hashes), parts };
}

/** 篡改：只改某个事件的内容，记录的哈希不动（作弊者没重算）。 */
export function tamper(entries: Entry[], idx: number, text: string): Entry[] {
  return entries.map((e, i) => (i === idx && e.kind === "event" ? { ...e, event: text } : e));
}

/** 作弊者从第 idx 个条目开始全部重算，返回新条目和重算了多少次哈希（只能一步一步按顺序算）。 */
export function rewriteFrom(start: Uint8Array, entries: Entry[], idx: number): { entries: Entry[]; hashes: number } {
  const out = entries.slice();
  let hashes = 0;
  for (let i = idx; i < out.length; i++) {
    const prev = i === 0 ? start : out[i - 1].hash;
    out[i] = { ...out[i], hash: computeEntry(prev, out[i]) };
    hashes += out[i].numHashes;
  }
  return { entries: out, hashes };
}

export const short = (h: Uint8Array, n = 8) => bytesToHex(h).slice(0, n);
