<script lang="ts">
  import {
    HALVING_INTERVAL, subsidyAt, supplyAfter, eraOf, TOTAL_SUPPLY_SATS, LAST_SUBSIDY_HEIGHT, NOW,
    estimateDate, formatBtc, validateHeight, MAX_HEIGHT,
  } from "./supply";

  let hText = $state(String(NOW.height));
  let wide = $state(false);
  const h = $derived(hText.trim() === "" ? Number.NaN : Number(hText));
  const err = $derived(validateHeight(h));

  const xMax = $derived(wide ? MAX_HEIGHT : 10 * HALVING_INTERVAL);
  const sub = $derived(err ? 0n : subsidyAt(h));
  const sup = $derived(err ? 0n : supplyAfter(h));
  const share = $derived(err ? 0 : Number(sup) / Number(TOTAL_SUPPLY_SATS));

  const W = 320, H = 140, L = 34, R = 10, T = 10, B = 24;
  const pw = W - L - R, ph = H - T - B;
  const xOf = (v: number) => L + (Math.min(v, xMax) / xMax) * pw;
  const ySup = (sats: number) => T + ph - (sats / 2.1e15) * ph;
  const ySub = (btc: number) => T + ph - (btc / 50) * ph;

  const supPts = $derived.by(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 200; i++) {
      const x = Math.round((i / 200) * xMax);
      pts.push(`${xOf(x).toFixed(1)},${ySup(Number(supplyAfter(x))).toFixed(1)}`);
    }
    return pts.join(" ");
  });
  const subPts = $derived.by(() => {
    const pts: string[] = [];
    for (let e = 0; e * HALVING_INTERVAL <= xMax; e++) {
      const s = Number(subsidyAt(e * HALVING_INTERVAL)) / 1e8;
      pts.push(`${xOf(e * HALVING_INTERVAL).toFixed(1)},${ySub(s).toFixed(1)}`);
      pts.push(`${xOf((e + 1) * HALVING_INTERVAL).toFixed(1)},${ySub(s).toFixed(1)}`);
    }
    return pts.join(" ");
  });
  const yearTicks = $derived(
    wide
      ? [0, 1_000_000, 2_000_000, 3_000_000, 4_000_000, 5_000_000, 6_000_000, 7_000_000]
      : [0, 420_000, 840_000, 1_260_000, 1_680_000, 2_100_000],
  );
  const yr = (x: number) => estimateDate(x).slice(0, 4);
</script>

<div class="sp">
  <div class="sp-ctl">
    <label>
      <span>区块高度</span>
      <span class="sp-row">
        <input type="range" min="0" max={xMax} step="1000" value={err ? NOW.height : Math.min(h, xMax)} oninput={(e) => (hText = e.currentTarget.value)} aria-label="区块高度（滑块）" />
        <input type="number" min="0" max={MAX_HEIGHT} step="1" value={hText} oninput={(e) => (hText = e.currentTarget.value)} aria-label="区块高度" />
      </span>
    </label>
    <div class="sp-btns">
      <button type="button" onclick={() => (hText = String(NOW.height))}>回到现在</button>
      <button type="button" aria-pressed={!wide} onclick={() => (wide = false)}>看到 2048 年前后</button>
      <button type="button" aria-pressed={wide} onclick={() => (wide = true)}>看到 2140 年</button>
    </div>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <table class="sp-res">
      <tbody>
        <tr><th>大约日期</th><td>{estimateDate(h)}{h > NOW.height ? "（按每 10 分钟一块估算）" : ""}</td></tr>
        <tr><th>已经减半</th><td>{Math.min(eraOf(h), 33)} 次</td></tr>
        <tr><th>这个区块的补贴</th><td><b>{formatBtc(sub)}</b> BTC{sub > 0n && sub < 100n ? `（${sub} 聪）` : ""}</td></tr>
        <tr><th>到这一块为止的总发行</th><td><b>{formatBtc(sup)}</b> BTC（上限的 {(share * 100).toFixed(share > 0.999 ? 4 : 2)}%）</td></tr>
      </tbody>
    </table>
  {/if}

  <figure class="sp-fig">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="累计发行量曲线">
      {#each [0, 10.5, 21] as m}
        <line x1={L} x2={W - R} y1={ySup(m * 1e14)} y2={ySup(m * 1e14)} class="grid" />
        <text x={L - 4} y={ySup(m * 1e14) + 3} class="tick" text-anchor="end">{m}</text>
      {/each}
      <polyline class="lsup" points={supPts} />
      {#if NOW.height <= xMax}
        <line x1={xOf(NOW.height)} x2={xOf(NOW.height)} y1={T} y2={T + ph} class="now" />
      {/if}
      {#if !err && h <= xMax}<circle cx={xOf(h)} cy={ySup(Number(sup))} r="3.5" class="cur" />{/if}
      <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
      {#each yearTicks as x}<text x={xOf(x)} y={H - 12} class="tick" text-anchor="middle">{yr(x)}</text>{/each}
      <text x={L + 3} y={T + 8} class="tick">累计发行（百万 BTC）</text>
    </svg>
  </figure>
  <figure class="sp-fig">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每个区块的补贴，阶梯式减半">
      {#each [0, 25, 50] as m}
        <line x1={L} x2={W - R} y1={ySub(m)} y2={ySub(m)} class="grid" />
        <text x={L - 4} y={ySub(m) + 3} class="tick" text-anchor="end">{m}</text>
      {/each}
      <polyline class="lsub" points={subPts} />
      {#if NOW.height <= xMax}
        <line x1={xOf(NOW.height)} x2={xOf(NOW.height)} y1={T} y2={T + ph} class="now" />
        <text x={xOf(NOW.height) + 3} y={T + 18} class="tick nowl">现在（2026-12）</text>
      {/if}
      {#if !err && h <= xMax}<circle cx={xOf(h)} cy={ySub(Number(sub) / 1e8)} r="3.5" class="cur" />{/if}
      <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
      {#each yearTicks as x}<text x={xOf(x)} y={H - 12} class="tick" text-anchor="middle">{yr(x)}</text>{/each}
      <text x={W - R} y={T + 8} class="tick" text-anchor="end">每块补贴（BTC）</text>
    </svg>
    <figcaption>上图：到某一年为止一共发行了多少币，越来越贴近 2100 万的上限。下图：每个区块的补贴，每 210,000 块（约 4 年）减半一次。竖线是现在（区块 {NOW.height.toLocaleString("en-US")}，截至 2026-12）。最后 1 聪的补贴在区块 {LAST_SUBSIDY_HEIGHT.toLocaleString("en-US")}，约 {yr(LAST_SUBSIDY_HEIGHT)} 年。</figcaption>
  </figure>
</div>

<style>
  .sp-ctl { display: flex; flex-direction: column; gap: 0.5em; }
  .sp-ctl label { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .sp-row { display: flex; gap: 0.5em; align-items: center; }
  .sp-row input[type="range"] { flex: 1 1 auto; min-width: 0; accent-color: var(--kb-chain); }
  .sp-row input[type="number"] { width: 7.5em; font-family: var(--sl-font-mono); }
  .sp-btns { display: flex; flex-wrap: wrap; gap: 0.4em; }
  .sp-res { width: 100%; margin: 0.7em 0 0; border-collapse: collapse; font-size: 0.86em; display: table; }
  .sp-res th, .sp-res td { padding: 0.3em 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; vertical-align: top; }
  .sp-res th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; white-space: nowrap; }
  .sp-res td { font-family: var(--sl-font-mono); color: var(--sl-color-white); text-align: right; }
  .sp-res b { color: var(--kb-chain); }
  .sp-fig { margin: 0.6em 0 0; }
  .sp-fig svg { width: 100%; max-width: 560px; height: auto; display: block; margin: 0 auto; }
  .sp-fig figcaption { margin-top: 0.3em; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .lsup { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .lsub { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .now { stroke: var(--sl-color-gray-2); stroke-dasharray: 3 3; stroke-width: 1; }
  .nowl { fill: var(--sl-color-gray-2); }
  .cur { fill: var(--kb-chain); stroke: var(--sl-color-black); stroke-width: 1.5; }
</style>
