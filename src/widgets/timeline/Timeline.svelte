<script lang="ts">
  import { EVENTS, CATS, SEE, type CatId, type Weight } from "../../data/events";
  import { filterEvents, months, monthLabel, whenText, groupByMonth, countLine, hiddenLine, catCounts, type Order } from "./timeline";

  const PAGE = 30;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const label = Object.fromEntries(CATS.map((c) => [c.id, c.label])) as Record<CatId, string>;
  const counts = catCounts(EVENTS), ms = months(EVENTS), years = [...new Set(ms.map((m) => m.slice(0, 4)))];
  const LEVELS: { v: Weight; t: string }[] = [{ v: 3, t: "只看最重要的" }, { v: 2, t: "加上重要的" }, { v: 1, t: "全部" }];

  let month = $state("all"), cat = $state<CatId | "all">("all"), min = $state<Weight>(3), q = $state(""), order = $state<Order>("old"), shown = $state(PAGE);
  const query = $derived({ month, cat, min, q });
  const hits = $derived(filterEvents(EVENTS, query, order));
  const groups = $derived(groupByMonth(hits.slice(0, shown)));
  const more = $derived(hiddenLine(EVENTS, query));
  const plain = $derived(cat === "all" ? "" : CATS.find((c) => c.id === cat)!.plain);
  const reset = () => { shown = PAGE; };
</script>

<div class="tl">
  <div class="lv" role="group" aria-label="显示哪些">
    {#each LEVELS as l}<button type="button" class:on={min === l.v} aria-pressed={min === l.v} onclick={() => { min = l.v; reset(); }}>{l.t}（{EVENTS.filter((x) => x.w >= l.v).length}）</button>{/each}
  </div>
  <div class="ctl">
    <label>时间<select bind:value={month} onchange={reset}>
      <option value="all">全部</option>
      {#each years as y}<optgroup label={`${y} 年`}><option value={y}>{y} 年全年</option>{#each ms.filter((m) => m.startsWith(y)) as m}<option value={m}>{monthLabel(m)}</option>{/each}</optgroup>{/each}
    </select></label>
    <label>类别<select bind:value={cat} onchange={reset}><option value="all">全部类别</option>{#each CATS as c}<option value={c.id}>{c.label}（{counts[c.id]}）</option>{/each}</select></label>
    <label>顺序<select bind:value={order} onchange={reset}><option value="old">从早到晚</option><option value="new">从晚到早</option></select></label>
    <label class="s">搜索<input type="text" placeholder="如 稳定币、Coinbase、起诉" bind:value={q} oninput={reset} maxlength="40" /></label>
  </div>
  <div class="sum" aria-live="polite">
    <p><b>{countLine(EVENTS, query)}</b>{#if plain}{label[cat as CatId]}：{plain}。{/if}{#if more}{more}<button type="button" class="lk" onclick={() => { min = 1; reset(); }}>也显示出来</button>{/if}</p>
  </div>
  {#each groups as g (g.month)}
    <section>
      <h4>{monthLabel(g.month)}</h4>
      <ol>
        {#each g.items as x (x.id)}
          <li class:big={x.w === 3}>
            <div class="hd"><span class="dt">{whenText(x)}</span><span class={`tag ${x.cat}`}>{label[x.cat]}</span></div>
            <p class="t">{x.title}</p>
            <p class="w">{x.why}</p>
            <p class="s">{#if x.see.length}本书：{#each x.see as n, i}{#if i}、{/if}<a href={`${base}/${SEE[n]}`}>{n} 节</a>{/each}<span class="sep">　</span>{/if}来源：{#each x.src as s, i}{#if i}、{/if}<a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.label}</a>{/each}</p>
          </li>
        {/each}
      </ol>
    </section>
  {/each}
  {#if shown < hits.length}
    <div class="more"><button type="button" onclick={() => (shown += PAGE)}>再显示 {Math.min(PAGE, hits.length - shown)} 条</button><button type="button" onclick={() => (shown = hits.length)}>全部展开（还有 {hits.length - shown} 条）</button></div>
  {/if}
  <p class="ft">这是选录，不是全部。行情按 UTC 日期，其余沿用来源写的当地日期。重要程度是本书的判断；同一件事常有后续，用搜索能把前后几条连起来看。</p>
</div>

<style>
  .tl p { margin: 0; }
  .lv { display: flex; flex-wrap: wrap; gap: 0.4em; margin-bottom: 0.6em; }
  .tl button { font: inherit; font-size: 0.84em; padding: 0.3em 0.7em; border: 1px solid var(--sl-color-gray-5); border-radius: 5px; background: transparent; color: var(--sl-color-gray-1); cursor: pointer; }
  .lv button.on { border-color: var(--kb-chain); color: var(--sl-color-white); background: var(--kb-surface-2); }
  .ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-bottom: 0.6em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ctl select { max-width: 13em; }
  .ctl .s { flex: 1 1 12em; }
  .ctl .s input { width: 100%; }
  .sum { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.86em; line-height: 1.7; color: var(--sl-color-gray-1); }
  .sum b { color: var(--sl-color-white); font-weight: 600; }
  .tl .sum .lk { margin-left: 0.4em; padding: 0; border: 0; font-size: 1em; color: var(--sl-color-text-accent); text-decoration: underline; }
  h4 { margin: 1.1em 0 0.2em; font-size: 0.95em; font-weight: 600; color: var(--sl-color-white); }
  ol { list-style: none; margin: 0; padding: 0; border-left: 2px solid var(--sl-color-gray-5); }
  li { position: relative; margin: 0; padding: 0.55em 0 0.55em 1em; }
  li::before { content: ""; position: absolute; left: -5px; top: 1.05em; width: 8px; height: 8px; border-radius: 50%; background: var(--sl-color-gray-4); }
  li.big::before { left: -7px; width: 12px; height: 12px; background: var(--kb-chain); }
  .hd { display: flex; flex-wrap: wrap; gap: 0.2em 0.8em; align-items: baseline; font-size: 0.8em; }
  .dt { color: var(--sl-color-gray-2); font-variant-numeric: tabular-nums; }
  .tag { color: var(--sl-color-gray-3); }
  .tag.hack { color: var(--kb-warn); }
  .tag.policy, .tag.court { color: var(--kb-def); }
  .tag.price { color: var(--kb-chain); }
  .t { font-weight: 600; line-height: 1.55; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .w { font-size: 0.88em; line-height: 1.65; color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .tl .s { font-size: 0.78em; line-height: 1.7; color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
  .s a { color: var(--sl-color-text-accent); }
  .more { display: flex; flex-wrap: wrap; gap: 0.6em; margin-top: 0.8em; }
  .tl .ft { margin-top: 0.9em; font-size: 0.78em; line-height: 1.7; color: var(--sl-color-gray-3); }
</style>
