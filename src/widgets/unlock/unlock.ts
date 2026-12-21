// 供应与解锁模拟器。每一类分配（团队、投资人、国库……）按四个参数释放：
//   TGE 解锁 %：上线当月（第 0 月）就放出的比例；
//   悬崖（cliff）月数：这段时间里不再释放；
//   悬崖到期一次放出 %：悬崖结束那个月一次性放出的比例（如 ARB：一年悬崖到期放出 1/4）；
//   线性月数：剩下的部分在悬崖之后按月平均放完。
// 另有全局的年增发率（按当前总供应，每月 1/12，增发直接进入流通）与年销毁率（按当前流通量，每月 1/12）。

export type Bucket = {
  id: string;
  name: string;
  share: number; // 占初始总量的 %
  tge: number; // %
  cliff: number; // 月
  lump: number; // %
  linear: number; // 月
};

/** 第 t 月（t = 0 是上线当月）时，这一类已解锁的比例（0–1）。 */
export function unlockedFraction(b: Bucket, t: number): number {
  const tge = b.tge / 100, lump = b.lump / 100;
  const rest = Math.max(0, 1 - tge - lump);
  if (t < b.cliff) return tge;
  const lin = b.linear <= 0 ? 1 : Math.min(1, (t - b.cliff) / b.linear);
  return Math.min(1, tge + lump + rest * lin);
}

export type SimInput = { total: number; buckets: Bucket[]; inflation: number; burn: number; months: number };
export type Row = {
  month: number;
  byBucket: number[]; // 每一类已解锁数量
  minted: number; // 累计增发
  burned: number; // 累计销毁
  circulating: number; // 流通量 = 已解锁 + 增发 − 销毁
  totalSupply: number; // 总供应 = 初始总量 + 增发 − 销毁
  newUnlock: number; // 这个月新解锁（不含增发）
};

export function simulate(inp: SimInput): { rows: Row[] } {
  const rows: Row[] = [];
  let minted = 0, burned = 0, prevUnlocked = 0;
  for (let t = 0; t <= inp.months; t++) {
    if (t > 0) {
      const prev = rows[t - 1];
      minted += (prev.totalSupply * inp.inflation) / 1200;
      burned += (prev.circulating * inp.burn) / 1200;
    }
    const byBucket = inp.buckets.map((b) => (inp.total * b.share * unlockedFraction(b, t)) / 100);
    const unlocked = byBucket.reduce((a, v) => a + v, 0);
    rows.push({
      month: t,
      byBucket,
      minted,
      burned,
      circulating: unlocked + minted - burned,
      totalSupply: inp.total + minted - burned,
      newUnlock: unlocked - prevUnlocked,
    });
    prevUnlocked = unlocked;
  }
  return { rows };
}

export function validateShares(shares: number[]): string | null {
  const s = shares.reduce((a, b) => a + b, 0);
  if (Math.abs(s - 100) > 1e-4) return `各类占比加起来是 ${+s.toFixed(4)}%，要正好等于 100%。`;
  return null;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const dec = /^\d+(\.\d+)?$/;

function pct(text: string, label: string): Parsed<number> {
  const t = text.trim().replace(/[%％]/g, "");
  if (t === "") return { ok: true, value: 0 };
  if (!dec.test(t)) return { ok: false, error: `${label}要填 0 到 100 的数。` };
  const v = Number(t);
  if (v > 100) return { ok: false, error: `${label}不能超过 100%。` };
  return { ok: true, value: v };
}
function months(text: string, label: string): Parsed<number> {
  const t = text.trim();
  if (t === "") return { ok: true, value: 0 };
  if (!/^\d+$/.test(t)) return { ok: false, error: `${label}要填 0 到 120 的整数月。` };
  const v = Number(t);
  if (v > 120) return { ok: false, error: `${label}最多 120 个月（10 年）。` };
  return { ok: true, value: v };
}

export function parseBucket(
  f: { share: string; tge: string; cliff: string; lump: string; linear: string },
  name: string,
): Parsed<Omit<Bucket, "id" | "name">> {
  const share = pct(f.share, `“${name}”的占比`);
  if (!share.ok) return share;
  const tge = pct(f.tge, `“${name}”的 TGE 解锁`);
  if (!tge.ok) return tge;
  const cliff = months(f.cliff, `“${name}”的悬崖`);
  if (!cliff.ok) return cliff;
  const lump = pct(f.lump, `“${name}”的悬崖一次放出`);
  if (!lump.ok) return lump;
  const linear = months(f.linear, `“${name}”的线性月数`);
  if (!linear.ok) return linear;
  if (tge.value + lump.value > 100 + 1e-9) return { ok: false, error: `“${name}”的 TGE 解锁加悬崖一次放出超过了 100%。` };
  return { ok: true, value: { share: share.value, tge: tge.value, cliff: cliff.value, lump: lump.value, linear: linear.value } };
}

export function parseRate(text: string, label: string, max: number): Parsed<number> {
  const t = text.trim().replace(/[%％]/g, "");
  if (t === "") return { ok: true, value: 0 };
  if (!dec.test(t)) return { ok: false, error: `${label}要填 0 到 ${max} 的数。` };
  const v = Number(t);
  if (v > max) return { ok: false, error: `${label}最多 ${max}%。` };
  return { ok: true, value: v };
}

export function parsePositive(text: string, label: string, max: number): Parsed<number> {
  const t = text.trim().replace(/[,，\s]/g, "");
  if (t === "") return { ok: false, error: `请填写${label}。` };
  if (/^[\d.]+e[+-]?\d+$/i.test(t)) return { ok: false, error: `${label}不支持科学计数法（如 1e9），请直接写数字，如 1000000000。` };
  if (!dec.test(t)) return { ok: false, error: `${label}要填一个正数。` };
  const v = Number(t);
  if (!(v > 0)) return { ok: false, error: `${label}要大于 0。` };
  if (v > max) return { ok: false, error: `${label}太大了（上限 ${formatBig(max)}）。` };
  return { ok: true, value: v };
}

/** 大数用中文单位显示：万、亿、万亿。 */
export function formatBig(x: number): string {
  const a = Math.abs(x);
  const f = (v: number, d: number) => v.toLocaleString("en-US", { maximumFractionDigits: d });
  if (a >= 1e12) return `${f(x / 1e12, 2)} 万亿`;
  if (a >= 1e8) return `${f(x / 1e8, 2)} 亿`;
  if (a >= 1e4) return `${f(x / 1e4, 1)} 万`;
  return f(x, 2);
}

export type Preset = {
  id: string;
  label: string;
  note: string;
  total: number;
  inflation: number;
  burn: number;
  months: number;
  price: number;
  buckets: Bucket[];
};

const bk = (id: string, name: string, share: number, tge: number, cliff: number, lump: number, linear: number): Bucket =>
  ({ id, name, share, tge, cliff, lump, linear });

export const PRESETS: Preset[] = [
  {
    id: "typical", label: "典型风投项目（虚构）",
    note: "虚构的常见结构：团队、投资人一年悬崖后按月释放；社区空投上线全放；国库与生态激励按月慢慢放。上线时流通只有约 16%。",
    total: 1e9, inflation: 0, burn: 0, months: 60, price: 1,
    buckets: [
      bk("team", "团队", 20, 0, 12, 0, 36),
      bk("inv", "投资人", 18, 0, 12, 0, 24),
      bk("tre", "国库", 25, 5, 0, 0, 48),
      bk("eco", "生态激励", 25, 10, 0, 0, 48),
      bk("com", "社区空投", 12, 100, 0, 0, 0),
    ],
  },
  {
    id: "arb", label: "ARB（近似）",
    note: "近似 Arbitrum 官方文档的分配：总量 100 亿，2023-03-16 上线。团队与投资人一年后（2024-03）放出 1/4，之后 36 个月按月释放（每月约 9,265 万），2027-03 结束；基金会 7.5% 四年线性。国库由 DAO 投票花费，花出去才算流通，这里粗略假设 10 年线性。DAO 有权每年增发至多 2%，截至 2026-12 从未用过。价格是假设值。",
    total: 1e10, inflation: 0, burn: 0, months: 60, price: 1,
    buckets: [
      bk("team", "团队与顾问", 26.94, 0, 12, 25, 36),
      bk("inv", "投资人", 17.53, 0, 12, 25, 36),
      bk("tre", "DAO 国库", 35.28, 0, 0, 0, 120),
      bk("fdn", "基金会", 7.5, 0, 0, 0, 48),
      bk("com", "空投（用户 + DAO）", 12.75, 100, 0, 0, 0),
    ],
  },
  {
    id: "lit", label: "LIT（近似）",
    note: "近似 Lighter 2025-12-30 公布的结构：总量 10 亿；25% 立即空投给积分持有者；25% 留给未来激励计划与战略合作（释放节奏未公布，这里假设 4 年线性）；团队 26%、投资人 24% 锁一年后三年线性释放。价格是假设值。",
    total: 1e9, inflation: 0, burn: 0, months: 60, price: 1,
    buckets: [
      bk("team", "团队", 26, 0, 12, 0, 36),
      bk("inv", "投资人", 24, 0, 12, 0, 36),
      bk("eco", "未来激励与合作", 25, 0, 0, 0, 48),
      bk("com", "空投", 25, 100, 0, 0, 0),
    ],
  },
  {
    id: "fair", label: "公平发射 + 质押增发（虚构）",
    note: "虚构：没有团队和投资人份额，上线即 100% 流通（第 26 章的发射台多是这样）；之后每年增发 5% 作为质押奖励，同时用收入回购销毁约 3%。看看流通量和总量怎样一起变。",
    total: 1e9, inflation: 5, burn: 3, months: 60, price: 1,
    buckets: [bk("com", "公开发售与流动性", 100, 100, 0, 0, 0)],
  },
];
