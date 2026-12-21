<script lang="ts">
  import { START_COINS, planTx, autoSelect, applyPayment, inputCost, balance, DUST_P2WPKH, type Coin } from "./utxo";

  const fmt = (n: number) => n.toLocaleString("en-US");

  let coins = $state<Coin[]>(START_COINS.map((c) => ({ ...c })));
  let selected = $state<string[]>(["a"]);
  let payText = $state("100000");
  let rateText = $state("2");
  let seq = $state(1);
  let log = $state<string[]>([]);
  let hint = $state("");

  const pay = $derived(payText.trim() === "" ? Number.NaN : Number(payText));
  const rate = $derived(rateText.trim() === "" ? Number.NaN : Number(rateText));
  const plan = $derived(planTx(coins, selected, pay, rate));
  const total = $derived(balance(coins));
  const cost = $derived(Number.isFinite(rate) && rate > 0 ? inputCost(rate) : 0);

  function toggle(id: string) {
    hint = "";
    selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
  }
  function auto() {
    const sel = autoSelect(coins, pay, rate);
    if (sel) { selected = sel; hint = ""; }
    else {
      selected = [];
      const p = planTx(coins, coins.map((c) => c.id), pay, rate);
      hint = p.ok ? "只有把“花不划算”的零头也算上才够——自动挑选不会这样做，可以手动选。" : `整个钱包都不够付：${p.reason}`;
    }
  }
  function send() {
    if (!plan.ok) return;
    const p = plan;
    const change = p.outputs.find((o) => o.kind === "change");
    coins = applyPayment(coins, p, seq).coins;
    log = [
      `第 ${seq} 笔：花掉 ${p.inputs.length} 张钞票（共 ${fmt(p.inputTotal)} 聪），付出 ${fmt(pay)} 聪，手续费 ${fmt(p.fee)} 聪` +
        (change ? `，找零 ${fmt(change.amount)} 聪变成一张新钞票。` : "，没有找零。"),
      ...log,
    ].slice(0, 4);
    seq += 1;
    selected = [];
    hint = "";
  }
  function reset() {
    coins = START_COINS.map((c) => ({ ...c }));
    selected = ["a"];
    log = [];
    seq = 1;
    hint = "";
  }
</script>

<div class="uw">
  <p class="uw-bal">
    钱包显示的余额：<b>{fmt(total)}</b> 聪
    <span>= 下面 {coins.length} 张“钞票”（UTXO）的面额之和</span>
  </p>

  <div class="uw-coins" role="group" aria-label="钱包里的 UTXO，点击选中或取消">
    {#each coins as c (c.id)}
      <button type="button" class="uw-coin" class:fresh={c.fresh} class:waste={cost > 0 && c.amount <= cost}
        aria-pressed={selected.includes(c.id)} onclick={() => toggle(c.id)}>
        <span class="amt">{fmt(c.amount)}</span>
        <span class="note">{c.note}</span>
        {#if cost > 0 && c.amount <= cost}<span class="tag warn">花它要 {fmt(cost)} 聪手续费，不划算</span>
        {:else if c.fresh}<span class="tag">新找零，还没确认</span>{/if}
      </button>
    {/each}
    {#if coins.length === 0}<p class="uw-empty">钱包空了。点“重置钱包”再来。</p>{/if}
  </div>

  <div class="uw-ctl">
    <label>付给对方（聪）<input type="number" inputmode="numeric" min="1" step="1" value={payText} oninput={(e) => (payText = e.currentTarget.value)} /></label>
    <label>费率（聪/vB）<input type="number" inputmode="decimal" min="0.1" step="0.1" value={rateText} oninput={(e) => (rateText = e.currentTarget.value)} /></label>
    <button type="button" onclick={auto}>自动挑钞票</button>
    <button type="button" onclick={() => { selected = []; hint = ""; }}>清空选择</button>
    <button type="button" onclick={reset}>重置钱包</button>
  </div>

  {#if hint}<p class="kb-error" role="status">{hint}</p>{/if}

  {#if plan.ok}
    <div class="uw-tx" aria-live="polite">
      <div class="col">
        <div class="h">输入（花掉的钞票）</div>
        {#each plan.inputs as c}<div class="box in">{fmt(c.amount)}</div>{/each}
        <div class="sum">合计 {fmt(plan.inputTotal)}</div>
      </div>
      <div class="arrow" aria-hidden="true">→</div>
      <div class="col">
        <div class="h">输出（新产生的钞票）</div>
        {#each plan.outputs as o}
          <div class="box" class:pay={o.kind === "pay"} class:chg={o.kind === "change"}>
            {fmt(o.amount)}<small>{o.kind === "pay" ? "给对方" : "找零给自己"}</small>
          </div>
        {/each}
        <div class="box fee">{fmt(plan.fee)}<small>手续费（不写出来，归矿工）</small></div>
      </div>
    </div>
    <p class="uw-eq">
      手续费 = 输入 − 输出 = {fmt(plan.inputTotal)} − {fmt(plan.inputTotal - plan.fee)} = <b>{fmt(plan.fee)}</b> 聪。
      交易大小约 <b>{plan.vsize}</b> vB（{plan.inputs.length} 个输入、{plan.outputs.length} 个输出），
      {#if plan.droppedChange !== undefined}
        按 {rate} 聪/vB 本来只要 {fmt(Math.ceil(plan.vsize * rate))} 聪；但找零只剩 {fmt(plan.droppedChange)} 聪，低于粉尘线 {DUST_P2WPKH} 聪，钱包干脆不找零，多出的钱全给了矿工。
      {:else}
        × {rate} 聪/vB ≈ {fmt(plan.fee)} 聪。
      {/if}
    </p>
    <button type="button" class="uw-send" onclick={send}>确认付款</button>
  {:else if plan.reason.startsWith("还没选")}
    <p class="uw-idle" role="status">{plan.reason}</p>
  {:else}
    <p class="kb-error" role="status">{plan.reason}</p>
  {/if}

  {#if log.length}
    <ol class="uw-log">{#each log as l}<li>{l}</li>{/each}</ol>
  {/if}
</div>

<style>
  .uw-bal { margin: 0 0 0.6em; color: var(--sl-color-white); }
  .uw-bal b { color: var(--kb-chain); font-family: var(--sl-font-mono); font-size: 1.1em; }
  .uw-bal span { display: block; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .uw-coins { display: grid; grid-template-columns: repeat(auto-fill, minmax(8.5em, 1fr)); gap: 0.5em; }
  .uw-coin { display: flex; flex-direction: column; align-items: flex-start; gap: 0.1em; min-width: 0; padding: 0.5em 0.6em; text-align: left; border-radius: 8px; }
  .uw-coin .amt { font-family: var(--sl-font-mono); font-size: 1.05em; color: var(--sl-color-white); }
  .uw-coin .note { font-size: 0.78em; color: var(--sl-color-gray-3); }
  .uw-coin .tag { font-size: 0.72em; color: var(--kb-def); }
  .uw-coin .tag.warn { color: var(--kb-warn); }
  .uw-coin.fresh { border-style: dashed; }
  .uw-coin.waste .amt { color: var(--sl-color-gray-3); }
  .uw-empty { color: var(--sl-color-gray-3); font-size: 0.88em; }
  .uw-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.7em; align-items: flex-end; margin: 0.9em 0 0.4em; }
  .uw-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .uw-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .uw-ctl button { font-size: 0.85em; }
  .uw-tx { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 0.6em; align-items: center; margin-top: 0.7em; padding: 0.7em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .uw-tx .col { display: flex; flex-direction: column; gap: 0.35em; min-width: 0; }
  .uw-tx .h { font-size: 0.78em; color: var(--sl-color-gray-3); }
  .uw-tx .box { padding: 0.3em 0.5em; border-radius: 6px; border: 1.5px solid var(--sl-color-gray-4); font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .uw-tx .box small { display: block; font-family: var(--sl-font); font-size: 0.75em; color: var(--sl-color-gray-3); }
  .uw-tx .box.in { border-color: var(--sl-color-gray-3); }
  .uw-tx .box.pay { border-color: var(--kb-def); }
  .uw-tx .box.chg { border-color: var(--kb-chain); }
  .uw-tx .box.fee { border-style: dashed; border-color: var(--kb-warn); }
  .uw-tx .sum { font-size: 0.8em; color: var(--sl-color-gray-2); font-family: var(--sl-font-mono); }
  .uw-tx .arrow { font-size: 1.4em; color: var(--sl-color-gray-3); }
  .uw-eq { margin: 0.6em 0 0.4em; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .uw-eq b { color: var(--kb-chain); font-family: var(--sl-font-mono); }
  .uw-send { border-color: var(--kb-chain); }
  .uw-idle { margin: 0.5em 0 0; font-size: 0.9em; color: var(--sl-color-gray-3); }
  .uw-log { margin: 0.8em 0 0; padding-left: 1.2em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  @media (max-width: 30rem) {
    .uw-tx { grid-template-columns: minmax(0, 1fr); }
    .uw-tx .arrow { transform: rotate(90deg); justify-self: center; }
  }
</style>
