// 每章的"区块头"：hash(h) = SHA-256(prev(h) | h | title | question)，prev(1) = 64 个 0。
import { createHash } from "node:crypto";
import { chapters as allChapters, type Chapter } from "../data/chapters";

export type BlockLink = { height: number; prev: string; hash: string };

const ZERO = "0".repeat(64);

export async function chainHashes(list: Chapter[]): Promise<BlockLink[]> {
  const sorted = [...list].sort((a, b) => a.height - b.height);
  const out: BlockLink[] = [];
  let prev = ZERO;
  for (const ch of sorted) {
    const hash = createHash("sha256").update(`${prev}|${ch.height}|${ch.title}|${ch.question}`, "utf8").digest("hex");
    out.push({ height: ch.height, prev, hash });
    prev = hash;
  }
  return out;
}

export async function blockHash(height: number): Promise<{ prev: string; hash: string }> {
  const link = (await chainHashes(allChapters)).find((l) => l.height === height);
  if (!link) throw new Error(`No chapter at height ${height}`);
  return { prev: link.prev, hash: link.hash };
}
