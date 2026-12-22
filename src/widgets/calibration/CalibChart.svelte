<script lang="ts">
  import { wilson, type Bin } from "./calibration";
  let { bins, label }: { bins: Bin[]; label: string } = $props();
  const W = 330, H = 300, PL = 38, PR = 20, PT = 10, PB = 34;
  const sx = (v: number) => PL + v * (W - PL - PR);
  const sy = (v: number) => PT + (1 - v) * (H - PT - PB);
  const used = $derived(bins.filter((b) => b.n > 0).map((b) => ({ ...b, ...(({ lo, hi }) => ({ wl: lo, wh: hi }))(wilson(b.wins, b.n)) })));
  const off = (b: { wl: number; wh: number; meanPrice: number }) => b.meanPrice < b.wl || b.meanPrice > b.wh;
</script>

<svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
  {#each [0, 0.2, 0.4, 0.6, 0.8, 1] as g}
    <line x1={sx(0)} x2={sx(1)} y1={sy(g)} y2={sy(g)} class="grid" />
    <text x={PL - 4} y={sy(g) + 3} text-anchor="end" class="lab">{Math.round(g * 100)}%</text>
    <text x={sx(g)} y={H - 20} text-anchor="middle" class="lab">{Math.round(g * 100)}%</text>
  {/each}
  <line x1={sx(0)} y1={sy(0)} x2={sx(1)} y2={sy(1)} class="diag" />
  {#each used as b}
    <g class:off={off(b)}>
      <line x1={sx(b.meanPrice)} x2={sx(b.meanPrice)} y1={sy(b.wl)} y2={sy(b.wh)} class="err" />
      <line x1={sx(b.meanPrice) - 4} x2={sx(b.meanPrice) + 4} y1={sy(b.wl)} y2={sy(b.wl)} class="err" />
      <line x1={sx(b.meanPrice) - 4} x2={sx(b.meanPrice) + 4} y1={sy(b.wh)} y2={sy(b.wh)} class="err" />
      <circle cx={sx(b.meanPrice)} cy={sy(b.freq)} r="4" />
    </g>
  {/each}
  <text x={(W + PL) / 2} y={H - 5} text-anchor="middle" class="lab">横轴：价格　纵轴：实际发生的比例</text>
</svg>

<style>
  svg { width: 100%; max-width: 25em; height: auto; display: block; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .diag { stroke: var(--kb-chain); stroke-width: 1.8; stroke-dasharray: 6 4; }
  .lab { font-size: 10px; fill: var(--sl-color-gray-2); }
  .err { stroke: var(--kb-def); stroke-width: 1.5; }
  circle { fill: var(--kb-def); }
  .off .err { stroke: var(--kb-warn); }
  .off circle { fill: var(--kb-warn); }
</style>
