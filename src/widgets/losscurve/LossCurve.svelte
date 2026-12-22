<script lang="ts">
  import { amounts, stats, curve, bins, groupRows, noteMean, noteTop, noteGroups, PERIODS } from "./losscurve";
  let period = $state("all"), drop = $state(0);
  const a = $derived(amounts(period, drop));
  const s = $derived(stats(a));
  const b = $derived(bins(a));
  const top = $derived(Math.max(1, ...b.map((x) => x.count)));
  const W = 300, H = 210, L = 40, B = 34, T = 10, R = 12;
  const X = (v: number) => L + v * (W - L - R), Y = (v: number) => H - B - v * (H - B - T);
  const pts = $derived(curve(a).map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" "));
  const g = $derived(groupRows(period));
  const p0 = (v: number) => `${Math.round(v * 100)}%`;
</script>

<div class="lc">
  <div class="ctl">
    <label>年份<select bind:value={period}>{#each PERIODS as p}<option value={p}>{p === "all" ? "2021–2026 全部" : p}</option>{/each}</select></label>
    <label class="w">去掉最大的 {drop} 起<input type="range" min="0" max="10" step="1" bind:value={drop} /></label>
  </div>
  <div class="res" aria-live="polite"><p>{noteMean(s)}</p><p>{noteTop(a)}</p></div>
  <div class="two">
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="累计曲线：最大的前百分之几起，占了总额的百分之几">
        {#each [0, 0.5, 1] as t}
          <line class="gr" x1={X(0)} x2={X(1)} y1={Y(t)} y2={Y(t)} />
          <text class="ax" x={L - 5} y={Y(t) + 4} text-anchor="end">{t * 100}%</text>
          <text class="ax" x={X(t)} y={H - B + 14} text-anchor={t === 1 ? "end" : t === 0 ? "start" : "middle"}>{t * 100}%</text>
        {/each}
        <line class="eq" x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} />
        <polyline class="cv" points={pts} />
        <text class="ax" x={X(0.5)} y={H - 4} text-anchor="middle">最大的前多少起（占起数的比例）</text>
      </svg>
      <figcaption>实线：从最大的一起开始往下累加，占总额多少。虚线：如果每起金额都一样。实线越贴左上角，越集中。</figcaption>
    </figure>
    <div class="h" role="img" aria-label="各金额档的起数">
      {#each b as x}<div class="r"><span class="t">{x.label}</span><span class="b"><i style={`width:${(x.count / top) * 100}%`}></i></span><span class="c">{x.count.toLocaleString("en-US")}</span></div>{/each}
      <p class="cap">每档有几起（美元，每档是前一档的 10 倍）</p>
    </div>
  </div>
  <table>
    <thead><tr><th>类别（DeFiLlama 分类归并）</th><th class="n">起数占比</th><th class="n">金额占比</th></tr></thead>
    <tbody>{#each g as r}<tr><td>{r.label}</td><td class="n">{p0(r.nShare)}<i class="a" style={`width:${r.nShare * 100}%`}></i></td><td class="n">{p0(r.usdShare)}<i class="u" style={`width:${r.usdShare * 100}%`}></i></td></tr>{/each}</tbody>
  </table>
  <p class="cap">{noteGroups(period)}（类别表按所选年份的全部案子算，不受“去掉最大的几起”影响。）</p>
</div>

<style>
  .lc p { margin: 0; }
  .ctl { display: flex; flex-wrap: wrap; gap: 0.5em 1.2em; margin-bottom: 0.6em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ctl .w { flex: 1 1 12em; max-width: 22em; }
  .ctl input { width: 100%; accent-color: var(--kb-chain); }
  .res { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-white); }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8em 1.6em; align-items: center; margin: 0.8em 0; }
  figure { margin: 0; }
  svg { width: 100%; height: auto; display: block; }
  .ax { font-size: 10.5px; fill: var(--sl-color-gray-3); }
  .gr { stroke: var(--sl-color-gray-5); }
  .eq { stroke: var(--sl-color-gray-4); stroke-dasharray: 4 4; }
  .cv { fill: none; stroke: var(--kb-warn); stroke-width: 2; }
  figcaption, .lc .cap { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  .r { display: grid; grid-template-columns: 7.6em minmax(0, 1fr) 3em; gap: 0.5em; align-items: center; font-size: 0.8em; padding: 0.16em 0; color: var(--sl-color-gray-1); }
  .r .t { text-align: right; }
  .r .b { height: 0.8em; background: var(--kb-surface-2); border-radius: 2px; }
  .r .b i { display: block; height: 100%; background: var(--kb-def); border-radius: 2px; }
  .r .c { text-align: right; font-variant-numeric: tabular-nums; color: var(--sl-color-white); }
  .lc .h .cap { margin-top: 0.3em; }
  table { display: table; width: 100%; border-collapse: collapse; margin: 0 0 0.4em; font-size: 0.84em; }
  th, td { padding: 0.3em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); }
  th { color: var(--sl-color-gray-3); font-weight: 600; }
  .n { width: 27%; font-variant-numeric: tabular-nums; }
  td.n i { display: block; height: 4px; border-radius: 2px; background: var(--kb-def); }
  td.n i.u { background: var(--kb-warn); }
  @media (max-width: 40rem) { .two { grid-template-columns: 1fr; } }
</style>
