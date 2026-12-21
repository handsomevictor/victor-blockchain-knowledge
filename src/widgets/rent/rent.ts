// 免租最低余额（rent-exempt minimum）的纯逻辑。
//   最低余额 = (128 + 数据字节数) × 每字节价格（lamports_per_byte）
// 每个账户另算 128 字节的“账户头”开销（地址、所有者、余额等元数据）。
// 历史：原来写成“每字节每年 3480 lamports × 免租门槛 2 年”= 6960；
// 2026-03 起（SIMD-0194）合并成一个数 lamports_per_byte = 6960；
// SIMD-0437 分五步下调：6333（2026-09-03）、5080（2026-09-11）、2575（2026-12-09），1322、696 截至 2026-12 未激活。

export const ACCOUNT_OVERHEAD = 128;
export const LEGACY_RATE = 6960;
export const CURRENT_RATE = 2575;
export const MAX_ACCOUNT_BYTES = 10 * 1024 * 1024; // 单个账户最大 10 MiB

export const RATES: { value: number; label: string; live: boolean; current?: boolean }[] = [
  { value: 6960, label: "6960（2026-09 之前，“3480/字节/年 × 2 年”）", live: true },
  { value: 6333, label: "6333（SIMD-0437 第 1 步，2026-09-03）", live: true },
  { value: 5080, label: "5080（第 2 步，2026-09-11）", live: true },
  { value: 2575, label: "2575（第 3 步，2026-12-09 起，当前）", live: true, current: true },
  { value: 1322, label: "1322（第 4 步，尚未激活）", live: false },
  { value: 696, label: "696（第 5 步，尚未激活）", live: false },
];

export function minBalance(bytes: number, lamportsPerByte: number = CURRENT_RATE): bigint {
  return (BigInt(ACCOUNT_OVERHEAD) + BigInt(bytes)) * BigInt(lamportsPerByte);
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parseBytes(text: string): Parsed {
  const t = text.trim().replace(/[,，_]/g, "");
  if (t === "") return { ok: false, error: "请填写账户数据的字节数。" };
  if (t.startsWith("-")) return { ok: false, error: "字节数不能是负数。" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "字节数要是整数，例如 165。" };
  const v = Number(t);
  if (v > MAX_ACCOUNT_BYTES) return { ok: false, error: "单个账户最大 10 MiB（10,485,760 字节）。" };
  return { ok: true, value: v };
}

export const PRESETS: { name: string; bytes: number; note: string }[] = [
  { name: "普通钱包账户", bytes: 0, note: "只放 SOL，没有数据，只有账户头" },
  { name: "代币铸造账户（mint）", bytes: 82, note: "记总供应量、小数位、铸币权限" },
  { name: "代币账户（SPL Token）", bytes: 165, note: "记“哪种币、归谁、有多少”" },
  { name: "Token-2022 的关联代币账户", bytes: 170, note: "165 字节 + 类型标记 + “所有者不可改”扩展" },
  { name: "10 KB 的程序数据账户", bytes: 10_240, note: "例如某个协议的配置或仓位表" },
];
