<script lang="ts">
  import { untrack } from "svelte";
  import { TOY_CURVES, points, addSteps, linePoints, neg, mulTrace, mod, type Pt } from "./ecfield";

  let { mode = "add", initialP = 97 }: { mode?: "add" | "scalar"; initialP?: number } = $props();

  let ci = $state(Math.max(0, TOY_CURVES.findIndex((t) => Number(t.c.p) === initialP)));
  const toy = $derived(TOY_CURVES[ci]);
  const c = $derived(toy.c);
  const p = $derived(Number(c.p));
  const pts = $derived(points(c));

  // ---- 画布：p × p 的格子，y 轴向上 ----
  const S = 320, M = 26;
  const cell = $derived(S / p);
  const X = (x: bigint | number) => M + (Number(x) + 0.5) * cell;
  const Y = (y: bigint | number) => M + S - (Number(y) + 0.5) * cell;
  const r = $derived(Math.max(2.2, Math.min(7, cell * 0.32)));
  const key = (q: Pt) => (q ? `${q.x},${q.y}` : "O");
  const show = (q: Pt) => (q ? `(${q.x}, ${q.y})` : "O");

  let svgEl: SVGSVGElement | undefined = $state();
  function nearest(e: MouseEvent): { x: bigint; y: bigint } {
    const b = svgEl!.getBoundingClientRect();
    const vx = ((e.clientX - b.left) / b.width) * (S + 2 * M), vy = ((e.clientY - b.top) / b.height) * (S + 2 * M);
    let best = pts[0], bd = Infinity;
    for (const q of pts) {
      const d = (X(q.x) - vx) ** 2 + (Y(q.y) - vy) ** 2;
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  // ---- 加法模式 ----
  let P: Pt = $state(null);
  let Q: Pt = $state(null);
  let active: "P" | "Q" = $state("Q");
  function resetAdd() {
    if (p === 97) { P = { x: 1n, y: 28n }; Q = { x: 5n, y: 36n }; }
    else { P = pts[0]; Q = pts[Math.floor(pts.length / 2)]; }
  }
  const st = $derived(addSteps(c, P, Q));
  const lineSet = $derived(mode === "add" ? new Set(linePoints(c, st).map(key)) : new Set<string>());
  const third = $derived(st.sum ? neg(c, st.sum) : null);
  function randomPair() {
    const i = Math.floor(Math.random() * pts.length);
    let j = Math.floor(Math.random() * pts.length);
    if (j === i) j = (j + 1) % pts.length;
    P = pts[i]; Q = pts[j];
  }

  // ---- 标量乘法模式 ----
  let G: Pt = $state(null);
  let k = $state(13);
  const n = $derived(Number(toy.n));
  const trace = $derived(mode === "scalar" && G ? mulTrace(c, BigInt(k), G) : null);
  const walk = $derived.by(() => {
    // G, 2G, …, kG（一步一步加出来，只为画出“乱跳”的路径）
    const out: Pt[] = [];
    if (mode !== "scalar" || !G) return out;
    let R: Pt = null;
    for (let i = 1; i <= k; i++) { R = addSteps(c, R, G).sum; out.push(R); }
    return out;
  });
  const kG = $derived(trace?.result ?? null);

  let playing = $state(false);
  let timer: ReturnType<typeof setInterval> | undefined;
  // resumable：刚刚按“暂停”停下的，再按就从当前 k 继续；否则（含手动改过 k）从 k = 1 开始。
  let resumable = $state(false);
  function stop() { playing = false; resumable = false; clearInterval(timer); }
  function play() {
    if (playing) { stop(); resumable = true; return; }
    if (!resumable || k >= n) k = 1;
    resumable = false;
    playing = true;
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer = setInterval(() => { if (k >= n) stop(); else k += 1; }, reduce ? 600 : 220);
  }
  $effect(() => () => clearInterval(timer));

  // 换曲线时重置（只依赖 ci）
  $effect(() => {
    void ci;
    untrack(() => {
      stop();
      G = toy.G;
      k = Math.min(k, n);
      resetAdd();
    });
  });

  function onClick(e: MouseEvent) {
    const q = nearest(e);
    if (mode === "add") { if (active === "P") P = q; else Q = q; }
    else G = q;
  }
  const bin = $derived(k.toString(2));
</script>

<div class="fc">
  <div class="fc-row">
    <span class="fc-k">曲线 y² = x³ + 7，坐标在</span>
    {#each TOY_CURVES as t, i}
      <button type="button" aria-pressed={i === ci} onclick={() => (ci = i)}>{t.name}</button>
    {/each}
  </div>
  <p class="fc-k fc-info">共 {pts.length} 个点 + 无穷远点 O = <b>{toy.n}</b> 个元素（群的大小 n = {toy.n}，是质数）</p>

  <div class="fc-main">
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <svg bind:this={svgEl} viewBox={`0 0 ${S + 2 * M} ${S + 2 * M}`} role="img" onclick={onClick}
      aria-label={`有限域 F${p} 上 y² = x³ + 7 的全部点（散点图）`}>
      <rect x={M} y={M} width={S} height={S} class="frame" />
      <line x1={M} y1={M + S / 2} x2={M + S} y2={M + S / 2} class="mid" />
      <text x={M} y={M + S + 15} class="tk" text-anchor="start">0</text>
      <text x={M + S} y={M + S + 15} class="tk" text-anchor="end">{p - 1}</text>
      <text x={M + S / 2} y={M + S + 15} class="tk">x</text>
      <text x={M - 5} y={M + S} class="tk" text-anchor="end">0</text>
      <text x={M - 5} y={M + 8} class="tk" text-anchor="end">{p - 1}</text>
      <text x={M - 5} y={M + S / 2 + 4} class="tk" text-anchor="end">y</text>

      {#if mode === "add"}
        {#each [...lineSet] as s}
          {@const [lx, ly] = s.split(",")}
          <rect x={X(lx) - cell / 2} y={Y(ly) - cell / 2} width={cell} height={cell} class="lcell" />
        {/each}
      {/if}

      {#if mode === "scalar" && walk.length > 1}
        <polyline class="walk" points={walk.filter((q) => q).map((q) => `${X(q!.x)},${Y(q!.y)}`).join(" ")} />
      {/if}

      {#each pts as q}
        <circle cx={X(q.x)} cy={Y(q.y)} r={r} class="dot" />
      {/each}

      {#if mode === "add"}
        {#if third && st.kind !== "identity"}<circle cx={X(third.x)} cy={Y(third.y)} r={r + 2} class="third" />{/if}
        {#if st.sum && st.kind !== "identity"}<circle cx={X(st.sum.x)} cy={Y(st.sum.y)} r={r + 2} class="sum" />{/if}
        {#if Q}<circle cx={X(Q.x)} cy={Y(Q.y)} r={r + 1.5} class="pq" class:act={active === "Q"} /><text x={X(Q.x) + r + 3} y={Y(Q.y) - r - 2} class="lbl">{key(P) === key(Q) ? "P=Q" : "Q"}</text>{/if}
        {#if P}<circle cx={X(P.x)} cy={Y(P.y)} r={r + 1.5} class="pq" class:act={active === "P"} />{#if key(P) !== key(Q)}<text x={X(P.x) + r + 3} y={Y(P.y) - r - 2} class="lbl">P</text>{/if}{/if}
        {#if st.sum && st.kind !== "identity"}<text x={X(st.sum.x) + r + 3} y={Y(st.sum.y) + r + 10} class="lbl sl">P+Q</text>{/if}
      {:else}
        {#if G}<circle cx={X(G.x)} cy={Y(G.y)} r={r + 1.5} class="pq" /><text x={X(G.x) + r + 3} y={Y(G.y) - r - 2} class="lbl">G</text>{/if}
        {#if kG && k > 1}<circle cx={X(kG.x)} cy={Y(kG.y)} r={r + 2.5} class="sum" /><text x={X(kG.x) + r + 3} y={Y(kG.y) + r + 10} class="lbl sl">{k}G</text>{/if}
      {/if}
    </svg>

    <div class="fc-side">
      {#if mode === "add"}
        <div class="fc-row">
          <span class="fc-k">点散点图设为：</span>
          <button type="button" aria-pressed={active === "P"} onclick={() => (active = "P")}>P</button>
          <button type="button" aria-pressed={active === "Q"} onclick={() => (active = "Q")}>Q</button>
        </div>
        <div class="fc-row">
          <button type="button" onclick={() => (Q = P)}>Q = P（倍点）</button>
          <button type="button" onclick={() => (Q = neg(c, P))}>Q = −P</button>
          <button type="button" onclick={randomPair}>随机换一对</button>
        </div>
        <div class="fc-out" aria-live="polite">
          <p><span class="fc-k">P =</span> {show(P)}　<span class="fc-k">Q =</span> {show(Q)}</p>
          {#if st.kind === "vertical"}
            <p>x 相同、y 相加 ≡ 0（mod {p}）：Q = −P。</p>
            <p class="fc-res"><b>P + Q = O</b></p>
          {:else if st.kind !== "identity" && st.P && st.Q}
            {#if st.kind === "chord"}
              <p>λ = (y₂ − y₁) / (x₂ − x₁) ≡ {st.num} / {st.den}</p>
            {:else}
              <p>λ = (3x₁² + a) / (2y₁) ≡ {st.num} / {st.den}</p>
            {/if}
            <p>{st.den}⁻¹ ≡ {st.inv}<span class="fc-k">（{st.den} × {st.inv} = {st.den! * st.inv!} ≡ 1）</span></p>
            <p>λ ≡ {st.num} × {st.inv} ≡ <b>{st.lambda}</b></p>
            <p>x₃ = λ² − x₁ − x₂ ≡ {st.sum!.x}</p>
            <p>y₃ = λ(x₁ − x₃) − y₁ ≡ {st.sum!.y}</p>
            <p class="fc-res"><b>P + Q = {show(st.sum)}</b></p>
            <p class="fc-k">验算：{st.sum!.y}² ≡ {mod(st.sum!.y * st.sum!.y, c.p)}，{st.sum!.x}³ + 7 ≡ {mod(st.sum!.x ** 3n + 7n, c.p)}（mod {p}）</p>
          {/if}
        </div>
        <p class="fc-k fc-legend"><span class="sw line"></span>“直线” y ≡ λx + c 的格子　<span class="sw third"></span>第三个交点　<span class="sw sum"></span>P + Q（关于虚线上下对称）</p>
      {:else}
        <label class="fc-slider"><span>k = <b>{k}</b>　（二进制 {bin}）</span>
          <input type="range" min="1" max={n} step="1" bind:value={k} oninput={stop} aria-label="标量 k" /></label>
        <div class="fc-row">
          <button type="button" onclick={play}>{playing ? "暂停" : resumable ? "▶ 继续" : "▶ 从 k = 1 走一遍"}</button>
          <button type="button" onclick={() => { stop(); k = Math.max(1, k - 1); }} aria-label="k 减 1">−1</button>
          <button type="button" onclick={() => { stop(); k = Math.min(n, k + 1); }} aria-label="k 加 1">+1</button>
          <button type="button" onclick={() => { stop(); k = n; }}>k = n</button>
        </div>
        <div class="fc-out" aria-live="polite">
          <p class="fc-res"><b>{k}G = {show(kG)}</b>{#if !kG}<span class="fc-k">（无穷远点：G 加了 n = {n} 次，绕完一整圈）</span>{/if}</p>
          <p class="fc-k">倍加法（读 k 的二进制 {bin}，每读一位先加倍，读到 1 再加 G）：</p>
          <ol class="fc-steps">
            {#each trace?.steps ?? [] as s}
              <li><span class="op">{s.op === "start" ? "起点" : s.op === "double" ? "加倍" : "加 G"}</span> → {s.k}G = {show(s.point)}</li>
            {/each}
          </ol>
          <p>共 {trace?.doublings ?? 0} 次加倍 + {trace?.additions ?? 0} 次加 G = <b>{(trace?.doublings ?? 0) + (trace?.additions ?? 0)} 步</b>；一个一个加要 {k - 1} 步。</p>
        </div>
        <p class="fc-k fc-legend">点散点图可以换一个 G（这条曲线群的大小是质数，任何非 O 的点都是生成元）。橙线把 G, 2G, 3G, … 依次连起来。</p>
      {/if}
    </div>
  </div>
</div>

<style>
  .fc-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin-top: 0.4em; }
  .fc-row button { font-size: 0.82em; padding: 0.15em 0.6em; }
  .fc-k { color: var(--sl-color-gray-3); font-size: 0.9em; }
  .fc-info { margin: 0.5em 0 0; }
  .fc-info b { color: var(--kb-chain); font-family: var(--sl-font-mono); }
  .fc-main { display: grid; grid-template-columns: minmax(0, 372px) minmax(0, 1fr); gap: 1em; align-items: start; margin-top: 0.6em; }
  @media (max-width: 46rem) { .fc-main { grid-template-columns: 1fr; } }
  svg { width: 100%; height: auto; display: block; cursor: pointer; user-select: none; -webkit-user-select: none; }
  .frame { fill: var(--sl-color-black); stroke: var(--sl-color-gray-5); }
  .mid { stroke: var(--sl-color-gray-4); stroke-dasharray: 3 3; stroke-width: 1; }
  .tk { fill: var(--sl-color-gray-3); font-size: 10px; font-family: var(--sl-font-mono); text-anchor: middle; }
  .lcell { fill: var(--kb-def); opacity: 0.28; }
  .dot { fill: var(--kb-def); }
  .walk { fill: none; stroke: var(--kb-chain); stroke-width: 1; opacity: 0.55; stroke-linejoin: round; }
  .pq { fill: var(--sl-color-white); stroke: var(--sl-color-black); stroke-width: 1.2; }
  .pq.act { stroke: var(--kb-chain); stroke-width: 2.2; }
  .third { fill: none; stroke: var(--kb-chain); stroke-width: 1.8; }
  .sum { fill: var(--kb-chain); stroke: var(--sl-color-black); stroke-width: 1; }
  .lbl { fill: var(--sl-color-white); font-size: 12px; font-weight: 600; font-family: var(--sl-font-mono); pointer-events: none; paint-order: stroke; stroke: var(--sl-color-black); stroke-width: 3px; }
  .lbl.sl { fill: var(--kb-chain); }
  .fc-side { min-width: 0; }
  .fc-out { margin-top: 0.6em; padding: 0.5em 0.8em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); font-size: 0.86em; color: var(--sl-color-gray-1); }
  .fc-out p { margin: 0.2em 0; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .fc-res b { color: var(--kb-chain); }
  .fc-steps { margin: 0.2em 0 0.4em; padding-left: 0; list-style: none; font-family: var(--sl-font-mono); font-size: 0.95em; max-height: 14em; overflow-y: auto; }
  .fc-steps li { margin: 0; }
  .fc-steps .op { display: inline-block; min-width: 2.6em; color: var(--sl-color-gray-3); }
  .fc-slider { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .fc-slider b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .fc-slider input { width: 100%; accent-color: var(--kb-chain); }
  .fc-legend { margin-top: 0.5em; line-height: 1.7; }
  .sw { display: inline-block; width: 0.8em; height: 0.8em; vertical-align: -0.05em; margin-right: 0.2em; border-radius: 2px; }
  .sw.line { background: var(--kb-def); opacity: 0.4; }
  .sw.third { border: 1.8px solid var(--kb-chain); border-radius: 50%; }
  .sw.sum { background: var(--kb-chain); border-radius: 50%; }
</style>
