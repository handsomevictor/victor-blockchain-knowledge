<script lang="ts">
  import { CHAIN_TABS, RATES, LIMITS, LEGEND, FOOT, rows, notes, type SchemeId, type ChainTab } from "./sigspace";
  let id = $state<SchemeId>("mldsa"), chain = $state<ChainTab>("btc"), rate = $state(48), limit = $state(60_000_000);
</script>

<div class="ss">
  <div class="ctl">
    <span class="tabs">{#each CHAIN_TABS as c}<button aria-pressed={chain === c.id} onclick={() => (chain = c.id)}>{c.label}</button>{/each}</span>
    {#if chain === "eth"}
      <label>每字节收多少 gas<select bind:value={rate}>{#each RATES as o}<option value={o.value}>{o.label}</option>{/each}</select></label>
      <label>每块 gas 上限<select bind:value={limit}>{#each LIMITS as o}<option value={o.value}>{o.label}</option>{/each}</select></label>
    {/if}
  </div>
  <p class="cap">一块最多装几笔普通转账（点一行看说明）</p>
  <div>
    {#each rows(chain, rate, limit) as r}
      <button class="r" aria-pressed={id === r.id} onclick={() => (id = r.id)}>
        <span class="t">{r.label}<small>{r.sub}</small></span>
        <span class="b"><i class:pq={r.pq} style={`width:${r.width}%`}></i></span>
        <span class="n">{r.count}<small>{r.tps}</small></span>
      </button>
    {/each}
  </div>
  <p class="key">{LEGEND.classical}{LEGEND.pq}</p>
  <ul aria-live="polite">{#each notes(id, rate, limit) as n}<li>{n}</li>{/each}</ul>
  <p class="ft">{FOOT}</p>
</div>

<style>
  .ss p { margin: 0.5em 0; }
  .ctl { display: flex; flex-wrap: wrap; gap: 0.6em 1.1em; align-items: flex-end; }
  .tabs { display: flex; gap: 0.4em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); min-width: 0; }
  .ctl select { max-width: 100%; }
  .ss .cap { font-size: 0.84em; color: var(--sl-color-gray-2); }
  .ss .r { display: grid; grid-template-columns: 15.5em minmax(0, 1fr) 5.8em; gap: 0.7em; align-items: center; width: 100%; padding: 0.3em 0.5em; border-color: transparent; background: none; text-align: left; font-size: 0.84em; color: var(--sl-color-gray-1); }
  .ss .r:hover { background: var(--kb-surface); }
  .ss .r[aria-pressed="true"] { border-color: var(--kb-chain); background: var(--kb-surface); }
  .r small { display: block; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .b { height: 0.85em; background: var(--kb-surface-2); border-radius: 2px; }
  .b i { display: block; height: 100%; background: var(--kb-chain); border-radius: 2px; }
  .b i.pq { background: var(--kb-def); }
  .n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ss .key, .ss .ft { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  .ss ul { margin: 0.6em 0 0; padding: 0.45em 0.7em 0.45em 1.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .ss li { margin: 0; }
  @media (max-width: 34em) { .ss .r { grid-template-columns: minmax(0, 1fr) 5.8em; gap: 0.15em 0.6em; } .r .b { grid-column: 1 / -1; grid-row: 2; } }
</style>
