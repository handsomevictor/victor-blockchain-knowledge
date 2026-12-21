// 比特币供应曲线的纯逻辑：区块补贴按高度减半，全部用整数“聪”计算（和 Bitcoin Core 一样向下取整）。

export const HALVING_INTERVAL = 210_000;
export const INITIAL_SUBSIDY = 5_000_000_000n; // 50 BTC = 50 亿聪
export const SATS_PER_BTC = 100_000_000n;

/** 第几个“减半时代”：0 = 50 BTC，1 = 25 BTC，…… */
export function eraOf(height: number): number {
  return Math.floor(height / HALVING_INTERVAL);
}

/** 区块补贴（聪）：50 亿聪右移“减半次数”位；减半 64 次及以后为 0（Core 的写法）。 */
export function subsidyAt(height: number): bigint {
  const e = eraOf(height);
  if (e >= 64) return 0n;
  return INITIAL_SUBSIDY >> BigInt(e);
}

/** 区块 0 到 height（含）的补贴总和，即理论上已发行的币（聪）。 */
export function supplyAfter(height: number): bigint {
  let total = 0n;
  for (let e = 0; e < 64; e++) {
    const first = e * HALVING_INTERVAL;
    if (first > height) break;
    const last = Math.min(height, first + HALVING_INTERVAL - 1);
    total += BigInt(last - first + 1) * subsidyAt(first);
  }
  return total;
}

/** 最后一个有补贴（1 聪）的区块：第 33 个时代（e = 32）的最后一块。 */
export const LAST_SUBSIDY_HEIGHT = 33 * HALVING_INTERVAL - 1;
export const TOTAL_SUPPLY_SATS = supplyAfter(LAST_SUBSIDY_HEIGHT);

/** 截至 2026-12：当时的区块高度（mempool.space，2026-12-21）。 */
export const NOW = { height: 981_050, date: "2026-12-21" };

// 已知锚点（区块时间戳，UTC 日期）：创世块与四次减半，以及“现在”。之后按每块 10 分钟外推。
const ANCHORS: [number, string][] = [
  [0, "2009-01-03"],
  [210_000, "2012-11-28"],
  [420_000, "2016-07-09"],
  [630_000, "2020-05-11"],
  [840_000, "2024-04-20"],
  [NOW.height, NOW.date],
];
const DAY_MS = 86_400_000;
const ms = (d: string) => Date.parse(d + "T00:00:00Z");

/** 高度 → 大致日期（YYYY-MM-DD）。锚点之间线性插值，之后按每 10 分钟一块外推。 */
export function estimateDate(height: number): string {
  let t: number;
  const last = ANCHORS[ANCHORS.length - 1];
  if (height >= last[0]) {
    t = ms(last[1]) + (height - last[0]) * 600_000;
  } else {
    let i = 0;
    while (ANCHORS[i + 1][0] <= height) i++;
    const [h0, d0] = ANCHORS[i], [h1, d1] = ANCHORS[i + 1];
    t = ms(d0) + ((height - h0) / (h1 - h0)) * (ms(d1) - ms(d0));
    t = Math.round(t / DAY_MS) * DAY_MS;
  }
  return new Date(t).toISOString().slice(0, 10);
}

/** 聪 → “1,234.5678 BTC”格式（不经过浮点，避免误差）。 */
export function formatBtc(sats: bigint): string {
  const whole = sats / SATS_PER_BTC;
  const frac = (sats % SATS_PER_BTC).toString().padStart(8, "0").replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${w}.${frac}` : w;
}

export const MAX_HEIGHT = 7_000_000;

export function validateHeight(h: number): string | null {
  if (!Number.isFinite(h) || !Number.isInteger(h)) return "区块高度请输入整数。";
  if (h < 0 || h > MAX_HEIGHT) return `区块高度请输入 0 到 ${MAX_HEIGHT.toLocaleString("en-US")} 之间的整数。`;
  return null;
}
