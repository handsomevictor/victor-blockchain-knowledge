// 难度调整模拟的纯逻辑。
// 单位约定：难度 D 与算力 H 都是相对值。D = H = 1 时平均 600 秒（10 分钟）出一块；
// 一般地，出块间隔服从均值为 600·D/H 秒的指数分布。
// 规则：每 2016 块，按“这 2016 块实际用了多久”调整难度，单次最多 ×4 或 ÷4。
// 简化：真实节点量的是本周期第一块到最后一块的时间（只有 2015 个间隔，即著名的“差一错误”），
// 却和 2016 个间隔的两周比，于是难度被多调高约 1/2015，平衡时每块约 600.3 秒。
// 这里量完整的 2016 个间隔，平衡时正好 600 秒；差别约 0.05%，图上看不出来。

export const INTERVAL = 2016;
export const SPACING = 600;
const EXPECTED = INTERVAL * SPACING;
const DAY = 86400;

export type Adjust = { difficulty: number; factor: number; clamped: boolean };

/** 新难度 = 旧难度 × 预期用时 ÷ 实际用时；实际用时先夹在 [预期/4, 预期×4] 之间。 */
export function nextDifficulty(difficulty: number, actualSeconds: number): Adjust {
  const lo = EXPECTED / 4, hi = EXPECTED * 4;
  const clamped = actualSeconds < lo || actualSeconds > hi;
  const t = Math.min(hi, Math.max(lo, actualSeconds));
  const factor = EXPECTED / t;
  return { difficulty: difficulty * factor, factor, clamped };
}

/** 算力随时间（天）变化的函数，返回相对算力。 */
export type HashrateFn = (day: number) => number;

export type Scenario = { id: string; label: string; desc: string; hashrate: HashrateFn };

export const SCENARIOS: Scenario[] = [
  { id: "steady", label: "算力不变", desc: "全网算力一直不变：难度也基本不动，出块时间围绕 10 分钟上下波动。", hashrate: () => 1 },
  {
    id: "boom",
    label: "新矿机大批上线",
    desc: "第 30 天起，新一代矿机陆续开机，两周内算力涨到 3 倍。",
    hashrate: (d) => (d < 30 ? 1 : d < 44 ? 1 + (2 * (d - 30)) / 14 : 3),
  },
  {
    id: "ban",
    label: "禁矿式骤降",
    desc: "第 30 天起，大批矿机被迫关机，40 天内算力逐渐跌到一半（类似 2021 年中国禁矿）；第 120 天起矿机在别处陆续重新开机，到第 240 天恢复。",
    hashrate: (d) => (d < 30 ? 1 : d < 70 ? 1 - (0.5 * (d - 30)) / 40 : d < 120 ? 0.5 : d < 240 ? 0.5 + (0.5 * (d - 120)) / 120 : 1),
  },
  {
    id: "growth",
    label: "稳步增长",
    desc: "算力每年翻一番（平滑地涨）：区块总是比 10 分钟稍快一点，难度一步步往上追。",
    hashrate: (d) => 2 ** (d / 365),
  },
];

/** 自定义：第 day 天起，算力突然变成原来的 mult 倍。 */
export function customScenario(mult: number, day: number): HashrateFn {
  return (d) => (d < day ? 1 : mult);
}

export function validateCustom(mult: number, day: number): string | null {
  if (!Number.isFinite(mult) || mult < 0.1 || mult > 10) return "倍数请输入 0.1 到 10 之间的数字（例如 0.5 表示算力减半，3 表示变成 3 倍）。";
  if (!Number.isFinite(day) || !Number.isInteger(day) || day < 0 || day > 300) return "第几天请输入 0 到 300 之间的整数。";
  return null;
}

/** 可复现的伪随机数（mulberry32），返回 [0, 1)。 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Period = {
  index: number;
  start: number; // 秒
  end: number;
  difficulty: number; // 本周期使用的难度
  hashrate: number; // 本周期平均算力（相对值）
  avgSpacing: number; // 秒
  next: Adjust; // 周期结束时的调整
};
export type Day = { day: number; blocks: number; avgSpacing: number; hashrate: number; difficulty: number };
export type SimResult = { periods: Period[]; days: Day[] };

/** 模拟 nPeriods 个难度周期，每块单独抽一个指数分布的出块间隔。 */
export function simulate(hashrate: HashrateFn, seed: number, nPeriods: number): SimResult {
  const r = rng(seed);
  const periods: Period[] = [];
  const dayAcc = new Map<number, { blocks: number; time: number; h: number; diff: number }>();
  let t = 0;
  let D = 1;
  for (let i = 0; i < nPeriods; i++) {
    const start = t;
    let hSum = 0;
    for (let b = 0; b < INTERVAL; b++) {
      const H = hashrate(t / DAY);
      hSum += H;
      const dt = -Math.log(1 - r()) * SPACING * (D / H);
      t += dt;
      const day = Math.floor(t / DAY);
      const acc = dayAcc.get(day) ?? { blocks: 0, time: 0, h: 0, diff: D };
      acc.blocks++;
      acc.time += dt;
      acc.h = H;
      acc.diff = D;
      dayAcc.set(day, acc);
    }
    const next = nextDifficulty(D, t - start);
    periods.push({ index: i, start, end: t, difficulty: D, hashrate: hSum / INTERVAL, avgSpacing: (t - start) / INTERVAL, next });
    D = next.difficulty;
  }
  const days: Day[] = [...dayAcc.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, a]) => ({ day, blocks: a.blocks, avgSpacing: a.time / a.blocks, hashrate: a.h, difficulty: a.diff }));
  return { periods, days };
}
