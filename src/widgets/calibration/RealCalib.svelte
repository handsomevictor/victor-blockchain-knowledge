<script lang="ts">
  import { REAL_GROUPS, realTotals, wilson, biasNote } from "./calibration";
  import CalibChart from "./CalibChart.svelte";
  let id = $state<(typeof REAL_GROUPS)[number]["id"]>("all");
  const g = $derived(REAL_GROUPS.find((x) => x.id === id)!);
  const t = $derived(realTotals(g.bins));
  const pc = (x: number) => (x * 100).toFixed(1);
</script>

<div class="tabs" role="group" aria-label="按取价时刻分组">
  {#each REAL_GROUPS as x}<button type="button" class:on={id === x.id} aria-pressed={id === x.id} onclick={() => (id = x.id)}>{x.label}（{realTotals(x.bins).n.toLocaleString("en-US")}）</button>{/each}
</div>
<div class="rc">
  <CalibChart bins={g.bins} label={`本书抽样的 Polymarket 市场校准图，分组：${g.label}`} />
  <table>
    <thead><tr><th>平均价格</th><th class="num">市场数</th><th class="num">实际发生</th><th class="num">95% 误差条</th></tr></thead>
    <tbody>
      {#each g.bins as b}
        {@const w = wilson(b.wins, b.n)}
        <tr><td>{pc(b.meanPrice)}%</td><td class="num">{b.n.toLocaleString("en-US")}</td><td class="num">{pc(b.freq)}%</td><td class="num">{pc(w.lo)}–{pc(w.hi)}</td></tr>
      {/each}
      <tr class="tot"><td>合计</td><td class="num">{t.n.toLocaleString("en-US")}</td><td class="num">{pc(t.wins / t.n)}%</td><td></td></tr>
    </tbody>
  </table>
</div>
<p class="note" aria-live="polite">{biasNote(g.bins).text}</p>

<style>
  .tabs { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.6em; }
  .tabs button { font-size: 0.8em; padding: 0.25em 0.65em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .tabs button.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-white); }
  .rc { display: flex; flex-wrap: wrap; gap: 0.8em; align-items: flex-start; }
  .rc :global(svg) { flex: 1 1 16em; min-width: 0; }
  table { flex: 1 1 16em; min-width: 0; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0; }
  th, td { padding: 0.25em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); }
  th { color: var(--sl-color-gray-3); font-weight: 600; }
  .num { text-align: right; font-family: var(--sl-font-mono); }
  th.num { font-family: inherit; }
  .tot td { font-weight: 600; color: var(--sl-color-white); }
  .note { margin: 0.5em 0 0; font-size: 0.86em; color: var(--sl-color-gray-1); }
</style>
