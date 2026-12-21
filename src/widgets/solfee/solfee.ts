// Solana 手续费计算器的纯逻辑。金额一律用 lamports（1 SOL = 10⁹ lamports），BigInt 整数运算。
//   基础费 = 5000 lamports × 签名数；其中一半销毁、一半给出块的领导者
//   优先费 = CU 价格（micro-lamports，1 lamport = 10⁶ micro-lamports）× 申请的 CU 上限 ÷ 10⁶，向上取整；全部给领导者
// 注意：优先费按“申请的 CU 上限”收，不是按实际用掉的 CU 收。

export const LAMPORTS_PER_SOL = 1_000_000_000n;
export const LAMPORTS_PER_SIGNATURE = 5000n;
export const MICRO_PER_LAMPORT = 1_000_000n;
export const MAX_TX_CU = 1_400_000;
export const DEFAULT_IX_CU = 200_000;
// 200 毫秒 slot 下的上限（Agave 源码 slot_params.rs，截至 2026-12）：每块 5000 万 CU，同一个可写账户每块最多 2000 万 CU。
export const BLOCK_CU_LIMIT = 50_000_000;
export const ACCOUNT_CU_CAP = 20_000_000;

export type Fee = { base: bigint; priority: bigint; total: bigint; burned: bigint; toLeader: bigint };

export function solanaFee(p: { signatures: number; cuLimit: number; cuPrice: number }): Fee {
  const base = LAMPORTS_PER_SIGNATURE * BigInt(p.signatures);
  const micro = BigInt(p.cuPrice) * BigInt(p.cuLimit);
  const priority = (micro + MICRO_PER_LAMPORT - 1n) / MICRO_PER_LAMPORT;
  const burned = base / 2n;
  return { base, priority, total: base + priority, burned, toLeader: base - burned + priority };
}

/** v1 交易（2026-09 起）：交易头里直接写优先费总额（lamports），不再写 CU 价格。 */
export function feeV1(p: { signatures: number; priorityLamports: number }): Fee {
  const base = LAMPORTS_PER_SIGNATURE * BigInt(p.signatures);
  const priority = BigInt(p.priorityLamports);
  const burned = base / 2n;
  return { base, priority, total: base + priority, burned, toLeader: base - burned + priority };
}

/** 折算成“每个 CU 出多少 micro-lamports”，便于和别人比价（向下取整）。 */
export function microPerCu(priority: bigint, cuLimit: number): number {
  if (cuLimit <= 0) return 0;
  return Number((priority * MICRO_PER_LAMPORT) / BigInt(cuLimit));
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 解析一个整数输入框（允许千分位逗号），范围 [min, max]。 */
export function parseIntField(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim().replace(/[,，_]/g, "");
  if (t === "") return { ok: false, error: `请填写${/^[A-Za-z]/.test(name) ? " " : ""}${name}。` };
  if (t.startsWith("-")) return { ok: false, error: `${name}不能是负数。` };
  if (!/^\d+$/.test(t)) return { ok: false, error: `${name}要是整数，例如 ${min.toLocaleString("en-US")}。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}

export type Queue = { perBlock: number; rank: number; block: number };

/**
 * 本地费用市场的玩具模型：一个热门账户每个区块最多被写 accountCap 个 CU。
 * 有 competitors 笔别人的交易也要写它，出价（CU 价格）从 0 到 maxPrice 均匀分布；
 * 领导者按出价从高到低装（同价时别人优先）。我的出价是 myPrice，问：我大约能进第几个区块？
 * 简化：假设这期间没有新的竞争者进来，别的账户不受影响。
 */
export function hotQueue(p: { competitors: number; maxPrice: number; myPrice: number; cuPerTx: number; accountCap: number }): Queue {
  const perBlock = Math.max(1, Math.floor(p.accountCap / p.cuPerTx));
  let rank = 0;
  for (let i = 0; i < p.competitors; i++) {
    const price = p.competitors === 1 ? p.maxPrice : (p.maxPrice * i) / (p.competitors - 1);
    if (price >= p.myPrice) rank++;
  }
  return { perBlock, rank, block: Math.floor(rank / perBlock) + 1 };
}

/** lamports → “0.00203928” 这样的 SOL 字符串（去掉末尾的 0）。 */
export function formatSol(l: bigint): string {
  const i = l / LAMPORTS_PER_SOL;
  const f = (l % LAMPORTS_PER_SOL).toString().padStart(9, "0").replace(/0+$/, "");
  return f ? `${i}.${f}` : `${i}`;
}

/** 按假设的 SOL 美元价折算。 */
export function usd(l: bigint, solPrice: number): string {
  const v = (Number(l) / 1e9) * solPrice;
  if (v === 0) return "$0";
  if (v < 0.001) return "<$0.001";
  if (v < 1) return `$${v.toFixed(3)}`;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
