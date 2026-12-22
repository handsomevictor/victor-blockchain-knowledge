// 签名大小与区块空间。字节数来源：
//   ECDSA/Schnorr：第 7.4 节的估计（DER + sighash 按 72 字节；BIP-340 固定 64）；ML-DSA-44：FIPS 204 表 2；SLH-DSA-128s：FIPS 205 表 2；
//   Falcon-512：falcon-sign.info（FIPS 206 尚未发布）；P-521 与 SHRINCS：Waystone 草案（2026-12-17）；leanSPHINCS：EIP-8141 草案（2026-12-21）；BLS：第 6.6 节。
export type SchemeId = "ecdsa" | "schnorr" | "p521" | "bls" | "fndsa" | "mldsa" | "shrincs" | "leansphincs" | "slhdsa";
export type Scheme = { id: SchemeId; label: string; pk: number; sig: number; pq: boolean };
export const SCHEMES: Scheme[] = [
  { id: "ecdsa", label: "ECDSA（今天的比特币、以太坊）", pk: 33, sig: 72, pq: false },
  { id: "schnorr", label: "Schnorr（今天的 Taproot）", pk: 32, sig: 64, pq: false },
  { id: "p521", label: "P-521 Schnorr（Waystone 草案）", pk: 66, sig: 131, pq: false },
  { id: "bls", label: "BLS（以太坊验证者）", pk: 48, sig: 96, pq: false },
  { id: "fndsa", label: "FN-DSA-512（Falcon）", pk: 897, sig: 666, pq: true },
  { id: "mldsa", label: "ML-DSA-44", pk: 1312, sig: 2420, pq: true },
  { id: "shrincs", label: "SHRINCS，无状态（比特币草案）", pk: 48, sig: 5777, pq: true },
  { id: "leansphincs", label: "leanSPHINCS（以太坊草案）", pk: 40, sig: 6772, pq: true },
  { id: "slhdsa", label: "SLH-DSA-128s", pk: 32, sig: 7856, pq: true },
];
const of = (id: SchemeId) => SCHEMES.find((s) => s.id === id)!;

export const BLOCK_WU = 4_000_000;
const varint = (n: number) => (n < 0xfd ? 1 : 3);
const push = (n: number) => (n <= 75 ? 1 : n <= 255 ? 2 : 3); // 脚本里压入 n 字节数据的前缀

/** 1 个输入、2 个输出的一笔比特币交易。ECDSA 按 P2WPKH，Schnorr 按 Taproot 主钥匙路径，其余按 P2MR 草案的一片叶子估算。 */
export function btc(s: Scheme): { weight: number; vb: number; perBlock: number; perSec: number } {
  const output = s.id === "ecdsa" ? 31 : 43;
  const nonWitness = 8 + 2 + 41 + 2 * output;
  let witness = 2 + 1 + varint(s.sig) + s.sig; // SegWit 标记、条目数、签名
  if (s.id === "ecdsa") witness += 1 + s.pk;
  else if (s.id !== "schnorr") {
    const script = push(s.pk) + s.pk + 1; // ⟨公钥⟩ 验签指令
    witness += varint(script) + script + 2; // 脚本；只有一片叶子时的控制块（长度 1 + 内容 1）
  }
  const weight = nonWitness * 4 + witness, perBlock = Math.floor(BLOCK_WU / weight);
  return { weight, vb: Math.ceil(weight / 4), perBlock, perSec: perBlock / 600 };
}

/** 以太坊一笔转账：21,000 + （签名 + 公钥）字节 × 每字节 gas。只算字节费，没算验证签名的计算。 */
export function eth(s: Scheme, perByte: number, blockGas: number): { gas: number; sigGas: number; perBlock: number; perSec: number } {
  const sigGas = s.id === "ecdsa" ? 0 : (s.pk + s.sig) * perByte, gas = 21_000 + sigGas, perBlock = Math.floor(blockGas / gas);
  return { gas, sigGas, perBlock, perSec: perBlock / 12 };
}

export const tpsText = (v: number) => `约 ${v >= 100 ? int(Math.round(v)) : v.toFixed(1)} 笔/秒`;
export const int = (v: number) => v.toLocaleString("en-US");
export type ChainTab = "btc" | "eth";
export const CHAIN_TABS: { id: ChainTab; label: string }[] = [{ id: "btc", label: "比特币" }, { id: "eth", label: "以太坊" }];
export const RATES = [{ value: 40, label: "40（现行下限价）" }, { value: 48, label: "48（EIP-8141 草案，内建验证器）" }, { value: 64, label: "64（EIP-7976，随 Glamsterdam）" }];
export const LIMITS = [{ value: 60_000_000, label: "6,000 万（现在）" }, { value: 200_000_000, label: "2 亿（提议中的目标）" }];
export const LEGEND = { classical: "橙：量子计算机能破。", pq: "蓝：目前认为能抵抗。" };
export const FOOT = "算法：比特币按 1 个输入、2 个输出；以太坊统一按今天的 21,000 gas 加字节费，方便比较，没算验证签名的计算量。EIP-8141 最新草案（2026-12）的基础费是 9,000 gas，另按帧收费，数字还在变。假设每笔都带自己的签名，没有把许多签名合成一份证明。";

export type Row = { id: SchemeId; label: string; sub: string; pq: boolean; count: string; tps: string; width: number };
/** 图里的每一行；柱长按这张图里最多的一行折算。 */
export function rows(chain: ChainTab, perByte: number, blockGas: number): Row[] {
  const r = SCHEMES.map((s) => (chain === "btc" ? btc(s) : eth(s, perByte, blockGas))), top = Math.max(...r.map((x) => x.perBlock));
  return SCHEMES.map((s, i) => ({
    id: s.id, label: s.label, sub: `签名 ${int(s.sig)} ＋ 公钥 ${int(s.pk)} 字节`, pq: s.pq,
    count: int(r[i].perBlock), tps: tpsText(r[i].perSec), width: (r[i].perBlock / top) * 100,
  }));
}

const times = (v: number) => (v >= 10 ? String(Math.round(v)) : String(Number(v.toFixed(1))));

export function notes(id: SchemeId, perByte: number, blockGas: number): string[] {
  const s = of(id), base = of("ecdsa"), b = btc(s), b0 = btc(base), e = eth(s, perByte, blockGas), e0 = eth(base, perByte, blockGas);
  if (id === "ecdsa") return [
    `这就是今天的样子：一笔普通比特币转账约 ${int(b.vb)} vB，一块最多装约 ${int(b.perBlock)} 笔。`,
    `以太坊一笔普通转账 21,000 gas，签名已经算在里面，一块最多约 ${int(e.perBlock)} 笔。`,
  ];
  const bytes = s.pk + s.sig, bytes0 = base.pk + base.sig, bigger = bytes > bytes0, x = times(bytes / bytes0);
  return [
    `签名加公钥 ${int(bytes)} 字节，${bigger ? `是 ECDSA（${bytes0} 字节）的 ${x} 倍` : `比 ECDSA（${bytes0} 字节）还小`}。${s.pq ? "目前认为能" : "不能"}抵抗量子计算机。`,
    `比特币：一笔约 ${int(b.vb)} vB，是今天的 ${times(b.vb / b0.vb)} 倍；一块最多从 ${int(b0.perBlock)} 笔降到 ${int(b.perBlock)} 笔。`
      + (bigger ? `签名放在见证里，每字节只算四分之一，所以没有变成 ${x} 倍。` : "签名变小了，但每个输出多 12 字节，而输出不打折。"),
    `以太坊：每笔多付 ${int(e.sigGas)} gas 的字节费，一共 ${int(e.gas)} gas，是今天的 ${times(e.gas / e0.gas)} 倍；一块最多从 ${int(e0.perBlock)} 笔降到 ${int(e.perBlock)} 笔。`,
  ];
}
