<script lang="ts">
  import { at, rows, sentence, warn, type Group } from "./survcurve";
  let { groups }: { groups: Group[] } = $props();
  let gid = $state("def"), cid = $state("all"), m = $state(24);
  const g = $derived(groups.find((x) => x.id === gid)!);
  const c = $derived(g.curves.find((x) => x.id === cid) ?? g.curves[0]);
  const p = $derived(at(c, m)), w = $derived(warn(c, m));
  const W = 320, H = 220, L = 38, B = 32, T = 10, R = 10;
  const X = (t: number) => L + (t / 60) * (W - L - R), Y = (s: number) => H - B - s * (H - B - T);
  const line = (pts: number[][]) => pts.map((q) => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(" ");
  const band = $derived([...c.pts.map((q) => [q[0], Math.min(1, q[1] + q[3])]), ...c.pts.map((q) => [q[0], Math.max(0, q[1] - q[3])]).reverse()]);
</script>

<div class="sv">
  <div class="ctl">
    <label>比较什么<select bind:value={gid}>{#each groups as x}<option value={x.id}>{x.label}</option>{/each}</select></label>
    <label class="w">从到 100 万美元那天起，第 {m} 个月<input type="range" min="0" max="60" step="3" bind:value={m} /></label>
  </div>
  <p class="res" aria-live="polite">{sentence(c, m)}{#if w}<br /><b>{w}</b>{/if}</p>
  <div class="two">
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="存活曲线：横轴是月数，纵轴是估计还活着的比例">
        {#each [0, 0.25, 0.5, 0.75, 1] as t}<line class="gr" class:mid={t === 0.5} x1={X(0)} x2={X(60)} y1={Y(t)} y2={Y(t)} /><text class="ax" x={L - 5} y={Y(t) + 4} text-anchor="end">{t * 100}%</text>{/each}
        {#each [0, 12, 24, 36, 48, 60] as t}<text class="ax" x={X(t)} y={H - B + 15} text-anchor={t === 60 ? "end" : "middle"}>{t}</text>{/each}
        <text class="ax" x={X(30)} y={H - 3} text-anchor="middle">月</text>
        <polygon class="band" points={line(band)} />
        {#each g.curves.filter((x) => x.id !== c.id) as x (x.id)}<polyline class="other" points={line(x.pts)} />{/each}
        <polyline class="cv" points={line(c.pts)} />
        <line class="now" x1={X(m)} x2={X(m)} y1={Y(0)} y2={Y(1)} />
        <circle cx={X(p.month)} cy={Y(p.s)} r="4" />
      </svg>
      <figcaption>粗线是选中的一条，浅色带是 95% 误差范围；灰线是同组其他几条。虚竖线是上面选的月份。</figcaption>
    </figure>
    <table>
      <thead><tr><th>第 {m} 个月</th><th class="n">还活着</th><th class="n">还在观察</th></tr></thead>
      <tbody>{#each rows(g, m) as r (r.id)}<tr class:on={r.id === c.id}><td><button type="button" aria-pressed={r.id === c.id} onclick={() => (cid = r.id)}>{r.label}</button></td><td class="n">{r.pct}</td><td class="n">{r.risk}</td></tr>{/each}</tbody>
    </table>
  </div>
  <p class="cap">总体：DeFiLlama 收录、TVL 曾到 100 万美元的协议（交易所除外）。“—”表示到那个月还在观察的不到 30 个，不给数。点左边的名字换曲线。</p>
</div>

<style>
  .sv p { margin: 0; }
  .ctl { display: flex; flex-wrap: wrap; gap: 0.5em 1.2em; margin-bottom: 0.6em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ctl .w { flex: 1 1 14em; max-width: 26em; }
  .ctl input { width: 100%; accent-color: var(--kb-chain); }
  .sv .res { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-white); min-height: 5.6em; }
  .res b { color: var(--kb-warn); font-weight: 600; }
  .two { display: grid; grid-template-columns: 1.15fr 1fr; gap: 0.8em 1.4em; align-items: center; margin: 0.8em 0 0.5em; }
  figure { margin: 0; min-width: 0; }
  svg { width: 100%; height: auto; display: block; }
  .ax { font-size: 10.5px; fill: var(--sl-color-gray-3); }
  .gr { stroke: var(--sl-color-gray-5); }
  .gr.mid { stroke-dasharray: 4 4; stroke: var(--sl-color-gray-4); }
  .band { fill: var(--kb-chain); opacity: 0.16; }
  .cv { fill: none; stroke: var(--kb-chain); stroke-width: 2.5; }
  .other { fill: none; stroke: var(--sl-color-gray-4); stroke-width: 1.2; }
  .now { stroke: var(--sl-color-gray-3); stroke-dasharray: 3 3; }
  circle { fill: var(--kb-chain); }
  figcaption, .sv .cap { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  table { display: table; width: 100%; border-collapse: collapse; margin: 0; font-size: 0.84em; }
  th, td { padding: 0.35em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); }
  th { color: var(--sl-color-gray-3); font-weight: 600; }
  .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.on td { background: var(--kb-surface-2); color: var(--sl-color-white); }
  td button { all: unset; cursor: pointer; color: inherit; text-decoration: underline dotted var(--sl-color-gray-4); text-underline-offset: 0.25em; }
  td button:focus-visible { outline: 2px solid var(--kb-chain); outline-offset: 2px; }
  @media (max-width: 40rem) { .two { grid-template-columns: 1fr; } }
</style>
