<script lang="ts">
  import { CHAINS, PRESETS, MAX_BLOCKS, notes, parseMinutes, view, runSim, presetText, isPreset, type ChainId, type Params } from "./spendrace";
  let text = $state("9"), chain = $state<ChainId>("btc"), blocks = $state(1), sim = $state("");
  const t = $derived(parseMinutes(text));
  const p = $derived<Params | null>(t.ok ? { chain, seconds: t.seconds, blocks } : null);
  const v = $derived(p && view(p));
  const clear = () => (sim = "");
</script>

<div class="sr">
  <p class="h">破解一把钥匙要多久？（都是对“还不存在的机器”的估计）</p>
  <div class="pre">{#each PRESETS as q}<button aria-pressed={isPreset(t, q.seconds)} onclick={() => { text = presetText(q.seconds); clear(); }}>{q.label}</button>{/each}</div>
  <div class="ctl">
    <label>或自己填（分钟）<input type="text" inputmode="decimal" bind:value={text} oninput={clear} aria-invalid={!t.ok} /></label>
    <label>链<select bind:value={chain} onchange={clear}>{#each CHAINS as c}<option value={c.id}>{c.label}</option>{/each}</select></label>
    <label class="w">排队：等到第 {blocks} 块才被打包<input type="range" min="1" max={MAX_BLOCKS} step="1" bind:value={blocks} oninput={clear} /></label>
  </div>
  {#if !p || !v}
    <p class="kb-error" role="alert">{t.ok ? "" : t.error}</p>
  {:else}
    <div class="bar" role="img" aria-label={v.aria}><i style={`width:${v.redWidth}%`}></i></div>
    <p class="key"><span class="a">{v.red}</span><span class="b">{v.blue}</span></p>
    <ul aria-live="polite">{#each notes(p) as n}<li>{n}</li>{/each}</ul>
    <div class="go"><button onclick={() => (sim = runSim(p))}>随机模拟 1,000 笔交易</button>{#if sim}<span role="status">{sim}</span>{/if}</div>
  {/if}
</div>

<style>
  .sr p { margin: 0 0 0.5em; }
  .h { font-size: 0.88em; color: var(--sl-color-gray-1); }
  .pre { display: flex; flex-wrap: wrap; gap: 0.4em; margin-bottom: 0.8em; }
  .sr .pre button { font-size: 0.82em; padding: 0.25em 0.7em; }
  .ctl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.6em 1.1em; margin-bottom: 0.9em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ctl .w { flex: 1 1 14em; }
  .ctl input[type="text"] { width: 8em; }
  .ctl input[type="range"] { width: 100%; accent-color: var(--kb-chain); }
  .bar { height: 1.5em; border-radius: 4px; overflow: hidden; background: var(--kb-def); }
  .bar i { display: block; height: 100%; background: var(--kb-warn); }
  .sr .key { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2em 1em; margin-top: 0.35em; font-size: 0.8em; }
  .key .a { color: var(--kb-warn); }
  .key .b { color: var(--kb-def); }
  .sr ul { margin: 0.5em 0 0.7em; padding: 0.45em 0.7em 0.45em 1.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .sr li { margin: 0; }
  .go { display: flex; flex-wrap: wrap; gap: 0.4em 0.9em; align-items: center; font-size: 0.86em; color: var(--sl-color-gray-1); }
</style>
