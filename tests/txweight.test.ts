import { describe, it, expect } from "vitest";
import { secp256k1, schnorr } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import * as btc from "@scure/btc-signer";
import {
  TYPES, txSize, feeFor, blockFits, varintLen, checkCounts, checkFeeRate, MAX_BLOCK_WEIGHT,
  type AddrType,
} from "../src/widgets/txweight/txweight";

// 安全约定：本文件不写任何私钥、签名或真实交易 ID。
// 交叉核对用的密钥、签名都在运行时随机生成；“上一笔交易的 ID”是对字面量 example 的哈希。

describe("per-part byte counts (hand-derived from the serialization format)", () => {
  it("input sizes: P2PKH 148 non-witness; P2WPKH 41 + 108 witness; P2TR 41 + 66 witness", () => {
    // P2PKH：outpoint 36 + 脚本长度 1 + 解锁脚本 107（1+72 签名，1+33 公钥）+ sequence 4
    expect(TYPES.p2pkh.input).toEqual({ nonWitness: 36 + 1 + 107 + 4, witness: 0 });
    // P2WPKH：解锁脚本为空；见证 = 条目数 1 + (1+72) + (1+33)
    expect(TYPES.p2wpkh.input).toEqual({ nonWitness: 41, witness: 1 + 1 + 72 + 1 + 33 });
    // P2TR key path：见证 = 条目数 1 + (1+64)
    expect(TYPES.p2tr.input).toEqual({ nonWitness: 41, witness: 1 + 1 + 64 });
  });
  it("output sizes: 8-byte amount + 1-byte length + locking script (25 / 22 / 34)", () => {
    expect(TYPES.p2pkh.output).toBe(8 + 1 + 25);
    expect(TYPES.p2wpkh.output).toBe(8 + 1 + 22);
    expect(TYPES.p2tr.output).toBe(8 + 1 + 34);
  });
  it("varint length", () => {
    expect(varintLen(1)).toBe(1);
    expect(varintLen(252)).toBe(1);
    expect(varintLen(253)).toBe(3);
    expect(varintLen(65535)).toBe(3);
  });
});

describe("txSize: weight = non-witness × 4 + witness, vB = ceil(weight / 4)", () => {
  it("1 input, 2 outputs: P2PKH 226 vB, P2WPKH 141 vB (140.5), P2TR 154 vB", () => {
    const a = txSize("p2pkh", 1, 2);
    expect(a).toMatchObject({ nonWitness: 226, witness: 0, weight: 904, vsize: 226 });
    const b = txSize("p2wpkh", 1, 2);
    expect(b).toMatchObject({ nonWitness: 113, witness: 110, weight: 562, vsize: 141 });
    expect(b.weight / 4).toBe(140.5);
    const c = txSize("p2tr", 1, 2);
    expect(c).toMatchObject({ nonWitness: 137, witness: 68, weight: 616, vsize: 154 });
  });
  it("P2WPKH follows vB = 10.5 + 68·inputs + 31·outputs (used by the wallet widget)", () => {
    for (let i = 1; i <= 20; i++) for (let o = 1; o <= 5; o++) {
      expect(txSize("p2wpkh", i, o).weight / 4).toBeCloseTo(10.5 + 68 * i + 31 * o, 9);
    }
  });
  it("raw bytes = non-witness + witness, and rows add up", () => {
    const s = txSize("p2tr", 3, 4);
    expect(s.raw).toBe(s.nonWitness + s.witness);
    expect(s.rows.reduce((t, r) => t + r.nonWitness, 0)).toBe(s.nonWitness);
    expect(s.rows.reduce((t, r) => t + r.witness, 0)).toBe(s.witness);
  });
  it("legacy-only transactions have no marker/flag bytes", () => {
    expect(txSize("p2pkh", 2, 2).witness).toBe(0);
    expect(txSize("p2wpkh", 2, 2).rows.find((r) => r.key === "marker")?.witness).toBe(2);
  });
  it("uses 3-byte varints from 253 inputs on", () => {
    expect(txSize("p2wpkh", 253, 1).nonWitness - txSize("p2wpkh", 252, 1).nonWitness).toBe(41 + 2);
  });
});

describe("fees and block capacity", () => {
  it("fee = ceil(vB × sat/vB)", () => {
    expect(feeFor(141, 1)).toBe(141);
    expect(feeFor(141, 2)).toBe(282);
    expect(feeFor(141, 0.1)).toBe(15); // 14.1 → 15
    expect(feeFor(226, 10)).toBe(2260);
  });
  it("how many such transactions fit into a 4,000,000 WU block", () => {
    expect(MAX_BLOCK_WEIGHT).toBe(4_000_000);
    expect(blockFits(txSize("p2pkh", 1, 2))).toBe(4424);
    expect(blockFits(txSize("p2wpkh", 1, 2))).toBe(7117);
    expect(blockFits(txSize("p2tr", 1, 2))).toBe(6493);
  });
  it("rejects bad counts and fee rates with Chinese messages", () => {
    expect(checkCounts(0, 2)).toMatch(/输入/);
    expect(checkCounts(1, 0)).toMatch(/输出/);
    expect(checkCounts(1.5, 2)).toMatch(/整数/);
    expect(checkCounts(101, 2)).toMatch(/100/);
    expect(checkCounts(Number.NaN, 2)).toMatch(/输入/);
    expect(checkCounts(1, 2)).toBeNull();
    expect(checkFeeRate(0)).toMatch(/0\.1/);
    expect(checkFeeRate(Number.NaN)).toMatch(/数字/);
    expect(checkFeeRate(5000)).toMatch(/1000/);
    expect(checkFeeRate(0.1)).toBeNull();
  });
});

// 用经过审计的 @scure/btc-signer 真签一笔交易，核对上面的手算大小。
// ECDSA 签名（DER 编码 + 1 字节 sighash）通常长 71–72 字节（偶尔 70 或更短），模型按 72 字节算；Schnorr 固定 64 字节。
describe("cross-check against real signed transactions built with @scure/btc-signer (runtime-random keys)", () => {
  const prevTxid = sha256(new TextEncoder().encode("example"));
  const build = (type: AddrType) => {
    const sk = secp256k1.utils.randomSecretKey();
    const pub = secp256k1.getPublicKey(sk, true);
    const pay =
      type === "p2pkh" ? btc.p2pkh(pub) : type === "p2wpkh" ? btc.p2wpkh(pub) : btc.p2tr(schnorr.getPublicKey(sk));
    const tx = new btc.Transaction({ allowLegacyWitnessUtxo: true });
    tx.addInput({ ...pay, txid: prevTxid, index: 0, witnessUtxo: { script: pay.script, amount: 100_000n } });
    tx.addOutput({ script: pay.script, amount: 40_000n });
    tx.addOutput({ script: pay.script, amount: 59_000n });
    tx.sign(sk);
    tx.finalize();
    return tx;
  };
  it("P2WPKH matches the model up to the actual signature length, P2TR exactly; P2PKH is within the 68–72-byte DER signature range", () => {
    for (let i = 0; i < 5; i++) {
      const w = build("p2wpkh");
      // 见证里的签名长度 L（DER + sighash）随机，通常 72，偶尔 71 或更短；模型按 72 算，见证字节 ×1
      const L = w.getInput(0).finalScriptWitness![0].length;
      expect(L).toBeGreaterThanOrEqual(69);
      expect(L).toBeLessThanOrEqual(73);
      expect(w.weight).toBe(txSize("p2wpkh", 1, 2).weight - (72 - L));
      expect(w.vsize).toBe(Math.ceil(w.weight / 4));
      const t = build("p2tr");
      expect(t.weight).toBe(txSize("p2tr", 1, 2).weight);
      expect(t.vsize).toBe(154);
      const l = build("p2pkh");
      expect(l.vsize).toBeGreaterThanOrEqual(223);
      expect(l.vsize).toBeLessThanOrEqual(227);
    }
  });
});
