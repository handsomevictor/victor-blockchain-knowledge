<script lang="ts">
  import { INCIDENTS, LAYERS, KINDS, type LayerId } from "../../data/incidents";
  import { filterIncidents, sortIncidents, years, fmtWan, countLine, sumLine, topLine, type SortKey } from "./incidentlog";

  const PAGE = 10;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const label = Object.fromEntries(LAYERS.map((l) => [l.id, l.label])) as Record<LayerId, string>;
  const n = (id: LayerId) => INCIDENTS.filter((x) => x.layer === id).length;

  let layer = $state<LayerId | "all">("all"), year = $state("all"), q = $state(""), sort = $state<SortKey>("new"), shown = $state(PAGE);
  const hits = $derived(sortIncidents(filterIncidents(INCIDENTS, { layer, year, q }), sort));
  const view = $derived(hits.slice(0, shown));
  const reset = () => { shown = PAGE; };
</script>

<div class="il">
  <div class="il-ctl">
    <label>错在哪一层<select bind:value={layer} onchange={reset}><option value="all">全部（{INCIDENTS.length}）</option>{#each LAYERS as l}<option value={l.id}>{l.label}（{n(l.id)}）</option>{/each}</select></label>
    <label>年份<select bind:value={year} onchange={reset}><option value="all">全部</option>{#each years(INCIDENTS) as y}<option value={y}>{y}</option>{/each}</select></label>
    <label>排序<select bind:value={sort} onchange={reset}><option value="new">从新到旧</option><option value="old">从旧到新</option><option value="usd">金额从大到小</option></select></label>
    <label class="s">搜索<input type="text" placeholder="名称或关键词，如 域名、助记词" bind:value={q} oninput={reset} maxlength="40" /></label>
  </div>
  <div class="il-sum" aria-live="polite">
    <p><b>{countLine(INCIDENTS.length, hits.length)}</b>{sumLine(hits)}{topLine(hits)}</p>
  </div>
  {#if view.length}
    <ol>
      {#each view as x (x.id)}
        <li>
          <div class="hd"><span class="dt">{x.date}</span><span class="nm">{x.name}</span><span class="us" class:oth={x.kind !== "stolen"}>{fmtWan(x.usd)}{#if x.usd !== null}<small>美元</small>{/if}</span></div>
          <div class="tg"><span class={`ly ${x.layer}`}>{label[x.layer]}</span>{#if x.kind !== "stolen"}<span class="kd">{KINDS[x.kind]}，不是被盗</span>{/if}</div>
          <dl>
            <dt>错在哪一步</dt><dd class="st">{x.step}</dd>
            <dt>结果</dt><dd>{x.result}</dd>
            <dt>金额口径</dt><dd>{x.amount}</dd>
            <dt>本书</dt><dd>{#each x.see as s, i}{#if i}、{/if}<a href={`${base}/${s.path}`}>{s.label}</a>{/each}</dd>
            <dt>来源</dt><dd>{#each x.src as s, i}{#if i}、{/if}<a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.label}</a>{/each}</dd>
          </dl>
        </li>
      {/each}
    </ol>
    {#if view.length < hits.length}
      <div class="il-more"><button type="button" onclick={() => (shown += PAGE)}>再显示 {Math.min(PAGE, hits.length - view.length)} 起</button><button type="button" onclick={() => (shown = hits.length)}>全部展开</button></div>
    {/if}
  {/if}
  <p class="il-ft">这是选录，不是全部：挑的是有代表性、能找到公开来源的案子，所以各层的起数不能当作“哪一层更常出事”的统计（那要看 29.1 节的 1,232 起）。金额是事发时的价值。</p>
</div>

<style>
  .il p { margin: 0; }
  .il-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-bottom: 0.6em; }
  .il-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .il-ctl select { max-width: 14em; }
  .il-ctl .s { flex: 1 1 12em; }
  .il-ctl .s input { width: 100%; }
  .il-sum { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.86em; line-height: 1.7; color: var(--sl-color-gray-1); }
  .il-sum b { color: var(--sl-color-white); font-weight: 600; }
  .il ol { list-style: none; margin: 0.6em 0 0; padding: 0; }
  .il li { margin: 0; padding: 0.75em 0; border-bottom: 1px solid var(--sl-color-gray-5); }
  .hd { display: grid; grid-template-columns: 6.4em minmax(0, 1fr) auto; gap: 0.6em; align-items: baseline; }
  .dt { font-size: 0.82em; color: var(--sl-color-gray-3); font-variant-numeric: tabular-nums; }
  .nm { font-weight: 600; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .us { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--kb-warn); white-space: nowrap; }
  .us.oth { color: var(--sl-color-gray-2); }
  .us small { margin-left: 0.25em; font-size: 0.72em; font-weight: 400; color: var(--sl-color-gray-3); }
  .tg { margin: 0.15em 0 0.35em; font-size: 0.8em; }
  .ly { color: var(--kb-chain); }
  .ly.sign, .ly.key, .ly.bridge { color: var(--kb-def); }
  .kd { margin-left: 0.8em; color: var(--sl-color-gray-3); }
  .il dl { display: grid; grid-template-columns: 5.4em minmax(0, 1fr); gap: 0.15em 0.6em; margin: 0; font-size: 0.86em; line-height: 1.65; }
  .il dt { color: var(--sl-color-gray-3); }
  .il dd { margin: 0; color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .il dd.st { color: var(--sl-color-white); }
  .il dd a { color: var(--sl-color-text-accent); }
  .il-more { display: flex; gap: 0.6em; margin-top: 0.7em; }
  .il .il-ft { margin-top: 0.7em; font-size: 0.78em; color: var(--sl-color-gray-3); }
  @media (max-width: 40rem) {
    .hd { grid-template-columns: minmax(0, 1fr) auto; }
    .dt { grid-column: 1 / -1; }
    .il dl { grid-template-columns: 1fr; gap: 0; }
    .il dt { margin-top: 0.3em; font-size: 0.9em; }
  }
</style>
