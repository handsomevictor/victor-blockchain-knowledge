// 短程攻击：公钥随交易公开后，攻击者要在交易进块之前算出私钥。
// 工作量证明的出块近似泊松过程，等一块的时间服从指数分布（平均 T）。要等第 n 块才被打包时，等待时间是 n 个指数变量之和，
//   P(等待 > t) = P(t 时间内出的块少于 n 个) = Σ_{k<n} e^{−x} x^k / k!，其中 x = t / T。n = 1 时就是 e^{−t/T}。
// 对攻击者有利的假设：公钥一广播就拿到，假交易一定能顶替真交易。对用户有利的假设：没有人为制造的拥堵。
export type ChainId = "btc" | "ltc" | "doge";
export const CHAINS: { id: ChainId; label: string; mean: number }[] = [
  { id: "btc", label: "比特币", mean: 600 },
  { id: "ltc", label: "莱特币", mean: 150 },
  { id: "doge", label: "狗狗币", mean: 60 },
];
export const PRESETS: { label: string; seconds: number }[] = [
  { label: "2026-03 估计：约 9 分钟", seconds: 540 },
  { label: "2026 下半年：约 5 分钟", seconds: 292 },
  { label: "2026-12，多台并行：约 21 秒", seconds: 21 },
  { label: "慢速机器，多台并行：35 分钟", seconds: 2100 },
];
export type Params = { chain: ChainId; seconds: number; blocks: number };
export const MAX_BLOCKS = 6;
const chainOf = (id: ChainId) => CHAINS.find((c) => c.id === id)!;

export function success({ chain, seconds, blocks }: Params): number {
  const x = seconds / chainOf(chain).mean;
  let term = Math.exp(-x), sum = 0;
  for (let k = 0; k < blocks; k++) { sum += term; term = (term * x) / (k + 1); }
  return Math.min(1, sum);
}

/** 抽 trials 次等待时间，数一数有几次比破解更晚。rng 返回 (0, 1) 之间的数。 */
export function simulate({ chain, seconds, blocks }: Params, trials: number, rng: () => number): number {
  const mean = chainOf(chain).mean;
  let win = 0;
  for (let i = 0; i < trials; i++) {
    let wait = 0;
    for (let b = 0; b < blocks; b++) wait += -Math.log(rng()) * mean;
    if (wait > seconds) win++;
  }
  return win;
}

export function fmtTime(s: number): string {
  const one = (v: number) => String(Number(v.toFixed(1)));
  return s < 60 ? `${one(s)} 秒` : s < 3600 ? `${one(s / 60)} 分钟` : `${one(s / 3600)} 小时`;
}
/** 两边各自显示的百分比。只有“破解不花时间”才是确定的 100% 与 0%；其余再接近也不写成确定。 */
export function shares(x: Params): { attack: string; block: string } {
  if (x.seconds === 0) return { attack: "100%", block: "0%" };
  const p = success(x);
  if (p > 0.9995) return { attack: ">99.9%", block: "<0.1%" };
  if (p < 0.0005) return { attack: "<0.1%", block: ">99.9%" };
  return { attack: `${(p * 100).toFixed(1)}%`, block: `${((1 - p) * 100).toFixed(1)}%` };
}

export function notes(x: Params): string[] {
  const c = chainOf(x.chain), s = shares(x);
  const wait = x.blocks === 1 ? "等下一块就被打包" : `要等到第 ${x.blocks} 块才被打包`;
  const first = `${c.label}平均 ${fmtTime(c.mean)}出一块。破解要 ${fmtTime(x.seconds)}，这笔交易${wait}。`;
  if (x.seconds === 0) return [first, "破解不花时间时，每一次都赶得上：机会是 100%。"];
  return [
    first,
    `区块比破解来得更晚的机会是 ${s.attack}：这时假交易才有机会抢在前面。`,
    `反过来，有 ${s.block} 的机会你的交易先进块，这一次抢跑失败。`,
  ];
}

export function parseMinutes(text: string): { ok: true; seconds: number } | { ok: false; error: string } {
  const t = text.trim(), v = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  if (!(v >= 0 && v <= 1440)) return { ok: false, error: "破解时间请填 0 到 1440 之间的分钟数。" };
  return { ok: true, seconds: v === 0 ? 0 : Math.max(1, Math.round(v * 60)) }; // 填了非零的时间，至少按 1 秒算
}

/** 红蓝条：红色是“破解先完成”的份额，蓝色是剩下的。 */
export function view(x: Params): { redWidth: number; red: string; blue: string; aria: string } {
  const s = shares(x);
  return { redWidth: success(x) * 100, red: `红：破解先完成 ${s.attack}`, blue: `蓝：交易先进块 ${s.block}`, aria: `破解先完成的机会 ${s.attack}，交易先进块的机会 ${s.block}` };
}

export const presetText = (seconds: number) => String(Number((seconds / 60).toFixed(4)));
export const isPreset = (t: ReturnType<typeof parseMinutes>, seconds: number) => t.ok && t.seconds === seconds;

export const SIM_N = 1000;
/** 用浏览器的 Math.random 抽样；它可能返回 0，所以取 1 − r，避免 log(0)。 */
export function runSim(x: Params): string {
  const win = simulate(x, SIM_N, () => 1 - Math.random());
  return `有 ${win.toLocaleString("en-US")} 笔被赶上（${((win / SIM_N) * 100).toFixed(1)}%），公式给出 ${shares(x).attack}。`;
}
