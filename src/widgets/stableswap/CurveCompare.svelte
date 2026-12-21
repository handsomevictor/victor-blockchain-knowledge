<script lang="ts">
  import { getD, curveY, outStable, outProduct, outSum, marginalStable } from "./stableswap";
  import { parseNum } from "../sandwich/sandwich";

  const S = 2_000_000; // 池子里两种稳定币合计（虚构）
  let aText = $state("100");
  let shareText = $state("50");
  let dxText = $state("100000");

  const A = $derived(parseNum(aText, 0, 1_000_000, "放大系数 A"));
  const share = $derived(parseNum(shareText, 5, 95, "币 X 的占比"));
  const dx = $derived(parseNum(dxText, 1, 10_000_000, "兑换数量"));
  const err = $derived(!A.ok ? A.error : !share.ok ? share.error : !dx.ok ? dx.error : null);

  const x0 = $derived(share.ok ? (S * share.value) / 100 : S / 2);
  const y0 = $derived(S - x0);
  const D = $derived(A.ok ? getD(x0, y0, A.value).D : S);

  const res = $derived.by(() => {
    if (err || !A.ok || !dx.ok) return null;
    const d = dx.value;
    const st = outStable(d, x0, y0, A.value), pr = outProduct(d, x0, y0), su = outSum(d, x0, y0);
    return {
      st, pr, su,
      spotSt: marginalStable(x0, y0, A.value),
      spotPr: y0 / x0,
    };
  });

  function f2(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function f0(v: number) { return v.toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  // 相对“该曲线交易前的现价”少拿的比例（池子平衡时三条曲线现价都是 1:1）
  function loss(out: number, d: number, spot: number) { const v = Math.max(0, 1 - out / (d * spot)); return (v * 100).toFixed(v < 0.001 ? 4 : 2) + "%"; }

  // ---------- 图 1：少拿的比例 vs 兑换规模 ----------
  const W = 340, H = 180, L = 38, R = 10, T = 10, B = 28;
  const YMAX = 0.5;
  const px = (f: number) => L + f * (W - L - R);
  const py = (v: number) => T + (1 - Math.min(YMAX, Math.max(0, v)) / YMAX) * (H - T - B);
  const lines = $derived.by(() => {
    if (err || !A.ok) return null;
    const a = A.value;
    const mk = (fn: (d: number) => number, spot: number) => {
      const pts: string[] = [];
      for (let i = 1; i <= 60; i++) {
        const f = i / 60, d = f * y0;
        pts.push(`${px(f).toFixed(1)},${py(1 - fn(d) / (d * spot)).toFixed(1)}`);
      }
      return `${px(0)},${py(0).toFixed(1)} ` + pts.join(" ");
    };
    return {
      sum: mk((d) => outSum(d, x0, y0), 1),
      prod: mk((d) => outProduct(d, x0, y0), y0 / x0),
      st: mk((d) => outStable(d, x0, y0, a), marginalStable(x0, y0, a)),
    };
  });
  const curF = $derived(dx.ok ? dx.value / y0 : 0);

  // ---------- 图 2：三条曲线的形状（横轴币 X，纵轴币 Y） ----------
  const W2 = 340, H2 = 220, L2 = 44, R2 = 10, T2 = 10, B2 = 28;
  const qx = (v: number) => L2 + (v / (1.2 * S)) * (W2 - L2 - R2);
  const qy = (v: number) => T2 + (1 - v / (1.2 * S)) * (H2 - T2 - B2);
  const shapes = $derived.by(() => {
    if (err || !A.ok) return null;
    const a = A.value, k = x0 * y0;
    const sum: string[] = [], prod: string[] = [], st: string[] = [];
    for (let i = 0; i <= 90; i++) {
      const x = (0.02 + (1.18 * i) / 90) * S;
      if (x <= S) sum.push(`${qx(x).toFixed(1)},${qy(S - x).toFixed(1)}`);
      const yp = k / x; if (yp <= 1.2 * S) prod.push(`${qx(x).toFixed(1)},${qy(yp).toFixed(1)}`);
      const ys = curveY(x, D, a); if (ys <= 1.2 * S) st.push(`${qx(x).toFixed(1)},${qy(ys).toFixed(1)}`);
    }
    return { sum: sum.join(" "), prod: prod.join(" "), st: st.join(" ") };
  });
  const after = $derived(res && dx.ok && x0 + dx.value <= 1.2 * S ? { x: x0 + dx.value, y: y0 - res.st } : null);
  const ticks2 = [0, 0.5, 1, 1.5, 2].map((v) => v * 1e6);
</script>

<div class="cc">
  <div class="cc-ctl">
    <label>放大系数 A（白皮书口径）<input type="text" inputmode="decimal" value={aText} oninput={(e) => (aText = e.currentTarget.value)} aria-invalid={!A.ok} /></label>
    <label>池里币 X 的占比（%）<input type="text" inputmode="decimal" value={shareText} oninput={(e) => (shareText = e.currentTarget.value)} aria-invalid={!share.ok} /></label>
    <label>用多少 X 换 Y<input type="text" inputmode="decimal" value={dxText} oninput={(e) => (dxText = e.currentTarget.value)} aria-invalid={!dx.ok} /></label>
  </div>
  <div class="cc-row" role="group" aria-label="A 的预设">
    <span class="hint">A：</span>
    {#each ["0", "1", "10", "100", "1000"] as v}
      <button type="button" class="small" aria-pressed={aText === v} onclick={() => (aText = v)}>{v}</button>
    {/each}
  </div>
  <p class="cc-pool">虚构的稳定币池：合计 2,000,000 枚，币 X {f0(x0)}、币 Y {f0(y0)}；两种币都按 1 美元计，不收手续费，只比较曲线形状。</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res && dx.ok}
    <table class="cc-tab">
      <thead><tr><th>曲线</th><th>换到的 Y</th><th>比现价少拿</th></tr></thead>
      <tbody>
        <tr><td><span class="k-sum">■</span> 恒定和 x + y = k</td><td>{f2(res.su)}</td><td>{loss(res.su, dx.value, 1)}</td></tr>
        <tr><td><span class="k-st">■</span> StableSwap（A = {A.ok ? A.value : ""}）</td><td>{f2(res.st)}</td><td>{loss(res.st, dx.value, res.spotSt)}</td></tr>
        <tr><td><span class="k-pr">■</span> 恒定乘积 x·y = k</td><td>{f2(res.pr)}</td><td>{loss(res.pr, dx.value, res.spotPr)}</td></tr>
      </tbody>
    </table>
    {#if share.ok && share.value !== 50}
      <p class="cc-note">池子不平衡时，“现价”已经不是 1:1：StableSwap 池里 1 个 X 现在只能换约 <b>{res.spotSt.toFixed(4)}</b> 个 Y，恒定乘积池里约 <b>{res.spotPr.toFixed(4)}</b> 个（恒定和仍是 1）。表里和上图的“少拿”都相对各自曲线交易前的现价计算，也就是价格冲击。</p>
    {/if}
    {#if dx.value > y0}<p class="cc-note">你要换的比池子里所有的 Y（{f0(y0)}）还多：恒定和最多给你 {f0(y0)}，另外两条曲线越来越贵，但永远换不光。</p>{/if}
  {/if}

  {#if lines}
    <figure class="cc-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="三种曲线下兑换规模与少拿比例">
        {#each [0, 0.1, 0.2, 0.3, 0.4, 0.5] as v}
          <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} class="grid" />
          <text x={L - 4} y={py(v) + 3} class="tick" text-anchor="end">{(v * 100).toFixed(0)}%</text>
        {/each}
        {#each [0, 0.25, 0.5, 0.75, 1] as f}
          <text x={px(f)} y={H - B + 12} class="tick" text-anchor={f === 1 ? "end" : "middle"}>{(f * 100).toFixed(0)}%</text>
        {/each}
        <polyline points={lines.prod} class="lpr" />
        <polyline points={lines.st} class="lst" />
        <polyline points={lines.sum} class="lsum" />
        {#if curF > 0 && curF <= 1}<line x1={px(curF)} x2={px(curF)} y1={T} y2={H - B} class="now" />{/if}
        <text x={W - R} y={H - 2} class="tick" text-anchor="end">兑换数量占池里 Y 的比例</text>
      </svg>
      <figcaption>纵轴：比交易前现价少拿的比例（价格冲击；池子平衡时现价就是 1:1）。<span class="k-sum">■</span> 恒定和、<span class="k-st">■</span> StableSwap、<span class="k-pr">■</span> 恒定乘积。竖线是你填的数量。</figcaption>
    </figure>
  {/if}

  {#if shapes}
    <figure class="cc-fig">
      <svg viewBox={`0 0 ${W2} ${H2}`} role="img" aria-label="三种不变量曲线的形状">
        {#each ticks2 as t}
          <line x1={qx(t)} x2={qx(t)} y1={T2} y2={H2 - B2} class="grid" />
          <text x={qx(t)} y={H2 - B2 + 12} class="tick" text-anchor="middle">{t === 0 ? "0" : t / 1e6 + "M"}</text>
          <line x1={L2} x2={W2 - R2} y1={qy(t)} y2={qy(t)} class="grid" />
          <text x={L2 - 4} y={qy(t) + 3} class="tick" text-anchor="end">{t === 0 ? "0" : t / 1e6 + "M"}</text>
        {/each}
        <polyline points={shapes.prod} class="lpr" />
        <polyline points={shapes.st} class="lst" />
        <polyline points={shapes.sum} class="lsum" />
        <circle cx={qx(x0)} cy={qy(y0)} r="4" class="dot" />
        {#if after}<circle cx={qx(after.x)} cy={qy(after.y)} r="4" class="dot2" />{/if}
        <text x={W2 - R2} y={H2 - 2} class="tick" text-anchor="end">池里的币 X →</text>
        <text x={4} y={T2 + 2} class="tick">币 Y</text>
      </svg>
      <figcaption>三条曲线都经过现在的池子（实心点）。StableSwap 在 1:1 附近贴着恒定和的直线走（价格几乎不变），离得远了才弯成双曲线（价格陡变，保证永远换不光）。空心点是这笔兑换之后的池子。</figcaption>
    </figure>
  {/if}
</div>

<style>
  .cc-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin: 0.4em 0; }
  .cc-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); max-width: 100%; }
  .cc-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .cc-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin: 0.4em 0; }
  .cc-row button.small { font-size: 0.8em; padding: 0.2em 0.7em; }
  .hint { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .cc-pool, .cc-note { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .cc-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cc-tab { width: 100%; border-collapse: collapse; font-size: 0.85em; margin: 0.5em 0; display: table; }
  .cc-tab th, .cc-tab td { padding: 0.3em 0.45em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: right; font-family: var(--sl-font-mono); }
  .cc-tab th:first-child, .cc-tab td:first-child { text-align: left; font-family: inherit; color: var(--sl-color-gray-2); }
  .cc-tab th { color: var(--sl-color-gray-3); font-weight: 500; font-family: inherit; }
  .cc-fig { margin: 0.6em 0 0; }
  .cc-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .cc-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .lsum { fill: none; stroke: var(--sl-color-gray-2); stroke-width: 1.6; stroke-dasharray: 5 3; }
  .lpr { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .lst { fill: none; stroke: var(--kb-chain); stroke-width: 2.2; }
  .k-sum { color: var(--sl-color-gray-2); }
  .k-pr { color: var(--kb-def); }
  .k-st { color: var(--kb-chain); }
  .now { stroke: var(--kb-warn); stroke-width: 1.2; stroke-dasharray: 3 3; }
  .dot { fill: var(--kb-chain); stroke: var(--sl-color-white); stroke-width: 1; }
  .dot2 { fill: var(--sl-color-black); stroke: var(--kb-chain); stroke-width: 2; }
</style>
