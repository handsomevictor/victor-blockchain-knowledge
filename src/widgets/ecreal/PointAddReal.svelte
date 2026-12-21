<script lang="ts">
  import { curvePaths, pointAt, nearestPoint, addReal, isSingular, realRoots, f, type RP } from "./ecreal";

  let { initialA = 0, initialB = 7 }: { initialA?: number; initialB?: number } = $props();

  // 画面范围（数据坐标）与 SVG 尺寸。横纵比例不同，但切线、交点等几何关系不受影响。
  const XMIN = -4, XMAX = 6, YMAX = 12;
  const W = 360, H = 320;
  const SX = W / (XMAX - XMIN), SY = H / (2 * YMAX);
  const X = (x: number) => (x - XMIN) * SX;
  const Y = (y: number) => (YMAX - y) * SY;
  const uid = `pa${Math.random().toString(36).slice(2, 8)}`;

  type Sel = { x: number; sign: 1 | -1 };
  let a = $state(initialA);
  let b = $state(initialB);
  let P: Sel = $state({ x: -1, sign: 1 });
  let Q: Sel | "O" = $state({ x: 2, sign: 1 });
  let active: "P" | "Q" = $state("Q");

  const singular = $derived(isSingular(a, b));
  const paths = $derived(curvePaths(a, b, XMIN, XMAX + 1));

  // 改了 a、b 之后，把 P、Q 挪回曲线上（x 不在曲线上时，就近找一个合法的 x）
  function snap(s: Sel): Sel {
    if (pointAt(s.x, s.sign, a, b)) return s;
    const n = nearestPoint(s.x, 0, a, b, XMIN, XMAX, 1, 0);
    return { x: Math.round(n.x * 1000) / 1000, sign: s.sign };
  }
  $effect(() => {
    void a; void b;
    const np = snap(P);
    if (np.x !== P.x) P = np;
    if (Q !== "O") { const nq = snap(Q); if (nq.x !== Q.x) Q = nq; }
  });

  const toPt = (s: Sel): RP => pointAt(s.x, s.sign, a, b) ?? { x: s.x, y: 0 };
  const Pp = $derived(toPt(P));
  const Qp = $derived(Q === "O" ? null : toPt(Q));
  const res = $derived(addReal(Pp, Qp, a, 1e-9));
  const inView = (p: RP | null | undefined) => !!p && p.x >= XMIN && p.x <= XMAX && Math.abs(p.y) <= YMAX;

  const fmt = (v: number) => {
    const r = Math.round(v * 1000) / 1000;
    const s = (Object.is(r, -0) ? 0 : r).toString();
    return s.replace("-", "−");
  };
  const pt = (p: RP | null) => (p ? `(${fmt(p.x)}, ${fmt(p.y)})` : "O");
  const signed = (v: number) => (v < 0 ? `− ${fmt(-v)}` : `+ ${fmt(v)}`);
  const eq = $derived(`y² = x³${a === 0 ? "" : ` ${signed(a)}x`}${b === 0 ? "" : ` ${signed(b)}`}`);

  // 直线：从画面左边画到右边，交给 clipPath 裁掉画面外的部分
  const line = $derived.by(() => {
    if (singular || !Pp) return null;
    if (res.kind === "vertical") return { x1: X(Pp.x), y1: 0, x2: X(Pp.x), y2: H };
    if ((res.kind === "chord" || res.kind === "tangent") && res.lambda !== undefined) {
      const yAt = (x: number) => res.lambda! * (x - Pp.x) + Pp.y;
      return { x1: X(XMIN), y1: Y(yAt(XMIN)), x2: X(XMAX), y2: Y(yAt(XMAX)) };
    }
    return null;
  });

  // ---- 交互：点（或拖）画面，把当前选中的点挪到最近的曲线点 ----
  let svgEl: SVGSVGElement | undefined = $state();
  function toData(e: PointerEvent | MouseEvent) {
    const r = svgEl!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W, py = ((e.clientY - r.top) / r.height) * H;
    return { x: XMIN + px / SX, y: YMAX - py / SY };
  }
  function moveTo(which: "P" | "Q", e: PointerEvent | MouseEvent) {
    if (singular) return;
    const d = toData(e);
    const n = nearestPoint(d.x, d.y, a, b, XMIN, XMAX, SX, SY);
    const s = { x: n.x, sign: n.sign };
    if (which === "P") P = s; else Q = s;
  }
  let dragging: "P" | "Q" | null = $state(null);
  function startDrag(which: "P" | "Q", e: PointerEvent) {
    e.stopPropagation();
    active = which;
    dragging = which;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function onMove(e: PointerEvent) { if (dragging) moveTo(dragging, e); }
  function endDrag() { dragging = null; }
  function onBgClick(e: MouseEvent) { if (!dragging) moveTo(active, e); }

  function preset(na: number, nb: number, p?: Sel, q?: Sel) {
    a = na; b = nb;
    if (p) P = p;
    if (q) Q = q;
  }
  const textbook = () => preset(0, 17, { x: -2, sign: 1 }, { x: -1, sign: 1 });
  const roots = $derived(realRoots(a, b));
</script>

<div class="pa">
  <div class="pa-ctrl">
    <label><span>a = <b>{fmt(a)}</b></span><input type="range" min="-6" max="4" step="0.5" bind:value={a} aria-label="参数 a" /></label>
    <label><span>b = <b>{fmt(b)}</b></span><input type="range" min="-4" max="18" step="0.5" bind:value={b} aria-label="参数 b" /></label>
  </div>
  <div class="pa-row">
    <span class="pa-k">曲线：</span>
    <button type="button" onclick={() => preset(0, 7, { x: -1, sign: 1 }, { x: 2, sign: 1 })} aria-pressed={a === 0 && b === 7}>比特币 a=0, b=7</button>
    <button type="button" onclick={textbook} aria-pressed={a === 0 && b === 17}>正文例子 b=17</button>
    <button type="button" onclick={() => preset(-3, 1, { x: -1, sign: 1 }, { x: 2.5, sign: 1 })} aria-pressed={a === -3 && b === 1}>两段 a=−3, b=1</button>
  </div>

  <p class="pa-eq">{eq}</p>

  {#if singular}
    <p class="pa-msg bad" role="alert">4a³ + 27b² = 0：这条曲线有尖点或自交点，不算椭圆曲线，点加法在那里会出问题。请换一组 a、b。</p>
  {/if}

  <div class="pa-main">
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <svg bind:this={svgEl} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`曲线 ${eq} 上的点加法：P、Q 连线交曲线于第三点，翻转得到 P + Q`}
      onclick={onBgClick} onpointermove={onMove} onpointerup={endDrag} onpointercancel={endDrag}>
      <defs><clipPath id={uid}><rect x="0" y="0" width={W} height={H} /></clipPath></defs>
      <line x1="0" y1={Y(0)} x2={W} y2={Y(0)} class="ax" />
      <line x1={X(0)} y1="0" x2={X(0)} y2={H} class="ax" />
      {#each [-2, 2, 4] as t}<line x1={X(t)} y1={Y(0) - 3} x2={X(t)} y2={Y(0) + 3} class="ax" /><text x={X(t)} y={Y(0) + 14} class="tk">{t}</text>{/each}
      {#each [-10, -5, 5, 10] as t}<line x1={X(0) - 3} y1={Y(t)} x2={X(0) + 3} y2={Y(t)} class="ax" /><text x={X(0) - 6} y={Y(t) + 4} class="tk" text-anchor="end">{t}</text>{/each}
      <g clip-path={`url(#${uid})`}>
        {#each paths as path}
          <path d={path.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(Math.max(-3 * YMAX, Math.min(3 * YMAX, p.y))).toFixed(1)}`).join("")} class="curve" class:bad={singular} />
        {/each}
        {#if !singular}
          {#if line}<line {...line} class="ln" />{/if}
          {#if res.third && res.sum && inView(res.third)}
            <line x1={X(res.third.x)} y1={Y(res.third.y)} x2={X(res.sum.x)} y2={Y(res.sum.y)} class="flip" />
            <circle cx={X(res.third.x)} cy={Y(res.third.y)} r="5" class="third" />
          {/if}
          {#if res.sum && inView(res.sum) && res.kind !== "identity"}
            <circle cx={X(res.sum.x)} cy={Y(res.sum.y)} r="6" class="sum" />
            <text x={X(res.sum.x) + 9} y={Y(res.sum.y) + 4} class="lbl sumlbl">P+Q</text>
          {/if}
        {/if}
      </g>
      {#if !singular}
        {#if Qp}
          <circle cx={X(Qp.x)} cy={Y(Qp.y)} r="16" class="hit" onpointerdown={(e) => startDrag("Q", e)} role="presentation" />
          <circle cx={X(Qp.x)} cy={Y(Qp.y)} r="5.5" class="pq" class:act={active === "Q"} />
          <text x={X(Qp.x) - 9} y={Y(Qp.y) - 8} class="lbl" text-anchor="end">{res.kind === "tangent" ? "P = Q" : "Q"}</text>
        {/if}
        <circle cx={X(Pp.x)} cy={Y(Pp.y)} r="16" class="hit" onpointerdown={(e) => startDrag("P", e)} role="presentation" />
        <circle cx={X(Pp.x)} cy={Y(Pp.y)} r="5.5" class="pq" class:act={active === "P"} />
        {#if res.kind !== "tangent"}<text x={X(Pp.x) - 9} y={Y(Pp.y) - 8} class="lbl" text-anchor="end">P</text>{/if}
      {/if}
    </svg>

    <div class="pa-side">
      <div class="pa-row">
        <span class="pa-k">点画面移动：</span>
        <button type="button" aria-pressed={active === "P"} onclick={() => (active = "P")}>P</button>
        <button type="button" aria-pressed={active === "Q"} onclick={() => { active = "Q"; if (Q === "O") Q = { x: P.x + 1, sign: 1 }; }}>Q</button>
      </div>
      <div class="pa-row">
        <button type="button" onclick={() => (Q = { ...P })} disabled={singular}>Q = P（切线）</button>
        <button type="button" onclick={() => (Q = { x: P.x, sign: (P.sign === 1 ? -1 : 1) as 1 | -1 })} disabled={singular}>Q = −P（竖线）</button>
        <button type="button" onclick={() => (Q = "O")} disabled={singular}>Q = O</button>
      </div>

      {#if !singular}
        <div class="pa-out" aria-live="polite">
          <p><span class="pa-k">P =</span> {pt(Pp)}　<span class="pa-k">Q =</span> {pt(Qp)}</p>
          {#if res.kind === "identity"}
            <p>Q 是无穷远点 O，它就是“零”：<b>P + O = P = {pt(res.sum)}</b>。</p>
          {:else if res.kind === "vertical"}
            <p>{Qp && Math.abs(Qp.y) < 1e-9 && Math.abs(Pp.y) < 1e-9 ? "P 在 x 轴上，切线是竖直的" : "P、Q 上下对称，连线是竖直的"}：直线不再碰到曲线的第三个点（“交在无穷远处”）。</p>
            <p class="pa-res"><b>P + Q = O</b>（无穷远点）</p>
          {:else}
            <p>{res.kind === "tangent" ? "P = Q，用切线：" : "连接 P、Q："}斜率 λ = {fmt(res.lambda!)}</p>
            <p>直线与曲线的第三个交点：{pt(res.third!)}</p>
            <p>关于 x 轴翻转：</p>
            <p class="pa-res"><b>P + Q = {pt(res.sum)}</b>{#if !inView(res.sum)}<span class="pa-k">（在画面外）</span>{/if}</p>
            <p class="pa-k">验算：y² = {fmt(res.sum!.y ** 2)}，x³ + ax + b = {fmt(f(res.sum!.x, a, b))}</p>
          {/if}
        </div>
      {/if}
      <p class="pa-k pa-note">{#if !singular}曲线{roots.length === 3 ? "分成两段" : "是一整段"}。{/if}拖动 P、Q，或先选 P / Q 再点画面。</p>
    </div>
  </div>
</div>

<style>
  .pa-ctrl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 0.4em 1.2em; }
  .pa-ctrl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .pa-ctrl b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .pa-ctrl input { width: 100%; accent-color: var(--kb-chain); }
  .pa-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin-top: 0.5em; }
  .pa-row button { font-size: 0.82em; padding: 0.15em 0.6em; }
  .pa-row button:disabled { opacity: 0.45; cursor: default; }
  .pa-k { color: var(--sl-color-gray-3); font-size: 0.9em; }
  .pa-eq { margin: 0.6em 0 0; font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .pa-msg { margin: 0.6em 0 0; padding: 0.45em 0.7em; border-radius: 5px; font-size: 0.9em; color: var(--sl-color-white); }
  .pa-msg.bad { border-left: 3px solid var(--kb-warn); background: var(--kb-warn-bg); }
  .pa-main { display: grid; grid-template-columns: minmax(0, 360px) minmax(0, 1fr); gap: 1em; align-items: start; margin-top: 0.6em; }
  @media (max-width: 44rem) { .pa-main { grid-template-columns: 1fr; } }
  svg { width: 100%; height: auto; display: block; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--sl-color-black); touch-action: pan-y; cursor: crosshair; user-select: none; -webkit-user-select: none; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .tk { fill: var(--sl-color-gray-3); font-size: 10px; font-family: var(--sl-font-mono); text-anchor: middle; }
  .curve { fill: none; stroke: var(--kb-def); stroke-width: 2.2; stroke-linejoin: round; }
  .curve.bad { stroke: var(--kb-warn); stroke-dasharray: 5 3; }
  .ln { stroke: var(--sl-color-gray-2); stroke-width: 1.4; }
  .flip { stroke: var(--kb-chain); stroke-width: 1.4; stroke-dasharray: 4 3; }
  .third { fill: var(--sl-color-black); stroke: var(--kb-chain); stroke-width: 2; }
  .sum { fill: var(--kb-chain); stroke: var(--sl-color-black); stroke-width: 1; }
  .pq { fill: var(--sl-color-white); stroke: var(--sl-color-black); stroke-width: 1.5; pointer-events: none; }
  .pq.act { stroke: var(--kb-chain); stroke-width: 2.5; }
  .hit { fill: transparent; cursor: grab; touch-action: none; }
  .lbl { fill: var(--sl-color-white); font-size: 13px; font-weight: 600; font-family: var(--sl-font-mono); pointer-events: none; paint-order: stroke; stroke: var(--sl-color-black); stroke-width: 3px; }
  .sumlbl { fill: var(--kb-chain); }
  .pa-side { min-width: 0; }
  .pa-out { margin-top: 0.6em; padding: 0.5em 0.8em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); font-size: 0.88em; color: var(--sl-color-gray-1); }
  .pa-out p { margin: 0.2em 0; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .pa-res b { color: var(--kb-chain); }
  .pa-note { margin-top: 0.5em; }
</style>
