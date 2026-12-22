<script lang="ts">
  import { onMount } from "svelte";
  import { LEAD, board, afterText, pickSecret, checkGuess } from "./periodgrid";
  let d = $state(5), pick = $state<number | null>(null), guess = $state(""), res = $state<ReturnType<typeof checkGuess> | null>(null);
  onMount(() => { d = pickSecret(Math.random); });
  const rows = $derived(board(d, pick));
  function fresh() { d = pickSecret(Math.random, d); pick = null; guess = ""; res = null; }
  function check() { res = checkGuess(guess, d); }
</script>

<div class="pg">
  <p class="lead">{LEAD}</p>
  <div class="grid" role="group" aria-label="13 行 13 列的格子，第 0 行在最下面">
    {#each rows as r}
      <span class="ax">{r.b}</span>
      {#each r.cells as c}
        <button class="c" class:on={c.on} aria-pressed={c.on} aria-label={c.aria} onclick={() => (pick = c.v)}>{c.v}</button>
      {/each}
    {/each}
    <span class="ax">b/a</span>{#each rows[0].cells as c}<span class="ax">{c.a}</span>{/each}
  </div>
  <div class="ctl">
    <label>我看出来了：P = <input type="text" inputmode="numeric" bind:value={guess} aria-label="P 是几个 G" onkeydown={(e) => e.key === "Enter" && check()} /> G</label>
    <button onclick={check}>检查</button>
    <button onclick={fresh}>换一题</button>
  </div>
  {#if res}<p class:kb-error={!res.ok} class="r" class:good={res.right} role="status">{res.text}</p>{/if}
  {#if res?.right}<p class="r">{afterText(d)}</p>{/if}
</div>

<style>
  .pg p { margin: 0 0 0.7em; font-size: 0.9em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .grid { display: grid; grid-template-columns: 1.7em repeat(13, minmax(0, 1fr)); gap: 2px; max-width: 30em; margin: 0 auto 0.8em; }
  .grid .ax { display: grid; place-items: center; font-size: 0.68em; color: var(--sl-color-gray-3); font-variant-numeric: tabular-nums; }
  .pg .grid .c { padding: 0; aspect-ratio: 1; min-width: 0; font-size: 0.74em; border: 0; border-radius: 3px; background: var(--kb-surface-2); color: var(--sl-color-gray-2); font-variant-numeric: tabular-nums; }
  .pg .grid .c.on { background: var(--kb-chain); color: var(--sl-color-black); font-weight: 700; }
  .ctl { display: flex; flex-wrap: wrap; gap: 0.6em; align-items: center; font-size: 0.9em; color: var(--sl-color-gray-1); }
  .ctl input { width: 3.4em; }
  .pg .r { margin: 0.7em 0 0; padding: 0.45em 0.7em; border-left: 3px solid var(--sl-color-gray-4); background: var(--kb-surface); }
  .pg .r.good { border-color: var(--kb-def); }
</style>
