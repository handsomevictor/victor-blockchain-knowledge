<script lang="ts">
  import { column, links, sentence, status, summary, type List } from "./rankshift";
  let { lists }: { lists: List[] } = $props();
  let id = $state("tvl"), picked = $state("Morpho");
  const l = $derived(lists.find((x) => x.id === id)!);
  const name = $derived(l.rows.some((r) => r.n === picked) ? picked : column(l, 2)[0].n);
  const st = $derived(new Map(l.rows.map((r) => [r.n, status(l, r)])));
  const H = 10; // 每行在连线图里的高度
</script>

<div class="rk">
  <label class="ctl">哪张榜<select bind:value={id}>{#each lists as x}<option value={x.id}>{x.label}（前 {x.n}）</option>{/each}</select></label>
  <p class="res"><span>{summary(l)}</span><br /><span aria-live="polite">{sentence(l, name)}</span></p>
  <div class="grid" style={`--rows:${l.n}`}>
    {#each [0, 1, 2] as k}
      <div class="col">
        <div class="h">{l.dates[k].slice(0, 7)}</div>
        {#each column(l, k) as r (r.n)}
          {@const s = st.get(r.n)}
          <button type="button" class:on={r.n === name} class:out={k === 0 && s === "out"} class:new={k === 2 && s === "in"} aria-pressed={r.n === name} title={r.n} onclick={() => (picked = r.n)}><span class="i">{r.r[k]}</span><span class="t">{r.n}</span></button>
        {/each}
      </div>
      {#if k < 2}
        <svg viewBox={`0 0 10 ${l.n * H}`} preserveAspectRatio="none" aria-hidden="true">
          {#each links(l, k).toSorted((a, b) => Number(a.n === name) - Number(b.n === name)) as e (e.n)}<line x1="0" x2="10" y1={(e.a - 0.5) * H} y2={(e.b - 0.5) * H} class:on={e.n === name} />{/each}
        </svg>
      {/if}
    {/each}
  </div>
  <p class="cap"><b class="o">红色左边线</b>：两年后掉出这张榜。<b class="w">琥珀色左边线</b>：两年前不在榜上。连线：同一个名字。点名字看它的轨迹。{l.note ?? ""}</p>
</div>

<style>
  .rk p { margin: 0; }
  .ctl { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 20em; margin-bottom: 0.6em; }
  .rk .res { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-white); min-height: 7.2em; }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) 9% minmax(0, 1fr) 9% minmax(0, 1fr); margin: 0.7em 0 0.5em; --rh: 1.75em; font-size: 0.82em; }
  .h { height: 1.9em; line-height: 1.9em; color: var(--sl-color-gray-3); font-weight: 600; font-variant-numeric: tabular-nums; }
  svg { display: block; width: 100%; height: calc(var(--rows) * var(--rh)); margin-top: 1.9em; }
  line { stroke: var(--sl-color-gray-4); stroke-width: 1; vector-effect: non-scaling-stroke; }
  line.on { stroke: var(--kb-chain); stroke-width: 3; }
  button { display: flex; gap: 0.35em; align-items: center; width: 100%; height: var(--rh); margin: 0; padding: 0 0.3em; background: none; border: 0; border-left: 3px solid transparent; border-radius: 0; font: inherit; color: var(--sl-color-gray-1); cursor: pointer; text-align: left; }
  button .i { flex: none; width: 1.5em; text-align: right; color: var(--sl-color-gray-3); font-variant-numeric: tabular-nums; }
  button .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button.on { background: var(--kb-surface-2); color: var(--sl-color-white); font-weight: 600; border-left-color: transparent; }
  button.out { border-left-color: var(--kb-warn); }
  button.new { border-left-color: var(--kb-chain); }
  button:focus-visible { outline: 2px solid var(--kb-chain); outline-offset: -2px; }
  .rk .cap { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  .cap .o { color: var(--kb-warn); } .cap .w { color: var(--kb-chain); }
  @media (max-width: 40rem) { .grid { font-size: 0.7em; grid-template-columns: minmax(0, 1fr) 6% minmax(0, 1fr) 6% minmax(0, 1fr); --rh: 2.1em; } button { padding: 0 0.1em; gap: 0.25em; } }
</style>
