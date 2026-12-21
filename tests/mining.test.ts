import { describe, it, expect } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  serializeHeader, hashHeader, displayHex, leadingZeroBits, meetsTarget,
  toyHeader, Miner, fromCompact, toCompact, targetForZeroBits, difficultyOf, DIFF1_TARGET,
  expectedTries, geomTail, histogram, sampleStats, validateZeroBits,
} from "../src/widgets/mining/mining";

// 安全约定：本文件只用虚构的玩具区块头；不出现任何真实区块头、真实哈希或秘密值。
// 这里的 nonce 是区块头里公开的计数器，和签名用的秘密随机数无关。

describe("serializeHeader（80 字节，与比特币的字段顺序一致）", () => {
  const h = toyHeader(0, 8);
  const b = serializeHeader(h);
  it("is exactly 80 bytes: 4 + 32 + 32 + 4 + 4 + 4", () => {
    expect(b.length).toBe(80);
  });
  it("writes integers little-endian; nonce sits in the last 4 bytes", () => {
    const b2 = serializeHeader({ ...h, nonce: 0x01020304 });
    expect([...b2.slice(76, 80)]).toEqual([4, 3, 2, 1]);
    const b3 = serializeHeader({ ...h, version: 0x20000000 });
    expect([...b3.slice(0, 4)]).toEqual([0, 0, 0, 0x20]);
  });
  it("copies prev hash and Merkle root into bytes 4–35 and 36–67", () => {
    expect([...b.slice(4, 36)]).toEqual([...h.prevHash]);
    expect([...b.slice(36, 68)]).toEqual([...h.merkleRoot]);
  });
});

describe("hashHeader = SHA-256 做两次", () => {
  it("equals sha256(sha256(header))", () => {
    const b = serializeHeader(toyHeader(3, 10));
    expect(hashHeader(b)).toEqual(sha256(sha256(b)));
  });
  it("displayHex reverses byte order, like block explorers", () => {
    const h = new Uint8Array(32);
    h[31] = 0xab;
    h[0] = 0x01;
    const s = displayHex(h);
    expect(s.startsWith("ab")).toBe(true);
    expect(s.endsWith("01")).toBe(true);
    expect(s.length).toBe(64);
  });
});

describe("leadingZeroBits / meetsTarget", () => {
  it("counts zero bits of the displayed (big-endian) number", () => {
    const h = new Uint8Array(32).fill(0xff);
    expect(leadingZeroBits(h)).toBe(0);
    h[31] = 0x00; h[30] = 0x0f; // 显示为 00 0f ff …
    expect(leadingZeroBits(h)).toBe(12);
    expect(leadingZeroBits(new Uint8Array(32))).toBe(256);
  });
  it("hash < 2^(256−d) exactly when it has at least d leading zero bits", () => {
    const h = new Uint8Array(32).fill(0xff);
    h[31] = 0x00; h[30] = 0x0f;
    expect(meetsTarget(h, 12)).toBe(true);
    expect(meetsTarget(h, 13)).toBe(false);
  });
});

describe("compact 'bits' encoding", () => {
  it("decodes the difficulty-1 value 0x1d00ffff to 0xffff × 2^208", () => {
    expect(fromCompact(0x1d00ffff)).toBe(0xffffn << 208n);
    expect(DIFF1_TARGET).toBe(0xffffn << 208n);
  });
  it("encodes 0xffff × 2^208 back to 0x1d00ffff", () => {
    expect(toCompact(0xffffn << 208n)).toBe(0x1d00ffff);
  });
  it("round-trips the power-of-two targets used by the toy miner", () => {
    for (let d = 1; d <= 64; d++) {
      const t = targetForZeroBits(d);
      expect(t).toBe(1n << BigInt(256 - d));
      expect(fromCompact(toCompact(t))).toBe(t);
    }
  });
  it("difficulty = difficulty-1 target ÷ target; d zero bits ≈ 2^(d−32)", () => {
    expect(difficultyOf(DIFF1_TARGET)).toBe(1);
    const d40 = difficultyOf(targetForZeroBits(40));
    expect(d40 / 2 ** 8).toBeCloseTo(1, 4);
  });
});

describe("Miner（逐个试 nonce）", () => {
  it("finds a nonce that meets the target, and no earlier nonce does", () => {
    const m = new Miner(toyHeader(1, 8));
    let r = m.step(100000);
    while (r.found === null) r = m.step(100000);
    const found = r.found;
    expect(meetsTarget(hashHeader(serializeHeader({ ...toyHeader(1, 8), nonce: found })), 8)).toBe(true);
    for (let n = 0; n < found; n++) {
      expect(meetsTarget(hashHeader(serializeHeader({ ...toyHeader(1, 8), nonce: n })), 8)).toBe(false);
    }
    expect(m.tries).toBe(found + 1);
  });
  it("is deterministic for the same header; a new extranonce changes the Merkle root", () => {
    const a = toyHeader(5, 8), b = toyHeader(6, 8);
    expect(a.merkleRoot).toEqual(toyHeader(5, 8).merkleRoot);
    expect(a.merkleRoot).not.toEqual(b.merkleRoot);
    const run = (h: ReturnType<typeof toyHeader>) => { const m = new Miner(h); let r = m.step(1e6); while (r.found === null) r = m.step(1e6); return r.found; };
    expect(run(a)).toBe(run(toyHeader(5, 8)));
  });
  it("respects the chunk size (so the page can yield between chunks)", () => {
    const m = new Miner(toyHeader(2, 30));
    const r = m.step(500);
    expect(r.found).toBeNull();
    expect(m.tries).toBe(500);
  });
  it("average tries over many runs is close to 2^d (geometric distribution)", () => {
    const d = 6, N = 400;
    let sum = 0;
    for (let run = 0; run < N; run++) {
      const m = new Miner(toyHeader(1000 + run, d));
      let r = m.step(1e6);
      while (r.found === null) r = m.step(1e6);
      sum += m.tries;
    }
    expect(sum / N).toBeGreaterThan(64 * 0.85);
    expect(sum / N).toBeLessThan(64 * 1.15);
  });
});

describe("statistics helpers", () => {
  it("expectedTries(d) = 2^d", () => {
    expect(expectedTries(20)).toBe(1048576);
  });
  it("geomTail(k, p) = P(T > k) = (1 − p)^k", () => {
    expect(geomTail(0, 0.5)).toBe(1);
    expect(geomTail(3, 0.5)).toBeCloseTo(0.125, 12);
  });
  it("P(T > mean) ≈ e^−1 ≈ 36.8% for small p", () => {
    expect(geomTail(4096, 1 / 4096)).toBeCloseTo(Math.exp(-1), 3);
  });
  it("histogram bins cover all samples and expected counts sum to N", () => {
    const samples = [1, 5, 10, 20, 40, 64, 64, 100, 300, 1000];
    const bins = histogram(samples, 64, 4, 4);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(samples.length);
    expect(bins.reduce((s, b) => s + b.expected, 0)).toBeCloseTo(samples.length, 9);
    expect(bins[bins.length - 1].hi).toBe(Infinity);
    expect(bins.length).toBe(17); // 4 × 4 个格子 + 最后一个“更多”
  });
  it("sampleStats gives mean, median, max", () => {
    expect(sampleStats([1, 2, 3, 10])).toEqual({ n: 4, mean: 4, median: 2.5, max: 10 });
    expect(sampleStats([])).toEqual({ n: 0, mean: 0, median: 0, max: 0 });
  });
  it("validateZeroBits accepts 1–22 and rejects others with a Chinese message", () => {
    expect(validateZeroBits(12)).toBeNull();
    expect(validateZeroBits(0)).toMatch(/[\u4e00-\u9fa5]/);
    expect(validateZeroBits(23)).toMatch(/[\u4e00-\u9fa5]/);
    expect(validateZeroBits(NaN)).toMatch(/[\u4e00-\u9fa5]/);
    expect(validateZeroBits(3.5)).toMatch(/[\u4e00-\u9fa5]/);
  });
});
