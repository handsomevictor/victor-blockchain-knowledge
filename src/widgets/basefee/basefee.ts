// EIP-1559 base fee 模拟器的纯逻辑。所有金额都用 wei（1 gwei = 10⁹ wei），BigInt 整数运算，与规范一致。
//   gas 目标 = gas 上限 / 2
//   本块用量 > 目标：下一块 base fee = base + max(base × (用量 − 目标) / 目标 / 8, 1)
//   本块用量 < 目标：下一块 base fee = base − base × (目标 − 用量) / 目标 / 8
// 除法一律向下取整。

export const GWEI = 1_000_000_000n;
export const ETH = 10n ** 18n;
const DENOM = 8n; // BASE_FEE_MAX_CHANGE_DENOMINATOR
const ELASTICITY = 2n; // ELASTICITY_MULTIPLIER

export function nextBaseFee(base: bigint, gasUsed: bigint, gasLimit: bigint): bigint {
  const target = gasLimit / ELASTICITY;
  if (gasUsed === target) return base;
  if (gasUsed > target) {
    const delta = (base * (gasUsed - target)) / target / DENOM;
    return base + (delta > 1n ? delta : 1n);
  }
  const delta = (base * (target - gasUsed)) / target / DENOM;
  return base - delta;
}

export type Block = { n: number; pct: number; gasUsed: bigint; baseFee: bigint; nextBaseFee: bigint; burned: bigint; tips: bigint };

/** pcts：每个区块装了多满（0–100 的百分数）。tip：每单位 gas 给出块者的小费（wei）。 */
export function simulate(startBase: bigint, pcts: number[], gasLimit: bigint, tip: bigint): Block[] {
  const out: Block[] = [];
  let base = startBase;
  pcts.forEach((pct, i) => {
    const gasUsed = (gasLimit * BigInt(Math.round(pct * 100))) / 10000n;
    const next = nextBaseFee(base, gasUsed, gasLimit);
    out.push({ n: i + 1, pct, gasUsed, baseFee: base, nextBaseFee: next, burned: base * gasUsed, tips: tip * gasUsed });
    base = next;
  });
  return out;
}

export type FeeResult =
  | { ok: true; priority: bigint; price: bigint; refund: bigint }
  | { ok: false; error: string };

/** 钱包里的 Max fee 与 Priority fee：实际每单位 gas 付多少、给出块者多少、退回多少。 */
export function walletFee(base: bigint, maxFee: bigint, maxPriority: bigint): FeeResult {
  if (maxPriority > maxFee) return { ok: false, error: "Priority fee 不能大于 Max fee（协议规定，这样的交易无效）。" };
  if (maxFee < base) return { ok: false, error: "Max fee 低于当前 base fee：交易暂时进不了区块，只能在内存池里等 base fee 降下来（或被挤出去）。" };
  const room = maxFee - base;
  const priority = maxPriority < room ? maxPriority : room;
  const price = base + priority;
  return { ok: true, priority, price, refund: maxFee - price };
}

export type ParsedWei = { ok: true; wei: bigint } | { ok: false; error: string };

export function parseGwei(text: string, maxGwei = 100000): ParsedWei {
  const t = text.trim();
  if (t === "") return { ok: false, error: "请输入一个数（单位 gwei）。" };
  if (t.startsWith("-")) return { ok: false, error: "费用不能是负数。" };
  const m = t.match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) return { ok: false, error: "请输入普通的小数，例如 0.5 或 12。" };
  const frac = m[2] ?? "";
  if (frac.length > 9) return { ok: false, error: "最小单位是 wei = 0.000000001 gwei，小数最多 9 位。" };
  const wei = BigInt(m[1]) * GWEI + BigInt((frac + "000000000").slice(0, 9));
  if (wei > BigInt(maxGwei) * GWEI) return { ok: false, error: `请输入不超过 ${maxGwei.toLocaleString("en-US")} gwei 的数。` };
  return { ok: true, wei };
}

/** wei → “1.125” 这样的 gwei 字符串（去掉末尾的 0） */
export function formatGwei(wei: bigint): string {
  const i = wei / GWEI;
  const f = (wei % GWEI).toString().padStart(9, "0").replace(/0+$/, "");
  return f ? `${i}.${f}` : `${i}`;
}

/** wei → ETH，保留 digits 位有效小数（用于显示销毁量） */
export function formatEth(wei: bigint, digits = 6): string {
  const s = Number(wei) / 1e18;
  if (s === 0) return "0";
  if (s >= 1) return s.toFixed(Math.max(0, digits - 2));
  return s.toPrecision(3);
}

/** 模拟器最多保留多少个区块的状态（图上只显示最近一段，但计算始终从真实起点算起）。 */
export const MAX_SIM_BLOCKS = 1000;

export type Axis = { unit: "gwei" | "wei"; scale: number; top: number; ticks: number[]; labels: string[] };

/** 纵轴：输入是序列最大值（gwei）。很小时改用 wei 作单位；刻度标签不用科学计数法。 */
export function chartAxis(maxGwei: number): Axis {
  const wei = maxGwei > 0 && maxGwei < 1e-3;
  const scale = wei ? 1e9 : 1;
  const v = maxGwei > 0 ? maxGwei * scale * 1.1 : 1;
  const raw = v / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  if (wei) step = Math.max(1, step);
  const n = Math.ceil(v / step - 1e-9);
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks: number[] = [];
  for (let k = 0; k <= n; k++) ticks.push(+(k * step).toFixed(dec + 2));
  const compact = (t: number) => (t >= 1e8 ? `${+(t / 1e8).toPrecision(3)}亿` : `${+(t / 1e4).toPrecision(4)}万`);
  const labels = ticks.map((t) => (t >= 1e4 ? compact(t) : t.toFixed(dec)));
  return { unit: wei ? "wei" : "gwei", scale, top: ticks[ticks.length - 1], ticks, labels };
}

/** 演示范围上限：base fee 超过 100 万 gwei 就停止出块（再往上数字已无意义，也会撑坏版面）。 */
export const MAX_BASE_FEE_WEI = 1_000_000n * GWEI;

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
/** 倍数显示：0.001–9999 之间普通写法，其余用 a×10ⁿ，避免“0.000 倍”和 e+ 记号。 */
export function fmtRatio(r: number): string {
  if (r >= 0.001 && r < 100) return r.toFixed(3);
  if (r >= 100 && r < 1e4) return r.toFixed(0);
  const e = Math.floor(Math.log10(r));
  const m = +(r / 10 ** e).toPrecision(3);
  const exp = String(e).split("").map((c) => SUP[c]).join("");
  return `${m}×10${exp}`;
}
