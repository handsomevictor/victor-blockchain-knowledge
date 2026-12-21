import { describe, it, expect } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { sha256d, txid, parent, buildLevels, proof, verifyProof, proofNodes, changedNodes } from "../src/widgets/merkle/merkle";

const leaves = (n: number) => Array.from({ length: n }, (_, i) => txid(`tx ${i}`));
const eq = (a: Uint8Array, b: Uint8Array) => bytesToHex(a) === bytesToHex(b);

describe("hash helpers", () => {
  it("sha256d is SHA-256 twice", () => {
    const x = new Uint8Array([1, 2, 3]);
    expect(bytesToHex(sha256d(x))).toBe(bytesToHex(sha256(sha256(x))));
  });
  it("parent hashes the 64-byte concatenation", () => {
    const a = txid("a"), b = txid("b");
    const cat = new Uint8Array(64); cat.set(a); cat.set(b, 32);
    expect(eq(parent(a, b), sha256d(cat))).toBe(true);
  });
});

describe("buildLevels (Bitcoin rule)", () => {
  it("one leaf: the root is the leaf itself", () => {
    const l = leaves(1);
    const lv = buildLevels(l);
    expect(lv.length).toBe(1);
    expect(eq(lv[0][0], l[0])).toBe(true);
  });
  it("rejects an empty list", () => {
    expect(() => buildLevels([])).toThrow();
  });
  it("odd count duplicates the last node: [a,b,c] and [a,b,c,c] share a root (CVE-2012-2459)", () => {
    const [a, b, c] = leaves(3);
    const r3 = buildLevels([a, b, c]).at(-1)![0];
    const r4 = buildLevels([a, b, c, c]).at(-1)![0];
    expect(eq(r3, r4)).toBe(true);
    expect(eq(r3, parent(parent(a, b), parent(c, c)))).toBe(true);
  });
  it("level sizes for 5 leaves are 5, 3, 2, 1", () => {
    expect(buildLevels(leaves(5)).map((x) => x.length)).toEqual([5, 3, 2, 1]);
  });
  it("reproduces the public Merkle root of Bitcoin block 100000 from its 4 txids", () => {
    // 区块浏览器显示的 txid 与 Merkle 根是字节反转后的十六进制，这里先反转回内部字节序。
    const ids = [
      "8c14f0db3df150123e6f3dbbf30f8b955a8249b62ac1d1ff16284aefa3d06d87",
      "fff2525b8931402dd09222c50775608f75787bd2b87e56995a7bdd30f79702c4",
      "6359f0868171b1d194cbee1af2f16ea598ae8fad666d9b012c8ed2b79a236ec4",
      "e9a66845e05d5abc0ad04ec80f774a7e585c6e8db975962d069a522137b80c1d",
    ].map((h) => hexToBytes(h).reverse());
    const root = buildLevels(ids).at(-1)![0];
    expect(bytesToHex(root.slice().reverse())).toBe("f3e94742aca4b5ef85488dc37c06c3282295ffec960994b2c0d5ac2a25a95766");
  });
});

describe("Merkle proofs", () => {
  it("every leaf's proof verifies, for 1 to 16 leaves", () => {
    for (let n = 1; n <= 16; n++) {
      const lv = buildLevels(leaves(n));
      const root = lv.at(-1)![0];
      for (let i = 0; i < n; i++) expect(verifyProof(lv[0][i], proof(lv, i), root), `n=${n} i=${i}`).toBe(true);
    }
  });
  it("proof length is ceil(log2 n)", () => {
    for (let n = 2; n <= 16; n++) {
      const lv = buildLevels(leaves(n));
      expect(proof(lv, n - 1).length).toBe(Math.ceil(Math.log2(n)));
    }
  });
  it("marks a duplicated sibling (odd level)", () => {
    const lv = buildLevels(leaves(3));
    const p = proof(lv, 2);
    expect(p[0].duplicated).toBe(true);
    expect(p[0].side).toBe("right");
    expect(eq(p[0].sibling, lv[0][2])).toBe(true);
  });
  it("a tampered leaf fails against the original root", () => {
    const l = leaves(8);
    const lv = buildLevels(l);
    const root = lv.at(-1)![0];
    for (let i = 0; i < 8; i++) expect(verifyProof(txid("forged"), proof(lv, i), root)).toBe(false);
  });
  it("a proof for the wrong position fails", () => {
    const lv = buildLevels(leaves(8));
    expect(verifyProof(lv[0][3], proof(lv, 4), lv.at(-1)![0])).toBe(false);
  });
  it("rejects an out-of-range index", () => {
    expect(() => proof(buildLevels(leaves(4)), 4)).toThrow();
  });
});

describe("highlight helpers", () => {
  it("proofNodes lists the path and the siblings level by level", () => {
    const lv = buildLevels(leaves(8));
    const p = proofNodes(lv, 5);
    expect(p.path).toEqual([[0, 5], [1, 2], [2, 1], [3, 0]]);
    expect(p.siblings).toEqual([[0, 4], [1, 3], [2, 0]]);
  });
  it("proofNodes skips a duplicated sibling", () => {
    const p = proofNodes(buildLevels(leaves(3)), 2);
    expect(p.siblings).toEqual([[1, 0]]);
  });
  it("changedNodes marks exactly the leaf-to-root path of a tampered leaf", () => {
    const l = leaves(8);
    const a = buildLevels(l);
    const l2 = l.slice(); l2[5] = txid("forged");
    const b = buildLevels(l2);
    const ch = changedNodes(a, b);
    const marked: [number, number][] = [];
    ch.forEach((row, k) => row.forEach((v, i) => v && marked.push([k, i])));
    expect(marked).toEqual([[0, 5], [1, 2], [2, 1], [3, 0]]);
  });
});
