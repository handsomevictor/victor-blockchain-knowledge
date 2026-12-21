// Merkle 树与 Merkle 证明的纯逻辑，按比特币的规则：节点哈希 = SHA-256d(左 ‖ 右)，某层个数为奇数时复制最后一个。
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";

export const sha256d = (b: Uint8Array): Uint8Array => sha256(sha256(b));

/** 用交易文本的 SHA-256d 充当“交易 ID”（真实比特币是对序列化后的交易字节做 SHA-256d）。 */
export const txid = (text: string): Uint8Array => sha256d(utf8ToBytes(text));

export function parent(left: Uint8Array, right: Uint8Array): Uint8Array {
  const cat = new Uint8Array(left.length + right.length);
  cat.set(left);
  cat.set(right, left.length);
  return sha256d(cat);
}

/** 自底向上逐层计算。levels[0] 是叶子，最后一层只有一个元素：Merkle 根。 */
export function buildLevels(leaves: Uint8Array[]): Uint8Array[][] {
  if (leaves.length === 0) throw new Error("至少需要一笔交易");
  const levels = [leaves.slice()];
  while (levels.at(-1)!.length > 1) {
    const cur = levels.at(-1)!;
    const next: Uint8Array[] = [];
    for (let i = 0; i < cur.length; i += 2) next.push(parent(cur[i], cur[i + 1] ?? cur[i]));
    levels.push(next);
  }
  return levels;
}

export type ProofStep = { sibling: Uint8Array; side: "left" | "right"; duplicated: boolean };

/** 第 index 片叶子的 Merkle 证明：从下往上，每层给出兄弟节点的哈希和它在左还是右。 */
export function proof(levels: Uint8Array[][], index: number): ProofStep[] {
  if (!Number.isInteger(index) || index < 0 || index >= levels[0].length) throw new Error("交易编号超出范围");
  const steps: ProofStep[] = [];
  let i = index;
  for (let k = 0; k < levels.length - 1; k++) {
    const row = levels[k];
    if (i % 2 === 0) {
      const dup = i + 1 >= row.length;
      steps.push({ sibling: dup ? row[i] : row[i + 1], side: "right", duplicated: dup });
    } else {
      steps.push({ sibling: row[i - 1], side: "left", duplicated: false });
    }
    i = Math.floor(i / 2);
  }
  return steps;
}

/** 轻节点做的事：从叶子哈希出发，按证明一路哈希上去，看是否等于区块头里的根。 */
export function verifyProof(leaf: Uint8Array, steps: ProofStep[], root: Uint8Array): boolean {
  let h = leaf;
  for (const s of steps) h = s.side === "right" ? parent(h, s.sibling) : parent(s.sibling, h);
  return h.length === root.length && h.every((v, i) => v === root[i]);
}

/** 画图用：从叶子到根经过的节点 path，以及证明里要提供的兄弟节点 siblings（复制出来的兄弟不算）。坐标为 [层, 序号]。 */
export function proofNodes(levels: Uint8Array[][], index: number): { path: [number, number][]; siblings: [number, number][] } {
  const path: [number, number][] = [];
  const siblings: [number, number][] = [];
  let i = index;
  for (let k = 0; k < levels.length; k++) {
    path.push([k, i]);
    if (k < levels.length - 1) {
      const s = i % 2 === 0 ? i + 1 : i - 1;
      if (s < levels[k].length) siblings.push([k, s]);
    }
    i = Math.floor(i / 2);
  }
  return { path, siblings };
}

/** 两棵同形状的树逐节点比较：哪些节点的哈希变了。 */
export function changedNodes(a: Uint8Array[][], b: Uint8Array[][]): boolean[][] {
  return a.map((row, k) => row.map((h, i) => {
    const o = b[k]?.[i];
    return !o || o.length !== h.length || o.some((v, j) => v !== h[j]);
  }));
}
