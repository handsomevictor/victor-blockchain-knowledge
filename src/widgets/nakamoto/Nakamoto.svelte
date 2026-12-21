<script lang="ts">
  import { PRESETS, THRESHOLDS, parseStakes, nakamoto, cumulativeShares } from "./nakamoto";

  let mode = $state<string>(PRESETS[0].id); // 预设 id 或 "custom"
  let customText = $state("30, 20, 15, 10, 8, 7, 5, 3, 2");
  let thId = $state("third");

  const preset = $derived(PRESETS.find((p) => p.id === mode) ?? null);
  const parsed = $derived(mode === "custom" ? parseStakes(customText) : { ok: true as const, stakes: preset!.stakes });
  const th = $derived(THRESHOLDS.find((t) => t.id === thId)!);
  const stakes = $derived(parsed.ok ? parsed.stakes : []);
  const all = $derived(parsed.ok ? THRESHOLDS.map((t) => ({ t, r: nakamoto(stakes, t) })) : []);
  const cur = $derived(all.find((x) => x.t.id === thId)?.r ?? null);
  const cum = $derived(parsed.ok ? cumulativeShares(stakes) : []);
  const top1 = $derived(cum[0] ?? 0);

  // 图：只画前 nShow 个（大集合里关键部分都在最前面）
  const W = 320, H = 190, L = 34, R = 10, T = 10, B = 34;
  const nShow = $derived.by(() => {
    if (!all.length) return 1;
    const c23 = all.find((x) => x.t.id === "twothirds")!.r.count;
    return Math.min(cum.length, Math.max(20, Math.ceil(c23 * 1.25)));
  });
  const xs = (k: number) => L + (k / nShow) * (W - L - R);
  const ys = (v: number) => T + (1 - v) * (H - T - B);
  const path = $derived.by(() => {
    let d = `M${xs(0)},${ys(0)}`;
    for (let k = 1; k <= nShow; k++) d += ` L${xs(k).toFixed(1)},${ys(cum[k - 1]).toFixed(1)}`;
    return d;
  });
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const fmt = (v: number) => (v >= 1e6 ? `${(v / 1e8).toFixed(2)} 亿` : v.toLocaleString("en-US"));
</script>

<div class="nk">
  <div class="nk-ctl">
    <label>
      <span>质押分布</span>
      <select value={mode} onchange={(e) => (mode = e.currentTarget.value)}>
        {#each PRESETS as p}<option value={p.id}>{p.name}</option>{/each}
        <option value="custom">自己输入……</option>
      </select>
    </label>
    <div class="nk-th" role="group" aria-label="门槛">
      <span>门槛（合计要严格超过）</span>
      <div>
        {#each THRESHOLDS as t}
          <button type="button" aria-pressed={thId === t.id} onclick={() => (thId = t.id)}>{t.label}</button>
        {/each}
      </div>
    </div>
  </div>

  {#if mode === "custom"}
    <label class="nk-custom">
      <span>每个验证者的质押（任意单位，用逗号、空格或换行隔开；顺序无所谓）</span>
      <textarea rows="3" value={customText} oninput={(e) => (customText = e.currentTarget.value)} aria-invalid={!parsed.ok}></textarea>
    </label>
  {/if}

  {#if !parsed.ok}
    <p class="kb-error" role="alert">{parsed.error}</p>
  {:else if cur}
    <p class="nk-th-meaning">{th.label}：{th.meaning}</p>
    <div class="nk-big" role="status">
      <span>中本聪系数（{th.label}）</span>
      <b>{cur.count}</b>
      <small>最大的 {cur.count} 个验证者合计 {pct(cur.share)}，共 {cur.n} 个</small>
    </div>

    <svg viewBox={`0 0 ${W} ${H}`} class="nk-svg" role="img" aria-label={`累计份额曲线：前 ${cur.count} 个合计超过 ${th.label}`}>
      {#each [0, 0.25, 0.5, 0.75, 1] as g}
        <line x1={L} x2={W - R} y1={ys(g)} y2={ys(g)} class="grid" />
        <text x={L - 4} y={ys(g) + 3} class="ylab">{g * 100}%</text>
      {/each}
      <line x1={L} x2={W - R} y1={ys(th.num / th.den)} y2={ys(th.num / th.den)} class="thline" />
      <text x={W - R} y={ys(th.num / th.den) - 4} class="thlab">{th.label}</text>
      <path d={path} class="curve" />
      {#if cur.count <= nShow}
        <line x1={xs(cur.count)} x2={xs(cur.count)} y1={ys(0)} y2={ys(cum[cur.count - 1])} class="drop" />
        <circle cx={xs(cur.count)} cy={ys(cum[cur.count - 1])} r="3.5" class="dot" />
      {/if}
      <text x={L} y={H - 18} class="xlab" text-anchor="start">0</text>
      <text x={W - R} y={H - 18} class="xlab" text-anchor="end">{nShow}</text>
      {#if cur.count <= nShow}<text x={xs(cur.count)} y={H - 18} class="xlab hl">{cur.count}</text>{/if}
      <text x={(L + W - R) / 2} y={H - 4} class="xtitle">把最大的 k 个验证者加起来（横轴 = k{nShow < cum.length ? `，只画前 ${nShow} 个` : ""}）</text>
    </svg>

    <table class="nk-table">
      <thead><tr><th>门槛</th><th>最少几个</th><th>它们合计</th></tr></thead>
      <tbody>
        {#each all as x}
          <tr class:on={x.t.id === thId}><td>超过 {x.t.label}</td><td>{x.r.count}</td><td>{pct(x.r.share)}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="nk-note">
      最大的一个验证者占 {pct(top1)}；总质押 {fmt(cur.total)} {preset ? preset.unit : "（单位同输入）"}。
      {#if preset?.note}{preset.note}{/if}
    </p>
    {#if preset}<p class="nk-src">数据：{preset.method}</p>{/if}
  {/if}
</div>

<style>
  .nk-ctl { display: flex; flex-wrap: wrap; gap: 0.6em 1.2em; align-items: flex-end; }
  .nk-ctl label, .nk-th { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.82em; color: var(--sl-color-gray-2); min-width: 0; max-width: 100%; }
  .nk-ctl select { max-width: 100%; }
  .nk-th div { display: flex; gap: 0.3em; flex-wrap: wrap; }
  .nk-th button { font-family: var(--sl-font-mono); min-width: 3em; }
  .nk-custom { display: flex; flex-direction: column; gap: 0.2em; margin-top: 0.6em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .nk-custom textarea { width: 100%; box-sizing: border-box; font-family: var(--sl-font-mono); font-size: 0.95em; }
  .nk-th-meaning { margin: 0.6em 0 0.2em; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .nk-big { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2em 0.6em; padding: 0.4em 0.7em; border-left: 3px solid var(--kb-chain); background: color-mix(in srgb, var(--kb-chain) 8%, transparent); border-radius: 5px; }
  .nk-big span { font-size: 0.85em; color: var(--sl-color-gray-2); }
  .nk-big b { font-family: var(--sl-font-mono); font-size: 1.6em; color: var(--kb-chain); }
  .nk-big small { font-size: 0.8em; color: var(--sl-color-gray-2); }
  .nk-svg { display: block; width: 100%; max-width: 480px; margin: 0.6em 0; }
  .nk-svg .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .nk-svg .ylab { font-size: 9px; fill: var(--sl-color-gray-3); text-anchor: end; font-family: var(--sl-font-mono); }
  .nk-svg .xlab { font-size: 9px; fill: var(--sl-color-gray-3); text-anchor: middle; font-family: var(--sl-font-mono); }
  .nk-svg .xlab.hl { fill: var(--kb-chain); font-weight: 700; }
  .nk-svg .xtitle { font-size: 9px; fill: var(--sl-color-gray-3); text-anchor: middle; }
  .nk-svg .thline { stroke: var(--kb-warn); stroke-width: 1; stroke-dasharray: 4 3; }
  .nk-svg .thlab { font-size: 9px; fill: var(--kb-warn); text-anchor: end; font-family: var(--sl-font-mono); }
  .nk-svg .curve { fill: none; stroke: var(--kb-def); stroke-width: 1.8; }
  .nk-svg .drop { stroke: var(--kb-chain); stroke-width: 1; stroke-dasharray: 2 2; }
  .nk-svg .dot { fill: var(--kb-chain); }
  .nk-table { font-size: 0.82em; margin: 0.3em 0; }
  .nk-table tr.on td { color: var(--kb-chain); font-weight: 600; }
  .nk-table td:nth-child(2), .nk-table td:nth-child(3) { font-family: var(--sl-font-mono); }
  .nk-note { margin: 0.4em 0 0; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .nk-src { margin: 0.3em 0 0; font-size: 0.75em; color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
</style>
