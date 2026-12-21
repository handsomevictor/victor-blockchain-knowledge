<script lang="ts">
  import { SCENARIOS, simulate, customScenario, validateCustom, type HashrateFn } from "./retarget";

  const N_PERIODS = 26; // 约一年
  let pick = $state("ban");
  let multText = $state("10");
  let dayText = $state("30");
  let seed = $state(1);

  const num = (t: string) => (t.trim() === "" ? Number.NaN : Number(t));
  const mult = $derived(num(multText));
  const day = $derived(num(dayText));
  const err = $derived(pick === "custom" ? validateCustom(mult, day) : null);

  const scenario = $derived(SCENARIOS.find((s) => s.id === pick));
  const fn: HashrateFn | null = $derived(pick === "custom" ? (err ? null : customScenario(mult, day)) : scenario!.hashrate);
  const sim = $derived(fn ? simulate(fn, seed, N_PERIODS) : null);

  const totalDays = $derived(sim ? sim.periods[sim.periods.length - 1].end / 86400 : 1);
  const biggestDown = $derived(sim ? Math.min(...sim.periods.map((p) => p.next.factor)) : 1);
  const biggestUp = $derived(sim ? Math.max(...sim.periods.map((p) => p.next.factor)) : 1);
  const nClamped = $derived(sim ? sim.periods.filter((p) => p.next.clamped).length : 0);
  const slowest = $derived(sim ? Math.max(...sim.periods.map((p) => p.avgSpacing)) / 60 : 0);
  const fastest = $derived(sim ? Math.min(...sim.periods.map((p) => p.avgSpacing)) / 60 : 0);

  // 图的几何（两张图共用横轴：天）
  const W = 320, H = 150, L = 30, R = 8, T = 10, B = 24;
  const pw = W - L - R, ph = H - T - B;
  const xOf = (dd: number) => L + (dd / totalDays) * pw;
  const Y1MAX = 30; // 分钟
  const y1 = (m: number) => T + ph - (Math.min(m, Y1MAX) / Y1MAX) * ph;
  const y2max = $derived(sim ? Math.max(1.2, ...sim.periods.map((p) => Math.max(p.hashrate, p.difficulty, p.next.difficulty))) * 1.08 : 2);
  const y2 = (v: number) => T + ph - (v / y2max) * ph;
  const y2Ticks = $derived.by(() => {
    const step = y2max <= 2.2 ? 0.5 : y2max <= 5 ? 1 : y2max <= 12 ? 2 : 5;
    const out: number[] = [];
    for (let v = 0; v <= y2max + 1e-9; v += step) out.push(+v.toFixed(1));
    return out;
  });
  const xTicks = $derived.by(() => {
    const step = totalDays > 250 ? 60 : totalDays > 120 ? 30 : 15;
    const out: number[] = [];
    for (let x = 0; x <= totalDays; x += step) out.push(x);
    return out;
  });
  const pct = (f: number) => `${f >= 1 ? "+" : "−"}${Math.abs((f - 1) * 100).toFixed(1)}%`;

  // 算力曲线：按天取样
  const hashPts = $derived.by(() => {
    if (!fn) return "";
    const pts: string[] = [];
    const n = 200;
    for (let i = 0; i <= n; i++) {
      const dd = (i / n) * totalDays;
      pts.push(`${xOf(dd).toFixed(1)},${y2(fn(dd)).toFixed(1)}`);
    }
    return pts.join(" ");
  });
  const diffPts = $derived.by(() => {
    if (!sim) return "";
    const pts: string[] = [];
    for (const p of sim.periods) {
      pts.push(`${xOf(p.start / 86400).toFixed(1)},${y2(p.difficulty).toFixed(1)}`);
      pts.push(`${xOf(p.end / 86400).toFixed(1)},${y2(p.difficulty).toFixed(1)}`);
    }
    return pts.join(" ");
  });
</script>

<div class="rt">
  <div class="rt-row" role="group" aria-label="算力变化情景">
    {#each SCENARIOS as s}
      <button type="button" aria-pressed={pick === s.id} onclick={() => (pick = s.id)}>{s.label}</button>
    {/each}
    <button type="button" aria-pressed={pick === "custom"} onclick={() => (pick = "custom")}>自定义突变</button>
  </div>

  {#if pick === "custom"}
    <div class="rt-ctl">
      <label>第几天发生<input type="number" min="0" max="300" step="1" value={dayText} oninput={(e) => (dayText = e.currentTarget.value)} /></label>
      <label>算力变成原来的几倍<input type="number" min="0.1" max="10" step="0.1" value={multText} oninput={(e) => (multText = e.currentTarget.value)} /></label>
    </div>
    <p class="rt-desc">第 {Number.isFinite(day) ? day : "?"} 天起，全网算力突然变成原来的 {Number.isFinite(mult) ? mult : "?"} 倍。试试 10 倍或 0.1 倍，看 ×4 / ÷4 的上限怎样起作用。</p>
  {:else}
    <p class="rt-desc">{scenario?.desc}</p>
  {/if}
  <div class="rt-row">
    <button type="button" onclick={() => (seed = seed + 1)}>换一组随机运气</button>
    <span class="rt-k">运气 #{seed}：每个区块的间隔都是随机抽的</span>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if sim}
    <figure class="rt-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每天的平均出块时间">
        {#each [0, 10, 20, 30] as m}
          <line x1={L} x2={W - R} y1={y1(m)} y2={y1(m)} class:ref={m === 10} class="grid" />
          <text x={L - 4} y={y1(m) + 3} class="tick" text-anchor="end">{m}</text>
        {/each}
        {#each sim.periods as p}
          <line x1={xOf(p.end / 86400)} x2={xOf(p.end / 86400)} y1={T} y2={T + ph} class="adj" class:clamp={p.next.clamped} />
        {/each}
        {#each sim.days as dd}
          <circle cx={xOf(dd.day + 0.5)} cy={y1(dd.avgSpacing / 60)} r="1.4" class="dot" />
        {/each}
        <polyline class="pline" points={sim.periods.flatMap((p) => [`${xOf(p.start / 86400)},${y1(p.avgSpacing / 60)}`, `${xOf(p.end / 86400)},${y1(p.avgSpacing / 60)}`]).join(" ")} />
        {#each sim.periods as p}
          <rect x={xOf(p.start / 86400)} y={T} width={Math.max(1, xOf(p.end / 86400) - xOf(p.start / 86400))} height={ph} class="hit"><title>第 {p.index + 1} 个周期（第 {Math.round(p.start / 86400)}–{Math.round(p.end / 86400)} 天）：平均 {(p.avgSpacing / 60).toFixed(1)} 分钟一块；结束时难度 {pct(p.next.factor)}{p.next.clamped ? "（碰到上限）" : ""}</title></rect>
        {/each}
        <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
        {#each xTicks as x}<text x={xOf(x)} y={H - 10} class="tick" text-anchor="middle">{x}</text>{/each}
        <text x={W - R} y={H - 1} class="tick" text-anchor="end">天</text>
        <text x={L + 3} y={T + 8} class="tick" text-anchor="start">分钟/块</text>
      </svg>
      <figcaption><span class="sw dot"></span>每天的平均出块时间　<span class="sw pline"></span>每 2016 块的平均　<span class="sw ref"></span>目标 10 分钟　竖线 = 一次难度调整{nClamped > 0 ? "（红色 = 碰到 ×4/÷4 上限）" : ""}。超过 30 分钟的点画在顶边。</figcaption>
    </figure>

    <figure class="rt-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="全网算力与难度">
        {#each y2Ticks as v}
          <line x1={L} x2={W - R} y1={y2(v)} y2={y2(v)} class="grid" />
          <text x={L - 4} y={y2(v) + 3} class="tick" text-anchor="end">{v}</text>
        {/each}
        <polyline class="hline" points={hashPts} />
        <polyline class="dline" points={diffPts} />
        <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
        {#each xTicks as x}<text x={xOf(x)} y={H - 10} class="tick" text-anchor="middle">{x}</text>{/each}
        <text x={W - R} y={H - 1} class="tick" text-anchor="end">天</text>
        <text x={L + 3} y={T + 8} class="tick" text-anchor="start">相对值（开始时 = 1）</text>
      </svg>
      <figcaption><span class="sw hline"></span>全网算力　<span class="sw dline"></span>难度（每 2016 块才跳一次）。难度追的就是算力：两条线重合时，正好 10 分钟一块。</figcaption>
    </figure>

    <p class="rt-sum" aria-live="polite">
      模拟了 {N_PERIODS} 个周期（{N_PERIODS} × 2016 = {(N_PERIODS * 2016).toLocaleString("en-US")} 块，用了约 {Math.round(totalDays)} 天）。
      最慢的周期平均 <b>{slowest.toFixed(1)}</b> 分钟一块，最快 <b>{fastest.toFixed(1)}</b> 分钟；
      最大一次下调 <b>{pct(biggestDown)}</b>，最大一次上调 <b>{pct(biggestUp)}</b>{nClamped > 0 ? `，有 ${nClamped} 次碰到 ×4 / ÷4 上限` : ""}。
    </p>
  {/if}
</div>

<style>
  .rt-row { display: flex; flex-wrap: wrap; gap: 0.4em 0.6em; align-items: center; margin-bottom: 0.5em; }
  .rt-k { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .rt-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .rt-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .rt-ctl input { width: 6em; font-family: var(--sl-font-mono); }
  .rt-desc { margin: 0.2em 0 0.6em; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .rt-fig { margin: 0.6em 0 0; }
  .rt-fig svg { width: 100%; max-width: 560px; height: auto; display: block; margin: 0 auto; }
  .rt-fig figcaption { margin-top: 0.3em; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .grid.ref { stroke: var(--sl-color-gray-2); stroke-dasharray: 3 3; stroke-width: 1; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .adj { stroke: var(--sl-color-gray-5); stroke-width: 0.8; }
  .adj.clamp { stroke: var(--kb-warn); stroke-width: 1.2; }
  .dot { fill: var(--kb-def); opacity: 0.55; }
  .pline { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .hline { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .dline { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .hit { fill: transparent; }
  .sw { display: inline-block; width: 1em; height: 0; margin-right: 0.3em; vertical-align: 0.25em; border-top: 2px solid; }
  .sw.dot { width: 0.5em; height: 0.5em; border: none; border-radius: 50%; background: var(--kb-def); vertical-align: 0.05em; }
  .sw.pline, .sw.dline { border-color: var(--kb-chain); }
  .sw.hline { border-color: var(--kb-def); }
  .sw.ref { border-top: 1px dashed var(--sl-color-gray-2); }
  .rt-sum { margin: 0.7em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.88em; color: var(--sl-color-gray-2); }
  .rt-sum b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
