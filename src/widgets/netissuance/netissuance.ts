// 净发行 = 共识层新发行（按 √ 公式，理想情况）− EIP-1559 销毁（base fee × 用掉的 gas）。
// 简化：每 12 秒一个区块、一个不漏；只算普通交易的 base fee 销毁，不算 blob 费用的销毁（通常小得多）。
import { annualIssuance, parseNum, SLOTS_PER_YEAR } from "../issuance/issuance";

/** 一年销毁多少 ETH：gasUsedM 是平均每块用掉的 gas（百万），baseFeeGwei 是平均 base fee（按 gas 加权）。 */
export function annualBurn(gasUsedM: number, baseFeeGwei: number): number {
  return SLOTS_PER_YEAR * gasUsedM * 1e6 * baseFeeGwei * 1e-9;
}

export type NetInput = { stakedM: number; gasUsedM: number; baseFeeGwei: number; supplyM: number };
export type NetResult = { issuance: number; burn: number; net: number; rate: number };

export function netIssuance(x: NetInput): NetResult {
  const issuance = annualIssuance(x.stakedM * 1e6);
  const burn = annualBurn(x.gasUsedM, x.baseFeeGwei);
  const net = issuance - burn;
  return { issuance, burn, net, rate: net / (x.supplyM * 1e6) };
}

/** base fee 平均要多高，销毁才能正好抵消发行（gwei）。 */
export function breakEvenBaseFee(stakedM: number, gasUsedM: number): number {
  if (gasUsedM <= 0) return Infinity;
  return (annualIssuance(stakedM * 1e6) / (SLOTS_PER_YEAR * gasUsedM * 1e6)) * 1e9;
}

/** 净通胀率绝对值小于 0.005%（显示成两位小数就是 0.00%）时，视为“基本打平”。 */
export const FLAT_RATE = 0.00005;

export function trend(rate: number): "up" | "down" | "flat" {
  if (Math.abs(rate) < FLAT_RATE) return "flat";
  return rate > 0 ? "up" : "down";
}

/** 净通胀率 → “+0.85%”“−2.32%”；基本打平时显示“0.00%”，不带正负号。 */
export function formatRate(rate: number): string {
  if (trend(rate) === "flat") return "0.00%";
  return `${rate > 0 ? "+" : "−"}${Math.abs(rate * 100).toFixed(2)}%`;
}

export type Preset = { id: string; label: string; note: string; stakedM: number; gasUsedM: number; baseFeeGwei: number };

// 情景参数：见 11.6 节正文与来源。
export const PRESETS: Preset[] = [
  {
    id: "now",
    label: "当前（近 30 天）",
    note: "截至 2026-12：总质押约 4,460 万 ETH；近 30 天实际销毁约 5,570 ETH（ultrasound.money），折算成“每块 3,000 万 gas”的平均 base fee 约 0.86 gwei（含几次短暂尖峰）。",
    stakedM: 44.6,
    gasUsedM: 30,
    baseFeeGwei: 0.86,
  },
  {
    id: "median",
    label: "平常的一小时",
    note: "base fee 用 10.4 节本书抽样的中位数约 0.12 gwei：多数时候就是这么低。",
    stakedM: 44.6,
    gasUsedM: 30,
    baseFeeGwei: 0.12,
  },
  {
    id: "y2023",
    label: "2023 年初那样",
    note: "假设质押量不变；区块目标按当时的 1,500 万 gas，base fee 平均 25 gwei 量级（2023 年初的 7 日均值）。",
    stakedM: 44.6,
    gasUsedM: 15,
    baseFeeGwei: 25,
  },
  {
    id: "y2021",
    label: "2021 年牛市那样",
    note: "假设质押量不变；区块目标 1,500 万 gas，base fee 平均 100 gwei 量级（2021 年 10–11 月平均 gas 价格常在 100 gwei 上下）。",
    stakedM: 44.6,
    gasUsedM: 15,
    baseFeeGwei: 100,
  },
  {
    id: "lowstake",
    label: "质押少一半",
    note: "假设质押只有约 2,230 万 ETH，费用和近 30 天一样：发行变成原来的 1/√2 ≈ 71%。",
    stakedM: 22.3,
    gasUsedM: 30,
    baseFeeGwei: 0.86,
  },
];

/** 截至 2026-12-21 全部 ETH 约 1.2232 亿（ultrasound.money）。 */
export const SUPPLY_M = 122.32;

export type Valid = { ok: true; stakedM: number; gasUsedM: number; baseFeeGwei: number } | { ok: false; error: string };

export function validateInputs(staked: string, gas: string, fee: string): Valid {
  const s = parseNum(staked, { min: 1, max: 120, label: "总质押（百万 ETH）" });
  if (!s.ok) return s;
  const g = parseNum(gas, { min: 0, max: 200, label: "每块平均 gas（百万）" });
  if (!g.ok) return g;
  const f = parseNum(fee, { min: 0, max: 1000, label: "平均 base fee（gwei）" });
  if (!f.ok) return f;
  return { ok: true, stakedM: s.value, gasUsedM: g.value, baseFeeGwei: f.value };
}
