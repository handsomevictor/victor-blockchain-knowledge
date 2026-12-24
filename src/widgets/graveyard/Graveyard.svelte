<script lang="ts">
  import { GRAVES, CAUSES, CATS, STATES, FUNDS, type CatId, type CauseId, type StateId } from "../../data/graveyard";
  import { filterGraves, sortGraves, years, fmtYi, countLine, causeLine, fundsLine, sortNote, causeLabel, type SortKey } from "./graveyard";

  const PAGE = 10;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const n = (k: "cause" | "cat" | "state", v: string) => GRAVES.filter((x) => x[k] === v).length;

  let cause = $state<CauseId | "all">("all"), cat = $state<CatId | "all">("all"), year = $state("all"), state = $state<StateId | "all">("all");
  let q = $state(""), sort = $state<SortKey>("new"), shown = $state(PAGE);
  const hits = $derived(sortGraves(filterGraves(GRAVES, { cause, cat, year, state, q }), sort));
  const view = $derived(hits.slice(0, shown));
  const dirty = $derived(cause !== "all" || cat !== "all" || year !== "all" || state !== "all" || q.trim() !== "");
  const reset = () => { shown = PAGE; };
  const clear = () => { cause = "all"; cat = "all"; year = "all"; state = "all"; q = ""; reset(); };
</script>

<div class="gv">
  <div class="gv-ctl">
    <label>主要死因<select bind:value={cause} onchange={reset}><option value="all">全部（{GRAVES.length}）</option>{#each CAUSES as c}<option value={c.id}>{c.label}（{n("cause", c.id)}）</option>{/each}</select></label>
    <label>类别<select bind:value={cat} onchange={reset}><option value="all">全部</option>{#each Object.entries(CATS) as [k, l]}<option value={k}>{l}（{n("cat", k)}）</option>{/each}</select></label>
    <label>倒下年份<select bind:value={year} onchange={reset}><option value="all">全部</option>{#each years(GRAVES) as y}<option value={y}>{y}</option>{/each}</select></label>
    <label>现在的状态<select bind:value={state} onchange={reset}><option value="all">全部</option>{#each Object.entries(STATES) as [k, l]}<option value={k}>{l}（{n("state", k)}）</option>{/each}</select></label>
    <label>排序<select bind:value={sort} onchange={reset}><option value="new">从新到旧</option><option value="old">从旧到新</option><option value="peak">按最高规模</option></select></label>
    <label class="s">搜索<input type="text" placeholder="名称或关键词，如 三箭、桥、空投" bind:value={q} oninput={reset} maxlength="40" /></label>
  </div>
  <div class="gv-sum" aria-live="polite">
    <p><b>{countLine(GRAVES.length, hits.length)}</b>{causeLine(hits)}</p>
    {#if hits.length}<p>{fundsLine(hits)}{sortNote(hits, sort)}</p>{/if}
    {#if dirty}<button type="button" class="clr" onclick={clear}>清空筛选</button>{/if}
  </div>
  {#if view.length}
    <ol>
      {#each view as x (x.id)}
        <li>
          <details>
            <summary>
              <span class="nm">{x.name}</span>
              <span class="st" class:off={x.state === "closed" || x.state === "bankrupt"}>{STATES[x.state]}</span>
              <span class="ln">{x.diedText}　·　<i>{causeLabel[x.cause]}</i>　·　最高规模 {fmtYi(x.peakYi)}{#if x.peakYi !== null}美元{/if}</span>
            </summary>
            <dl>
              <dt>是什么</dt><dd>{CATS[x.cat]}；{x.chain}；{x.start} 年起</dd>
              <dt>高峰</dt><dd>{x.peak}</dd>
              <dt>现在</dt><dd>{x.now}</dd>
              <dt>经过</dt><dd>{x.story}</dd>
              <dt>归类依据</dt><dd>{x.why}{#if x.also.length}<span class="al">次要原因：{x.also.map((c) => causeLabel[c]).join("；")}。</span>{/if}</dd>
              <dt>用户的钱</dt><dd><b>{FUNDS[x.fundsKind]}。</b>{x.funds}</dd>
              <dt>教训</dt><dd>{x.lesson}</dd>
              {#if x.dispute}<dt>说法不一</dt><dd>{x.dispute}</dd>{/if}
              {#if x.see.length}<dt>本书</dt><dd>{#each x.see as s, i}{#if i}、{/if}<a href={`${base}/${s.path}`}>{s.label}</a>{/each}</dd>{/if}
              <dt>来源</dt><dd>{#each x.src as s, i}{#if i}、{/if}<a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.label}</a>{/each}</dd>
            </dl>
          </details>
        </li>
      {/each}
    </ol>
    {#if view.length < hits.length}
      <div class="gv-more"><button type="button" onclick={() => (shown += PAGE)}>再显示 {Math.min(PAGE, hits.length - view.length)} 个</button><button type="button" onclick={() => (shown = hits.length)}>全部显示</button></div>
    {/if}
  {/if}
  <p class="gv-ft">点开一行看详情。这是挑选出来的名单，偏向有名的、最近两年的项目，所以个数不能当成“哪种死法更常见”的概率。规模按当时的美元算，只取存款、锁仓或流通量；交易所、NFT 市场等没有可比的数字。截至 2026-12-24。</p>
</div>

<style>
  .gv p { margin: 0; }
  .gv-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-bottom: 0.6em; }
  .gv-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .gv-ctl select { max-width: 14em; }
  .gv-ctl .s { flex: 1 1 12em; }
  .gv-ctl .s input { width: 100%; }
  .gv-sum { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.86em; line-height: 1.7; color: var(--sl-color-gray-1); }
  .gv-sum b { color: var(--sl-color-white); font-weight: 600; }
  .gv-sum .clr { margin: 0.3em 0 0.2em; }
  .gv ol { list-style: none; margin: 0.6em 0 0; padding: 0; }
  .gv li { margin: 0; border-bottom: 1px solid var(--sl-color-gray-5); }
  .gv details { margin: 0; padding: 0; border: 0; background: none; }
  .gv summary { display: grid; grid-template-columns: 1em minmax(0, 1fr) auto; gap: 0.1em 0.5em; align-items: baseline; padding: 0.6em 0; cursor: pointer; list-style: none; }
  .gv summary::-webkit-details-marker { display: none; }
  .gv summary::before { content: "＋"; color: var(--sl-color-gray-3); font-size: 0.85em; }
  .gv details[open] summary::before { content: "－"; }
  .gv summary::marker { content: ""; }
  .gv summary:focus-visible { outline: 2px solid var(--kb-chain); outline-offset: 2px; }
  .nm { font-weight: 600; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .st { font-size: 0.78em; color: var(--kb-def); white-space: nowrap; }
  .st.off { color: var(--kb-warn); }
  .ln { grid-column: 2 / -1; font-size: 0.8em; color: var(--sl-color-gray-3); font-variant-numeric: tabular-nums; }
  .ln i { font-style: normal; color: var(--kb-chain); }
  .gv dl { display: grid; grid-template-columns: 6em minmax(0, 1fr); gap: 0.25em 0.7em; margin: 0; padding: 0 0 0.9em 1.5em; font-size: 0.86em; line-height: 1.7; }
  .gv dt { color: var(--sl-color-gray-3); }
  .gv dd { margin: 0; color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .gv dd b { color: var(--sl-color-white); font-weight: 600; }
  .gv dd .al { display: block; color: var(--sl-color-gray-3); }
  .gv dd a { color: var(--sl-color-text-accent); }
  .gv-more { display: flex; gap: 0.6em; margin-top: 0.7em; }
  .gv .gv-ft { margin-top: 0.7em; font-size: 0.78em; color: var(--sl-color-gray-3); }
  @media (max-width: 40rem) {
    .gv-ctl label { flex: 1 1 9em; }
    .gv-ctl select { max-width: 100%; width: 100%; }
    .gv dl { grid-template-columns: 1fr; gap: 0; padding-left: 0.2em; }
    .gv dt { margin-top: 0.4em; font-size: 0.9em; }
  }
</style>
