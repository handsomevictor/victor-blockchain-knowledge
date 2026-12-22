<script lang="ts">
  import { simulate, pricePath, breakevenAnnual, parseSigned, PATH_LABELS, DEFAULT_BASIS, type PathKind } from "./basistrade";

  const PRESETS = [
    { id: "calm", label: "平静：10% → 10%", s: "10", e: "10" },
    { id: "bull", label: "牛市高费率被套利压平：40% → 11%", s: "40", e: "11" },
    { id: "neg", label: "转负：10% → −15%", s: "10", e: "-15" },
  ];

  let kind = $state<PathKind>("flat");
  let lev = $state(2);
  let days = $state(90);
  let startText = $state("10");
  let endText = $state("10");
  let feeText = $state("0.05");
  let capText = $state("4");

  const ps = $derived(parseSigned(startText, -300, 300, "开始时的年化资金费"));
  const pe = $derived(parseSigned(endText, -300, 300, "结束时的年化资金费"));
  const pf = $derived(parseSigned(feeText, 0, 1, "每笔手续费"));
  const pc = $derived(parseSigned(capText, 0, 50, "资金的机会成本"));
  const err = $derived(!ps.ok ? ps.error : !pe.ok ? pe.error : !pf.ok ? pf.error : !pc.ok ? pc.error : null);

  const inp = $derived({
    ...DEFAULT_BASIS,
    days,
    shortLev: lev,
    fundStartAnn: ps.ok ? ps.value / 100 : 0,
    fundEndAnn: pe.ok ? pe.value / 100 : 0,
    feeRate: pf.ok ? pf.value / 100 : 0,
    capitalCostAnn: pc.ok ? pc.value / 100 : 0,
  });
  const path = $derived(pricePath(kind, inp.p0, days));
  const r = $derived(simulate({ ...inp, path }));
  const be = $derived(breakevenAnnual(inp));

  const usd = (x: number, d = 0) => (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x: number, d = 2) => (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(d) + "%";

  // 累计净收益曲线：组合价值 − 资本 − 开仓手续费 − 到当天为止的资本成本（平仓手续费在最后一天才扣）
  const netSeries = $derived(
    r.rows.map((row) => {
      const openFees = inp.feeRate * r.spotCost * 2;
      const capCost = (inp.capital * inp.capitalCostAnn * row.day) / 365;
      const closeFees = row.day === days ? r.fees - openFees : 0;
      return row.value - inp.capital - openFees - capCost - closeFees;
    }),
  );

  // 图
  const W = 320, H = 130, L = 34, R = 8, T = 10, B = 18;
  const sx = (t: number) => L + (t / days) * (W - L - R);
  const priceMin = $derived(Math.min(...path, r.liqPrice < inp.p0 * 1.7 ? r.liqPrice : Infinity) * 0.97);
  const priceMax = $derived(Math.max(...path, r.liqPrice < inp.p0 * 1.7 ? r.liqPrice : -Infinity) * 1.03);
  const syP = (p: number) => T + ((priceMax - p) / (priceMax - priceMin)) * (H - T - B);
  const pricePts = $derived(path.map((p, t) => `${sx(t).toFixed(1)},${syP(p).toFixed(1)}`).join(" "));
  const showLiq = $derived(r.liqPrice <= priceMax);

  const vals = $derived([...r.rows.map((x) => x.fundingCum), ...netSeries, 0]);
  const vMin = $derived(Math.min(...vals));
  const vMax = $derived(Math.max(...vals));
  const vSpan = $derived(vMax - vMin || 1);
  const syV = (v: number) => T + ((vMax - v) / vSpan) * (H - T - B);
  const fundPts = $derived(r.rows.map((x, t) => `${sx(t).toFixed(1)},${syV(x.fundingCum).toFixed(1)}`).join(" "));
  const netPts = $derived(netSeries.map((v, t) => `${sx(t).toFixed(1)},${syV(v).toFixed(1)}`).join(" "));

  function preset(s: string, e: string) {
    startText = s;
    endText = e;
  }
</script>

<div class="bt">
  <div class="bt-row" role="group" aria-label="价格路径">
    <span class="bt-lab">BTC 价格接下来</span>
    {#each Object.entries(PATH_LABELS) as [k, label]}
      <button type="button" class:on={kind === k} aria-pressed={kind === k} onclick={() => (kind = k as PathKind)}>{label}</button>
    {/each}
  </div>
  <div class="bt-row" role="group" aria-label="资金费情景">
    <span class="bt-lab">资金费（年化）情景</span>
    {#each PRESETS as p}
      <button type="button" class:on={startText === p.s && endText === p.e} aria-pressed={startText === p.s && endText === p.e} onclick={() => preset(p.s, p.e)}>{p.label}</button>
    {/each}
  </div>
  <div class="bt-ctl">
    <label>开始时年化资金费（%）<input type="text" inputmode="decimal" value={startText} oninput={(e) => (startText = e.currentTarget.value)} aria-invalid={!ps.ok} /></label>
    <label>结束时年化资金费（%）<input type="text" inputmode="decimal" value={endText} oninput={(e) => (endText = e.currentTarget.value)} aria-invalid={!pe.ok} /></label>
    <label>每笔成交手续费（%）<input type="text" inputmode="decimal" value={feeText} oninput={(e) => (feeText = e.currentTarget.value)} aria-invalid={!pf.ok} /></label>
    <label>资金的机会成本（%/年）<input type="text" inputmode="decimal" value={capText} oninput={(e) => (capText = e.currentTarget.value)} aria-invalid={!pc.ok} /></label>
  </div>
  <div class="bt-row" role="group" aria-label="空单杠杆">
    <span class="bt-lab">永续空单杠杆</span>
    {#each [1, 2, 3, 5] as v}
      <button type="button" class:on={lev === v} aria-pressed={lev === v} onclick={() => (lev = v)}>{v} 倍</button>
    {/each}
    <span class="bt-lab bt-gap">持有</span>
    {#each [30, 90, 180, 365] as v}
      <button type="button" class:on={days === v} aria-pressed={days === v} onclick={() => (days = v)}>{v} 天</button>
    {/each}
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="bt-grid">
      <div class="bt-out">
        <div class="bt-line"><span>资本</span><b>{usd(inp.capital)} 美元</b></div>
        <div class="bt-line"><span>买现货 {r.q.toFixed(4)} BTC</span><b>{usd(r.spotCost)}</b></div>
        <div class="bt-line"><span>空单保证金（{lev} 倍）</span><b>{usd(r.margin)}</b></div>
        <div class="bt-line"><span>空单强平价（不计资金费）</span><b>{usd(r.liqPrice)}（+{pct(r.liqPrice / inp.p0 - 1, 1)}）</b></div>
        <div class="bt-line"><span>现货盈亏 + 空单盈亏（期末）</span><b>{r.liquidatedDay === null ? "0（delta 中性）" : usd(r.hedgedPnl)}</b></div>
        <div class="bt-line"><span>累计资金费{r.liquidatedDay !== null ? "（随保证金亏掉）" : ""}</span><b>{usd(r.liquidatedDay === null ? r.funding : r.fundingCollected)}</b></div>
        <div class="bt-line"><span>手续费（{r.liquidatedDay === null ? 4 : 3} 笔成交）</span><b>−{usd(r.fees)}</b></div>
        <div class="bt-line"><span>资本机会成本</span><b>−{usd(r.capitalCost)}</b></div>
        <div class="bt-line hl"><span>净收益</span><b class:neg={r.net < 0}>{usd(r.net)} 美元（年化 {pct(r.netAnnual)}）</b></div>
        <div class="bt-line"><span>横盘时的盈亏平衡年化资金费</span><b>{pct(be)}</b></div>
      </div>
      <div class="bt-charts">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="BTC 价格路径与空单强平价">
          <text x={L} y={T - 1} class="lab">价格（美元）</text>
          <line x1={L} y1={H - B} x2={W - R} y2={H - B} class="ax" />
          <line x1={L} y1={T} x2={L} y2={H - B} class="ax" />
          {#if showLiq}
            <line x1={L} y1={syP(r.liqPrice)} x2={W - R} y2={syP(r.liqPrice)} class="liq" />
            <text x={W - R - 2} y={syP(r.liqPrice) - 3} class="lab warn" text-anchor="end">空单强平价</text>
          {/if}
          <polyline points={pricePts} class="price" />
          {#if r.liquidatedDay !== null}
            <circle cx={sx(r.liquidatedDay)} cy={syP(path[r.liquidatedDay])} r="4.5" class="boom" />
          {/if}
          <text x={L - 3} y={syP(priceMax / 1.03) + 4} class="lab" text-anchor="end">{Math.round(priceMax / 1.03 / 1000)}k</text>
          <text x={L - 3} y={syP(priceMin / 0.97) + 4} class="lab" text-anchor="end">{Math.round(priceMin / 0.97 / 1000)}k</text>
          <text x={W - R} y={H - 4} class="lab" text-anchor="end">第 {days} 天</text>
        </svg>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="累计资金费与累计净收益">
          <line x1={L} y1={syV(0)} x2={W - R} y2={syV(0)} class="ax" />
          <line x1={L} y1={T} x2={L} y2={H - B} class="ax" />
          <polyline points={fundPts} class="fund" />
          <polyline points={netPts} class="net" />
          <text x={L - 3} y={syV(vMax) + 4} class="lab" text-anchor="end">{usd(vMax / 1000, 1)}k</text>
          <text x={L - 3} y={syV(vMin) + 4} class="lab" text-anchor="end">{usd(vMin / 1000, 1)}k</text>
          <text x={W - R} y={H - 4} class="lab" text-anchor="end">第 {days} 天</text>
        </svg>
        <p class="bt-legend"><span class="k fund"></span>累计资金费　<span class="k net"></span>累计净收益（扣手续费与资本成本）</p>
      </div>
    </div>
    <p class="bt-res" aria-live="polite">
      {#if r.liquidatedDay !== null}
        <b class="neg">第 {r.liquidatedDay} 天 BTC 涨到 {usd(path[r.liquidatedDay])}，空单被强平。</b>保证金（连同记在里面的资金费）亏光，手里只剩没有对冲的现货，组合从此跟着价格涨跌{kind === "spike" ? "：价格最后回到起点，现货不亏不赚，空单那部分却已经亏掉了" : ""}。机制上，空单的强平价取决于杠杆和保证金：杠杆越低、保证金越多，强平价离起始价越远。
      {:else if r.net < 0}
        净收益为负：{r.funding < 0 ? "资金费转负，空头反过来要付钱给多头" : "收到的资金费不够付手续费和资本成本"}。价格怎么走都不影响结果（现货和空单正好抵消），亏损全部来自资金费与成本。
      {:else}
        价格怎么走都不影响组合（现货赚的正好等于空单亏的），收益只来自资金费。资金费年化高于 {pct(be)} 时这个组合的净收益为正；按 21.2 节的负反馈，这时会有更多套利资金进场做空永续，把溢价和资金费压下来。
      {/if}
    </p>
  {/if}
  <p class="bt-foot">简化：BTC 起始价 45,100 美元（2026-12-21 快照），资本 10 万美元；资金费按天合并结算并记进空单保证金；忽略永续与现货之间的价差变化、借币成本和交易所风险；强平按“剩余保证金全部亏掉”保守处理，只按每天收盘价检查（实际盘中就可能触发）。仅为机制演示，不构成投资建议。</p>
</div>

<style>
  .bt-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .bt-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .bt-gap { margin-left: 0.6em; }
  .bt-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .bt-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .bt-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.5em; }
  .bt-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .bt-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .bt-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .bt-out { flex: 1 1 17em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .bt-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.12em 0; }
  .bt-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bt-line.hl b { color: var(--kb-chain); }
  .bt-line b.neg, .bt-res .neg { color: var(--kb-warn); }
  .bt-charts { flex: 1 1 16em; min-width: 0; max-width: 24em; display: flex; flex-direction: column; gap: 0.3em; }
  .bt-charts svg { width: 100%; height: auto; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .liq { stroke: var(--kb-warn); stroke-width: 1.2; stroke-dasharray: 4 3; }
  .price { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .boom { fill: var(--kb-warn); stroke: var(--sl-color-white); stroke-width: 1.2; }
  .fund { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .net { fill: none; stroke: var(--kb-chain); stroke-width: 2.2; }
  .lab { font-size: 10px; fill: var(--sl-color-gray-2); }
  .lab.warn { fill: var(--kb-warn); }
  .bt-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .k { display: inline-block; width: 1.2em; height: 0.25em; vertical-align: middle; margin-right: 0.3em; }
  .k.fund { background: var(--kb-def); }
  .k.net { background: var(--kb-chain); }
  .bt-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .bt-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
