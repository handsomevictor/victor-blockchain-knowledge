// 空投规则设计器：一组虚构地址（真实用户 + 女巫农场），按规则把一池代币分下去。
// 规则：门槛（交易次数、交易金额、活跃月数）→ 积分 → 按曲线换成权重（平均 / 线性 / 平方根 / 对数）
// → 按权重分配，单个领取者有上限（超出部分按比例分给其余人，所有人都触顶时剩余退回国库）。
// 地址簇（同一资金来源、被链上分析识别出来的一组地址）可以不处理、合并成一个领取者、或整簇剔除。

export type Addr = {
  id: number; // 虚构编号，如“地址 #12”
  tx: number; // 交易次数
  volume: number; // 累计交易金额（美元）
  months: number; // 活跃月数
  cluster: string | null; // 被识别出的地址簇编号；null = 没被识别成簇
  sybil: boolean; // 真相：是否女巫（只有这个模拟器知道，现实里项目方并不知道）
};

export type Curve = "equal" | "linear" | "sqrt" | "log";
export type ClusterMode = "none" | "merge" | "drop";
export type Rules = {
  minTx: number;
  minVolume: number;
  minMonths: number;
  curve: Curve;
  capPct: number; // 单个领取者最多拿奖池的百分之几（100 = 不设上限）
  clusterMode: ClusterMode;
};

export const DEFAULT_RULES: Rules = { minTx: 0, minVolume: 0, minMonths: 0, curve: "equal", capPct: 100, clusterMode: "none" };

/** 积分 = 交易次数 + 10 × 活跃月数 + 交易金额 / 100。 */
export function points(a: { tx: number; volume: number; months: number }): number {
  return a.tx + 10 * a.months + a.volume / 100;
}

export function weightOf(p: number, curve: Curve): number {
  switch (curve) {
    case "equal": return 1;
    case "linear": return p;
    case "sqrt": return Math.sqrt(p);
    case "log": return Math.log(1 + p);
  }
}

/** 基尼系数：G = Σᵢ Σⱼ |xᵢ − xⱼ| / (2 n² μ)。0 = 人人相同；越接近 1 越集中。 */
export function gini(xs: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const total = s.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return 0;
  // 排序后 Σᵢ Σⱼ |xᵢ − xⱼ| = 2 Σᵢ (2i − n + 1) xᵢ（i 从 0 开始）
  let acc = 0;
  for (let i = 0; i < n; i++) acc += (2 * i - n + 1) * s[i];
  return Math.max(0, (2 * acc) / (2 * n * total));
}

type Entity = { members: Addr[]; tx: number; volume: number; months: number; w: number };

export function allocate(addrs: Addr[], r: Rules, pool: number) {
  const groups = new Map<string, Addr[]>();
  const entities: Entity[] = [];
  for (const a of addrs) {
    if (a.cluster !== null && r.clusterMode === "drop") continue;
    if (a.cluster !== null && r.clusterMode === "merge") {
      const g = groups.get(a.cluster) ?? [];
      g.push(a);
      groups.set(a.cluster, g);
    } else {
      entities.push({ members: [a], tx: a.tx, volume: a.volume, months: a.months, w: 0 });
    }
  }
  for (const g of groups.values()) {
    entities.push({
      members: g,
      tx: g.reduce((s, a) => s + a.tx, 0),
      volume: g.reduce((s, a) => s + a.volume, 0),
      months: Math.max(...g.map((a) => a.months)),
      w: 0,
    });
  }
  for (const e of entities) {
    const eligible = e.tx >= r.minTx && e.volume >= r.minVolume && e.months >= r.minMonths;
    e.w = eligible ? weightOf(points(e), r.curve) : 0;
  }

  // 按权重分，带上限（注水法）
  const cap = (pool * r.capPct) / 100;
  const amount = new Map<Entity, number>();
  let active = entities.filter((e) => e.w > 0);
  let remaining = pool;
  for (;;) {
    const W = active.reduce((s, e) => s + e.w, 0);
    if (active.length === 0 || !(W > 0)) break;
    const over = active.filter((e) => (remaining * e.w) / W > cap + 1e-9);
    if (over.length === 0) {
      for (const e of active) amount.set(e, (remaining * e.w) / W);
      remaining = 0;
      active = [];
      break;
    }
    for (const e of over) amount.set(e, cap);
    remaining -= cap * over.length;
    active = active.filter((e) => !over.includes(e));
  }
  const returned = Math.max(0, remaining);

  const perAddress = new Map<number, number>();
  let toReal = 0, toSybil = 0, maxRecipient = 0;
  const amounts: number[] = [];
  for (const e of entities) {
    const v = amount.get(e) ?? 0;
    if (v > 0) { amounts.push(v); maxRecipient = Math.max(maxRecipient, v); }
    for (const a of e.members) {
      const each = v / e.members.length;
      perAddress.set(a.id, each);
      if (a.sybil) toSybil += each; else toReal += each;
    }
  }
  return { perAddress, toReal, toSybil, returned, recipients: amounts.length, maxRecipient, gini: gini(amounts) };
}

/** 生成固定的一组虚构地址：60 个真实用户 + 4 个女巫农场各 10 个地址。 */
export function makeAddresses(): Addr[] {
  let s = 20240917;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const normal = () => {
    const u = Math.max(rnd(), 1e-9), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const raw: Omit<Addr, "id">[] = [];
  for (let i = 0; i < 60; i++) {
    const act = normal();
    raw.push({
      tx: Math.max(1, Math.min(800, Math.round(Math.exp(2.6 + 1.0 * act + 0.4 * normal())))),
      volume: Math.max(20, Math.round(Math.exp(7.2 + 1.5 * normal() + 0.5 * act))),
      months: Math.max(1, Math.min(24, Math.round(6 + 4 * act + 2 * normal()))),
      // 3 个真实用户从同一个交易所账户提币，被链上分析误判成一簇
      cluster: i >= 57 ? "C9" : null,
      sybil: false,
    });
  }
  const farms = ["F1", "F2", "F3", null];
  for (const f of farms) {
    for (let j = 0; j < 10; j++) {
      raw.push({
        tx: 8 + Math.floor(rnd() * 7), // 刚好够过一般门槛
        volume: 120 + Math.round(rnd() * 280),
        months: 3 + Math.floor(rnd() * 3),
        cluster: f, // 第 4 个农场换了资金来源，没被识别出来
        sybil: true,
      });
    }
  }
  // 打乱顺序，编号 1…100
  for (let i = raw.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [raw[i], raw[j]] = [raw[j], raw[i]];
  }
  return raw.map((a, i) => ({ id: i + 1, ...a }));
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parseRuleNumber(text: string, name: string, min: number, max: number): Parsed {
  const t = text.trim().replace(/[,，\s%％]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填 ${min} 到 ${max} 之间的数。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min} 到 ${max} 之间。` };
  return { ok: true, value: v };
}
