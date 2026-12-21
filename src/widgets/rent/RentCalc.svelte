<script lang="ts">
  import { minBalance, parseBytes, PRESETS, RATES, CURRENT_RATE, LEGACY_RATE } from "./rent";
  import { formatSol, usd, parseIntField } from "../solfee/solfee";

  let bytesText = $state("165");
  let rate = $state(CURRENT_RATE);
  let countText = $state("10");
  let solText = $state("150");

  const bytes = $derived(parseBytes(bytesText));
  const count = $derived(parseIntField(countText, 1, 100_000, "账户个数"));
  const solP = $derived(parseIntField(solText, 1, 100_000, "SOL 价格"));
  const sp = $derived(solP.ok ? solP.value : 150);
  const one = $derived(bytes.ok ? minBalance(bytes.value, rate) : 0n);
  const legacy = $derived(bytes.ok ? minBalance(bytes.value, LEGACY_RATE) : 0n);
  const many = $derived(count.ok ? one * BigInt(count.value) : 0n);
  const L = (n: bigint) => Number(n).toLocaleString("en-US");
  const rateInfo = $derived(RATES.find((r) => r.value === rate));
</script>

<div class="rc">
  <div class="rc-presets" role="group" aria-label="常见账户">
    {#each PRESETS as p}
      <button type="button" class:on={bytes.ok && bytes.value === p.bytes} onclick={() => (bytesText = String(p.bytes))} title={p.note}>{p.name}<small>{p.bytes} 字节</small></button>
    {/each}
  </div>
  <div class="rc-ctl">
    <label>数据大小（字节）<input type="text" inputmode="numeric" value={bytesText} oninput={(e) => (bytesText = e.currentTarget.value)} aria-invalid={!bytes.ok} /></label>
    <label>每字节价格（lamports）
      <select value={rate} onchange={(e) => (rate = Number(e.currentTarget.value))}>
        {#each RATES as r}<option value={r.value}>{r.label}</option>{/each}
      </select>
    </label>
    <label>SOL 价格（美元，假设）<input type="text" inputmode="numeric" value={solText} oninput={(e) => (solText = e.currentTarget.value)} aria-invalid={!solP.ok} /></label>
  </div>

  {#if !bytes.ok}
    <p class="kb-error" role="alert">{bytes.error}</p>
  {:else if !solP.ok}
    <p class="kb-error" role="alert">{solP.error}</p>
  {:else}
    <div class="rc-out" aria-live="polite">
      <div class="rc-formula">(128 + {bytes.value.toLocaleString("en-US")}) × {rate.toLocaleString("en-US")} = <b>{L(one)}</b> lamports</div>
      <div class="rc-big">{formatSol(one)} SOL <small>≈ {usd(one, sp)}</small></div>
      {#if rate !== LEGACY_RATE}
        <p class="rc-note">同样大小，2026-09 之前（每字节 6960）要押 {formatSol(legacy)} SOL；这一档是那时的 {((Number(one) / Number(legacy)) * 100).toFixed(0)}%。</p>
      {/if}
      {#if rateInfo && !rateInfo.live}
        <p class="rc-note warn">这一档截至 2026-12 尚未在主网激活，只是提案里的下一步。</p>
      {/if}
      <p class="rc-note">这是押金，不是手续费：账户一直“存着”这笔 SOL；把账户关掉（例如钱包里的“关闭空代币账户”），押金全部退回给你指定的地址。</p>
    </div>
    <div class="rc-many">
      <label>如果你开了<input type="text" inputmode="numeric" value={countText} oninput={(e) => (countText = e.currentTarget.value)} aria-invalid={!count.ok} />个这样的账户</label>
      {#if count.ok}
        <span>一共押着 <b>{formatSol(many)}</b> SOL（≈ {usd(many, sp)}）</span>
      {:else}
        <p class="kb-error" role="alert">{count.error}</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .rc-presets { display: flex; flex-wrap: wrap; gap: 0.3em; margin-bottom: 0.5em; }
  .rc-presets button { font-size: 0.78em; padding: 0.2em 0.5em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; display: flex; flex-direction: column; align-items: flex-start; text-align: left; }
  .rc-presets button small { color: var(--sl-color-gray-3); font-family: var(--sl-font-mono); }
  .rc-presets button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .rc-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .rc-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .rc-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .rc-ctl select { max-width: 100%; font-size: 0.95em; }
  .rc-out { margin-top: 0.6em; padding: 0.5em 0.7em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .rc-formula { font-family: var(--sl-font-mono); font-size: 0.8em; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .rc-formula b { color: var(--sl-color-white); }
  .rc-big { font-family: var(--sl-font-mono); font-size: 1.25em; color: var(--kb-chain); margin: 0.2em 0; overflow-wrap: anywhere; }
  .rc-big small { font-size: 0.6em; color: var(--sl-color-gray-3); }
  .rc-note { margin: 0.3em 0 0; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .rc-note.warn { color: var(--kb-warn); }
  .rc-many { margin-top: 0.6em; display: flex; flex-wrap: wrap; gap: 0.3em 0.6em; align-items: center; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .rc-many label { display: flex; align-items: center; gap: 0.35em; flex-wrap: wrap; }
  .rc-many input { width: 5em; font-family: var(--sl-font-mono); }
  .rc-many b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
