// 交易大小（weight / vbyte）计算器的纯逻辑。
// 按序列化格式逐个字段数字节（BIP-141、BIP-144、BIP-341），不依赖任何真实交易。
//   weight = 非见证字节 × 4 + 见证字节 × 1，   vB = ⌈weight / 4⌉，   区块上限 4,000,000 WU。
// ECDSA 签名（DER 编码 + 1 字节 sighash 类型）通常长 71–72 字节（low-s 规则下；约 0.4% 更短），这里按常用估计值 72 字节算；
// Schnorr 签名（BIP-340，默认 sighash）固定 64 字节。

export type AddrType = "p2pkh" | "p2wpkh" | "p2tr";

export const MAX_BLOCK_WEIGHT = 4_000_000;
export const ECDSA_SIG = 72; // 含 1 字节 sighash
export const SCHNORR_SIG = 64;
export const PUBKEY = 33; // 压缩公钥

type TypeInfo = {
  label: string;
  addr: string;
  /** 花一个这种输出时，输入占的字节 */
  input: { nonWitness: number; witness: number };
  /** 一个这种输出占的字节：8 字节金额 + 1 字节脚本长度 + 锁定脚本 */
  output: number;
  segwit: boolean;
};

const OUTPOINT = 32 + 4; // 上一笔交易 ID + 输出序号
const SEQUENCE = 4;

export const TYPES: Record<AddrType, TypeInfo> = {
  p2pkh: {
    label: "P2PKH（老式）",
    addr: "1…",
    // 解锁脚本：⟨签名⟩⟨公钥⟩，每段前有 1 字节长度
    input: { nonWitness: OUTPOINT + 1 + (1 + ECDSA_SIG + 1 + PUBKEY) + SEQUENCE, witness: 0 },
    output: 8 + 1 + 25, // DUP HASH160 ⟨20 字节⟩ EQUALVERIFY CHECKSIG
    segwit: false,
  },
  p2wpkh: {
    label: "P2WPKH（SegWit）",
    addr: "bc1q…",
    // 解锁脚本为空（长度字节 0）；见证：条目数 + ⟨签名⟩ + ⟨公钥⟩
    input: { nonWitness: OUTPOINT + 1 + SEQUENCE, witness: 1 + (1 + ECDSA_SIG) + (1 + PUBKEY) },
    output: 8 + 1 + 22, // OP_0 ⟨20 字节⟩
    segwit: true,
  },
  p2tr: {
    label: "P2TR（Taproot）",
    addr: "bc1p…",
    // key path：见证只有一个 64 字节的 Schnorr 签名
    input: { nonWitness: OUTPOINT + 1 + SEQUENCE, witness: 1 + (1 + SCHNORR_SIG) },
    output: 8 + 1 + 34, // OP_1 ⟨32 字节⟩
    segwit: true,
  },
};

export const varintLen = (n: number) => (n < 0xfd ? 1 : n <= 0xffff ? 3 : 5);

export type Row = { key: string; label: string; nonWitness: number; witness: number };
export type Size = {
  rows: Row[];
  nonWitness: number;
  witness: number;
  raw: number;
  weight: number;
  vsize: number;
};

/** 同一种类型的 nIn 个输入、nOut 个输出。 */
export function txSize(type: AddrType, nIn: number, nOut: number): Size {
  const t = TYPES[type];
  const rows: Row[] = [
    { key: "version", label: "版本号 + 锁定时间", nonWitness: 4 + 4, witness: 0 },
    { key: "counts", label: "输入、输出个数", nonWitness: varintLen(nIn) + varintLen(nOut), witness: 0 },
  ];
  if (t.segwit) rows.push({ key: "marker", label: "SegWit 标记", nonWitness: 0, witness: 2 });
  rows.push({ key: "inputs", label: `${nIn} 个输入`, nonWitness: t.input.nonWitness * nIn, witness: t.input.witness * nIn });
  rows.push({ key: "outputs", label: `${nOut} 个输出`, nonWitness: t.output * nOut, witness: 0 });
  const nonWitness = rows.reduce((s, r) => s + r.nonWitness, 0);
  const witness = rows.reduce((s, r) => s + r.witness, 0);
  const weight = nonWitness * 4 + witness;
  return { rows, nonWitness, witness, raw: nonWitness + witness, weight, vsize: Math.ceil(weight / 4) };
}

/** 手续费 = ⌈vB × 费率⌉（聪）。 */
export const feeFor = (vsize: number, rate: number) => Math.ceil(Math.round(vsize * rate * 1e6) / 1e6);

/** 一个区块最多能装下多少笔这样的交易（只看 weight 上限）。 */
export const blockFits = (s: Size) => Math.floor(MAX_BLOCK_WEIGHT / s.weight);

export function checkCounts(nIn: number, nOut: number): string | null {
  if (!Number.isFinite(nIn) || nIn < 1) return "输入个数至少是 1";
  if (!Number.isFinite(nOut) || nOut < 1) return "输出个数至少是 1";
  if (!Number.isInteger(nIn) || !Number.isInteger(nOut)) return "输入、输出个数必须是整数";
  if (nIn > 100 || nOut > 100) return "这里最多算 100 个输入、100 个输出";
  return null;
}

export function checkFeeRate(rate: number): string | null {
  if (!Number.isFinite(rate)) return "费率请填一个数字（单位：聪/vB）";
  if (rate < 0.1) return "费率不能低于 0.1 聪/vB（Bitcoin Core 默认的最低转发费率）";
  if (rate > 1000) return "费率太高了：这里最多算到 1000 聪/vB";
  return null;
}
