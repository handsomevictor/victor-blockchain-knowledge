<script lang="ts">
  import { onMount } from "svelte";
  import { digestBits, keygen, sign, verify, known, notes, checkMessage, columns, legend, attack, WARN, EXAMPLES, type Keys } from "./lamport";
  // 浏览器的安全随机数；拒绝采样，让 0–9999 等概率
  function rand(): number {
    const u = new Uint16Array(1);
    do crypto.getRandomValues(u); while (u[0] >= 60000);
    return u[0] % 10000;
  }
  type Signed = { msg: string; bits: number[]; sig: number[] };
  let keys = $state.raw<Keys | null>(null), signed = $state.raw<Signed[]>([]), text = $state(EXAMPLES[0]), err = $state<string | null>(null);
  let hit = $state.raw<ReturnType<typeof attack> | null>(null);
  onMount(() => { keys = keygen(rand); });
  const kn = $derived(known(signed)), msgs = $derived(signed.map((s) => s.msg));
  const last = $derived(signed.at(-1)), bits = $derived(digestBits(text)), cols = $derived(columns(kn, keys?.pub ?? null, (hit?.ok ? hit.bits : last?.bits) ?? null));
  function reset() { keys = keygen(rand); signed = []; hit = null; err = null; text = EXAMPLES[0]; }
  function doSign() {
    err = checkMessage(text); if (err || !keys) return;
    hit = null; signed = [...signed, { msg: text.trim(), bits: digestBits(text.trim()), sig: sign(keys, digestBits(text.trim())) }];
    if (signed.length === 1) text = EXAMPLES[1];
  }
</script>

<div class="lt">
  <p class="warn">{WARN}</p>
  <div class="cells" role="img" aria-label="16 列，每列上下两个格子；打开的格子显示数字，关着的显示哈希的前 4 位">
    {#each cols as col}
      <div class="col">
        <span class="i">{col.title}</span>
        {#each col.cells as c}<span class="cell" class:open={c.open} class:both={c.both} class:now={c.now}><small>{c.half}</small>{c.text}</span>{/each}
      </div>
    {/each}
  </div>
  <p class="key">{legend(!!hit?.ok)}</p>
  <div class="ctl">
    <label>要签的消息<input type="text" bind:value={text} maxlength="60" /></label>
    <button onclick={doSign} disabled={!keys}>签名</button>
    <button onclick={() => (hit = keys && attack(keys.pub, kn, msgs))} disabled={!keys || !signed.length}>扮演旁观者：试着伪造</button>
    <button onclick={reset}>换一把新钥匙</button>
  </div>
  <p class="dg">摘要（SHA-256 的前 16 位）：<span class="kb-mono">{bits.slice(0, 8).join("")} {bits.slice(8).join("")}</span></p>
  {#if err}<p class="kb-error" role="alert">{err}</p>{/if}
  {#if signed.length && keys}<ol class="log">{#each signed as s}<li>“{s.msg}”：验证{verify(keys.pub, s.bits, s.sig) ? "通过" : "不通过"}</li>{/each}</ol>{/if}
  <ul aria-live="polite">{#each notes(msgs, kn) as n}<li>{n}</li>{/each}{#if hit}<li class:bad={hit.ok}>{hit.text}</li>{/if}</ul>
</div>

<style>
  .lt p { margin: 0.5em 0; }
  .lt .warn { margin-top: 0; padding: 0.4em 0.7em; border: 1px solid var(--kb-warn); border-radius: 5px; font-size: 0.8em; line-height: 1.6; color: var(--sl-color-gray-1); }
  .cells { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 0.45em 0.3em; }
  .col { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .i { font-size: 0.68em; text-align: center; color: var(--sl-color-gray-3); }
  .cell { display: flex; justify-content: center; align-items: baseline; gap: 0.35em; padding: 0.15em 0; border: 1px solid var(--sl-color-gray-5); border-radius: 4px; background: var(--kb-surface-2); font-size: 0.78em; font-variant-numeric: tabular-nums; color: var(--sl-color-gray-3); }
  .cell small { font-size: 0.8em; color: var(--sl-color-gray-3); }
  .cell.open { border-color: var(--kb-chain); color: var(--kb-chain); font-weight: 600; background: var(--kb-surface); }
  .cell.both { border-color: var(--kb-warn); color: var(--kb-warn); }
  .cell.now { box-shadow: inset 0 0 0 1px currentColor; }
  .lt .key { font-size: 0.77em; line-height: 1.6; color: var(--sl-color-gray-3); }
  .ctl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.5em 0.6em; margin-top: 0.8em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; flex: 1 1 12em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ctl input { width: 100%; }
  .lt button:disabled { color: var(--sl-color-gray-4); cursor: default; }
  .lt .dg { font-size: 0.82em; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .lt .log { margin: 0.4em 0; padding-left: 1.6em; font-size: 0.84em; color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .lt ul { margin: 0.6em 0 0; padding: 0.45em 0.7em 0.45em 1.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .lt li { margin: 0; }
  .lt li.bad { color: var(--kb-warn); }
  @media (max-width: 34em) { .cells { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
