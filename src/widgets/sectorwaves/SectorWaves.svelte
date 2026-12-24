<script lang="ts">
  import { SECTORS, MONTHS, LAST, READ_AT, norm, story, readout, orderText, aboveHalfText, toggle, badges, linePath, areaPath, yearTicks, xOf, monthAt, tableRows, sectorOf } from "./sectorwaves";

  const ALL = SECTORS.map((s) => s.id);
  const rows = SECTORS.map((s, k) => ({ s, n: k + 1, v: norm(s) }));
  let on = $state<string[]>([...ALL]);
  let focus = $state<string>("nft");
  let stacked = $state(false);
  let month = $state(LAST);
  let w = $state(560);

  const shown = $derived(rows.filter((r) => on.includes(r.s.id)));
  const ticks = $derived(yearTicks(w));
  const dots = $derived(badges(on, w));
  const H = 38, BIG = 220;
  const top = $derived((Math.max(0, ...dots.map((d) => d.level)) + 1) * 22 + 4);

  function click(id: string) {
    on = toggle(on, id);
    if (on.includes(id)) focus = id;
    else if (focus === id) focus = on.at(-1) ?? id;
  }
  function only(id: string) { on = [id]; focus = id; }
  function all() { on = [...ALL]; }
  function move(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    month = monthAt(e.clientX - r.left, r.width);
  }
</script>

{#snippet axis()}
  <svg width={w} height="18" aria-hidden="true">
    {#each ticks as t}<line x1={t.x} x2={t.x} y1="0" y2="5" class="grid" /><text x={t.x + 3} y="12" class="gl">{t.label}</text>{/each}
  </svg>
{/snippet}

<div class="sw">
  <div class="chips" role="group" aria-label="选择赛道">
    {#each rows as r}
      <button type="button" aria-pressed={on.includes(r.s.id)} onclick={() => click(r.s.id)}><b>{r.n}</b> {r.s.name}</button>
    {/each}
  </div>
  <div class="ctl">
    <button type="button" onclick={all} disabled={on.length === ALL.length}>全选</button>
    <button type="button" onclick={() => only(focus)} disabled={on.length === 1 || !on.length}>只看：{sectorOf(focus).name}</button>
    <button type="button" aria-pressed={!stacked} onclick={() => (stacked = false)}>分行看</button>
    <button type="button" aria-pressed={stacked} onclick={() => (stacked = true)}>叠在一起看</button>
  </div>

  <label class="slide">
    <span>月份 <b>{MONTHS[month]}</b></span>
    <input type="range" min="0" max={LAST} step="1" bind:value={month} aria-valuetext={MONTHS[month]} />
  </label>

  <div class="plot" bind:clientWidth={w}>
    {#if !on.length}
      <p class="none" role="status">至少选一个赛道，图才画得出来。</p>
    {:else if stacked}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <svg width={w} height={top + BIG} onpointermove={move} onpointerdown={move} role="img" aria-label={`叠加图：${orderText(on) || story(sectorOf(on[0]))}`}>
        {#each [0, 0.5, 1] as g}<line x1="0" x2={w} y1={top + (1 - g) * (BIG - 1)} y2={top + (1 - g) * (BIG - 1)} class="grid" />{/each}
        <line x1={xOf(month, w)} x2={xOf(month, w)} y1={top} y2={top + BIG} class="cur" />
        <g transform={`translate(0 ${top})`}>
          {#each shown.filter((r) => r.s.id !== focus) as r}<path d={linePath(r.v, w, BIG - 1)} class="ln back" />{/each}
          {#each shown.filter((r) => r.s.id === focus) as r}<path d={linePath(r.v, w, BIG - 1)} class="ln hot" />{/each}
        </g>
        <text x="2" y={top + (BIG - 1) / 2 - 4} class="gl halo">一半</text>
        {#each dots as d}
          <circle cx={d.x} cy={top - 13 - d.level * 22} r="9" class="bd" class:hot={d.id === focus} />
          <text x={d.x} y={top - 13 - d.level * 22} class="bt" class:hot={d.id === focus}>{d.n}</text>
        {/each}
      </svg>
      {@render axis()}
      <ul class="legend">
        {#each shown as r}
          <li><button type="button" class="nm" class:hot={r.s.id === focus} onclick={() => (focus = r.s.id)}>{r.n} {r.s.name}</button><span class="val">{readout(r.s, month)}</span></li>
        {/each}
      </ul>
    {:else}
      {#each shown as r (r.s.id)}
        <div class="row" class:hot={r.s.id === focus}>
          <div class="hd">
            <button type="button" class="nm" class:hot={r.s.id === focus} onclick={() => (focus = r.s.id)}>{r.n} {r.s.name}</button>
            <span class="val">{readout(r.s, month)}</span>
          </div>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <svg width={w} height={H + 1} onpointermove={move} onpointerdown={move} role="img" aria-label={story(r.s)}>
            <path d={areaPath(r.v, w, H)} class="ar" />
            <path d={linePath(r.v, w, H)} class="ln" />
            <line x1="0" x2={w} y1={H + 0.5} y2={H + 0.5} class="grid" />
            <line x1={xOf(month, w)} x2={xOf(month, w)} y1="0" y2={H} class="cur" />
          </svg>
        </div>
      {/each}
      {@render axis()}
    {/if}
  </div>

  {#if stacked && on.length > 1}<p class="dim">圆点标出每条线到顶的月份，编号和上面的按钮一致。点图下的名字，把那条线变成橙色。</p>{/if}
  {#if on.length}
    <p class="story" aria-live="polite">{story(sectorOf(focus))}<br /><span class="dim">这一行画的是：{sectorOf(focus).what}。</span></p>
    <p>{aboveHalfText(on, month)}</p>
    {#if on.length > 1}<p class="dim">{orderText(on)}</p>{/if}
  {/if}

  <details>
    <summary>看数字</summary>
    <ul class="tbl">
      {#each tableRows() as t}
        <li><b>{t.name}</b><span class="dim">{t.what}</span><span>最高：{t.peak}</span><span>{MONTHS[LAST]}：{t.now}（{t.share}）</span></li>
      {/each}
    </ul>
  </details>
  <p class="dim src">每一行都除以自己的最高点，所以只能比形状和先后，不能比谁大。括号里是占自己最高点的比例。数据：DeFiLlama，{READ_AT} 读取，不含未过完的 2026-12。</p>
</div>

<style>
  .sw p { margin: 0.7em 0 0; font-size: 0.9em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .sw .dim { color: var(--sl-color-gray-3); }
  .chips, .ctl { display: flex; flex-wrap: wrap; gap: 0.4em; }
  .ctl { margin-top: 0.6em; }
  .chips button { font-size: 0.84em; padding: 0.2em 0.6em; color: var(--sl-color-gray-1); }
  .chips button b { color: var(--sl-color-gray-3); font-weight: 600; }
  .ctl button { font-size: 0.84em; }
  .ctl button:disabled { opacity: 0.45; cursor: default; }
  .slide { display: flex; align-items: center; gap: 0.8em; margin: 0.8em 0 0.4em; font-size: 0.9em; color: var(--sl-color-gray-1); }
  .slide span { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .slide input { flex: 1; min-width: 0; accent-color: var(--kb-chain); }
  .plot { min-width: 0; overflow: hidden; }
  .plot svg { display: block; touch-action: pan-y; }
  .none { padding: 1.4em 0; }
  .row { margin-top: 0.35em; }
  .hd { display: flex; justify-content: space-between; align-items: baseline; gap: 0.6em; font-size: 0.82em; }
  .sw .plot .nm { border: 0; background: none; padding: 0; font-size: 1em; color: var(--sl-color-gray-1); text-align: left; white-space: nowrap; }
  .sw .plot .nm.hot { font-weight: 700; text-decoration: underline; text-decoration-color: var(--kb-chain); text-decoration-thickness: 2px; text-underline-offset: 3px; }
  .val { color: var(--sl-color-gray-2); font-variant-numeric: tabular-nums; text-align: right; }
  .ar { fill: var(--kb-def); opacity: 0.16; }
  .ln { fill: none; stroke: var(--kb-def); stroke-width: 1.5; stroke-linejoin: round; }
  .row.hot .ar { fill: var(--kb-chain); }
  .row.hot .ln, .ln.hot { stroke: var(--kb-chain); stroke-width: 2.2; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .cur { stroke: var(--sl-color-gray-3); stroke-width: 1; stroke-dasharray: 3 3; }
  .gl { fill: var(--sl-color-gray-3); font-size: 11px; }
  .ln.back { stroke: var(--sl-color-gray-4); stroke-width: 1.2; opacity: 0.75; }
  .halo { paint-order: stroke; stroke: var(--sl-color-black); stroke-width: 4px; }
  .bd { fill: var(--sl-color-black); stroke: var(--sl-color-gray-4); stroke-width: 1.5; }
  .bd.hot { fill: var(--kb-chain); stroke: var(--kb-chain); }
  .bt { fill: var(--sl-color-white); font-size: 11px; text-anchor: middle; dominant-baseline: central; }
  .bt.hot { fill: var(--sl-color-black); font-weight: 700; }
  .legend, .tbl { list-style: none; margin: 0.6em 0 0; padding: 0; font-size: 0.82em; }
  .legend li { display: flex; justify-content: space-between; gap: 0.6em; padding: 0.1em 0; }
  .story { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); }
  details { margin-top: 0.8em; font-size: 0.95em; }
  summary { cursor: pointer; font-size: 0.92em; color: var(--sl-color-gray-1); }
  .tbl li { display: grid; gap: 0.1em; padding: 0.5em 0; border-top: 1px solid var(--sl-color-gray-5); color: var(--sl-color-gray-1); line-height: 1.6; }
  @media (min-width: 46rem) { .tbl li { grid-template-columns: 7em 1fr 1fr; } .tbl li .dim { grid-column: 2 / 4; } .tbl li span:nth-of-type(2) { grid-column: 2; } }
  .sw .src { font-size: 0.8em; }
</style>
