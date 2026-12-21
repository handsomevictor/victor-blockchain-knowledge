<script lang="ts">
  import { CHAINS, METRICS, SOURCES, sortRows, toggleSelect, barFraction, cellText, MAX_SELECT, MIN_SELECT } from "./chaincompare";

  let metricId = $state("finality");
  let dir = $state<"asc" | "desc">("asc");
  let selected = $state<string[]>(["eth", "sol", "bnb", "sui"]);
  let msg = $state<string | null>(null);

  const metric = $derived(METRICS.find((m) => m.id === metricId)!);
  const rows = $derived(
    sortRows(
      CHAINS.map((c) => ({ id: c.id, name: c.name, cell: c.values[metricId], v: c.values[metricId].v })),
      dir,
    ),
  );
  const nums = $derived(rows.filter((r) => r.v !== null).map((r) => r.v as number));
  const usedSources = $derived([...new Set(rows.map((r) => r.cell.src))].map((k) => SOURCES[k]));
  const selChains = $derived(selected.map((id) => CHAINS.find((c) => c.id === id)!));

  function chooseMetric(id: string) {
    metricId = id;
    const m = METRICS.find((x) => x.id === id)!;
    dir = m.better === "low" ? "asc" : "desc"; // 默认把“更好”的排在前面
  }
  function toggle(id: string) {
    const r = toggleSelect(selected, id);
    selected = r.selected;
    msg = r.error;
  }
</script>

<div class="cc">
  <div class="cc-metrics" role="group" aria-label="选择维度">
    {#each METRICS as m}
      <button type="button" aria-pressed={metricId === m.id} onclick={() => chooseMetric(m.id)}>{m.short}</button>
    {/each}
  </div>
  <p class="cc-explain"><b>{metric.name}</b>：{metric.explain}（{metric.better === "low" ? "越小越好" : "越大越好"}；条形按对数刻度画，每长一截约是 10 倍。）</p>

  <div class="cc-sort">
    <button type="button" onclick={() => (dir = dir === "asc" ? "desc" : "asc")}>排序：{dir === "asc" ? "从小到大 ↑" : "从大到小 ↓"}</button>
    <span>点任意一行，把这条链加入/移出下方的对比（{MIN_SELECT}–{MAX_SELECT} 条）。</span>
  </div>

  <ul class="cc-bars">
    {#each rows as r (r.id)}
      {@const on = selected.includes(r.id)}
      <li>
        <button type="button" class="cc-row" class:on aria-pressed={on} onclick={() => toggle(r.id)} title={r.cell.note ?? ""}>
          <span class="cc-name">{r.name}</span>
          <span class="cc-track">
            {#if r.v !== null}
              <span class="cc-bar" style={`width:${(barFraction(r.v, nums, metric.log) * 100).toFixed(1)}%`}></span>
            {:else}
              <span class="cc-na">N/A</span>
            {/if}
          </span>
          <span class="cc-val">{cellText(r.cell, metric)}</span>
        </button>
        {#if r.cell.note && (on || r.v === null)}<p class="cc-note">{r.name}：{r.cell.note}</p>{/if}
      </li>
    {/each}
  </ul>
  {#if msg}<p class="kb-error" role="alert">{msg}</p>{/if}

  <h4 class="cc-h">已选的 {selChains.length} 条链，全部维度</h4>
  <div class="cc-grid" style={`grid-template-columns: minmax(4.5em, 0.9fr) repeat(${selChains.length}, minmax(0, 1fr))`}>
    <span class="cc-gh"></span>
    {#each selChains as c}<span class="cc-gh">{c.name}</span>{/each}
    {#each METRICS as m}
      <span class="cc-gm" class:cur={m.id === metricId}>{m.short}</span>
      {#each selChains as c}
        {@const cell = c.values[m.id]}
        <span class="cc-gv" class:na={cell.v === null} class:cur={m.id === metricId} title={cell.note ?? ""}>{cellText(cell, m)}</span>
      {/each}
    {/each}
  </div>

  <details class="cc-src">
    <summary>本维度的数据来源（截至 2026-12-21）</summary>
    <ul>
      {#each usedSources as s}<li><a href={s.url} target="_blank" rel="noopener">{s.name}</a>（{s.asOf}）</li>{/each}
    </ul>
    <p>这些数字每天都在变：TVL 和稳定币随币价涨跌，TPS 随行情冷热。把它当作一张“快照”，要用时去来源看实时值。鼠标悬停（或在上方选中）可以看到每个格子的口径说明。</p>
  </details>
</div>

<style>
  .cc-metrics { display: flex; flex-wrap: wrap; gap: 0.3em; }
  .cc-metrics button { font-size: 0.8em; }
  .cc-explain { margin: 0.5em 0; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .cc-explain b { color: var(--sl-color-white); }
  .cc-sort { display: flex; flex-wrap: wrap; gap: 0.3em 0.8em; align-items: center; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .cc-sort button { font-size: 1em; }
  .cc-bars { list-style: none; padding: 0; margin: 0.6em 0 0; display: flex; flex-direction: column; gap: 0.15em; }
  .cc-bars li { margin: 0; }
  .cc-row { width: 100%; display: grid; grid-template-columns: 6.2em 1fr 6.4em; gap: 0.5em; align-items: center; padding: 0.15em 0.3em !important; border: 1px solid transparent !important; background: transparent !important; text-align: left; font-size: 0.8em; color: var(--sl-color-gray-2); cursor: pointer; border-radius: 5px; }
  .cc-row.on { border-color: var(--kb-chain) !important; color: var(--sl-color-white); background: color-mix(in srgb, var(--kb-chain) 7%, transparent) !important; }
  .cc-name { overflow-wrap: anywhere; }
  .cc-track { position: relative; height: 0.85em; background: var(--kb-surface-2); border-radius: 3px; overflow: hidden; }
  .cc-bar { position: absolute; left: 0; top: 0; bottom: 0; background: color-mix(in srgb, var(--kb-def) 55%, var(--kb-surface)); border-radius: 3px; }
  .cc-row.on .cc-bar { background: var(--kb-chain); }
  .cc-na { position: absolute; left: 0.4em; top: 50%; transform: translateY(-50%); font-size: 0.75em; color: var(--sl-color-gray-3); font-family: var(--sl-font-mono); }
  .cc-val { font-family: var(--sl-font-mono); text-align: right; font-size: 0.95em; overflow-wrap: anywhere; }
  .cc-note { margin: 0 0 0.2em 0.6em; font-size: 0.74em; color: var(--sl-color-gray-3); }
  .cc-h { margin: 1em 0 0.4em; font-size: 0.9em; color: var(--sl-color-white); }
  .cc-grid { display: grid; gap: 1px; background: var(--sl-color-gray-5); border: 1px solid var(--sl-color-gray-5); border-radius: 6px; overflow: hidden; font-size: 0.76em; }
  .cc-grid > span { background: var(--kb-surface); padding: 0.3em 0.35em; overflow-wrap: anywhere; min-width: 0; }
  .cc-gh { font-weight: 600; color: var(--sl-color-white); }
  .cc-gm { color: var(--sl-color-gray-2); }
  .cc-gv { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cc-gv.na { color: var(--sl-color-gray-3); }
  .cc-grid > span.cur { background: color-mix(in srgb, var(--kb-chain) 10%, var(--kb-surface)); }
  .cc-src { margin-top: 0.7em; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .cc-src summary { cursor: pointer; color: var(--sl-color-gray-2); }
  .cc-src ul { margin: 0.3em 0; padding-left: 1.3em; }
  .cc-src a { overflow-wrap: anywhere; }
  .cc-src p { margin: 0.3em 0 0; }
</style>
