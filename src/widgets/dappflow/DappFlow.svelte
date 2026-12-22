<script lang="ts">
  import { ACTIONS, FAULTS, NODES, start, run, parseAmount, fmt, type Action, type Fault, type NodeId, type Run, type World } from "./dappflow";

  let fault = $state<Fault>("none");
  let careful = $state(true);
  let amtText = $state("0.5");
  let before = $state.raw<World>(start());
  let r = $state.raw<Run | null>(null);
  let act = $state<Action | null>(null);
  let i = $state(0);

  const amt = $derived(parseAmount(amtText));
  const last = $derived(r ? r.steps.length - 1 : -1);
  const done = $derived(!r || i >= last);
  const w = $derived(r && done ? r.world : before);
  const cur = $derived(r && r.steps.length ? r.steps[Math.min(i, last)] : null);
  const order: NodeId[] = ["user", "page", "wallet", "rpc", "chain", "indexer"];
  const show = (v: number | null) => (v === null ? "（还没读）" : fmt(v));
  const differ = $derived(w.page.wallet !== null && (w.page.wallet !== w.wallet || w.page.mine !== w.mine));

  function go(a: Action) {
    if ((a === "deposit" || a === "withdraw") && !amt.ok) return;
    const from = r ? r.world : before; // 没播完就点下一个动作：先算作已经播完
    before = from;
    act = a;
    r = run(from, a, amt.ok ? amt.value : 0, fault, careful);
    i = 0;
  }
  function reset() { before = start(); r = null; act = null; i = 0; }
  const status = { ok: "正常", warn: "要留意", fail: "失败", lost: "出事了", blocked: "没有发出" };
</script>

<div class="df">
  <div class="df-lab">先选一种情况</div>
  <div class="df-row" role="group" aria-label="故障">
    {#each FAULTS as f}
      <button type="button" class:warn={f.id !== "none"} aria-pressed={fault === f.id} onclick={() => (fault = f.id)}>{f.label}</button>
    {/each}
  </div>
  <p class="df-desc">{FAULTS.find((f) => f.id === fault)?.desc}</p>
  {#if fault === "tamper"}
    <label class="df-chk"><input type="checkbox" bind:checked={careful} />我会仔细看钱包弹窗里的收款方、金额和函数</label>
  {/if}

  <div class="df-lab">再点一个动作</div>
  <div class="df-row acts">
    <label>金额（ETH）<input type="text" inputmode="decimal" bind:value={amtText} aria-invalid={!amt.ok} /></label>
    {#each ACTIONS as a}
      <button type="button" class="go" class:on={act === a.id} onclick={() => go(a.id)} disabled={!amt.ok && (a.id === "deposit" || a.id === "withdraw")}>{a.label}</button>
    {/each}
    <button type="button" onclick={reset}>重来</button>
  </div>
  {#if !amt.ok}<p class="kb-error" role="alert">{amt.error}</p>{/if}

  <div class="df-map" aria-hidden="true">
    {#each order as n}
      <div class:from={cur?.from === n} class:to={cur?.to === n} class:chain={n === "chain"}>
        <b>{NODES[n].name}</b><small>{cur?.from === n ? "发出 ↗" : cur?.to === n ? "↘ 收到" : NODES[n].sub}</small>
      </div>
    {/each}
  </div>

  {#if !r}
    <p class="df-desc">从“① 连接钱包”开始，一步一步看谁给谁发了什么。</p>
  {:else if r.steps.length}
    <div class="df-nav">
      <button type="button" onclick={() => (i = Math.max(0, i - 1))} disabled={i === 0}>上一步</button>
      <span>第 {Math.min(i, last) + 1} / {last + 1} 步</span>
      <button type="button" class="go" onclick={() => (i = Math.min(last, i + 1))} disabled={done}>下一步</button>
      <button type="button" onclick={() => (i = last)} disabled={done}>走到底</button>
    </div>
    <ol class="df-steps">
      {#each r.steps.slice(0, i + 1) as s, k}
        <li class:cur={k === i} class:bad={s.bad}>
          <span class="who">{NODES[s.from].name} → {NODES[s.to].name}</span>
          <span class="tx">{s.text}</span>
          {#if s.sign === "tx"}<em class="sig">签名：授权这一笔交易</em>{/if}
          {#if s.sign === "msg"}<em class="sig">签名：一条消息，不上链</em>{/if}
          {#if s.gas}<em class="gas">付手续费 {fmt(s.gas)}</em>{/if}
          {#if s.chain}<em class="on">上链</em>{/if}
        </li>
      {/each}
    </ol>
  {/if}

  {#if r && done}
    <div class={`df-end ${r.status}`} aria-live="polite">
      <p class="t"><span>{status[r.status]}</span>{r.title}</p>
      <p><b>{r.uiLabel}：</b>{r.ui}</p>
      {#if r.note}<p class="n">{r.note}</p>{/if}
    </div>
  {/if}

  <table>
    <thead><tr><th></th><th scope="col">链上真实</th><th scope="col">页面显示</th></tr></thead>
    <tbody>
      <tr><th scope="row">你的钱包</th><td>{fmt(w.wallet)}</td><td class:diff={w.page.wallet !== null && w.page.wallet !== w.wallet}>{show(w.page.wallet)}</td></tr>
      <tr><th scope="row">罐子里你的份额</th><td>{fmt(w.mine)}</td><td class:diff={w.page.mine !== null && w.page.mine !== w.mine}>{show(w.page.mine)}</td></tr>
    </tbody>
  </table>
  {#if differ}<p class="df-warn">页面和链上不一致：以链上为准。</p>{/if}
</div>

<style>
  .df-lab { font-size: 0.8em; color: var(--sl-color-gray-3); margin: 0.5em 0 0.25em; }
  .df-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: flex-end; }
  .df-row button { font-size: 0.84em; }
  .df-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .df-row button.warn[aria-pressed="true"] { border-color: var(--kb-warn); color: var(--kb-warn); }
  .df-row label { display: flex; flex-direction: column; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .df-row input { width: 6em; font-family: var(--sl-font-mono); }
  .df-row .on, .df-nav .go:not(:disabled) { border-color: var(--kb-chain); color: var(--kb-chain); }
  .df-desc { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.35em 0; }
  .df-chk { display: flex; gap: 0.5em; align-items: baseline; font-size: 0.86em; color: var(--sl-color-white); margin: 0.3em 0; }
  .df-map { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.35em; margin: 0.8em 0 0.5em; }
  .df-map div { padding: 0.35em 0.4em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; text-align: center; line-height: 1.35; min-width: 0; }
  .df-map b { font-size: 0.84em; color: var(--sl-color-white); }
  .df-map small { font-size: 0.74em; color: var(--sl-color-gray-3); }
  .df-map .chain { border-style: double; border-width: 3px; }
  .df-map .from { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); }
  .df-map .to { border-color: var(--kb-def); box-shadow: 0 0 0 1px var(--kb-def); }
  .df-map .from small { color: var(--kb-chain); }
  .df-map .to small { color: var(--kb-def); }
  .df-nav { display: flex; flex-wrap: wrap; gap: 0.4em; align-items: center; margin: 0.5em 0; }
  .df-nav button { font-size: 0.84em; }
  .df-nav span { font-size: 0.82em; color: var(--sl-color-gray-3); font-family: var(--sl-font-mono); }
  .df-steps { list-style: none; margin: 0; padding: 0; }
  .df-steps li { margin: 0.2em 0; padding: 0.3em 0.55em; font-size: 0.84em; border-left: 3px solid var(--sl-color-gray-5); color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .df-steps li.cur { border-left-color: var(--kb-chain); background: var(--kb-surface); color: var(--sl-color-white); }
  .df-steps li.bad { border-left-color: var(--kb-warn); }
  .df-steps .who { display: inline-block; margin-right: 0.6em; font-weight: 600; color: var(--sl-color-white); }
  .df-steps em { display: inline-block; font-style: normal; font-size: 0.85em; padding: 0 0.4em; margin-left: 0.4em; border: 1px solid currentColor; border-radius: 4px; }
  .df-steps .sig { color: var(--kb-chain); }
  .df-steps .gas { color: var(--kb-warn); }
  .df-steps .on { color: var(--kb-def); }
  .df-end { margin: 0.6em 0; padding: 0.5em 0.7em; border-left: 3px solid var(--kb-def); background: var(--kb-def-bg); border-radius: 5px; font-size: 0.88em; color: var(--sl-color-gray-1); }
  .df-end.fail, .df-end.lost { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .df-end.warn, .df-end.blocked { border-left-color: var(--kb-chain); background: var(--kb-surface); }
  .df-end p { margin: 0.2em 0; }
  .df-end .t { color: var(--sl-color-white); font-weight: 600; }
  .df-end .t span { font-size: 0.82em; margin-right: 0.6em; padding: 0 0.45em; border: 1px solid currentColor; border-radius: 4px; }
  .df-end .n { color: var(--sl-color-gray-2); font-size: 0.92em; }
  table { width: 100%; display: table; border-collapse: collapse; font-size: 0.82em; margin: 0.7em 0 0; }
  th, td { padding: 0.25em 0.5em; border: 1px solid var(--sl-color-gray-5); text-align: right; }
  th:first-child { text-align: left; }
  th { font-weight: 500; color: var(--sl-color-gray-2); }
  td { font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  td.diff { color: var(--kb-warn); font-weight: 600; }
  .df-warn { color: var(--kb-warn); font-size: 0.82em; margin: 0.3em 0 0; }
</style>
