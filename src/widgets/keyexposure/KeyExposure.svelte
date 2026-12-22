<script lang="ts">
  import { KINDS, CHECKS, FOOT, DEFAULT_KIND, assess, rows, hint, type KindId, type Flags } from "./keyexposure";
  let id = $state<KindId>(DEFAULT_KIND), flags = $state<Flags>({ shown: false, otherChain: false });
  const r = $derived(assess(id, flags)), h = $derived(hint(id, flags));
</script>

<div class="kx">
  <label class="s">我的地址是哪一种？
    <select bind:value={id}>{#each KINDS as k}<option value={k.id}>{k.label}</option>{/each}</select>
  </label>
  {#each CHECKS as c}<label class="ck"><input type="checkbox" bind:checked={flags[c.id]} />{c.label}</label>{/each}
  {#if h}<p class="hint">{h}</p>{/if}
  <p class={`badge ${r.exposed}`} aria-live="polite">{r.badge}</p>
  <dl>
    {#each rows(r) as x}<div><dt>{x.label}{#if x.level}<span class={`lv ${x.level}`}>{x.word}</span>{/if}</dt><dd>{x.text}</dd></div>{/each}
  </dl>
  <p class="ft">{FOOT}</p>
</div>

<style>
  .kx p { margin: 0.5em 0; }
  .s { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.86em; color: var(--sl-color-gray-1); }
  .s select { width: 100%; max-width: 34em; }
  .ck { display: flex; gap: 0.5em; align-items: baseline; margin-top: 0.7em; font-size: 0.84em; line-height: 1.6; color: var(--sl-color-gray-2); }
  .ck input { accent-color: var(--kb-chain); flex: none; }
  .kx .hint { font-size: 0.8em; color: var(--sl-color-gray-3); }
  .kx .badge { margin-top: 0.9em; padding: 0.45em 0.8em; border-left: 4px solid var(--kb-chain); background: var(--kb-surface); font-weight: 600; color: var(--sl-color-white); }
  .kx .badge.yes { border-color: var(--kb-warn); }
  .kx .badge.no { border-color: var(--kb-def); }
  dl { margin: 0.6em 0 0; font-size: 0.88em; line-height: 1.7; }
  dl div { display: grid; grid-template-columns: 8.2em minmax(0, 1fr); gap: 0.7em; padding: 0.45em 0; margin: 0; border-bottom: 1px solid var(--sl-color-gray-5); }
  dt { margin: 0; color: var(--sl-color-gray-3); }
  dd { margin: 0; color: var(--sl-color-gray-1); }
  .lv { display: inline-block; margin-left: 0.5em; padding: 0 0.5em; border-radius: 4px; border: 1px solid; font-size: 0.86em; }
  .lv.low { color: var(--kb-def); } .lv.mid { color: var(--kb-chain); } .lv.high { color: var(--kb-warn); }
  .kx .ft { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  @media (max-width: 30em) { dl div { grid-template-columns: 1fr; gap: 0.1em; } }
</style>
