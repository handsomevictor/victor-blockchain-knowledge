<script lang="ts">
  import { schedule, presetTxs, withHotspot, addMemeSwap, toggleMode, conflictAccounts, HOT_POOL, MAX_TXS, type Tx } from "./sealevel";

  let base = $state<Tx[]>(presetTxs());
  let hot = $state(false);
  let coresText = $state("4");
  let extra = $state(0); // 额外加进来的抢 meme 交易数

  const txs = $derived.by(() => {
    let t = hot ? withHotspot(base) : base;
    for (let i = 0; i < extra; i++) t = addMemeSwap(t);
    return t;
  });
  const cores = $derived(coresText.trim() === "" ? Number.NaN : Number(coresText));
  const sch = $derived(schedule(txs, cores));
  const nBatches = $derived(sch.ok ? sch.batches.length : 0);
  const speedup = $derived(nBatches ? txs.length / nBatches : 0);
  const atMax = $derived(txs.length >= MAX_TXS);

  let selected = $state<string | null>(null);
  const sel = $derived(txs.find((t) => t.id === selected) ?? null);
  const selConflicts = $derived(
    sel ? txs.filter((t) => t.id !== sel.id).map((t) => ({ t, acc: conflictAccounts(sel, t) })).filter((x) => x.acc.length) : [],
  );

  function toggle(id: string, account: string) {
    // 只改基础列表里的交易；热点视图下由 withHotspot 再映射
    const inBase = base.some((t) => t.id === id);
    if (!inBase) return;
    const acc = account === HOT_POOL ? base.find((t) => t.id === id)!.accounts.find((a) => a.name.endsWith("池"))?.name ?? account : account;
    base = toggleMode(base, id, acc);
  }
  function reset() {
    base = presetTxs();
    hot = false;
    extra = 0;
    selected = null;
    coresText = "4";
  }
  const batchOf = $derived.by(() => {
    const m = new Map<string, number>();
    if (sch.ok) sch.batches.forEach((b, i) => b.forEach((t) => m.set(t.id, i + 1)));
    return m;
  });
</script>

<div class="sv">
  <div class="sv-ctl">
    <label>CPU 核心数（1–64）<input type="text" inputmode="numeric" value={coresText} oninput={(e) => (coresText = e.currentTarget.value)} aria-invalid={!sch.ok} /></label>
    <label class="sv-check"><input type="checkbox" checked={hot} onchange={(e) => { hot = e.currentTarget.checked; if (!hot) extra = 0; }} /> 热门 meme 币开盘：所有换币都挤进同一个池子</label>
  </div>
  <div class="sv-row">
    <button type="button" onclick={() => { hot = true; extra += 1; }} disabled={atMax}>再来一笔抢 meme 的交易</button>
    <button type="button" class="small" onclick={reset}>恢复初始</button>
    <span class="sv-note">{txs.length} 笔交易{atMax ? `（最多 ${MAX_TXS} 笔）` : ""}</span>
  </div>

  {#if !sch.ok}
    <p class="kb-error" role="alert">{sch.error}</p>
  {:else}
    <div class="sv-stats" aria-live="polite">
      <div><span>一个核一笔一笔做</span><b>{txs.length} 轮</b></div>
      <div><span>按冲突分批并行</span><b>{nBatches} 轮</b></div>
      <div><span>提速</span><b>{speedup.toFixed(2)} 倍</b></div>
    </div>

    <div class="sv-batches">
      {#each sch.batches as b, i}
        <div class="sv-batch">
          <div class="sv-bhead">第 {i + 1} 轮 <small>（{b.length} 笔同时执行）</small></div>
          <div class="sv-cells">
            {#each b as t}
              <button type="button" class="sv-tx" class:on={selected === t.id} class:hot={t.accounts.some((a) => a.name === HOT_POOL)} onclick={() => (selected = selected === t.id ? null : t.id)} aria-pressed={selected === t.id}>
                <b>{t.id}</b> {t.label}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  {#if sel}
    <div class="sv-detail">
      <div class="sv-dhead"><b>{sel.id}</b> {sel.label}{#if sch.ok}：排在第 {batchOf.get(sel.id)} 轮{/if}</div>
      <div class="sv-accs">
        {#each sel.accounts as a}
          <button
            type="button"
            class="sv-acc {a.mode}"
            class:payer={a.name === sel.payer}
            disabled={a.name === sel.payer || !base.some((t) => t.id === sel.id)}
            onclick={() => toggle(sel.id, a.name)}
            title={a.name === sel.payer ? "付手续费的账户必须可写" : "点一下在“读 / 写”之间切换"}
          >{a.mode === "w" ? "写" : "读"}　{a.name}</button>
        {/each}
      </div>
      <p class="sv-why">
        {#if sch.ok && sch.reasons[sel.id]}
          {@const r = sch.reasons[sel.id]!}
          要等 <b>{r.after}</b> 先做完：两笔都碰到「{r.accounts.join("、")}」，且至少一方要写。
        {:else if sch.ok && (batchOf.get(sel.id) ?? 1) > 1}
          没有冲突，只是前面几轮的核心都占满了。
        {:else}
          第 1 轮就能执行：它和更早的交易都没有冲突。
        {/if}
      </p>
      {#if selConflicts.length}
        <p class="sv-why">和它冲突的交易：{#each selConflicts as c, k}{k ? "；" : ""}<b>{c.t.id}</b>（{c.acc.join("、")}）{/each}</p>
      {:else}
        <p class="sv-why">它和其他任何交易都不冲突。</p>
      {/if}
      <p class="sv-hint">点账户可以在“读 / 写”之间切换（付手续费的账户必须可写，不能改；后加的抢购交易不能改）。只读的账户可以被很多笔交易同时读。</p>
    </div>
  {:else}
    <p class="sv-hint">点任意一笔交易，看它声明了哪些账户、为什么排在这一轮。</p>
  {/if}
</div>

<style>
  .sv-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 1em; align-items: flex-end; }
  .sv-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .sv-ctl input[type="text"] { width: 6em; font-family: var(--sl-font-mono); }
  .sv-ctl .sv-check { flex-direction: row; align-items: center; gap: 0.4em; max-width: 100%; }
  .sv-row { display: flex; flex-wrap: wrap; gap: 0.4em 0.7em; align-items: center; margin: 0.6em 0; }
  .sv-row button { border-color: var(--kb-chain); }
  .sv-row button.small { font-size: 0.82em; border-color: var(--sl-color-gray-4); }
  .sv-row button:disabled { opacity: 0.45; cursor: default; }
  .sv-note { font-size: 0.8em; color: var(--sl-color-gray-3); }
  .sv-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(7.5em, 1fr)); gap: 0.4em; margin: 0.5em 0; }
  .sv-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .sv-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .sv-stats b { font-family: var(--sl-font-mono); font-size: 0.9em; color: var(--sl-color-white); }
  .sv-batches { display: flex; flex-direction: column; gap: 0.45em; margin-top: 0.4em; }
  .sv-batch { border-left: 3px solid var(--kb-def); padding: 0.2em 0 0.2em 0.5em; }
  .sv-bhead { font-size: 0.8em; color: var(--sl-color-gray-2); margin-bottom: 0.25em; }
  .sv-bhead small { color: var(--sl-color-gray-3); }
  .sv-cells { display: flex; flex-wrap: wrap; gap: 0.3em; }
  .sv-tx { font-size: 0.8em; padding: 0.2em 0.5em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-white); text-align: left; max-width: 100%; overflow-wrap: anywhere; cursor: pointer; }
  .sv-tx.hot { border-color: var(--kb-warn); }
  .sv-tx.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); }
  .sv-tx b { font-family: var(--sl-font-mono); }
  .sv-detail { margin-top: 0.7em; padding: 0.55em 0.7em; border: 1px dashed var(--sl-color-gray-4); border-radius: 8px; }
  .sv-dhead { font-size: 0.86em; color: var(--sl-color-white); margin-bottom: 0.4em; }
  .sv-accs { display: flex; flex-wrap: wrap; gap: 0.3em; }
  .sv-acc { font-size: 0.78em; padding: 0.15em 0.45em; border-radius: 999px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface-2); color: var(--sl-color-white); cursor: pointer; }
  .sv-acc.w { border-color: var(--kb-warn); }
  .sv-acc.r { border-color: var(--kb-def); border-style: dashed; }
  .sv-acc:disabled { cursor: default; opacity: 0.8; }
  .sv-why { margin: 0.45em 0 0; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .sv-hint { margin: 0.45em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
</style>
