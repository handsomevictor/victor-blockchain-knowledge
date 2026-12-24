<script lang="ts">
  import { amount, cell, diffText, ethNote, num, order, partsOf, sentence, spanOf, visible, TOTAL, type Data, type Group, type SortKey, type Span, type View } from "./thennow";
  let { data, start = "chain", mode = "usd" }: { data: Data; start?: Group; mode?: View } = $props();
  // svelte-ignore state_referenced_locally
  let group = $state<Group>(start), view = $state<View>(mode);
  let span = $state<Span>("all"), key = $state<SortKey>("now"), all = $state(false), picked = $state("");
  const FIRST = 13;
  const rows = $derived(order(visible(data.rows[group], view, span), view, span, key, data));
  const shown = $derived(all ? rows : rows.slice(0, FIRST));
  const ends = $derived(spanOf(span));
  const sel = $derived(rows.find((r) => r.n === picked) ?? rows[0]);
  const years = $derived(data.dates.map((d) => d.slice(0, 4)));
  const unit = $derived(view === "eth" ? "万枚 ETH（按当天的 ETH 价折算）" : "亿美元");
  const sorts = $derived<[SortKey, string][]>(view === "split"
    ? [["now", "终点规模最大"], ["then", "起点规模最大"], ["up", "数量流入最多"], ["down", "数量流出最多"]]
    : [["now", "终点最大"], ["then", "起点最大"], ["up", "增加最多"], ["down", "减少最多"]]);
  function bar(p: readonly number[]) {
    const t = p.reduce((s, x) => s + Math.abs(x), 0) || 1;
    return p.map((x, i) => ({ w: (Math.abs(x) / t) * 50, neg: x < 0, c: ["p", "q", "r"][i] }));
  }
</script>

<div class="tn">
  <div class="ctl">
    <label>看什么<select bind:value={group} onchange={() => (all = false)}><option value="chain">链</option><option value="protocol">协议</option><option value="sector">赛道</option></select></label>
    <label>怎么算<select bind:value={view}><option value="usd">美元</option><option value="eth">折成 ETH</option><option value="split">拆成币价与数量</option></select></label>
    <label>哪一段<select bind:value={span}><option value="all">两年：{years[0]} → {years[2]}</option><option value="y1">第一年：{years[0]} → {years[1]}</option><option value="y2">第二年：{years[1]} → {years[2]}</option></select></label>
    <label>排序<select bind:value={key}>{#each sorts as [k, t]}<option value={k}>{t}</option>{/each}</select></label>
  </div>
  {#if !rows.length}
    <p class="res">赛道没有做币价与数量的分解：同一笔钱会在几个赛道里重复出现，拆开没有意义。请把“看什么”换成“链”或“协议”，或把“怎么算”换回“美元”。</p>
  {:else}
    <p class="res" aria-live="polite">{sentence(sel, view, span, data)}</p>
    {#if view === "eth"}<p class="note">{ethNote(span, data)}</p>{/if}
    <table class:split={view === "split"}>
      <thead>
        {#if view === "split"}<tr><th>名称</th><th class="n">币价</th><th class="n">数量</th><th class="n">说不清</th><th class="n">合计</th></tr>
        {:else}<tr><th>名称</th>{#each years as y, k}<th class="n" class:dim={!ends.includes(k)}>{y}</th>{/each}<th class="n">变化</th></tr>{/if}
      </thead>
      <tbody>
        {#each shown as r (r.n)}
          <tr class:on={r.n === sel.n} class:total={r.n === TOTAL}>
            <td><button type="button" aria-pressed={r.n === sel.n} onclick={() => (picked = r.n)}>{r.n}{r.flag ? "＊" : ""}</button>
              {#if view === "split"}
                <span class="bar" aria-hidden="true"><span class="neg">{#each bar(partsOf(r, span)!).filter((x) => x.neg) as x}<i class={x.c} style={`width:${x.w * 2}%`}></i>{/each}</span><span class="pos">{#each bar(partsOf(r, span)!).filter((x) => !x.neg) as x}<i class={x.c} style={`width:${x.w * 2}%`}></i>{/each}</span></span>
              {/if}</td>
            {#if view === "split"}
              {#each partsOf(r, span)! as x}<td class="n" class:down={x < 0}>{cell(x, true)}</td>{/each}<td class="n">{cell(r.v[ends[1]] - r.v[ends[0]], true)}</td>
            {:else}
              {#each years as _, k}<td class="n" class:dim={!ends.includes(k)}>{num(amount(r, k, view, data))}</td>{/each}
              <td class="n" class:down={r.v[ends[1]] > 0 && amount(r, ends[1], view, data) < amount(r, ends[0], view, data)}>{diffText(amount(r, ends[0], view, data), amount(r, ends[1], view, data))}</td>
            {/if}
          </tr>
        {/each}
      </tbody>
    </table>
    {#if rows.length > FIRST}<button type="button" class="more" onclick={() => (all = !all)}>{all ? "只看前面的" : `展开全部 ${rows.length} 行`}</button>{/if}
    <p class="cap">单位：{unit}；都是 12 月 24 日 00:00 UTC。0 表示当时还没有、已经归零或没有数据。点名字看整句解读。
      {#if view === "split"}名字下面的横条：左边是减少、右边是增加；<b class="p">■</b> 币价 <b class="q">■</b> 数量 <b class="r">■</b> 说不清。查不到足够代币明细的（如 Solana、Uniswap）不列出。{/if}
      {#if group === "protocol"}协议的数含流动性质押和重复计算，不能相加，也不能和链的数比。{:else if group === "sector"}同一笔钱会出现在几个赛道里，不能相加。＊ 口径有特别之处，点开看说明。RWA 没有可比的数据，不列。{/if}</p>
  {/if}
</div>

<style>
  .tn p { margin: 0; }
  .ctl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.5em 0.9em; margin-bottom: 0.6em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); min-width: 0; }
  .ctl select { width: 100%; min-width: 0; }
  .tn .res { padding: 0.45em 0.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-white); min-height: 5.6em; }
  .tn .note { margin-top: 0.4em; padding: 0.45em 0.7em; border-left: 3px solid var(--kb-warn); background: var(--kb-surface); font-size: 0.84em; line-height: 1.7; color: var(--sl-color-gray-1); }
  table { display: table; width: 100%; table-layout: fixed; border-collapse: collapse; margin: 0.6em 0 0.3em; font-size: 0.84em; }
  th, td { padding: 0.3em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); vertical-align: top; }
  th { color: var(--sl-color-gray-3); font-weight: 600; }
  th:first-child { width: 32%; }
  .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dim { opacity: 0.6; }
  td.down { color: var(--kb-warn); }
  tr.on td { background: var(--kb-surface-2); }
  tr.total td { border-bottom: 2px solid var(--sl-color-gray-4); }
  td button { all: unset; cursor: pointer; color: var(--sl-color-white); overflow-wrap: anywhere; text-decoration: underline dotted var(--sl-color-gray-4); text-underline-offset: 0.25em; }
  td button:focus-visible, .more:focus-visible { outline: 2px solid var(--kb-chain); outline-offset: 2px; }
  .bar { display: grid; grid-template-columns: 1fr 1fr; height: 5px; margin-top: 0.3em; background: var(--kb-surface-2); }
  .bar .neg { display: flex; justify-content: flex-end; border-right: 1px solid var(--sl-color-gray-3); }
  .bar .pos { display: flex; }
  .bar i { display: block; height: 100%; }
  i.p { background: var(--kb-def); } i.q { background: var(--kb-chain); } i.r { background: var(--sl-color-gray-4); }
  b.p { color: var(--kb-def); } b.q { color: var(--kb-chain); } b.r { color: var(--sl-color-gray-4); }
  .more { background: none; border: 1px solid var(--sl-color-gray-5); color: var(--sl-color-gray-2); padding: 0.25em 0.8em; font-size: 0.82em; cursor: pointer; margin: 0.2em 0 0.5em; }
  .tn .cap { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  @media (max-width: 40rem) { .ctl { grid-template-columns: 1fr 1fr; } table { font-size: 0.76em; } th, td { padding: 0.35em 0.2em; } th:first-child { width: 29%; } }
</style>
