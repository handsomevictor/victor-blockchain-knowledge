<script lang="ts">
  import { borrowRate, supplyRate, kinkPoints, rateFromPoints, validateKink, validatePoints, accrue, parseNum, PRESETS, type Point } from "./ratecurve";

  let presetId = $state<string>("custom");
  let baseText = $state("0");
  let kinkText = $state("90");
  let s1Text = $state("4");
  let s2Text = $state("60");
  let rfText = $state("10");
  let uPct = $state(80);
  let fixedPoints = $state<Point[] | null>(null); // 选了多点曲线预设时用

  const pb = $derived(parseNum(baseText, 0, 100, "基础利率"));
  const pk = $derived(parseNum(kinkText, 0.1, 100, "拐点利用率"));
  const p1 = $derived(parseNum(s1Text, 0, 1000, "斜率 1"));
  const p2 = $derived(parseNum(s2Text, 0, 10000, "斜率 2"));
  const pr = $derived(parseNum(rfText, 0, 100, "储备因子"));

  const kink = $derived(
    pb.ok && pk.ok && p1.ok && p2.ok ? { base: pb.value / 100, kink: pk.value / 100, slope1: p1.value / 100, slope2: p2.value / 100 } : null,
  );
  const err = $derived.by(() => {
    if (!pr.ok) return pr.error;
    if (fixedPoints) return validatePoints(fixedPoints);
    for (const p of [pb, pk, p1, p2]) if (!p.ok) return p.error;
    return kink ? validateKink(kink) : "参数有误。";
  });
  const points = $derived<Point[]>(fixedPoints ?? (kink && !err ? kinkPoints(kink) : [{ u: 0, r: 0 }, { u: 1, r: 0 }]));
  const rf = $derived(pr.ok ? pr.value / 100 : 0);
  const u = $derived(uPct / 100);
  const b = $derived(fixedPoints ? rateFromPoints(points, u) : kink ? borrowRate(kink, u) : 0);
  const s = $derived(supplyRate(b, u, rf));
  const kinkU = $derived.by(() => {
    // 斜率变化最大的那个点，当作“拐点”标出来
    let best = -1, at = -1;
    for (let i = 1; i < points.length - 1; i++) {
      const left = (points[i].r - points[i - 1].r) / (points[i].u - points[i - 1].u);
      const right = (points[i + 1].r - points[i].r) / (points[i + 1].u - points[i].u);
      if (right - left > best) { best = right - left; at = points[i].u; }
    }
    return at;
  });

  const POOL = 100_000_000;
  const borrowed = $derived(POOL * u);
  const paid = $derived(borrowed * b);
  const toReserve = $derived(paid * rf);
  const toDepositors = $derived(paid - toReserve);
  const preset = $derived(PRESETS.find((p) => p.id === presetId));

  function choose(id: string) {
    presetId = id;
    const p = PRESETS.find((x) => x.id === id);
    if (!p) { fixedPoints = null; return; }
    rfText = String(+(p.reserveFactor * 100).toFixed(4));
    if (p.kink) {
      fixedPoints = null;
      baseText = String(+(p.kink.base * 100).toFixed(4));
      kinkText = String(+(p.kink.kink * 100).toFixed(4));
      s1Text = String(+(p.kink.slope1 * 100).toFixed(4));
      s2Text = String(+(p.kink.slope2 * 100).toFixed(4));
    } else {
      fixedPoints = p.points;
    }
  }
  function custom() {
    presetId = "custom";
    fixedPoints = null;
  }

  const pct = (x: number, d = 2) => (x * 100).toFixed(d) + "%";
  const usd = (x: number) => Math.round(x).toLocaleString("en-US");

  // 图：横轴利用率 0–100%，纵轴利率
  const W = 320, H = 188, L = 36, R = 14, T = 12, B = 32;
  const yMax = $derived(Math.max(0.05, ...points.map((p) => p.r)) * 1.08);
  const sx = (x: number) => L + x * (W - L - R);
  const sy = (r: number) => T + (1 - r / yMax) * (H - T - B);
  const borrowPts = $derived(points.map((p) => `${sx(p.u).toFixed(1)},${sy(p.r).toFixed(1)}`).join(" "));
  const supplyPts = $derived(
    Array.from({ length: 101 }, (_, i) => {
      const x = i / 100;
      const br = fixedPoints ? rateFromPoints(points, x) : kink ? borrowRate(kink, x) : 0;
      return `${sx(x).toFixed(1)},${sy(supplyRate(br, x, rf)).toFixed(1)}`;
    }).join(" "),
  );
  const ticks = $derived.by(() => {
    const step = yMax > 2 ? 0.5 : yMax > 0.8 ? 0.2 : yMax > 0.3 ? 0.1 : yMax > 0.12 ? 0.05 : 0.02;
    const out: number[] = [];
    for (let v = 0; v <= yMax + 1e-9; v += step) out.push(+v.toFixed(4));
    return out;
  });
</script>

<div class="rc">
  <div class="rc-row" role="group" aria-label="参数预设">
    <span class="rc-lab">参数</span>
    <button type="button" class:on={presetId === "custom"} aria-pressed={presetId === "custom"} onclick={custom}>自己调</button>
    {#each PRESETS as p}
      <button type="button" class:on={presetId === p.id} aria-pressed={presetId === p.id} onclick={() => choose(p.id)}>{p.label}</button>
    {/each}
  </div>

  {#if fixedPoints}
    <p class="rc-pts">这条曲线由 {fixedPoints.length} 个点连成：{#each fixedPoints as p, i}<span class="nw">{pct(p.u, 0)} → {pct(p.r, 1)}</span>{i < fixedPoints.length - 1 ? "；" : ""}{/each}。想自己改参数，点“自己调”。</p>
  {:else}
    <div class="rc-ctl">
      <label>基础利率（%）<input type="text" inputmode="decimal" value={baseText} oninput={(e) => { baseText = e.currentTarget.value; presetId = "custom"; }} aria-invalid={!pb.ok} /></label>
      <label>拐点利用率 U*（%）<input type="text" inputmode="decimal" value={kinkText} oninput={(e) => { kinkText = e.currentTarget.value; presetId = "custom"; }} aria-invalid={!pk.ok} /></label>
      <label>斜率 1（%）<input type="text" inputmode="decimal" value={s1Text} oninput={(e) => { s1Text = e.currentTarget.value; presetId = "custom"; }} aria-invalid={!p1.ok} /></label>
      <label>斜率 2（%）<input type="text" inputmode="decimal" value={s2Text} oninput={(e) => { s2Text = e.currentTarget.value; presetId = "custom"; }} aria-invalid={!p2.ok} /></label>
    </div>
  {/if}
  <div class="rc-ctl">
    <label>储备因子（%）<input type="text" inputmode="decimal" value={rfText} oninput={(e) => (rfText = e.currentTarget.value)} aria-invalid={!pr.ok} /></label>
    <label class="rc-slider">利用率 U = <b>{uPct.toFixed(1)}%</b>
      <input type="range" min="0" max="100" step="0.5" bind:value={uPct} aria-label="利用率" />
    </label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="rc-grid">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="借款利率与存款利率随利用率变化的曲线">
        {#each ticks as t}
          <line x1={L} y1={sy(t)} x2={W - R} y2={sy(t)} class="grid" />
          <text x={L - 4} y={sy(t) + 3.5} class="lab" text-anchor="end">{Math.round(t * 100)}%</text>
        {/each}
        <line x1={L} y1={H - B} x2={W - R} y2={H - B} class="ax" />
        {#each [0, 0.25, 0.5, 0.75, 1] as x}
          <text x={sx(x)} y={H - B + 12} class="lab" text-anchor={x === 1 ? "end" : x === 0 ? "start" : "middle"}>{x * 100}%</text>
        {/each}
        {#if kinkU > 0}
          <line x1={sx(kinkU)} y1={T} x2={sx(kinkU)} y2={H - B} class="kink" />
          <text x={sx(kinkU) - 3} y={T + 9} class="lab" text-anchor="end">拐点 {pct(kinkU, 0)}</text>
        {/if}
        <polyline points={supplyPts} class="sup" />
        <polyline points={borrowPts} class="bor" />
        <line x1={sx(u)} y1={T} x2={sx(u)} y2={H - B} class="cur" />
        <circle cx={sx(u)} cy={sy(b)} r="4" class="dot-b" />
        <circle cx={sx(u)} cy={sy(s)} r="4" class="dot-s" />
        <text x={L + (W - L - R) / 2} y={H - 3} class="lab" text-anchor="middle">利用率 U</text>
      </svg>
      <div class="rc-out">
        <div class="rc-line"><span>借款利率（年化）</span><b class="bor-t">{pct(b)}</b></div>
        <div class="rc-line"><span>存款利率（年化）</span><b class="sup-t">{pct(s)}</b></div>
        <div class="rc-formula">存款利率 = 借款利率 × U × (1 − 储备因子)<br />= {pct(b)} × {pct(u, 1)} × (1 − {pct(rf, 1)}) = <b>{pct(s)}</b></div>
        <div class="rc-line sub"><span>假设池子存入</span><b>{usd(POOL)} USDC</b></div>
        <div class="rc-line sub"><span>借出（U × 存入）</span><b>{usd(borrowed)}</b></div>
        <div class="rc-line sub"><span>还能取走的现金</span><b class:neg={u >= 0.995}>{usd(POOL - borrowed)}</b></div>
        <div class="rc-line sub"><span>借款人一年付息</span><b>{usd(paid)}</b></div>
        <div class="rc-line sub"><span>→ 存款人</span><b>{usd(toDepositors)}</b></div>
        <div class="rc-line sub"><span>→ 协议储备</span><b>{usd(toReserve)}</b></div>
        <div class="rc-line sub"><span>存 1,000 USDC 一年后（按秒复利）</span><b>{(1000 * accrue(s, 31_536_000)).toFixed(2)}</b></div>
      </div>
    </div>
    <p class="rc-legend"><span class="k bor"></span>借款利率　<span class="k sup"></span>存款利率　<span class="k cur"></span>当前利用率</p>
    <p class="rc-res" aria-live="polite">
      {#if rf >= 1}
        <b>储备因子 100%：</b>借款人付的利息全部进协议储备，存款人一分利息也拿不到，存款利率为 0。真有这样设的：本书 2026-12-22 从 Aave 官方接口读到，以太坊核心市场 wstETH、rETH、CRV 等十几种资产的储备因子是 100%：这些资产存进去主要是当抵押品，有人借它们时付的利息全部归协议。
      {:else if u >= 0.995}
        <b class="neg">池子几乎被借空：</b>存款人想取钱也取不出来（现金只剩 {usd(POOL - borrowed)}）。这时借款利率在最高点 {pct(b)}，逼借款人还钱、吸引新存款，直到利用率回落。
      {:else if kinkU > 0 && u > kinkU}
        利用率已越过拐点 {pct(kinkU, 0)}：再多借 1 个百分点，借款利率就涨得比拐点前快得多。陡坡的作用是把利用率推回拐点附近，给存款人留出能随时取走的现金。
      {:else}
        利用率在拐点以下，利率随 U 缓慢上升。借出去的越多，存款人分到的利息越多（存款利率里有一个 U），但池子里留着的现金也越少。
      {/if}
    </p>
    {#if preset}<p class="rc-foot">预设出处：{preset.source}（截至 {preset.asOf}）。参数会被治理或风险管理方随时调整，以协议界面为准。</p>{/if}
  {/if}
  <p class="rc-foot">简化：利率按年化单利显示（APR）；真实协议按秒或按 slot 复利，界面上的 APY 会略高一点。池子规模是虚构的。</p>
</div>

<style>
  .rc-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .rc-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .rc-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .rc-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .rc-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.5em; }
  .rc-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .rc-ctl input[type="text"] { width: 7.5em; font-family: var(--sl-font-mono); }
  .rc-slider { flex: 1 1 14em; min-width: 0; }
  .rc-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .rc-slider input { width: 100%; }
  .rc-pts { font-size: 0.8em; color: var(--sl-color-gray-2); margin: 0 0 0.5em; }
  .nw { white-space: nowrap; font-family: var(--sl-font-mono); }
  .rc-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .rc-grid svg { flex: 1 1 16em; min-width: 0; max-width: 26em; width: 100%; height: auto; }
  .rc-out { flex: 1 1 15em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .rc-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.85em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .rc-line.sub { font-size: 0.78em; }
  .rc-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .rc-line b.bor-t { color: var(--kb-warn); }
  .rc-line b.sup-t { color: var(--kb-def); }
  .rc-formula { font-size: 0.78em; color: var(--sl-color-gray-2); margin: 0.3em 0 0.4em; padding: 0.3em 0.45em; background: var(--kb-surface-2); border-radius: 6px; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .rc-formula b { color: var(--kb-def); }
  .neg { color: var(--kb-warn) !important; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .kink { stroke: var(--kb-chain); stroke-width: 1; stroke-dasharray: 4 3; }
  .cur { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .bor { fill: none; stroke: var(--kb-warn); stroke-width: 2.2; }
  .sup { fill: none; stroke: var(--kb-def); stroke-width: 2.2; }
  .dot-b { fill: var(--kb-warn); }
  .dot-s { fill: var(--kb-def); }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .rc-legend { margin: 0.2em 0 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .k { display: inline-block; width: 1.2em; height: 0.25em; vertical-align: middle; margin-right: 0.3em; }
  .k.bor { background: var(--kb-warn); }
  .k.sup { background: var(--kb-def); }
  .k.cur { background: var(--sl-color-gray-3); }
  .rc-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .rc-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
