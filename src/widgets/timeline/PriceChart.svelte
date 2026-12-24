<script lang="ts">
  import { BTC_CLOSES } from "../../data/btc-closes";
  import { layout, markRows, nearest, readout, usd, type Point } from "./timeline";

  const box = { w: 520, h: 300, l: 46, r: 14, t: 24, b: 30 };
  const L = layout(BTC_CLOSES, box), rows = markRows(BTC_CLOSES);
  const ticks = [0, 40_000, 80_000, 120_000];
  const xt = [["2025-01-01", "2025-01"], ["2025-07-01", "2025-07"], ["2026-01-01", "2026-01"], ["2026-07-01", "2026-07"]];
  let hot = $state<Point | null>(null);
  const move = (e: PointerEvent) => {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    hot = nearest(BTC_CLOSES, L, ((e.clientX - r.left) / r.width) * box.w);
  };
</script>

<div class="pc">
  <p class="rd">{hot ? readout(hot) : "把鼠标或手指放在图上，看那几天的收盘价。"}</p>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <svg viewBox={`0 0 ${box.w} ${box.h}`} role="img" aria-label="比特币收盘价与 13 件大事，2024 年 11 月到 2026 年 12 月；下方列表给出每件事的日期和价格" onpointermove={move} onpointerdown={move} onpointerleave={() => (hot = null)}>
    {#each ticks as v}<line class="gr" x1={box.l} x2={box.w - box.r} y1={L.y(v)} y2={L.y(v)} /><text class="ax" x={box.l - 6} y={L.y(v) + 4} text-anchor="end">{v ? `${v / 10_000} 万` : "0"}</text>{/each}
    {#each xt as [d, t]}<text class="ax" x={L.x(d)} y={box.h - 10} text-anchor="middle">{t}</text>{/each}
    <path class="ln" d={L.path} />
    {#if hot}<line class="hv" x1={L.x(hot[0])} x2={L.x(hot[0])} y1={box.t} y2={box.h - box.b} /><circle class="hd" cx={L.x(hot[0])} cy={L.y(hot[1])} r="4.5" />{/if}
    {#each rows as r}
      {@const b = L.badge(r)}
      <line class="st" x1={L.x(r.date)} y1={L.y(r.close)} x2={b.x} y2={b.y} />
      <circle class="dot" cx={L.x(r.date)} cy={L.y(r.close)} r="3.5" />
      <circle class="bg" cx={b.x} cy={b.y} r="10" /><text class="no" x={b.x} y={b.y + 4.5} text-anchor="middle">{r.n}</text>
    {/each}
  </svg>
  <ol>
    {#each rows as r}<li><span class="n">{r.n}</span><span class="d">{r.date}</span><span class="t">{r.label}</span><span class="v">{usd(r.close)}</span></li>{/each}
  </ol>
  <p class="ft">点落在当日收盘价上（美元，UTC），不是盘中最高最低价。来源：币安现货公开日线；为了画得清楚，每周只取一个点，外加标注的那几天。纵轴从 0 开始。</p>
</div>

<style>
  .pc p { margin: 0; }
  .rd { min-height: 1.7em; font-size: 0.84em; color: var(--sl-color-gray-1); font-variant-numeric: tabular-nums; }
  svg { display: block; width: 100%; max-width: 640px; height: auto; margin: 0 auto; touch-action: pan-y; }
  .gr { stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .ax { fill: var(--sl-color-gray-3); font-size: 13px; }
  .ln { fill: none; stroke: var(--kb-chain); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .st { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .dot { fill: var(--kb-chain); stroke: var(--kb-surface); stroke-width: 1.5; }
  .bg { fill: var(--kb-surface-2); stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .no { fill: var(--sl-color-white); font-size: 13px; font-weight: 600; }
  .hv { stroke: var(--sl-color-gray-3); stroke-dasharray: 3 3; }
  .hd { fill: var(--sl-color-white); stroke: var(--kb-chain); stroke-width: 2; }
  ol { list-style: none; margin: 0.6em 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(17em, 1fr)); gap: 0 1.6em; }
  li { display: grid; grid-template-columns: 1.6em 6em minmax(0, 1fr) auto; gap: 0.4em; margin: 0; padding: 0.2em 0; font-size: 0.82em; line-height: 1.5; border-bottom: 1px solid var(--sl-color-gray-5); color: var(--sl-color-gray-1); }
  .n { font-weight: 600; color: var(--sl-color-white); }
  .d, .v { font-variant-numeric: tabular-nums; }
  .d { color: var(--sl-color-gray-3); }
  .v { color: var(--sl-color-white); }
  .pc .ft { margin-top: 0.7em; font-size: 0.78em; line-height: 1.7; color: var(--sl-color-gray-3); }
</style>
