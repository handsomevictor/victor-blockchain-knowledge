<script lang="ts">
  import { ilV2, v2Position, v3Position } from "./lprange";
  import { parseNum } from "../sandwich/sandwich";

  let { initial = "v2" }: { initial?: "v2" | "v3" } = $props();

  const P0 = 3000; // 开仓价（虚构，USDC/ETH）
  let mode = $state<"v2" | "v3">(initial);
  let vText = $state("10000");
  let rText = $state("2");
  let aprText = $state("10");
  let dText = $state("180");
  let loText = $state("20");
  let hiText = $state("25");

  const V0 = $derived(parseNum(vText, 1, 1e9, "投入金额"));
  const r = $derived(parseNum(rText, 0.01, 100, "价格倍数"));
  const apr = $derived(parseNum(aprText, 0, 500, "手续费年化"));
  const days = $derived(parseNum(dText, 1, 3650, "持有天数"));
  const lo = $derived(parseNum(loText, 1, 99, "下限（低于现价的百分比）"));
  const hi = $derived(parseNum(hiText, 1, 10000, "上限（高于现价的百分比）"));
  const err = $derived(
    !V0.ok ? V0.error : !r.ok ? r.error : !apr.ok ? apr.error : !days.ok ? days.error
    : mode === "v3" && !lo.ok ? lo.error : mode === "v3" && !hi.ok ? hi.error : null,
  );
  const pa = $derived(lo.ok ? P0 * (1 - lo.value / 100) : P0 * 0.8);
  const pb = $derived(hi.ok ? P0 * (1 + hi.value / 100) : P0 * 1.25);

  const v2 = $derived(!err && V0.ok && r.ok && apr.ok && days.ok ? v2Position(V0.value, P0, P0 * r.value, apr.value / 100, days.value) : null);
  const v3 = $derived(!err && mode === "v3" && V0.ok && r.ok && apr.ok && days.ok ? v3Position(V0.value, P0, P0 * r.value, pa, pb, apr.value / 100, days.value) : null);

  function f0(v: number) { return v.toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function f2(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function f4(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 }); }
  function pct(v: number) { return (v >= 0 ? "+" : "") + (v * 100).toFixed(2) + "%"; }

  // ---------- 图：无常损失 vs 价格倍数（横轴对数，1/8 到 8 倍） ----------
  const W = 340, H = 190, L = 40, R = 10, T = 10, B = 28;
  const RMIN = 1 / 8, RMAX = 8;
  const sx = (q: number) => L + ((Math.log(q) - Math.log(RMIN)) / (Math.log(RMAX) - Math.log(RMIN))) * (W - L - R);
  const YMIN = -0.6;
  const sy = (v: number) => T + (Math.max(YMIN, Math.min(0, v)) / YMIN) * (H - T - B);
  const grid = (f: (q: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 120; i++) {
      const q = Math.exp(Math.log(RMIN) + ((Math.log(RMAX) - Math.log(RMIN)) * i) / 120);
      pts.push(`${sx(q).toFixed(1)},${sy(f(q)).toFixed(1)}`);
    }
    return pts.join(" ");
  };
  const curveV2 = grid(ilV2);
  const curveV3 = $derived(mode === "v3" && !err ? grid((q) => v3Position(1, P0, P0 * q, pa, pb, 0, 1).il) : "");
  const marks = [0.125, 0.25, 0.5, 1, 2, 4, 8];
  const markLabel = (q: number) => (q < 1 ? `1/${1 / q}` : `${q}`) + "×";
  const rInView = $derived(r.ok && r.value >= RMIN && r.value <= RMAX);
</script>

<div class="lp">
  <div class="lp-row" role="group" aria-label="头寸类型">
    <button type="button" aria-pressed={mode === "v2"} onclick={() => (mode = "v2")}>全区间（v2）</button>
    <button type="button" aria-pressed={mode === "v3"} onclick={() => (mode = "v3")}>集中区间（v3）</button>
  </div>
  <div class="lp-ctl">
    <label>投入（USDC 计）<input type="text" inputmode="decimal" value={vText} oninput={(e) => (vText = e.currentTarget.value)} aria-invalid={!V0.ok} /></label>
    <label>ETH 价格变成原来的几倍<input type="text" inputmode="decimal" value={rText} oninput={(e) => (rText = e.currentTarget.value)} aria-invalid={!r.ok} /></label>
    <label>全区间 LP 的手续费年化（%）<input type="text" inputmode="decimal" value={aprText} oninput={(e) => (aprText = e.currentTarget.value)} aria-invalid={!apr.ok} /></label>
    <label>持有天数<input type="text" inputmode="decimal" value={dText} oninput={(e) => (dText = e.currentTarget.value)} aria-invalid={!days.ok} /></label>
    {#if mode === "v3"}
      <label>下限：比现价低（%）<input type="text" inputmode="decimal" value={loText} oninput={(e) => (loText = e.currentTarget.value)} aria-invalid={!lo.ok} /></label>
      <label>上限：比现价高（%）<input type="text" inputmode="decimal" value={hiText} oninput={(e) => (hiText = e.currentTarget.value)} aria-invalid={!hi.ok} /></label>
    {/if}
  </div>
  <div class="lp-row" role="group" aria-label="价格倍数预设">
    <span class="hint">价格倍数：</span>
    {#each ["0.25", "0.5", "0.8", "1", "1.25", "2", "4"] as v}
      <button type="button" class="small" aria-pressed={rText === v} onclick={() => (rText = v)}>{v}×</button>
    {/each}
  </div>
  <p class="lp-pool">开仓价 {f0(P0)} USDC/ETH（虚构）。价格变成 {r.ok ? f0(P0 * r.value) : "?"}。{#if mode === "v3"}区间 {f0(pa)} – {f0(pb)}。{/if}</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if v2}
    {@const cur = mode === "v3" && v3 ? v3 : null}
    <table class="lp-tab">
      <thead><tr><th></th><th>{cur ? "v3 区间" : "v2 全区间"}</th>{#if cur}<th>对照：v2</th>{/if}</tr></thead>
      <tbody>
        <tr><td>只拿着（不做 LP）</td><td>{f2(cur ? cur.hodl : v2.hodl)}</td>{#if cur}<td>{f2(v2.hodl)}</td>{/if}</tr>
        <tr><td>做 LP，不算手续费</td><td>{f2(cur ? cur.lpNoFee : v2.lpNoFee)}</td>{#if cur}<td>{f2(v2.lpNoFee)}</td>{/if}</tr>
        <tr><td>无常损失</td><td class="bad">{pct(cur ? cur.il : v2.il)}</td>{#if cur}<td class="bad">{pct(v2.il)}</td>{/if}</tr>
        <tr><td>手续费收入</td><td class="good">+{f2(cur ? cur.fees : v2.fees)}</td>{#if cur}<td class="good">+{f2(v2.fees)}</td>{/if}</tr>
        <tr><td>做 LP 合计</td><td><b>{f2(cur ? cur.lp : v2.lp)}</b></td>{#if cur}<td>{f2(v2.lp)}</td>{/if}</tr>
        <tr><td>相对只拿着</td><td class={(cur ? cur.vsHodl : v2.vsHodl) >= 0 ? "good" : "bad"}><b>{pct(cur ? cur.vsHodl : v2.vsHodl)}</b></td>{#if cur}<td class={v2.vsHodl >= 0 ? "good" : "bad"}>{pct(v2.vsHodl)}</td>{/if}</tr>
      </tbody>
    </table>
    {#if cur}
      <p class="lp-note">
        资本效率 <b>{cur.eff.toFixed(2)}×</b>：同样的钱，在这个区间里提供的流动性是全区间的 {cur.eff.toFixed(2)} 倍，所以价格在区间里时分到 {cur.eff.toFixed(2)} 倍手续费；假设价格（在对数刻度上）从开仓价匀速走到终点价，约 {(cur.frac * 100).toFixed(0)}% 的时间在区间里。
        开仓时是 {f4(cur.x0)} ETH + {f2(cur.y0)} USDC；现在是 {f4(cur.x1)} ETH + {f2(cur.y1)} USDC。
      </p>
      {#if cur.outOfRange === "below"}<p class="lp-warn">价格跌破下限 {f0(pa)}：头寸已经<b>全部变成 ETH</b>，不再赚手续费；之后 ETH 再跌，你按全仓 ETH 承受。</p>{/if}
      {#if cur.outOfRange === "above"}<p class="lp-warn">价格涨破上限 {f0(pb)}：头寸已经<b>全部变成 USDC</b>，不再赚手续费；之后 ETH 再涨，你一点也享受不到。</p>{/if}
    {:else}
      <p class="lp-note">做 LP 的价值 = 投入 × √{r.ok ? r.value : ""} = {v2 ? f2(v2.lpNoFee) : ""}；只拿着 = 投入 × (1 + {r.ok ? r.value : ""}) / 2。手续费按“投入 × 年化 × 天数 / 365”粗算。</p>
    {/if}
  {/if}

  <figure class="lp-fig">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="无常损失随价格倍数的变化">
      {#each [0, -0.1, -0.2, -0.3, -0.4, -0.5, -0.6] as v}
        <line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} class="grid" />
        <text x={L - 4} y={sy(v) + 3} class="tick" text-anchor="end">{(v * 100).toFixed(0)}%</text>
      {/each}
      {#each marks as q}
        <line x1={sx(q)} x2={sx(q)} y1={T} y2={H - B} class="grid" />
        <text x={sx(q)} y={H - B + 12} class="tick" text-anchor="middle">{markLabel(q)}</text>
      {/each}
      {#if mode === "v3" && !err}
        <rect x={sx(pa / P0)} y={T} width={Math.max(0, sx(pb / P0) - sx(pa / P0))} height={H - T - B} class="band" />
        <polyline points={curveV3} class="c3" />
      {/if}
      <polyline points={curveV2} class="c2" />
      {#if rInView && r.ok && !err}
        <line x1={sx(r.value)} x2={sx(r.value)} y1={T} y2={H - B} class="now" />
      {/if}
      <text x={W - R} y={H - 2} class="tick" text-anchor="end">价格倍数（对数刻度）</text>
    </svg>
    <figcaption><span class="k2">—</span> v2 全区间的无常损失{#if mode === "v3"}；<span class="k3">—</span> v3 区间头寸（阴影是区间）{/if}。竖线是你填的价格倍数；纵轴到 −60% 截止。</figcaption>
  </figure>
</div>

<style>
  .lp-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin: 0.4em 0; }
  .lp-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); max-width: 100%; }
  .lp-ctl input { width: 7.5em; font-family: var(--sl-font-mono); }
  .lp-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin: 0.4em 0; }
  .lp-row button.small { font-size: 0.8em; padding: 0.2em 0.6em; }
  .hint { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .lp-pool, .lp-note { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .lp-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .lp-warn { font-size: 0.86em; margin: 0.4em 0; padding: 0.4em 0.6em; border: 1px solid var(--kb-warn); border-radius: 6px; color: var(--sl-color-gray-1); }
  .lp-tab { width: 100%; border-collapse: collapse; font-size: 0.85em; margin: 0.5em 0; display: table; }
  .lp-tab th, .lp-tab td { padding: 0.3em 0.45em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: right; font-family: var(--sl-font-mono); }
  .lp-tab th:first-child, .lp-tab td:first-child { text-align: left; font-family: inherit; color: var(--sl-color-gray-2); }
  .lp-tab th { color: var(--sl-color-gray-3); font-weight: 500; font-family: inherit; }
  .bad { color: var(--kb-warn); }
  .good { color: var(--kb-chain); }
  .lp-fig { margin: 0.6em 0 0; }
  .lp-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .lp-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .c2 { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .c3 { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .band { fill: var(--kb-chain); opacity: 0.08; }
  .now { stroke: var(--kb-warn); stroke-width: 1.2; stroke-dasharray: 3 3; }
  .k2 { color: var(--kb-def); font-weight: 700; }
  .k3 { color: var(--kb-chain); font-weight: 700; }
</style>
