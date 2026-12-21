// Rollup 成本计算器的纯逻辑：一批交易的数据发到以太坊主网，走调用数据（calldata）和走 blob 各要多少钱。
// 规范口径（截至 2026-12 主网）：
//   · 调用数据（EIP-2028 + EIP-7623，Pectra 起）：交易 gas = 21000 + max(标准价 + 执行 gas, 下限价)
//       标准价：零字节 4、非零字节 16；下限价：每个 token 10 gas，token = 零字节数 + 4 × 非零字节数
//       （即非零字节 40、零字节 10）。按执行层 base fee 计价。
//   · 单笔交易 gas 上限 2²⁴（EIP-7825，Fusaka）：数据太多就要拆成几笔交易，每笔各付 21000。
//   · blob（EIP-4844）：一个 blob = 4096 个 32 字节的“格子” = 131,072 字节，消耗 2¹⁷ blob gas，
//       按 blob base fee 计价；常见编码每格只用 31 字节，可用约 126,976 字节；不满也按整个 blob 收费。
//       一笔 blob 交易最多 6 个 blob（EIP-7594，Fusaka），交易本身另付 21000 执行 gas（按 base fee）。
//   · EIP-7918（Fusaka）：blob base fee 有一个“保留价”（软托底）≈ base fee × 2¹³ / 2¹⁷ = base fee / 16。
// 简化：压缩后的数据按“几乎全是非零字节”算；提交批次的合约执行开销忽略不计。
// 金额单位一律 wei（用 number：演示范围内精度足够）。

export const TX_BASE_GAS = 21_000;
export const GAS_PER_BLOB = 131_072; // 2^17，也是一个 blob 的原始字节数
export const USABLE_PER_BLOB = 4096 * 31; // 126,976
export const MAX_BLOBS_PER_TX = 6;
export const TX_GAS_CAP = 2 ** 24; // 16,777,216
export const FLOOR_PER_NONZERO = 40;
export const BLOB_BASE_COST = 2 ** 13; // 8192
export const MAX_CALLDATA_BYTES_PER_TX = Math.floor((TX_GAS_CAP - TX_BASE_GAS) / FLOOR_PER_NONZERO);

/** 一笔带调用数据的交易用多少 gas。floor = false 时是 Pectra 之前的算法。 */
export function calldataTxGas(zeroBytes: number, nonzeroBytes: number, execGas: number, floor = true): number {
  const standard = 4 * zeroBytes + 16 * nonzeroBytes + execGas;
  const floorCost = floor ? 10 * (zeroBytes + 4 * nonzeroBytes) : 0;
  return TX_BASE_GAS + Math.max(standard, floorCost);
}

/** EIP-7918 的 blob base fee 保留价（wei / blob gas）。 */
export function blobFloorWei(baseFeeWei: number): number {
  return (BLOB_BASE_COST * baseFeeWei) / GAS_PER_BLOB;
}

export type Inputs = { n: number; bytesPerTx: number; compressPct: number; baseFeeWei: number; blobFeeWei: number };
export type BatchCost = {
  bytes: number;
  calldata: { txs: number; gas: number; wei: number; perTxWei: number };
  blob: { blobs: number; txs: number; blobGas: number; execGas: number; wei: number; perTxWei: number; fill: number };
  ratio: number; // calldata 成本 / blob 成本
  belowFloor: boolean;
};

export function compressedBytes(n: number, bytesPerTx: number, compressPct: number): number {
  return Math.ceil((n * bytesPerTx * compressPct) / 100 - 1e-9);
}

export function batchCost(x: Inputs): BatchCost {
  const bytes = compressedBytes(x.n, x.bytesPerTx, x.compressPct);
  // 调用数据：按单笔交易上限拆分，每笔各付 21000；数据全按非零字节、下限价 40 gas/字节。
  const cdTxs = Math.max(1, Math.ceil(bytes / MAX_CALLDATA_BYTES_PER_TX));
  const cdGas = cdTxs * TX_BASE_GAS + FLOOR_PER_NONZERO * bytes;
  const cdWei = cdGas * x.baseFeeWei;
  // blob：整块计费，每笔交易最多 6 个 blob。
  const blobs = Math.max(1, Math.ceil(bytes / USABLE_PER_BLOB));
  const blobTxs = Math.ceil(blobs / MAX_BLOBS_PER_TX);
  const blobGas = blobs * GAS_PER_BLOB;
  const execGas = blobTxs * TX_BASE_GAS;
  const blobWei = blobGas * x.blobFeeWei + execGas * x.baseFeeWei;
  return {
    bytes,
    calldata: { txs: cdTxs, gas: cdGas, wei: cdWei, perTxWei: cdWei / x.n },
    blob: { blobs, txs: blobTxs, blobGas, execGas, wei: blobWei, perTxWei: blobWei / x.n, fill: bytes / (blobs * USABLE_PER_BLOB) },
    ratio: blobWei > 0 ? cdWei / blobWei : Infinity,
    // 保留价是“软托底”：实际价格常在它附近上下浮动（本书抽样中位数约为它的 0.93 倍），远低于一半才提示。
    belowFloor: x.blobFeeWei < blobFloorWei(x.baseFeeWei) * 0.5,
  };
}

export type CurvePoint = { n: number; calldata: number; blob: number };

/** 每笔分摊成本随批次大小 n 的变化（n 按对数均匀取点）。 */
export function perTxCurve(x: Omit<Inputs, "n">, nMin: number, nMax: number, points: number): CurvePoint[] {
  const out: CurvePoint[] = [];
  const a = Math.log(nMin), b = Math.log(nMax);
  let last = 0;
  for (let i = 0; i < points; i++) {
    let n = Math.round(Math.exp(a + ((b - a) * i) / (points - 1)));
    if (i === points - 1) n = nMax;
    if (n <= last) n = last + 1;
    last = n;
    const r = batchCost({ ...x, n });
    out.push({ n, calldata: r.calldata.perTxWei, blob: r.blob.perTxWei });
  }
  return out;
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 数字转成不带科学计数法的字符串（最多 9 位小数），用于提示语。 */
const fmtLimit = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 9 });

/** minText：低于下限时的说法，例如“1 wei（0.000000001 gwei）”；不给就直接写下限的数值。 */
export function parseAmount(text: string, min: number, max: number, name: string, integer = false, minText?: string): Parsed {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (t.startsWith("-")) return { ok: false, error: `${name}不能是负数。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: integer ? `${name}要填正整数（如 1000）。` : `${name}要填一个普通数字（如 1000 或 0.5）。` };
  const v = Number(t);
  if (integer && !Number.isInteger(v)) return { ok: false, error: `${name}要填整数。` };
  if (v < min) return { ok: false, error: `${name}至少 ${minText ?? fmtLimit(min)}。` };
  if (v > max) return { ok: false, error: `${name}不能超过 ${fmtLimit(max)}。` };
  return { ok: true, value: v };
}

/** wei → 便于阅读的字符串：自动选 ETH / gwei，并可选折合美元。 */
export function fmtWei(wei: number): string {
  if (wei === 0) return "0";
  const gwei = wei / 1e9;
  if (gwei >= 1e6) return `${(wei / 1e18).toPrecision(3)} ETH`;
  if (gwei >= 1) return `${Number(gwei.toPrecision(3)).toLocaleString("en-US")} gwei`;
  return `${Number(gwei.toPrecision(3))} gwei`;
}

export function fmtUsd(wei: number, ethUsd: number): string {
  const usd = (wei / 1e18) * ethUsd;
  if (usd === 0) return "$0";
  if (usd >= 1) return `$${usd.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  if (usd >= 0.01) return `$${usd.toFixed(3)}`;
  // 很小的金额：保留 2 位有效数字，不用科学计数法
  const digits = Math.min(12, 1 - Math.floor(Math.log10(usd)));
  return `$${usd.toFixed(digits)}`;
}
