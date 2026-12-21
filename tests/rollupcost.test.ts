import { describe, it, expect } from "vitest";
import {
  calldataTxGas, blobFloorWei, batchCost, perTxCurve, parseAmount,
  GAS_PER_BLOB, USABLE_PER_BLOB, MAX_BLOBS_PER_TX, MAX_CALLDATA_BYTES_PER_TX, TX_GAS_CAP,
} from "../src/widgets/rollupcost/rollupcost";

const GWEI = 1e9;

describe("constants (EIP-4844 / EIP-7594 / EIP-7825)", () => {
  it("one blob = 4096 field elements × 32 bytes = 131,072 bytes and 2^17 blob gas", () => {
    expect(GAS_PER_BLOB).toBe(131_072);
    expect(GAS_PER_BLOB).toBe(2 ** 17);
  });
  it("usable bytes per blob with the common 31-of-32 encoding = 4096 × 31", () => {
    expect(USABLE_PER_BLOB).toBe(126_976);
  });
  it("at most 6 blobs per transaction (Fusaka, EIP-7594)", () => {
    expect(MAX_BLOBS_PER_TX).toBe(6);
  });
  it("largest all-non-zero calldata a single tx can carry under the 2^24 gas cap at 40 gas/byte", () => {
    expect(TX_GAS_CAP).toBe(16_777_216);
    expect(MAX_CALLDATA_BYTES_PER_TX).toBe(Math.floor((16_777_216 - 21_000) / 40));
    expect(MAX_CALLDATA_BYTES_PER_TX).toBe(418_905);
  });
});

describe("calldataTxGas (EIP-2028 + EIP-7623)", () => {
  it("1000 non-zero bytes, no execution: floor 40/byte wins → 21000 + 40000", () => {
    expect(calldataTxGas(0, 1000, 0)).toBe(61_000);
  });
  it("standard pricing 16/byte non-zero, 4/byte zero when execution is heavy enough", () => {
    // standard = 4·100 + 16·100 + 50000 = 52000; floor = 10·(100 + 400) = 5000
    expect(calldataTxGas(100, 100, 50_000)).toBe(21_000 + 52_000);
  });
  it("zero bytes count as 1 token (10 gas) under the floor", () => {
    // standard = 4·1000 = 4000; floor = 10·1000 = 10000
    expect(calldataTxGas(1000, 0, 0)).toBe(31_000);
  });
  it("pre-Pectra mode ignores the floor", () => {
    expect(calldataTxGas(0, 1000, 0, false)).toBe(37_000);
  });
});

describe("blobFloorWei (EIP-7918 reserve price)", () => {
  it("blob base fee floor = base fee × 2^13 / 2^17 = base fee / 16", () => {
    expect(blobFloorWei(0.16 * GWEI)).toBeCloseTo(0.01 * GWEI, 6);
  });
  it("so one blob costs at least as much as 8192 gas of execution", () => {
    const base = 0.5 * GWEI;
    expect(blobFloorWei(base) * GAS_PER_BLOB).toBeCloseTo(8192 * base, 0);
  });
});

describe("batchCost", () => {
  const base = { n: 1000, bytesPerTx: 200, compressPct: 50, baseFeeWei: 0.12 * GWEI, blobFeeWei: 0.0075 * GWEI };

  it("compressed size = n × bytes × ratio, rounded up", () => {
    const r = batchCost(base);
    expect(r.bytes).toBe(100_000);
  });
  it("calldata path: 21000 + 40 gas per byte, priced at the base fee", () => {
    const r = batchCost(base);
    expect(r.calldata.txs).toBe(1);
    expect(r.calldata.gas).toBe(21_000 + 40 * 100_000);
    expect(r.calldata.wei).toBeCloseTo((21_000 + 4_000_000) * 0.12 * GWEI, -3);
    expect(r.calldata.perTxWei).toBeCloseTo(r.calldata.wei / 1000, 0);
  });
  it("blob path: whole blobs at the blob base fee plus 21000 execution gas per blob tx", () => {
    const r = batchCost(base);
    expect(r.blob.blobs).toBe(1); // 100,000 ≤ 126,976
    expect(r.blob.txs).toBe(1);
    const expected = 1 * GAS_PER_BLOB * 0.0075 * GWEI + 21_000 * 0.12 * GWEI;
    expect(r.blob.wei).toBeCloseTo(expected, -3);
    expect(r.blob.fill).toBeCloseTo(100_000 / 126_976, 9);
  });
  it("blob is hundreds of times cheaper than calldata at these prices", () => {
    const r = batchCost(base);
    expect(r.ratio).toBeGreaterThan(100);
    expect(r.ratio).toBeCloseTo(r.calldata.wei / r.blob.wei, 9);
  });
  it("a partly filled blob is paid in full: 126,977 bytes need 2 blobs", () => {
    const r = batchCost({ ...base, n: 1, bytesPerTx: 126_977, compressPct: 100 });
    expect(r.blob.blobs).toBe(2);
  });
  it("more than 6 blobs need more than one blob transaction", () => {
    const r = batchCost({ ...base, n: 7, bytesPerTx: 126_976, compressPct: 100 });
    expect(r.blob.blobs).toBe(7);
    expect(r.blob.txs).toBe(2);
  });
  it("calldata larger than one tx can carry is split across several txs", () => {
    const r = batchCost({ ...base, n: 1, bytesPerTx: MAX_CALLDATA_BYTES_PER_TX + 1, compressPct: 100 });
    expect(r.calldata.txs).toBe(2);
    expect(r.calldata.gas).toBe(2 * 21_000 + 40 * (MAX_CALLDATA_BYTES_PER_TX + 1));
  });
  it("per-tx cost falls as the batch grows (fixed 21000 is shared)", () => {
    const small = batchCost({ ...base, n: 10 });
    const big = batchCost({ ...base, n: 600 });
    expect(big.blob.perTxWei).toBeLessThan(small.blob.perTxWei);
    expect(big.calldata.perTxWei).toBeLessThan(small.calldata.perTxWei);
  });
  it("blob floor warning flag only when the blob fee is far (more than 2×) below base/16", () => {
    expect(batchCost({ ...base, blobFeeWei: 1 }).belowFloor).toBe(true);
    expect(batchCost(base).belowFloor).toBe(false);
    // 0.0072 gwei vs base/16 = 0.007875 gwei: near the soft floor, no warning
    expect(batchCost({ ...base, baseFeeWei: 0.126 * GWEI, blobFeeWei: 0.0072 * GWEI }).belowFloor).toBe(false);
    expect(batchCost({ ...base, baseFeeWei: 0.126 * GWEI, blobFeeWei: 0.0039 * GWEI }).belowFloor).toBe(true);
  });
});

describe("perTxCurve", () => {
  it("returns points with increasing n and non-increasing blob cost per tx at the blob boundaries", () => {
    const pts = perTxCurve({ bytesPerTx: 200, compressPct: 50, baseFeeWei: 0.12 * GWEI, blobFeeWei: 0.0075 * GWEI }, 1, 100_000, 40);
    expect(pts.length).toBe(40);
    expect(pts[0].n).toBe(1);
    expect(pts[pts.length - 1].n).toBe(100_000);
    for (let i = 1; i < pts.length; i++) expect(pts[i].n).toBeGreaterThan(pts[i - 1].n);
    expect(pts[pts.length - 1].blob).toBeLessThan(pts[0].blob);
  });
});

describe("parseAmount", () => {
  it("accepts plain decimals and commas", () => {
    expect(parseAmount("1,000", 1, 100_000, "交易笔数")).toEqual({ ok: true, value: 1000 });
    expect(parseAmount("0.0075", 0, 10_000, "blob base fee")).toEqual({ ok: true, value: 0.0075 });
  });
  it("rejects empty, negative, non-numeric and out-of-range input with Chinese messages", () => {
    for (const t of ["", "-1", "abc", "1e3", "200001"]) {
      const r = parseAmount(t, 1, 200_000, "交易笔数");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u4e00-\u9fff]/);
    }
  });
  it("below-minimum message does not contradict itself (blob base fee = 0)", () => {
    const r = parseAmount("0", 0.000000001, 100_000, "blob base fee", false, "1 wei（0.000000001 gwei）");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).not.toMatch(/0 到/);
      expect(r.error).toContain("至少 1 wei（0.000000001 gwei）");
    }
    const r2 = parseAmount("0", 0.000000001, 100_000, "L1 base fee");
    if (!r2.ok) expect(r2.error).toContain("0.000000001");
  });
  it("above-maximum message names the maximum", () => {
    const r = parseAmount("200000", 1, 100_000, "ETH 价格");
    if (!r.ok) expect(r.error).toContain("不能超过 100,000");
  });
  it("can require an integer", () => {
    expect(parseAmount("2.5", 1, 100, "交易笔数", true).ok).toBe(false);
  });
});
