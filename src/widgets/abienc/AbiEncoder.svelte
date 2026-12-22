<script lang="ts">
  import { PRESETS, parseSignature, encode, ADDRESS_NAMES } from "./abienc";

  let sigText = $state(PRESETS[1].sig);
  let args = $state<string[]>([...PRESETS[1].args]);
  const sig = $derived(parseSignature(sigText));
  const out = $derived(sig.ok ? encode(sig, args) : null);
  const HINT = { uint: "整数，如 1000000；uint256 可写“无限”", address: `占位：${ADDRESS_NAMES.join("、")}`, bool: "true 或 false", string: "任意文字" };
  const KIND = { value: "值", offset: "位置", length: "长度", data: "内容" };
  const color = (a: number) => `c${a % 3}`;
  function pick(p: (typeof PRESETS)[number]) { sigText = p.sig; args = [...p.args]; }
  const sel = $derived(out?.ok ? out.selector.match(/../g)! : []);
</script>

<div class="ae">
  <div class="ae-row" role="group" aria-label="例子">
    {#each PRESETS as p}<button type="button" aria-pressed={sigText === p.sig} onclick={() => pick(p)}>{p.label}</button>{/each}
  </div>
  <label class="ae-sig">函数签名<input type="text" value={sigText} oninput={(e) => (sigText = e.currentTarget.value)} aria-invalid={!sig.ok} spellcheck="false" autocapitalize="off" /></label>
  {#if sig.ok}
    {#each sig.params as p, i}
      <label class="ae-arg"><span><i class={color(i)}></i>参数 {i + 1}（{p.canon}）</span><input type="text" value={args[i] ?? ""} oninput={(e) => (args[i] = e.currentTarget.value)} placeholder={HINT[p.kind]} spellcheck="false" autocapitalize="off" /></label>
    {/each}
    {#each sig.notes as n}<p class="ae-note">{n}</p>{/each}
  {:else}<p class="kb-error" role="alert">{sig.error}</p>{/if}
  {#if out && !out.ok}<p class="kb-error" role="alert">{out.error}</p>{/if}

  {#if sig.ok && out?.ok}
    <div class="ae-word">
      <p class="ae-h"><b class="s">函数选择器</b>keccak256("{sig.canonical}") 的前 4 字节</p>
      <div class="ae-bytes">{#each sel as b}<span class="s">{b}</span>{/each}</div>
    </div>
    {#each out.words as w}
      <div class="ae-word">
        <p class="ae-h"><b class={color(w.arg)}>参数 {w.arg + 1} · {KIND[w.kind]}</b>第 {w.pos}–{w.pos + 31} 字节。{w.note}</p>
        <div class="ae-bytes">{#each w.bytes as b, k}<span class={k >= w.payload[0] && k < w.payload[1] ? color(w.arg) : "pad"}>{b}</span>{/each}</div>
      </div>
    {/each}
    <p class="ae-sum" aria-live="polite">调用数据一共 {out.size} 字节 = 4 字节选择器 + {out.words.length} 个 32 字节的格子。灰色是补齐用的 0。</p>
  {/if}
</div>

<style>
  .ae-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.6em; }
  .ae-row button { font-size: 0.84em; }
  .ae-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ae label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .ae input { width: 100%; font-family: var(--sl-font-mono); }
  .ae-arg i { display: inline-block; width: 0.7em; height: 0.7em; border-radius: 2px; margin-right: 0.4em; background: currentColor; }
  .ae-note { font-size: 0.82em; color: var(--kb-chain); margin: 0.2em 0; }
  .ae-word { margin: 0.7em 0; }
  .ae-h { font-size: 0.82em; margin: 0 0 0.25em; color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .ae-h b { margin-right: 0.6em; }
  .ae-bytes { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 1px; font-family: var(--sl-font-mono); font-size: 0.78em; border: 1px solid var(--sl-color-gray-5); border-radius: 5px; padding: 0.25em; background: var(--kb-surface); }
  .ae-bytes span { text-align: center; line-height: 1.6; border-radius: 2px; }
  .ae-bytes .pad { color: var(--sl-color-gray-3); }
  .s { color: var(--kb-warn); font-weight: 600; }
  .c0 { color: var(--kb-chain); font-weight: 600; }
  .c1 { color: var(--kb-def); font-weight: 600; }
  .c2 { color: var(--sl-color-white); font-weight: 600; text-decoration: underline; }
  .ae-arg i.c2 { text-decoration: none; }
  .ae-sum { font-size: 0.86em; color: var(--sl-color-white); margin: 0.5em 0 0; }
  @media (min-width: 60em) { .ae-bytes { grid-template-columns: repeat(32, minmax(0, 1fr)); } }
</style>
