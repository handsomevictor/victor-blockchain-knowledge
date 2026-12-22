<script lang="ts">
  import { ATLAS, CATS, METRIC_LABEL, USES, type Protocol } from "../../data/atlas";
  import { CHAINS, catZh, chainZh } from "../../data/atlas-refs";
  import snap from "../../data/atlas-snapshot.json";
  import { filterAtlas, sortAtlas, countText, sortNote, fmtUsd, mergeField, changeText, liveRefresh, settle, statusLines, mb, QUICK, FULL, type SortKey, type Rows, type Live, type MetricKey } from "./logic";

  const PAGE = 12;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const rowsSnap = snap.rows as unknown as Rows;
  const labels = {
    cat: Object.fromEntries(CATS.map((c) => [c.id, c.label])),
    chain: Object.fromEntries(Object.entries(CHAINS).map(([k, c]) => [k, c.label])),
  };
  const nCat = (id: string) => ATLAS.filter((p) => p.cat === id).length;
  const chainOpts = Object.keys(CHAINS).map((id) => ({ id, n: ATLAS.filter((p) => p.chains.includes(id)).length })).filter((c) => c.n > 0);

  let cat = $state("all"), chain = $state("all"), q = $state(""), sort = $state<SortKey>("tvl"), shown = $state(PAGE);
  let full = $state(false), live = $state<Live | null>(null), busy = $state(false), cancelled = $state(false);
  let ctl: AbortController | null = null;

  const merged = $derived<Rows>(live ? Object.fromEntries(ATLAS.map((p) => {
    const s = rowsSnap[p.id], l = live!.rows[p.id] ?? {};
    return [p.id, { ...s, tvl: mergeField(s.tvl, l.tvl).value, fees: mergeField(s.fees, l.fees).value, revenue: mergeField(s.revenue, l.revenue).value, vol: mergeField(s.vol, l.vol).value, oi: mergeField(s.oi, l.oi).value, supply: mergeField(s.supply, l.supply).value }];
  })) : rowsSnap);
  const hits = $derived(sortAtlas(filterAtlas(ATLAS, { cat, chain, q }, labels), merged, sort));
  const view = $derived(hits.slice(0, shown));
  const status = $derived(live ? statusLines(live, snap.date) : null);
  const note = $derived(sortNote(cat, sort));
  const reset = () => { shown = PAGE; };
  const cell = (p: Protocol, k: MetricKey | "revenue") => mergeField(rowsSnap[p.id][k], live?.rows[p.id]?.[k]);

  async function refresh() {
    const c = (ctl = new AbortController());
    busy = true;
    cancelled = false;
    try {
      const r = await liveRefresh((u, i) => fetch(u, i), ATLAS, { full, timeoutMs: full ? 90_000 : 60_000, online: navigator.onLine, signal: c.signal, snap: rowsSnap });
      ({ live, cancelled } = settle(live, r, c.signal.aborted));
    } finally {
      busy = false;
      ctl = null;
    }
  }
</script>

{#snippet money(p: Protocol, k: MetricKey | "revenue")}
  {@const m = cell(p, k)}
  <span class="v" class:none={m.value === null}>{fmtUsd(m.value)}</span>
  {#if live && m.live}<span class="d" class:up={(m.change ?? 0) >= 0.0005} class:down={(m.change ?? 0) <= -0.0005}>{changeText(m.change)}</span>{/if}
{/snippet}

<div class="at">
  <div class="at-src">
    <p>数据：DeFiLlama，<b>{snap.date} 快照</b>。金额都是美元。</p>
    <div class="at-btns">
      {#if busy}
        <button type="button" onclick={() => ctl?.abort()}>取消</button>
        <span class="at-busy" role="status">正在下载约 {mb(full ? FULL : QUICK)} MB，慢的网络可能要一分钟……</span>
      {:else}
        <button type="button" class="go" onclick={refresh}>实时刷新（约 {mb(full ? FULL : QUICK)} MB）</button>
        {#if live}<button type="button" onclick={() => (live = null)}>恢复快照</button>{/if}
      {/if}
      <label class="ck"><input type="checkbox" bind:checked={full} disabled={busy} />连同费用、收入、成交量、持仓量一起更新</label>
    </div>
    <div aria-live="polite">
      {#if cancelled && !busy}<p class="at-can">你取消了这次刷新，页面上的数字没有变。</p>{/if}
      {#if status && !busy}
        <div class="at-st {status.tone}"><b>{status.head}</b>{#each status.lines as l}<span>{l}</span>{/each}</div>
      {/if}
    </div>
  </div>

  <div class="at-ctl">
    <label>类别<select bind:value={cat} onchange={reset}><option value="all">全部（{ATLAS.length}）</option>{#each CATS as c}<option value={c.id}>{c.label}（{nCat(c.id)}）</option>{/each}</select></label>
    <label>链<select bind:value={chain} onchange={reset}><option value="all">全部</option>{#each chainOpts as c}<option value={c.id}>{CHAINS[c.id].label}（{c.n}）</option>{/each}</select></label>
    <label>排序<select bind:value={sort}><option value="tvl">TVL</option><option value="metric">这一类的主要指标</option><option value="fees">30 天费用</option><option value="revenue">30 天收入</option><option value="name">名称</option></select></label>
    <label class="s">搜索<input type="text" placeholder="名称、代币、用途，如 借贷" bind:value={q} oninput={reset} maxlength="40" /></label>
  </div>
  <p class="at-cnt" aria-live="polite">{countText(ATLAS.length, hits.length, view.length)}</p>
  {#if note && hits.length > 1}<p class="at-note">{note}</p>{/if}

  {#if view.length}
    <table>
      <thead><tr><th class="c1">协议</th><th>它是什么</th><th class="n">主要指标</th><th class="n">TVL</th><th class="n">30 天费用</th><th class="n">30 天收入</th></tr></thead>
      <tbody>
        {#each view as p (p.id)}
          <tr class:four={p.metric !== "tvl" && p.metric !== "fees"}>
            <th scope="row" class="c1"><span class="nm">{p.name}</span><span class="tag">{labels.cat[p.cat]}</span><span class="ch">{p.chains.map((c) => CHAINS[c].label).join("、")}</span></th>
            <td class="w">
              <span class="what">{p.what}</span>
              <details>
                <summary>代币：{p.token ?? "无"}{#if p.token}<span class="u">{p.uses.map((u) => USES[u].short).join(" · ")}</span>{/if}</summary>
                <p>{p.tokenNote}</p>
                {#if p.note}<p class="nt">口径：{p.note}</p>{/if}
                <p>细讲：{#each p.see as s, i}{#if i}、{/if}<a href={`${base}/${s.path}`}>{s.label}</a>{/each}</p>
                <p>官网：<a href={`https://${p.site}/`} target="_blank" rel="noopener noreferrer nofollow">{p.site}</a></p>
              </details>
            </td>
            <td class="n" data-l={p.metric === "tvl" || p.metric === "fees" ? "" : METRIC_LABEL[p.metric]} class:dup={p.metric === "tvl" || p.metric === "fees"}>
              {#if p.metric === "tvl" || p.metric === "fees"}<span class="same">看{METRIC_LABEL[p.metric]}</span>{:else}<span class="ml">{METRIC_LABEL[p.metric]}</span>{@render money(p, p.metric)}{/if}
            </td>
            <td class="n" data-l="TVL" class:key={p.metric === "tvl"}>{@render money(p, "tvl")}</td>
            <td class="n" data-l="30 天费用" class:key={p.metric === "fees"}>{@render money(p, "fees")}</td>
            <td class="n" data-l="30 天收入">{@render money(p, "revenue")}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if view.length < hits.length}
      <div class="at-more"><button type="button" onclick={() => (shown += PAGE)}>再显示 {Math.min(PAGE, hits.length - view.length)} 个</button><button type="button" onclick={() => (shown = hits.length)}>全部展开</button></div>
    {/if}
  {/if}

  <details class="at-top">
    <summary>实时 Top 列表：本书没有收录的协议</summary>
    {#if live?.top}
      <p class="at-note">以下 {live.top.length} 个是接口刚刚返回的、TVL 最高但本书没有收录的条目，<b>未经本书核实</b>。只列名称、链、类别和 TVL；榜单上有名字不代表安全，TVL 可能重复计算或被虚报。</p>
      <ol>
        {#each live.top as t}<li><span class="tn">{t.name}</span><span class="tc">{chainZh(t.chain)} · {catZh(t.cat)}</span><span class="tv">{fmtUsd(t.tvl)}</span></li>{/each}
      </ol>
    {:else if live}
      <p class="at-note">这次没有取到协议列表，所以没有榜单可显示。可以稍后再点一次“实时刷新”。</p>
    {:else}
      <p class="at-note">点上面的“实时刷新”之后，这里会列出 TVL 最高、但本书没有收录的协议。它们没有手写说明，也没有经过核实。</p>
    {/if}
  </details>
  <p class="at-foot">刷新只在你点击时发生，不会自动进行。请求直接从你的浏览器发到 DeFiLlama，不带账号、cookie 或钱包信息；对方和任何网站一样能看到你的 IP 地址。“无数据”表示接口没有给出数字，不等于 0。</p>
</div>

<style>
  .at { font-size: 0.94em; }
  .at p { margin: 0; }
  .at-src { padding: 0.55em 0.75em; border: 1px solid var(--sl-color-gray-5); border-radius: 7px; background: var(--kb-surface); font-size: 0.88em; color: var(--sl-color-gray-1); }
  .at-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em 0.7em; margin-top: 0.4em; }
  .at-btns .go { border-color: var(--kb-chain); }
  .at-busy { color: var(--sl-color-gray-2); }
  .ck { display: inline-flex; align-items: center; gap: 0.35em; color: var(--sl-color-gray-2); }
  .ck input { accent-color: var(--kb-chain); margin: 0; }
  .at-st { margin-top: 0.5em; padding: 0.35em 0.6em; border-left: 3px solid var(--kb-def); background: var(--sl-color-black); }
  .at-st b { display: block; color: var(--sl-color-white); font-weight: 600; }
  .at-st span { display: block; color: var(--sl-color-gray-2); }
  .at-st.part { border-color: var(--kb-chain); }
  .at-st.bad { border-color: var(--kb-warn); }
  .at .at-can { margin-top: 0.4em; color: var(--sl-color-gray-2); }
  .at-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin: 0.8em 0 0.4em; }
  .at-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .at-ctl select { max-width: 12em; }
  .at-ctl .s { flex: 1 1 11em; }
  .at-ctl .s input { width: 100%; }
  .at-cnt { font-size: 0.86em; color: var(--sl-color-gray-1); }
  .at-note { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .at .at-note { margin: 0.2em 0 0.3em; }
  .at table { width: 100%; border-collapse: collapse; margin: 0.5em 0; font-size: 0.86em; display: table; table-layout: fixed; line-height: 1.55; }
  .at th, .at td { padding: 0.5em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; vertical-align: top; color: var(--sl-color-gray-1); font-weight: 400; overflow-wrap: anywhere; }
  .at thead th { color: var(--sl-color-gray-3); font-weight: 600; border-bottom-color: var(--sl-color-gray-4); }
  .at .c1 { width: 19%; padding-left: 0; }
  .at .n { width: 11.5%; text-align: right; font-variant-numeric: tabular-nums; }
  .nm { display: block; font-weight: 600; color: var(--sl-color-white); }
  .tag { display: block; color: var(--kb-chain); font-size: 0.9em; }
  .ch { display: block; color: var(--sl-color-gray-3); font-size: 0.88em; }
  .what { display: block; }
  .w details { margin-top: 0.25em; }
  .w summary { cursor: pointer; color: var(--sl-color-gray-2); font-size: 0.93em; }
  .w summary .u { margin-left: 0.6em; color: var(--sl-color-gray-3); }
  .w details p { margin: 0.3em 0 0; font-size: 0.95em; color: var(--sl-color-gray-2); }
  .w .nt { color: var(--sl-color-gray-3); }
  .w a { color: var(--sl-color-text-accent); }
  .v { display: block; }
  .v.none { color: var(--sl-color-gray-3); }
  .key .v { color: var(--sl-color-white); font-weight: 600; }
  .ml, .same { display: block; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .d { display: block; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .d.up { color: var(--kb-def); }
  .d.down { color: var(--kb-warn); }
  .at-more { display: flex; gap: 0.6em; margin: 0.6em 0; }
  .at-top { margin: 0.8em 0 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 7px; padding: 0.5em 0.75em; }
  .at-top summary { cursor: pointer; font-weight: 600; font-size: 0.9em; color: var(--sl-color-white); }
  .at-top ol { margin: 0.4em 0 0; padding: 0; list-style: none; font-size: 0.85em; }
  .at-top li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.3fr) auto; gap: 0.6em; padding: 0.25em 0; border-top: 1px solid var(--sl-color-gray-5); margin: 0; }
  .tn { color: var(--sl-color-white); overflow-wrap: anywhere; }
  .tc { color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
  .tv { text-align: right; font-variant-numeric: tabular-nums; }
  .at-foot { font-size: 0.78em; color: var(--sl-color-gray-3); }

  @media (max-width: 44rem) {
    .at table, .at tbody { display: block; }
    .at thead { display: none; }
    .at tbody tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.35em 0.7em; padding: 0.75em 0; border-bottom: 1px solid var(--sl-color-gray-4); }
    .at tbody tr.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .at tbody th, .at tbody td { display: block; padding: 0; border: 0; }
    .at tbody .c1 { grid-column: 1 / -1; width: auto; }
    .nm { display: inline; font-size: 1.12em; margin-right: 0.6em; }
    .tag { display: inline; }
    .at .w { grid-column: 1 / -1; }
    .at .n { width: auto; text-align: left; }
    .at .n.dup, .at .ml { display: none; }
    .at .n[data-l]::before { content: attr(data-l); display: block; font-size: 0.84em; color: var(--sl-color-gray-3); }
  }
</style>
