<script lang="ts">
  // 静态图（构建时渲染，不需要 client 指令）：几条实数曲线并排。
  import { curvePaths } from "./ecreal";

  type Panel = { a: number; b: number; title: string; note: string; bad?: boolean };
  let { panels, xmin = -3, xmax = 4, ymax = 6 }: { panels: Panel[]; xmin?: number; xmax?: number; ymax?: number } = $props();

  const W = 200, H = 180;
  const sx = W / (xmax - xmin), sy = H / (2 * ymax);
  const X = (x: number) => (x - xmin) * sx;
  const Y = (y: number) => (ymax - y) * sy;
  const d = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(Math.max(-3 * ymax, Math.min(3 * ymax, p.y))).toFixed(1)}`).join("");
  const uid = `cg${Math.random().toString(36).slice(2, 8)}`;
  const ticks = (lo: number, hi: number) => Array.from({ length: Math.floor(hi) - Math.ceil(lo) + 1 }, (_, i) => Math.ceil(lo) + i).filter((t) => t !== 0);
</script>

<div class="cg not-content">
  {#each panels as pnl, i}
    <figure class="cg-panel" class:bad={pnl.bad}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${pnl.title}：${pnl.note}`}>
        <defs><clipPath id={`${uid}-${i}`}><rect x="0" y="0" width={W} height={H} /></clipPath></defs>
        {#each ticks(xmin, xmax) as t}<line x1={X(t)} y1={Y(0) - 3} x2={X(t)} y2={Y(0) + 3} class="tick" />{/each}
        {#each ticks(-ymax, ymax) as t}{#if t % 2 === 0}<line x1={X(0) - 3} y1={Y(t)} x2={X(0) + 3} y2={Y(t)} class="tick" />{/if}{/each}
        <line x1="0" y1={Y(0)} x2={W} y2={Y(0)} class="ax" />
        <line x1={X(0)} y1="0" x2={X(0)} y2={H} class="ax" />
        <g clip-path={`url(#${uid}-${i})`}>
          {#each curvePaths(pnl.a, pnl.b, xmin, xmax + 1) as path}
            <path d={d(path)} class="curve" />
          {/each}
        </g>
        <text x={W - 4} y={Y(0) - 5} class="axl" text-anchor="end">x</text>
        <text x={X(0) + 5} y="11" class="axl">y</text>
      </svg>
      <figcaption><b>{pnl.title}</b><span>{pnl.note}</span></figcaption>
    </figure>
  {/each}
</div>

<style>
  .cg { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 0.8em; margin: 1.5em 0; }
  .cg-panel { margin: 0; min-width: 0; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; padding: 0.5em; background: var(--kb-surface); }
  .cg-panel svg { width: 100%; max-width: 260px; height: auto; display: block; margin: 0 auto; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .tick { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .axl { fill: var(--sl-color-gray-3); font-size: 11px; font-family: var(--sl-font-mono); }
  .curve { fill: none; stroke: var(--kb-def); stroke-width: 2.2; stroke-linejoin: round; }
  .bad .curve { stroke: var(--kb-warn); stroke-dasharray: 5 3; }
  figcaption { margin-top: 0.4em; font-size: 0.85em; text-align: center; color: var(--sl-color-gray-3); line-height: 1.5; }
  figcaption b { display: block; color: var(--sl-color-white); font-weight: 600; font-family: var(--sl-font-mono); font-size: 0.95em; }
</style>
