// 存活曲线（Kaplan–Meier）：曲线已在抓数脚本里算好，这里负责读数和说人话。数据由 data.ts 在构建时裁好。
export type Curve = { id: string; label: string; n: number; median: number | null; pts: number[][] }; // pts: [月, 存活率, 还在观察的个数, 95% 误差半宽]
export type Group = { id: string; label: string; curves: Curve[] };

/** 手算用的小工具：每次有死亡，就乘上“当时还在观察的人里活下来的比例”。同一时刻先算死亡，再算删失。 */
export function kaplanMeier(obs: { t: number; dead: boolean }[]) {
  const times = [...new Set(obs.filter((o) => o.dead).map((o) => o.t))].sort((a, b) => a - b);
  let s = 1;
  return times.map((t) => {
    const risk = obs.filter((o) => o.t >= t).length, dead = obs.filter((o) => o.dead && o.t === t).length;
    s *= 1 - dead / risk;
    return { t, risk, dead, s };
  });
}

export const lastMonth = (c: Curve) => c.pts.at(-1)![0];
/** 第 m 个月的读数；超过观察期就停在最后一个点。 */
export function at(c: Curve, m: number) {
  const [month, s, risk, ci] = c.pts.filter((p) => p[0] <= m).at(-1)!;
  return { month, s, risk, ci };
}
export const half = (c: Curve) => (c.median === null ? "观察期内还没有跌到一半。" : `约 ${c.median} 个月时只剩一半。`);
const int = (x: number) => x.toLocaleString("en-US");
export const pct = (s: number) => `${Math.round(s * 100)}%`;

export function sentence(c: Curve, m: number): string {
  const p = at(c, m), who = `“${c.label}”：${int(c.n)} 个协议，`;
  if (p.month === 0) return `${who}起点时全部活着。${half(c)}`;
  const alive = `估计还有 ${pct(p.s)} 活着（误差约 ±${(p.ci * 100).toFixed(1)} 个百分点）`;
  return m > lastMonth(c)
    ? `${who}曲线只画到第 ${p.month} 个月（再往后，还在观察的不到 30 个），那时${alive}，还在观察的有 ${int(p.risk)} 个。${half(c)}`
    : `${who}满 ${p.month} 个月时${alive}，这时还在观察的有 ${int(p.risk)} 个。${half(c)}`;
}
export const warn = (c: Curve, m: number) => { const p = at(c, m); return p.risk < 100 ? `还在观察的只有 ${p.risk} 个，这一段曲线不稳，别细读。` : ""; };
export const rows = (g: Group, m: number) => g.curves.map((c) => (m > lastMonth(c) ? { id: c.id, label: c.label, pct: "—", s: 0, risk: "—" } : { id: c.id, label: c.label, pct: pct(at(c, m).s), s: at(c, m).s, risk: int(at(c, m).risk) }));
