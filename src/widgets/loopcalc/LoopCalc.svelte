<script lang="ts">
  import { loopRounds, leverageAfter, maxLeverage, netApy, liqRatio, daysToLiq, flashPlan, validateLoop } from "./loopcalc";
  import { parseNum } from "../margin/margin";

  const CASES = {
    vol: { label: "存 SOL、借 USDC、再买 SOL", coll: "SOL", debt: "USDC", ltv: "70", lt: "75", s: "5", b: "8", what: "SOL 价格", price: 58 },
    lst: { label: "存 jitoSOL、借 SOL（同向资产）", coll: "jitoSOL", debt: "SOL", ltv: "85", lt: "90", s: "7", b: "5.5", what: "jitoSOL 对 SOL 的兑换比", price: 0 },
  } as const;
  type CaseId = keyof typeof CASES;

  let cid = $state<CaseId>("vol");
  let principalText = $state("100");
  let ltvText = $state<string>(CASES.vol.ltv);
  let ltText = $state<string>(CASES.vol.lt);
  let sText = $state<string>(CASES.vol.s);
  let bText = $state<string>(CASES.vol.b);
  let loopsText = $state("5");

  const c = $derived(CASES[cid]);
  const pA = $derived(parseNum(principalText, 0.000001, 1e12, "本金"));
  const pL = $derived(parseNum(ltvText, 0, 100, "每轮借款比例（LTV）"));
  const pT = $derived(parseNum(ltText, 0.1, 100, "清算阈值"));
  const pS = $derived(parseNum(sText, 0, 1000, "存款利率"));
  const pB = $derived(parseNum(bText, 0, 1000, "借款利率"));
  const pN = $derived(parseNum(loopsText, 0, 40, "循环次数"));
  const err = $derived.by(() => {
    for (const p of [pA, pL, pT, pS, pB, pN]) if (!p.ok) return p.error;
    if (pL.ok && pL.value >= 100) return "每轮借款比例不能达到 100%：那意味着不用本金也能无限借，协议不会允许。";
    return validateLoop({ ltv: pL.ok ? pL.value / 100 : 0, lt: pT.ok ? pT.value / 100 : 0, loops: pN.ok ? pN.value : 0 });
  });

  const A = $derived(pA.ok ? pA.value : 0);
  const t = $derived(pL.ok ? pL.value / 100 : 0);
  const lt = $derived(pT.ok ? pT.value / 100 : 0);
  const s = $derived(pS.ok ? pS.value / 100 : 0);
  const b = $derived(pB.ok ? pB.value / 100 : 0);
  const n = $derived(pN.ok ? pN.value : 0);
  const rounds = $derived(err ? [] : loopRounds(A, t, n));
  const L = $derived(err ? 1 : leverageAfter(t, n));
  const Lmax = $derived(err ? 1 : maxLeverage(t));
  const apy = $derived(netApy(L, s, b));
  const k = $derived(liqRatio(L, lt));
  const hf0 = $derived(L > 1 ? (L * lt) / (L - 1) : Infinity);
  const days = $derived(daysToLiq(L, lt, s, b));
  const beB = $derived(L > 1 ? (s * L) / (L - 1) : Infinity);
  const flash = $derived(flashPlan(A, L));

  function pick(id: CaseId) {
    cid = id;
    ltvText = CASES[id].ltv;
    ltText = CASES[id].lt;
    sText = CASES[id].s;
    bText = CASES[id].b;
  }

  const num = (x: number, d = 2) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x: number, d = 2) => (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(d) + "%";

  // 条形图：每轮之后的杠杆
  const W = 320, H = 120, PL = 26, PR = 8, PT = 10, PB = 18;
  const yTop = $derived(Math.max(2, Lmax) * 1.08);
  const bw = $derived((W - PL - PR) / Math.max(rounds.length, 1));
  const sy = (v: number) => PT + (1 - v / yTop) * (H - PT - PB);
</script>

<div class="lc">
  <div class="lc-row" role="group" aria-label="情景">
    <span class="lc-lab">情景</span>
    {#each Object.entries(CASES) as [id, x]}
      <button type="button" class:on={cid === id} aria-pressed={cid === id} onclick={() => pick(id as CaseId)}>{x.label}</button>
    {/each}
  </div>
  <div class="lc-ctl">
    <label>本金（{c.coll}）<input type="text" inputmode="decimal" value={principalText} oninput={(e) => (principalText = e.currentTarget.value)} aria-invalid={!pA.ok} /></label>
    <label>每轮借款比例 LTV（%）<input type="text" inputmode="decimal" value={ltvText} oninput={(e) => (ltvText = e.currentTarget.value)} aria-invalid={!pL.ok || !!err} /></label>
    <label>清算阈值（%）<input type="text" inputmode="decimal" value={ltText} oninput={(e) => (ltText = e.currentTarget.value)} aria-invalid={!pT.ok} /></label>
    <label>存款利率（%/年）<input type="text" inputmode="decimal" value={sText} oninput={(e) => (sText = e.currentTarget.value)} aria-invalid={!pS.ok} /></label>
    <label>借款利率（%/年）<input type="text" inputmode="decimal" value={bText} oninput={(e) => (bText = e.currentTarget.value)} aria-invalid={!pB.ok} /></label>
    <label>循环次数<input type="text" inputmode="numeric" value={loopsText} oninput={(e) => (loopsText = e.currentTarget.value)} aria-invalid={!pN.ok} /></label>
  </div>
  <div class="lc-row">
    <input class="lc-range" type="range" min="0" max="20" step="1" value={pN.ok ? Math.min(20, pN.value) : 0} oninput={(e) => (loopsText = e.currentTarget.value)} aria-label="循环次数" />
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="lc-grid">
      <div class="lc-out">
        <div class="lc-line"><span>总存入 ／ 总借款</span><b>{num(rounds.at(-1)!.totalDeposit)} ／ {num(rounds.at(-1)!.totalDebt)} {c.coll}</b></div>
        <div class="lc-line hl"><span>杠杆 L（总存入 ÷ 本金）</span><b>{num(L, 3)} 倍</b></div>
        <div class="lc-line"><span>无限循环的极限 1 ÷ (1 − LTV)</span><b>{num(Lmax, 3)} 倍</b></div>
        <div class="lc-formula">净年化{cid === "vol" ? "（只算利息，不含 SOL 涨跌）" : ""} = L × 存款 − (L − 1) × 借款<br />= {num(L, 3)} × {pct(s)} − {num(L - 1, 3)} × {pct(b)} = <b class:neg={apy < 0}>{pct(apy)}</b></div>
        <div class="lc-line"><span>借款利率超过多少就倒亏</span><b>{beB === Infinity ? "—" : pct(beB)}</b></div>
        <div class="lc-line"><span>开仓时健康因子</span><b>{hf0 === Infinity ? "∞（没借钱）" : num(hf0, 3)}</b></div>
        <div class="lc-line"><span>{c.what}跌多少会被清算</span><b class:neg={k !== null && 1 - k < 0.1}>{k === null ? "不会（没有借款）" : pct(1 - k, 1)}</b></div>
        {#if cid === "vol" && k !== null}<div class="lc-line"><span>即 SOL 从 58 跌到</span><b>{num(58 * k, 2)}</b></div>{/if}
        <div class="lc-line"><span>价格不动、只靠利息拖到清算</span><b class:neg={days !== null}>{days !== null ? `约 ${num(days, 0)} 天` : L <= 1 ? "不会（没有借款）" : "不会（存款利率 ≥ 借款利率）"}</b></div>
      </div>
      <div class="lc-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每轮循环之后的杠杆">
          <line x1={PL} y1={sy(Lmax)} x2={W - PR} y2={sy(Lmax)} class="lim" />
          <text x={W - PR} y={sy(Lmax) - 3} class="lab" text-anchor="end">极限 {num(Lmax, 2)} 倍</text>
          <line x1={PL} y1={H - PB} x2={W - PR} y2={H - PB} class="ax" />
          {#each rounds as r, i}
            <rect x={PL + i * bw + bw * 0.12} y={sy(r.totalDeposit / A)} width={bw * 0.76} height={H - PB - sy(r.totalDeposit / A)} class="bar" />
          {/each}
          <text x={PL - 3} y={sy(1) + 3} class="lab" text-anchor="end">1</text>
          <text x={PL} y={H - 4} class="lab">第 0 轮</text>
          {#if n > 0}<text x={W - PR} y={H - 4} class="lab" text-anchor="end">第 {n} 轮</text>{/if}
        </svg>
        <p class="lc-legend">每根柱子是那一轮之后的杠杆；越往后加得越少，永远到不了虚线。</p>
      </div>
    </div>
    <table class="lc-table">
      <thead><tr><th>轮</th><th class="num">本轮借出再存入</th><th class="num">杠杆</th><th class="num">跌多少清算</th></tr></thead>
      <tbody>
        {#each rounds.filter((_, i) => i < 6 || i === rounds.length - 1) as r}
          {@const Lr = r.totalDeposit / A}
          {@const kr = liqRatio(Lr, lt)}
          <tr><td>{r.round === 0 ? "本金" : r.round}</td><td class="num">{r.round === 0 ? num(r.deposit) : num(r.borrow)}</td><td class="num">{num(Lr, 3)}</td><td class="num">{kr === null ? "—" : pct(1 - kr, 1)}</td></tr>
          {#if r.round === 5 && rounds.length > 7}<tr><td colspan="4" class="gap">……</td></tr>{/if}
        {/each}
      </tbody>
    </table>
    <p class="lc-res" aria-live="polite">
      {#if apy < 0}
        <b class="neg">利差为负：</b>借款利率 {pct(b)} 高于“倒亏线” {pct(beB)}，循环越多亏得越快。杠杆把利差放大了 L − 1 = {num(L - 1, 2)} 倍。
      {:else if L > 1}
        净年化 {pct(apy)} 来自“存款利率 × L”减去“借款利率 × (L − 1)”：杠杆同时放大了收益和利率变化的影响。借款利率一旦升到 {pct(beB)} 以上，收益就转负；{c.what}跌 {k === null ? "—" : pct(1 - k, 1)} 就会被清算。
      {:else}
        循环次数为 0：只存不借，没有杠杆，也不会被清算。
      {/if}
    </p>
    {#if L > 1}<p class="lc-flash">一键版（闪电贷）：想直接做到 {num(L, 2)} 倍，可以在一笔交易里闪电借 {num(flash.flash)} {c.coll}（或等值 {c.debt} 换成 {c.coll}），连同本金存入 {num(flash.deposit)}，再借出等值 {num(flash.borrow)} 还掉闪电贷。结果和循环 {n} 次一样，只是一次完成、少付几轮手续费和滑点。</p>{/if}
  {/if}
  <p class="lc-foot">简化：每轮按同一个比例借，忽略兑换的手续费和滑点、借款手续费；利率按不变的年化计；“跌多少清算”指{c.what}相对开仓时的变化（另一边视为不变）。情景里的利率和参数都是示意值，不代表任何协议的实时数据。仅为机制演示，不构成投资建议。</p>
</div>

<style>
  .lc-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .lc-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .lc-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .lc-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .lc-range { width: 100%; max-width: 24em; }
  .lc-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .lc-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .lc-ctl input { width: 7em; font-family: var(--sl-font-mono); }
  .lc-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .lc-out { flex: 1 1 17em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .lc-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .lc-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .lc-line.hl b { color: var(--kb-chain); }
  .lc-formula { font-size: 0.78em; color: var(--sl-color-gray-2); margin: 0.3em 0; padding: 0.3em 0.45em; background: var(--kb-surface-2); border-radius: 6px; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .lc-formula b { color: var(--kb-def); }
  .neg { color: var(--kb-warn) !important; }
  .lc-chart { flex: 1 1 15em; min-width: 0; max-width: 24em; }
  .lc-chart svg { width: 100%; height: auto; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .lim { stroke: var(--kb-chain); stroke-width: 1.2; stroke-dasharray: 4 3; }
  .bar { fill: var(--kb-def); opacity: 0.85; }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .lc-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .lc-table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0.5em 0 0.3em; }
  .lc-table th, .lc-table td { padding: 0.22em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .lc-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .lc-table th.num { white-space: normal; }
  .lc-table .num { font-family: var(--sl-font-mono); text-align: right; white-space: nowrap; color: var(--sl-color-white); }
  .lc-table .gap { text-align: center; color: var(--sl-color-gray-3); }
  .lc-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .lc-flash { margin: 0.4em 0 0; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .lc-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
