<script lang="ts">
  import { PRESETS, SUPPLY_M, netIssuance, breakEvenBaseFee, validateInputs, formatRate, trend } from "./netissuance";

  let stakedText = $state(String(PRESETS[0].stakedM));
  let gasText = $state(String(PRESETS[0].gasUsedM));
  let feeText = $state(String(PRESETS[0].baseFeeGwei));
  let presetId = $state<string | null>(PRESETS[0].id);

  const v = $derived(validateInputs(stakedText, gasText, feeText));
  const r = $derived(v.ok ? netIssuance({ stakedM: v.stakedM, gasUsedM: v.gasUsedM, baseFeeGwei: v.baseFeeGwei, supplyM: SUPPLY_M }) : null);
  const be = $derived(v.ok ? breakEvenBaseFee(v.stakedM, v.gasUsedM) : 0);
  const preset = $derived(PRESETS.find((p) => p.id === presetId) ?? null);

  function apply(id: string) {
    const p = PRESETS.find((x) => x.id === id)!;
    stakedText = String(p.stakedM);
    gasText = String(p.gasUsedM);
    feeText = String(p.baseFeeGwei);
    presetId = id;
  }
  const edit = (setter: (s: string) => void) => (e: Event) => { setter((e.currentTarget as HTMLInputElement).value); presetId = null; };

  const wan = (eth: number) => {
    const w = eth / 1e4;
    const d = Math.abs(w) >= 10 ? 0 : Math.abs(w) >= 1 ? 1 : 2;
    return `${w.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d })} 万`;
  };
  const t = $derived(r ? trend(r.rate) : "flat");
  const scale = $derived(r ? Math.max(r.issuance, r.burn, 1) : 1);
</script>

<div class="ni">
  <div class="ni-presets" role="group" aria-label="情景">
    {#each PRESETS as p}
      <button type="button" class:on={presetId === p.id} onclick={() => apply(p.id)}>{p.label}</button>
    {/each}
  </div>
  {#if preset}<p class="ni-note">{preset.note}</p>{/if}

  <div class="ni-ctl">
    <label>总质押（百万 ETH）
      <input type="text" inputmode="decimal" value={stakedText} oninput={edit((s) => (stakedText = s))} aria-invalid={!v.ok} />
    </label>
    <label>每块平均用掉的 gas（百万）
      <input type="text" inputmode="decimal" value={gasText} oninput={edit((s) => (gasText = s))} aria-invalid={!v.ok} />
    </label>
    <label>平均 base fee（gwei）
      <input type="text" inputmode="decimal" value={feeText} oninput={edit((s) => (feeText = s))} aria-invalid={!v.ok} />
    </label>
  </div>
  {#if v.ok}
    <label class="ni-slider">拖动 base fee：<b>{v.baseFeeGwei} gwei</b>
      <input type="range" min="0" max="150" step="0.5" value={Math.min(150, v.baseFeeGwei)} oninput={edit((s) => (feeText = s))} aria-label="平均 base fee（滑块）" />
    </label>
  {/if}

  {#if !v.ok}
    <p class="kb-error" role="alert">{v.error}</p>
  {:else if r}
    <div class="ni-bars" aria-hidden="true">
      <div class="ni-bar"><span class="lbl">新发行</span><span class="track"><span class="fill iss" style={`width:${(r.issuance / scale) * 100}%`}></span></span><span class="num">{wan(r.issuance)}</span></div>
      <div class="ni-bar"><span class="lbl">销毁</span><span class="track"><span class="fill burn" style={`width:${(r.burn / scale) * 100}%`}></span></span><span class="num">{wan(r.burn)}</span></div>
    </div>
    <div class="ni-stats" aria-live="polite">
      <div><span>一年新发行</span><b>{wan(r.issuance)} ETH</b></div>
      <div><span>一年销毁</span><b>{wan(r.burn)} ETH</b></div>
      <div class:neg={t === "down"}><span>净变化</span><b>{r.net >= 0 ? "+" : "−"}{wan(Math.abs(r.net))} ETH</b></div>
      <div class:neg={t === "down"}><span>净通胀率（占约 1.22 亿）</span><b>{formatRate(r.rate)}/年</b></div>
    </div>
    <p class="ni-res">
      {#if r.burn === 0}ETH 总量<b>增加</b>：没有销毁，只有新发行。{:else if t === "flat"}发行与销毁<b>基本打平</b>：ETH 总量几乎不变（每年变化不到 0.005%）。{:else if t === "up"}ETH 总量<b>增加</b>：销毁只抵消了发行的 {((r.burn / r.issuance) * 100).toFixed(r.burn / r.issuance < 0.1 ? 1 : 0)}%。{:else}ETH 总量<b>减少</b>（通缩）：销毁是发行的 {(r.burn / r.issuance).toFixed(1)} 倍。{/if}
      {#if Number.isFinite(be)}
        在这个质押量和 gas 用量下，平均 base fee 要达到约 <b>{be.toFixed(1)} gwei</b> 才能打平。
      {:else}
        每块 gas 用量为 0：没有交易就没有销毁，只剩新发行。
      {/if}
    </p>
  {/if}
  <p class="ni-foot">简化：发行按“全部按时投票”的理想值（实际约低 1–2%）；每 12 秒一个区块、不漏块；只算普通交易的 base fee 销毁，不算 L2 数据（blob）费用的销毁。全部 ETH 按约 1.2232 亿（截至 2026-12-21）。</p>
</div>

<style>
  .ni-presets { display: flex; flex-wrap: wrap; gap: 0.4em; }
  .ni-presets button { font-size: 0.82em; }
  .ni-presets button.on { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ni-note { margin: 0.4em 0; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .ni-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin: 0.5em 0 0.3em; }
  .ni-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ni-ctl input { width: 7em; font-family: var(--sl-font-mono); }
  .ni-slider { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .ni-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); min-width: 5.5em; display: inline-block; }
  .ni-slider input { flex: 1 1 8em; min-width: 0; accent-color: var(--kb-warn); }
  .ni-bars { margin-top: 0.7em; display: flex; flex-direction: column; gap: 0.35em; }
  .ni-bar { display: grid; grid-template-columns: 3.2em 1fr 4.6em; align-items: center; gap: 0.4em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ni-bar .track { height: 0.9em; background: var(--kb-surface-2); border-radius: 3px; overflow: hidden; }
  .ni-bar .fill { display: block; height: 100%; }
  .ni-bar .fill.iss { background: var(--kb-def); }
  .ni-bar .fill.burn { background: var(--kb-warn); }
  .ni-bar .num { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .ni-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.4em; margin-top: 0.7em; }
  .ni-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .ni-stats div.neg { border-color: var(--kb-warn); }
  .ni-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .ni-stats b { font-family: var(--sl-font-mono); font-size: 0.88em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .ni-res { margin: 0.6em 0 0; font-size: 0.86em; color: var(--sl-color-gray-2); }
  .ni-res b { color: var(--sl-color-white); font-family: var(--sl-font-mono); }
  .ni-foot { margin: 0.5em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
</style>
