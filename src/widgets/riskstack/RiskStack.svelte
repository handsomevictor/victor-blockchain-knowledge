<script lang="ts">
  import { summarize, validateLayers, wipeDrop, DEFAULT_LAYERS, type Layer } from "./riskstack";
  import { parseNum as parseRaw } from "../margin/margin";
  const parseNum = (t: string, min: number, max: number, name: string, eg = "") => {
    const r = parseRaw(t, min, max, name);
    return r.ok || !eg ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };

  type Row = { id: string; name: string; p: string; loss: string; on: boolean };
  const toRow = (x: Layer): Row => ({ id: x.id, name: x.name, p: String(+(x.p * 100).toFixed(4)), loss: String(+(x.loss * 100).toFixed(4)), on: x.on });
  type Preset = { id: string; label: string; on: string[]; lev: string; y: string; b: string };
  const PRESETS: Preset[] = [
    { id: "native", label: "自己质押", on: ["val"], lev: "1", y: "2.6", b: "0" },
    { id: "lst", label: "LST", on: ["val", "lst"], lev: "1", y: "2.34", b: "0" },
    { id: "lrt", label: "LST + 再质押 + LRT", on: ["val", "lst", "avs", "lrt"], lev: "1", y: "2.5", b: "0" },
    { id: "loop", label: "再拿去循环借贷", on: ["val", "lst", "avs", "lrt", "lend"], lev: "4.15", y: "2.5", b: "2" },
  ];
  let rows = $state<Row[]>(DEFAULT_LAYERS.map(toRow));
  let levText = $state("4.15");
  let ltText = $state("93");
  let penText = $state("1");
  let yText = $state("2.5");
  let bText = $state("2");
  let rho = $state(0);
  let preset = $state("loop");
  function pick(p: Preset) {
    preset = p.id;
    rows = DEFAULT_LAYERS.map((x) => ({ ...toRow(x), on: p.on.includes(x.id) }));
    levText = p.lev; yText = p.y; bText = p.b;
  }

  const parsed = $derived(rows.map((r) => ({ r, p: parseNum(r.p, 0, 100, `“${r.name}”的概率`, "1"), l: parseNum(r.loss, 0, 100, `“${r.name}”的损失`, "30") })));
  const pLev = $derived(parseNum(levText, 1, 20, "杠杆", "4.15"));
  const pLt = $derived(parseNum(ltText, 1, 100, "清算阈值", "93"));
  const pPen = $derived(parseNum(penText, 0, 50, "清算罚金", "1"));
  const pY = $derived(parseNum(yText, 0, 100, "抵押品收益", "2.5"));
  const pB = $derived(parseNum(bText, 0, 100, "借款利率", "2"));
  const layers = $derived<Layer[]>(parsed.map(({ r, p, l }) => ({ id: r.id, name: r.name, on: r.on, p: p.ok ? p.value / 100 : 0, loss: l.ok ? l.value / 100 : 0 })));
  const err = $derived.by(() => {
    for (const x of parsed) { if (!x.p.ok) return x.p.error; if (!x.l.ok) return x.l.error; }
    for (const p of [pLev, pLt, pPen, pY, pB]) if (!p.ok) return p.error;
    if (pLev.ok && pLt.ok && pLev.value > 1 && (pLev.value - 1) / pLev.value >= pLt.value / 100) return `杠杆 ${pLev.value} 倍时债务占抵押品的 ${(((pLev.value - 1) / pLev.value) * 100).toFixed(1)}%，已经超过清算阈值 ${pLt.value}%：一开仓就会被清算。请降低杠杆或提高清算阈值。`;
    return validateLayers(layers, pLev.ok ? pLev.value : 1);
  });
  const opts = $derived({ leverage: pLev.ok ? pLev.value : 1, lt: pLt.ok ? pLt.value / 100 : 0.9, penalty: pPen.ok ? pPen.value / 100 : 0, rho, collYield: pY.ok ? pY.value / 100 : 0, borrow: pB.ok ? pB.value / 100 : 0 });
  const s = $derived(err ? null : summarize(layers, opts));
  const nOn = $derived(layers.filter((x) => x.on).length);

  const pct = (x: number, d = 2) => (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(d) + "%";
  // 条形图：净年化、期望年损失、风险调整后
  const W = 320, H = 96, PL = 92, PR = 44;
  const bars = $derived(s ? [
    { k: "净年化（含杠杆）", v: s.netYield, c: "b1" },
    { k: "期望年损失", v: -s.expLoss, c: "b2" },
    { k: "风险调整后", v: s.riskAdjusted, c: s.riskAdjusted < 0 ? "b2" : "b3" },
  ] : []);
  const vmax = $derived(bars.length ? Math.max(0.005, ...bars.map((b) => Math.abs(b.v))) : 1);
  const zx = $derived(PL + (W - PL - PR) / 2);
  const bx = (v: number) => ((W - PL - PR) / 2) * (v / vmax);
</script>

<div class="rs">
  <div class="rs-row" role="group" aria-label="叠到第几层">
    <span class="rs-lab">叠到</span>
    {#each PRESETS as p}<button type="button" class:on={preset === p.id} aria-pressed={preset === p.id} onclick={() => pick(p)}>{p.label}</button>{/each}
  </div>
  <table class="rs-table">
    <thead><tr><th>算</th><th>这一层</th><th class="num">年化概率 %</th><th class="num">出事损失 %</th></tr></thead>
    <tbody>
      {#each rows as r, i}
        <tr class:off={!r.on}>
          <td><input type="checkbox" bind:checked={rows[i].on} aria-label={`计入“${r.name}”`} /></td>
          <td>{r.name}</td>
          <td class="num"><input type="text" inputmode="decimal" bind:value={rows[i].p} aria-label={`${r.name}的年化概率`} aria-invalid={!parsed[i].p.ok} /></td>
          <td class="num"><input type="text" inputmode="decimal" bind:value={rows[i].loss} aria-label={`${r.name}出事时的损失比例`} aria-invalid={!parsed[i].l.ok} /></td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="rs-ctl">
    <label>杠杆（倍）<input type="text" inputmode="decimal" bind:value={levText} aria-invalid={!pLev.ok} /></label>
    <label>清算阈值（%）<input type="text" inputmode="decimal" bind:value={ltText} aria-invalid={!pLt.ok} /></label>
    <label>清算罚金（%）<input type="text" inputmode="decimal" bind:value={penText} aria-invalid={!pPen.ok} /></label>
    <label>抵押品收益（%/年）<input type="text" inputmode="decimal" bind:value={yText} aria-invalid={!pY.ok} /></label>
    <label>借款利率（%/年）<input type="text" inputmode="decimal" bind:value={bText} aria-invalid={!pB.ok} /></label>
  </div>
  <label class="rs-rho">各层的相关性 ρ = {rho.toFixed(2)}（0 = 互不相干，1 = 同一个冲击依次击穿）
    <input type="range" min="0" max="1" step="0.05" bind:value={rho} aria-label="相关性" />
  </label>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if s}
    <div class="rs-grid">
      <div class="rs-out">
        <div class="rs-line"><span>至少一层出事：独立 1 − Π(1 − p)</span><b>{pct(s.pAny, 3)}</b></div>
        <div class="rs-line"><span>至少一层出事：完全相关 max p</span><b>{pct(s.pAnyCorr, 3)}</b></div>
        <div class="rs-line hl"><span>按 ρ = {rho.toFixed(2)} 混合</span><b>{pct(s.pAnyMix, 3)}</b></div>
        <div class="rs-line"><span>任何相关性下的范围</span><b>{pct(s.bounds.low, 2)} ～ {pct(s.bounds.high, 2)}</b></div>
        <div class="rs-line"><span>{nOn} 层同时出事：独立 ／ 相关</span><b>{s.pAll < 1e-6 && s.pAll > 0 ? (s.pAll * 100).toExponential(1) + "%" : pct(s.pAll, 4)} ／ {pct(s.pAllCorr, 2)}</b></div>
        <div class="rs-line"><span>期望年损失：不加杠杆 → 加杠杆</span><b class="neg">{pct(s.expLossUnlev, 3)} → {pct(s.expLoss, 3)}</b></div>
        <div class="rs-line"><span>最坏情况（全部出事）</span><b class="neg">亏 {pct(s.worst, 1)}</b></div>
        {#if s.liqDrop !== null}<div class="rs-line"><span>抵押品相对 ETH 跌多少被清算</span><b>{pct(s.liqDrop, 1)}</b></div>{/if}
        <div class="rs-line"><span>净年化 = L × 收益 − (L − 1) × 借款</span><b>{pct(s.netYield, 2)}</b></div>
        <div class="rs-line hl"><span>风险调整后 = 净年化 − 期望损失</span><b class:neg={s.riskAdjusted < 0}>{pct(s.riskAdjusted, 2)}</b></div>
      </div>
      <div class="rs-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="净年化、期望年损失与风险调整后收益">
          <line x1={zx} y1="4" x2={zx} y2={H - 4} class="ax" />
          {#each bars as b, i}
            <text x={PL - 4} y={18 + i * 28} class="lab" text-anchor="end">{b.k}</text>
            <rect x={b.v >= 0 ? zx : zx + bx(b.v)} y={8 + i * 28} width={Math.abs(bx(b.v))} height="15" class={b.c} />
            <text x={b.v >= 0 ? zx + bx(b.v) + 3 : zx + 3} y={19 + i * 28} class="lab">{pct(b.v, 2)}</text>
          {/each}
        </svg>
        <p class="rs-legend">中线是 0。期望损失画在左边（负数）。</p>
      </div>
    </div>
    <p class="rs-res" aria-live="polite">
      {#if s.riskAdjusted < 0}
        <b class="neg">按这组假设，</b>扣掉期望损失之后的收益是负的：多出来的收益不够补偿多叠上去的风险。
      {:else if opts.leverage > 1}
        杠杆把收益放大到 {pct(s.netYield)}，也把期望损失从 {pct(s.expLossUnlev, 3)} 放大到 {pct(s.expLoss, 3)}：一层损失 {pct(s.liqDrop ?? 0, 1)} 以上就会触发清算，损失 {pct(wipeDrop(opts.leverage, opts.lt, opts.penalty), 1)} 以上本金归零（已算上清算罚金）。
      {:else}
        不加杠杆时期望损失约等于各层“概率 × 损失”之和（这里是 {pct(s.sumPL, 3)}，精确值 {pct(s.expLoss, 3)}）。叠的层越多，“至少一层出事”的概率越接近各层概率之和。
      {/if}
      相关性越高，“至少一层出事”的概率越低，但“几层一起出事”的概率越高——尾部更厚。
    </p>
  {/if}
  <p class="rs-foot"><b>所有默认概率和损失都是示意假设，不是任何协议的真实概率。</b>按年计；几层同时出事时损失相乘；杠杆按“同向资产循环”计（债务以 ETH 计），跌破清算线时按整笔清算扣罚金（简化）；完全相关指同一个随机冲击按概率从大到小依次击穿各层；ρ 在两种情形之间线性混合。仅为机制演示，不构成投资建议。</p>
</div>

<style>
  .rs-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .rs-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .rs-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .rs-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .rs-table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0 0 0.4em; }
  .rs-table th, .rs-table td { padding: 0.2em 0.3em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .rs-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .rs-table .num { text-align: right; }
  .rs-table input[type="text"] { width: 4.6em; font-family: var(--sl-font-mono); text-align: right; }
  .rs-table tr.off td { opacity: 0.55; }
  .rs-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .rs-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .rs-ctl input { width: 6.5em; font-family: var(--sl-font-mono); }
  .rs-rho { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); margin-bottom: 0.4em; }
  .rs-rho input { width: 100%; max-width: 24em; }
  .rs-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .rs-out { flex: 1 1 18em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .rs-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.82em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .rs-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .rs-line.hl b { color: var(--kb-chain); }
  .neg { color: var(--kb-warn) !important; }
  .rs-chart { flex: 1 1 15em; min-width: 0; max-width: 24em; }
  .rs-chart svg { width: 100%; height: auto; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .b1 { fill: var(--kb-def); } .b2 { fill: var(--kb-warn); } .b3 { fill: var(--kb-chain); }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .rs-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .rs-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .rs-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
