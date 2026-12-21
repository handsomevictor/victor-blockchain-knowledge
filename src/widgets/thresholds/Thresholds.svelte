<script lang="ts">
  import { TRACKS, bandAt, buyToReach, validatePct, ETH_STAKED_M, ETH_SUPPLY_M } from "./thresholds";

  let { initialPct = 40 }: { initialPct?: number } = $props();

  let pText = $state(String(initialPct));
  const pct = $derived(pText.trim() === "" ? Number.NaN : Number(pText));
  const err = $derived(validatePct(pct));
  const x = $derived(err ? 0 : pct / 100);

  const fmtM = (m: number) => (Number.isFinite(m) ? `约 ${Math.round(m * 100).toLocaleString("en-US")} 万 ETH` : "无穷多（不可能做到）");
  const markLabel = (m: number) => (Math.abs(m - 1 / 3) < 1e-9 ? "1/3" : Math.abs(m - 2 / 3) < 1e-9 ? "2/3" : "1/2");
  const buy = $derived(err ? { need: 0, shareOfSupply: 0, impossible: false } : buyToReach(x));
</script>

<div class="th">
  <label class="th-ctl">
    <span>攻击者占全网的比例（算力或质押）：<b>{err ? "?" : `${pct}%`}</b></span>
    <span class="th-row">
      <input type="range" min="0" max="100" step="1" value={err ? 40 : pct} oninput={(e) => (pText = e.currentTarget.value)} aria-label="攻击者占比（滑块）" />
      <input type="number" min="0" max="100" step="1" value={pText} oninput={(e) => (pText = e.currentTarget.value)} aria-label="攻击者占比（百分比）" />
      <span class="th-pct">%</span>
    </span>
  </label>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    {#each TRACKS as t (t.id)}
      {@const cur = bandAt(t, x)}
      <section class="th-track">
        <h4>{t.name}<span>{t.sub}</span></h4>
        <div class="th-bar" aria-hidden="true">
          {#each t.bands as b, i}
            {@const lo = i === 0 ? 0 : t.marks[i - 1]}
            {@const hi = i === t.bands.length - 1 ? 1 : t.marks[i]}
            <div class={`seg ${b.tone} ${b.id === cur.id ? "on" : ""}`} style={`left:${lo * 100}%;width:${(hi - lo) * 100}%`}></div>
          {/each}
          {#each t.marks as m}
            <div class="mark" style={`left:${m * 100}%`}><span>{markLabel(m)}</span></div>
          {/each}
          <div class="cursor" style={`left:${x * 100}%`}></div>
        </div>
        <div class={`th-card ${cur.tone}`} role="status">
          <p class="th-title">{pct}% 落在“{cur.title}”</p>
          <p><b>能做：</b>{cur.can}</p>
          <p><b>不能做：</b>{cur.cannot}</p>
        </div>
      </section>
    {/each}

    <p class="th-eth">
      以太坊：如果攻击者要从外面<b>新买入</b> ETH 来质押，使自己占 {pct}%，
      {#if pct === 0}
        什么都不用买。
      {:else if buy.impossible}
        需要 <b>{fmtM(buy.need)}</b>，<b class="th-no">超过全部未质押 ETH（约 {Math.round((ETH_SUPPLY_M - ETH_STAKED_M) * 100).toLocaleString("en-US")} 万），单靠买入不可能</b>。
      {:else}
        需要 <b>{fmtM(buy.need)}</b>，约为全部 ETH 的 <b>{Math.round(buy.shareOfSupply * 100)}%</b>。
      {/if}
      （假设现有约 {Math.round(ETH_STAKED_M * 100).toLocaleString("en-US")} 万 ETH 质押全部诚实且不变，不计价格冲击和激活排队；截至 2026-12，全部 ETH 约 1.22 亿枚。）
    </p>
  {/if}
  <p class="th-legend">
    <span class="sw ok"></span>基本安全　<span class="sw mid"></span>能拖延　<span class="sw bad"></span>能破坏　<span class="sw worst"></span>能单方面决定。竖线是 1/3、1/2、2/3。
  </p>
</div>

<style>
  .th-ctl { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .th-ctl b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .th-row { display: flex; gap: 0.5em; align-items: center; }
  .th-row input[type="range"] { flex: 1 1 auto; min-width: 0; accent-color: var(--kb-chain); }
  .th-row input[type="number"] { width: 4.5em; font-family: var(--sl-font-mono); }
  .th-pct { color: var(--sl-color-gray-3); }
  .th-track { margin-top: 1em; }
  .th-track h4 { margin: 0 0 0.6em; font-size: 0.92em; color: var(--sl-color-white); }
  .th-track h4 span { margin-left: 0.6em; font-weight: 400; font-size: 0.88em; color: var(--sl-color-gray-3); }
  .th-bar { position: relative; height: 1.1em; margin: 1.1em 0 0.5em; border-radius: 4px; background: var(--kb-surface-2); }
  .seg { position: absolute; top: 0; bottom: 0; opacity: 0.45; }
  .seg.on { opacity: 1; }
  .seg:first-of-type { border-radius: 4px 0 0 4px; }
  .seg.ok { background: color-mix(in srgb, var(--kb-def) 40%, var(--kb-surface)); }
  .seg.mid { background: color-mix(in srgb, var(--kb-chain) 45%, var(--kb-surface)); }
  .seg.bad { background: color-mix(in srgb, var(--kb-warn) 45%, var(--kb-surface)); }
  .seg.worst { background: color-mix(in srgb, var(--kb-warn) 85%, var(--kb-surface)); }
  .mark { position: absolute; top: -0.3em; bottom: -0.3em; width: 0; border-left: 1.5px solid var(--sl-color-gray-2); }
  .mark span { position: absolute; top: -1.25em; left: 0; transform: translateX(-50%); font-size: 0.72em; font-family: var(--sl-font-mono); color: var(--sl-color-gray-2); }
  .cursor { position: absolute; top: -0.35em; bottom: -0.35em; width: 0; border-left: 3px solid var(--sl-color-white); transform: translateX(-1.5px); }
  .th-card { margin-top: 0.3em; padding: 0.45em 0.7em; border-radius: 5px; font-size: 0.86em; color: var(--sl-color-gray-2); border-left: 3px solid; }
  .th-card.ok { border-color: var(--kb-def); background: color-mix(in srgb, var(--kb-def) 8%, transparent); }
  .th-card.mid { border-color: var(--kb-chain); background: color-mix(in srgb, var(--kb-chain) 8%, transparent); }
  .th-card.bad, .th-card.worst { border-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .th-card p { margin: 0.15em 0 0; }
  .th-card b { color: var(--sl-color-white); }
  .th-title { font-weight: 600; color: var(--sl-color-white); }
  .th-eth { margin: 1em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .th-eth b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .th-eth b.th-no { font-family: inherit; color: var(--kb-warn); }
  .th-legend { margin: 0.6em 0 0; font-size: 0.8em; color: var(--sl-color-gray-3); line-height: 1.8; }
  .sw { display: inline-block; width: 1.1em; height: 0.7em; border-radius: 2px; margin-right: 0.25em; vertical-align: -0.05em; }
  .sw.ok { background: color-mix(in srgb, var(--kb-def) 40%, var(--kb-surface)); }
  .sw.mid { background: color-mix(in srgb, var(--kb-chain) 45%, var(--kb-surface)); }
  .sw.bad { background: color-mix(in srgb, var(--kb-warn) 45%, var(--kb-surface)); }
  .sw.worst { background: color-mix(in srgb, var(--kb-warn) 85%, var(--kb-surface)); }
</style>
