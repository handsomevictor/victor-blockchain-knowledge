<script lang="ts">
  import { PRESETS, fmt, parsePct, payout, seats, verdict } from "./payoutrun";

  let cashText = $state<string>("60");
  let recText = $state<string>("100");
  let runText = $state<string>("40");
  const cash = $derived(parsePct(cashText, "手里的现金"));
  const rec = $derived(parsePct(recText, "借出去的能收回"));
  const run = $derived(parsePct(runText, "今天来取的人"));
  const err = $derived(!cash.ok ? cash.error : !rec.ok ? rec.error : !run.ok ? run.error : null);
  const input = $derived({ cash: cash.ok ? cash.value : 0, recover: rec.ok ? rec.value : 0, runners: run.ok ? run.value : 0 });
  const o = $derived(payout(input));
  const grid = $derived(seats(input));

  function set(p: { cash: number; recover: number; runners: number }) {
    cashText = String(p.cash); recText = String(p.recover); runText = String(p.runners);
  }
  const active = (p: { cash: number; recover: number; runners: number }) =>
    cashText.trim() === String(p.cash) && recText.trim() === String(p.recover) && runText.trim() === String(p.runners);
</script>

<div class="pr">
  <div class="pr-row" role="group" aria-label="三种情形">
    {#each PRESETS as p}
      <button type="button" class="small" class:on={active(p)} aria-pressed={active(p)} onclick={() => set(p)}>{p.label}</button>
    {/each}
  </div>
  <div class="pr-ctl">
    <label>手里的现金（占存款 %）<input type="text" inputmode="numeric" value={cashText} oninput={(e) => (cashText = e.currentTarget.value)} aria-invalid={!cash.ok} /></label>
    <label>借出去的能收回（%）<input type="text" inputmode="numeric" value={recText} oninput={(e) => (recText = e.currentTarget.value)} aria-invalid={!rec.ok} /></label>
    <label>今天来取的人（共 100 人）<input type="text" inputmode="numeric" value={runText} oninput={(e) => (runText = e.currentTarget.value)} aria-invalid={!run.ok} /></label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="pr-body">
      <div class="pr-grid" role="img" aria-label={`100 个人：${o.served} 人今天拿到全额，${o.stuck} 人来取但没取到，${100 - input.runners} 人没有来取`}>
        {#each grid as s}<span class={s}></span>{/each}
      </div>
      <div class="pr-side">
        <ul class="pr-key">
          <li><i class="paid"></i>今天拿到 100：<b>{o.served}</b> 人</li>
          <li><i class="stuck"></i>来了，没取到：<b>{o.stuck}</b> 人</li>
          <li><i class="stay"></i>没有来：<b>{100 - input.runners}</b> 人</li>
        </ul>
        <table>
          <thead><tr><th></th><th>先到先得</th><th>按比例分</th></tr></thead>
          <tbody>
            <tr><th>先取到的人</th><td>{o.served > 0 ? "100" : "—"}</td><td>{fmt(o.prorata)}</td></tr>
            <tr><th>其他人</th><td>{o.leftEach === null ? "—" : fmt(o.leftEach)}</td><td>{fmt(o.prorata)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <p class="pr-out" class:hole={o.loss > 0} aria-live="polite">{verdict(input)}</p>
  {/if}
</div>

<style>
  .pr-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin: 0 0 0.5em; }
  .pr-row button.small { font-size: 0.82em; }
  .pr-row button.on { border-color: var(--kb-chain); color: var(--kb-chain); }
  .pr-ctl { display: grid; grid-template-columns: repeat(auto-fill, minmax(10em, 1fr)); gap: 0.5em 0.8em; }
  .pr-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); min-width: 0; }
  .pr-ctl input { width: 100%; max-width: 7em; font-family: var(--sl-font-mono); }
  .pr-body { display: flex; flex-wrap: wrap; gap: 0.8em 1.4em; align-items: center; margin-top: 0.8em; }
  .pr-grid { display: grid; grid-template-columns: repeat(20, 11px); gap: 3px; }
  .pr-grid span { width: 11px; height: 11px; border-radius: 2px; }
  .paid { background: var(--kb-def); }
  .stuck { background: var(--kb-chain); }
  .stay { background: var(--sl-color-gray-5); outline: 1px solid var(--sl-color-gray-4); outline-offset: -1px; }
  .pr-side { flex: 1 1 14em; min-width: 0; }
  .pr-key { list-style: none; margin: 0 0 0.5em; padding: 0; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .pr-key i { display: inline-block; width: 11px; height: 11px; border-radius: 2px; margin-right: 0.45em; vertical-align: -1px; }
  .pr-key b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  table { border-collapse: collapse; font-size: 0.82em; width: 100%; }
  th, td { padding: 0.25em 0.5em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: right; font-weight: 400; color: var(--sl-color-gray-2); }
  tbody th { text-align: left; }
  td { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .pr-out { font-size: 0.88em; margin: 0.8em 0 0; padding: 0.4em 0.65em; border-left: 3px solid var(--kb-def); color: var(--sl-color-gray-1); }
  .pr-out.hole { border-left-color: var(--kb-warn); }
</style>
