import { describe, it, expect } from "vitest";
import { SCHEMES, btc, eth, notes, tpsText, rows, RATES, LIMITS, LEGEND, FOOT, CHAIN_TABS, BLOCK_WU, type SchemeId } from "../src/widgets/sigspace/sigspace";
import { txSize } from "../src/widgets/txweight/txweight";

const S = (id: SchemeId) => SCHEMES.find((s) => s.id === id)!;

describe("byte counts locked to the standards", () => {
  it("public key, signature, quantum-safe", () => {
    expect(SCHEMES.map((s) => [s.id, s.label, s.pk, s.sig, s.pq])).toEqual([
      ["ecdsa", "ECDSA（今天的比特币、以太坊）", 33, 72, false],
      ["schnorr", "Schnorr（今天的 Taproot）", 32, 64, false],
      ["p521", "P-521 Schnorr（Waystone 草案）", 66, 131, false],
      ["bls", "BLS（以太坊验证者）", 48, 96, false],
      ["fndsa", "FN-DSA-512（Falcon）", 897, 666, true],
      ["mldsa", "ML-DSA-44", 1312, 2420, true],
      ["shrincs", "SHRINCS，无状态（比特币草案）", 48, 5777, true],
      ["leansphincs", "leanSPHINCS（以太坊草案）", 40, 6772, true],
      ["slhdsa", "SLH-DSA-128s", 32, 7856, true],
    ]);
  });
});

describe("bitcoin: one input, two outputs", () => {
  it("today’s two types agree with the calculator in chapter 7.4", () => {
    const a = btc(S("ecdsa")), w = txSize("p2wpkh", 1, 2), b = btc(S("schnorr")), t = txSize("p2tr", 1, 2);
    expect([a.weight, a.vb]).toEqual([w.weight, w.vsize]);
    expect([b.weight, b.vb]).toEqual([t.weight, t.vsize]);
    expect([a.vb, b.vb]).toEqual([141, 154]);
  });
  it("post-quantum types, counted by hand", () => {
    // 非见证 = 8 + 2 + 41 + 2×43 = 137，×4 = 548。见证 = 2 标记 + 1 条目数 + (3+2420) + (3 + (3+1312+1)) + (1+1)
    expect(btc(S("mldsa")).weight).toBe(548 + 2 + 1 + 2423 + 1319 + 2);
    // 公钥 32 字节：压栈前缀 1，脚本 34 字节，长度前缀 1
    expect(btc(S("slhdsa")).weight).toBe(548 + 2 + 1 + 7859 + 35 + 2);
    expect(btc(S("p521")).weight).toBe(548 + 2 + 1 + 132 + (1 + 1 + 66 + 1) + 2);
    expect(btc(S("fndsa")).weight).toBe(548 + 2 + 1 + 669 + (3 + 3 + 897 + 1) + 2);
    expect(SCHEMES.map((s) => btc(s).vb)).toEqual([141, 154, 189, 176, 532, 1074, 1596, 1843, 2112]);
  });
  it("transactions per block and per second", () => {
    expect(BLOCK_WU).toBe(4_000_000);
    expect(btc(S("ecdsa")).perBlock).toBe(7117);  // 4,000,000 / 562
    expect(btc(S("schnorr")).perBlock).toBe(6493); // / 616
    expect(btc(S("mldsa")).perBlock).toBe(931);    // / 4295
    expect(btc(S("slhdsa")).perBlock).toBe(473);   // / 8447
    expect(btc(S("mldsa")).perSec).toBeCloseTo(931 / 600, 12);
    for (const s of SCHEMES) { const r = btc(s); expect(r.perBlock * r.weight).toBeLessThanOrEqual(4_000_000); expect((r.perBlock + 1) * r.weight).toBeGreaterThan(4_000_000); }
  });
});

describe("ethereum: byte fee only", () => {
  it("ECDSA is inside the 21,000; others add (signature + key) × gas per byte", () => {
    expect(eth(S("ecdsa"), 48, 60_000_000)).toEqual({ gas: 21000, sigGas: 0, perBlock: 2857, perSec: 2857 / 12 });
    expect(eth(S("mldsa"), 48, 60_000_000)).toEqual({ gas: 21000 + 3732 * 48, sigGas: 179136, perBlock: 299, perSec: 299 / 12 });
    expect(eth(S("mldsa"), 64, 60_000_000).sigGas).toBe(238848);
    expect(eth(S("mldsa"), 40, 200_000_000).perBlock).toBe(1174); // 200,000,000 / 170,280
  });
  it("leanSPHINCS signature alone is the ~325,000 gas quoted by pq.ethereum.org", () => {
    expect(6772 * 48).toBe(325056);
    expect(eth(S("leansphincs"), 48, 60_000_000).sigGas).toBe(325056 + 40 * 48);
  });
});

describe("sentences", () => {
  it("baseline", () => expect(notes("ecdsa", 48, 60_000_000)).toEqual([
    "这就是今天的样子：一笔普通比特币转账约 141 vB，一块最多装约 7,117 笔。",
    "以太坊一笔普通转账 21,000 gas，签名已经算在里面，一块最多约 2,857 笔。",
  ]));
  it("ML-DSA-44", () => expect(notes("mldsa", 48, 60_000_000)).toEqual([
    "签名加公钥 3,732 字节，是 ECDSA（105 字节）的 36 倍。目前认为能抵抗量子计算机。",
    "比特币：一笔约 1,074 vB，是今天的 7.6 倍；一块最多从 7,117 笔降到 931 笔。签名放在见证里，每字节只算四分之一，所以没有变成 36 倍。",
    "以太坊：每笔多付 179,136 gas 的字节费，一共 200,136 gas，是今天的 9.5 倍；一块最多从 2,857 笔降到 299 笔。",
  ]));
  it("Schnorr: smaller signature yet slightly larger transaction, and not quantum-safe", () => expect(notes("schnorr", 48, 60_000_000)).toEqual([
    "签名加公钥 96 字节，比 ECDSA（105 字节）还小。不能抵抗量子计算机。",
    "比特币：一笔约 154 vB，是今天的 1.1 倍；一块最多从 7,117 笔降到 6,493 笔。签名变小了，但每个输出多 12 字节，而输出不打折。",
    "以太坊：每笔多付 4,608 gas 的字节费，一共 25,608 gas，是今天的 1.2 倍；一块最多从 2,857 笔降到 2,343 笔。",
  ]));
  it("transactions per second label", () => expect([tpsText(11.861), tpsText(0.788), tpsText(99.94), tpsText(238.08), tpsText(1190.4)]).toEqual(["约 11.9 笔/秒", "约 0.8 笔/秒", "约 99.9 笔/秒", "约 238 笔/秒", "约 1,190 笔/秒"]));
  it("every scheme: direction words agree with numbers, no broken values", () => {
    for (const s of SCHEMES) for (const rate of [40, 48, 64]) for (const lim of [60e6, 200e6]) {
      const t = notes(s.id, rate, lim).join("");
      expect(t).not.toMatch(/NaN|undefined|Infinity/);
      if (s.id === "ecdsa") continue;
      expect(t.includes("能抵抗量子计算机") && !t.includes("不能抵抗量子计算机")).toBe(s.pq);
      expect(btc(s).perBlock).toBeLessThan(7117);
      expect(t.includes("还小")).toBe(s.pk + s.sig < 105);
      expect(t.includes("四分之一")).toBe(s.pk + s.sig > 105);
    }
  });
});

describe("what the chart shows", () => {
  it("bitcoin tab uses bitcoin numbers, ethereum tab uses ethereum numbers", () => {
    const b = rows("btc", 48, 60e6), e = rows("eth", 48, 60e6);
    expect(b.map((r) => r.count)).toEqual(["7,117", "6,493", "5,305", "5,706", "1,881", "931", "626", "542", "473"]);
    expect(e.map((r) => r.count)).toEqual(["2,857", "2,343", "1,970", "2,149", "624", "299", "199", "172", "150"]);
    expect(b[5]).toMatchObject({ id: "mldsa", label: "ML-DSA-44", sub: "签名 2,420 ＋ 公钥 1,312 字节", tps: "约 1.6 笔/秒", pq: true });
    expect(e[5].tps).toBe("约 24.9 笔/秒");
    expect(b[0].width).toBe(100); expect(b[5].width).toBeCloseTo((931 / 7117) * 100, 9);
    expect(b.map((r) => r.pq)).toEqual([false, false, false, false, true, true, true, true, true]);
  });
  it("ethereum rows follow the two selectors, bitcoin rows ignore them", () => {
    expect(rows("eth", 64, 60e6)[5].count).toBe("230"); // 60,000,000 / 259,848
    expect(rows("eth", 40, 200e6)[5].count).toBe("1,174");
    expect(rows("btc", 64, 200e6)).toEqual(rows("btc", 40, 60e6));
  });
  it("tabs, options, legend, footnote", () => {
    expect(CHAIN_TABS).toEqual([{ id: "btc", label: "比特币" }, { id: "eth", label: "以太坊" }]);
    expect(RATES).toEqual([{ value: 40, label: "40（现行下限价）" }, { value: 48, label: "48（EIP-8141 草案，内建验证器）" }, { value: 64, label: "64（EIP-7976，随 Glamsterdam）" }]);
    expect(LIMITS).toEqual([{ value: 60_000_000, label: "6,000 万（现在）" }, { value: 200_000_000, label: "2 亿（提议中的目标）" }]);
    expect(LEGEND).toEqual({ classical: "橙：量子计算机能破。", pq: "蓝：目前认为能抵抗。" });
    expect(FOOT).toBe("算法：比特币按 1 个输入、2 个输出；以太坊统一按今天的 21,000 gas 加字节费，方便比较，没算验证签名的计算量。EIP-8141 最新草案（2026-12）的基础费是 9,000 gas，另按帧收费，数字还在变。假设每笔都带自己的签名，没有把许多签名合成一份证明。");
  });
});
