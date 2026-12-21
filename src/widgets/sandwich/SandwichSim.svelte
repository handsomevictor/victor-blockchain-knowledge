<script lang="ts">
  import { DEFAULT_POOL, bestSandwich, maxFrontrun, profitCurve, parseNum, quote, accounting } from "./sandwich";

  const P = DEFAULT_POOL;
  const ETH_USD = P.usdc / P.eth; // 初始价 3000

  let uText = $state("30000");
  let sText = $state("1");
  let cText = $state("30");

  const u = $derived(parseNum(uText, 1, 100_000, "买入金额"));
  const s = $derived(parseNum(sText, 0, 50, "滑点容忍度"));
  const c = $derived(parseNum(cText, 0, 100_000, "攻击成本"));
  const err = $derived(!u.ok ? u.error : !s.ok ? s.error : !c.ok ? c.error : null);

  const res = $derived(u.ok && s.ok && c.ok ? bestSandwich(P, u.value, s.value / 100, c.value) : null);
  const acc = $derived(res && res.worth && u.ok && s.ok ? accounting(P, u.value, s.value / 100, res.a) : null);
  const hi = $derived(u.ok && s.ok ? maxFrontrun(P, u.value, s.value / 100) : 0);
  // 用户自己的价格冲击（没人插队时）
  const impact = $derived(u.ok ? ((P.usdc + u.value) / (P.eth - quote(P, u.value))) / ETH_USD - 1 : 0);
  const reason = $derived(
    !res || res.worth ? null
    : s.ok && s.value === 0 ? "滑点容忍度是 0：攻击者前置买哪怕一点点，你的交易就会回滚，没有可夹的空间。"
    : res.gross <= 0 ? `你这笔交易只会把价格推高约 ${(impact * 100).toFixed(2)}%，不够攻击者付两次 0.3% 的池子手续费：前置买入再卖出，怎么做都亏。`
    : `毛利只有 $${f2(res.gross)}，不够付 $${c.ok ? f2(c.value) : "?"} 的 gas 和小费，不值得夹。`,
  );

  // 滑点—利润曲线（0–5%）
  const curve = $derived(u.ok && c.ok ? profitCurve(P, u.value, 0, 0.05, 51, c.value) : []);
  const W = 340, H = 150, L = 44, R = 10, T = 12, B = 26;
  const pw = W - L - R, ph = H - T - B;
  const ymax = $derived(niceMax(Math.max(1, ...curve.map((p) => p.net))));
  const cx = (slip: number) => L + (slip / 0.05) * pw;
  const cy = (v: number) => T + ph - (v / ymax) * ph;
  const pts = $derived(curve.map((p) => `${cx(p.slip).toFixed(1)},${cy(p.net).toFixed(1)}`).join(" "));
  const cur = $derived(res && s.ok && s.value <= 5 ? { x: cx(s.value / 100), y: cy(res.worth ? res.net : 0) } : null);

  function niceMax(v: number) {
    const e = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * e >= v) return m * e;
    return 10 * e;
  }
  function f2(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function f4(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 }); }
  function f0(v: number) { return v.toLocaleString("en-US", { maximumFractionDigits: 0 }); }

  // 价格阶梯图
  const PW = 340, PH = 120, PL = 44, PR = 10, PT = 10, PB = 24;
  const prices = $derived(res ? res.result.prices : null);
  const pmin = $derived(prices ? Math.min(...prices) : 0);
  const pmax = $derived(prices ? Math.max(...prices) : 1);
  const py = (v: number) => {
    const lo = pmin - (pmax - pmin) * 0.15 - 0.5, up = pmax + (pmax - pmin) * 0.15 + 0.5;
    return PT + (PH - PT - PB) * (1 - (v - lo) / (up - lo));
  };
  const px = (i: number) => PL + ((PW - PL - PR) / 4) * (i + 0.5);
  const stageNames = ["开始", "① 后", "② 后", "③ 后"];
</script>

<div class="sw">
  <div class="sw-ctl">
    <label>你用多少 USDC 买 ETH<input type="text" inputmode="decimal" value={uText} oninput={(e) => (uText = e.currentTarget.value)} aria-invalid={!u.ok} /></label>
    <label>滑点容忍度（%）<input type="text" inputmode="decimal" value={sText} oninput={(e) => (sText = e.currentTarget.value)} aria-invalid={!s.ok} /></label>
    <label>攻击成本（gas + 给建块者的小费，美元）<input type="text" inputmode="decimal" value={cText} oninput={(e) => (cText = e.currentTarget.value)} aria-invalid={!c.ok} /></label>
  </div>
  <div class="sw-row" role="group" aria-label="滑点预设">
    <span class="sw-hint">滑点：</span>
    {#each ["0", "0.1", "0.5", "1", "3", "5"] as v}
      <button type="button" class="small" class:on={sText === v} onclick={() => (sText = v)}>{v}%</button>
    {/each}
  </div>
  <p class="sw-pool">池子（虚构）：{f0(P.eth)} ETH + {f0(P.usdc)} USDC，现价 {f0(ETH_USD)} USDC/ETH，每笔交易手续费 0.3%。买入金额最多 100,000 USDC：池子只有 300 万 USDC，更大的单子会把价格推得很离谱，现实中会拆单或走更深的池子。</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res}
    {@const r = res.result}
    <p class="sw-quote">钱包报价：你能买到 <b>{f4(r.quoteOut)}</b> ETH；按滑点 {s.ok ? s.value : ""}% 算，“最少收到” <b>{f4(r.minOut)}</b> ETH。你自己这笔交易会把价格推高约 {(impact * 100).toFixed(2)}%。</p>

    {#if res.worth}
      <ol class="sw-steps">
        <li class="atk"><b>① 攻击者先买</b>：用 {f0(res.a)} USDC 买到 {f4(r.frontEth)} ETH。<span class="muted">（不让你回滚的上限是 {f0(hi)} USDC）</span></li>
        <li class="you"><b>② 你的交易</b>：照常成交，但价格已被抬高，只拿到 <b>{f4(r.victimOut)}</b> ETH，{res.a >= hi * 0.999 ? "刚好卡在“最少收到”上，没有回滚" : "仍高于“最少收到”，没有回滚"}。</li>
        <li class="atk"><b>③ 攻击者再卖</b>：把 {f4(r.frontEth)} ETH 全部卖回，拿回 {f2(r.backUsdc)} USDC。</li>
      </ol>
      <figure class="sw-fig">
        <svg viewBox={`0 0 ${PW} ${PH}`} role="img" aria-label="三笔交易前后的池内价格">
          {#each r.prices as p, i}
            <rect x={px(i) - 22} y={py(p)} width="44" height={PH - PB - py(p)} class:atk={i === 1 || i === 3} class:you={i === 2} class="bar" />
            <text x={px(i)} y={py(p) - 3} class="val" text-anchor="middle">{f0(p)}</text>
            <text x={px(i)} y={PH - 8} class="tick" text-anchor="middle">{stageNames[i]}</text>
          {/each}
          <line x1={PL - 4} x2={PW - PR} y1={PH - PB} y2={PH - PB} class="axis" />
          <text x={4} y={PT + 8} class="tick">USDC/ETH</text>
        </svg>
        <figcaption>池内价格（纵轴从中间截取，放大了差别）：① 攻击者把价格抬高，② 你在更高的价格买入、再把它抬高，③ 攻击者高价卖出，价格回落。</figcaption>
      </figure>
      <div class="sw-stats" aria-live="polite">
        <div><span>你少拿的 ETH</span><b>{f4(r.victimLossEth)}</b></div>
        <div><span>约合（按交易后池价 {acc ? f0(acc.postPrice) : ""}）</span><b class="bad">${acc ? f2(acc.lossUsd) : ""}</b></div>
        <div><span>攻击者毛利</span><b>${f2(res.gross)}</b></div>
        <div><span>扣掉成本后净赚</span><b class="good">${f2(res.net)}</b></div>
      </div>
      {#if acc}<p class="sw-note">对账：和没人插队相比，你少拿的 ETH 留在了池子里，攻击者的毛利是从池子里拿走的 USDC。池子净得 = 你少拿的 ETH × 交易后池价 − 攻击者毛利 = ${f2(acc.lossUsd)} − ${f2(acc.gross)} = <b>${f2(acc.poolNet)}</b>，归池子的流动性提供者；滑点不大时，它约等于攻击者两次交易付给池子的手续费（约 ${f2(acc.attackerFees)}）。</p>{/if}
    {:else}
      <p class="sw-safe" aria-live="polite">✓ 这笔交易不会被夹。{reason}</p>
    {/if}

    <figure class="sw-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="滑点容忍度与攻击者最大净利润">
        {#each [0, 0.25, 0.5, 0.75, 1] as k}
          <line x1={L} x2={W - R} y1={cy(ymax * k)} y2={cy(ymax * k)} class="grid" />
          <text x={L - 4} y={cy(ymax * k) + 3} class="tick" text-anchor="end">${f0(ymax * k)}</text>
        {/each}
        {#each [0, 1, 2, 3, 4, 5] as k}
          <text x={cx(k / 100)} y={H - 10} class="tick" text-anchor="middle">{k}%</text>
        {/each}
        <polyline points={pts} class="line" />
        {#if cur}<circle cx={cur.x} cy={cur.y} r="4" class="dot" />{/if}
        <text x={W - R} y={H - 1} class="tick" text-anchor="end">滑点容忍度</text>
      </svg>
      <figcaption>攻击者能赚到的最大净利润 vs 你设的滑点容忍度（买入金额和攻击成本按上面填的；圆点是当前设置）。滑点越大，被夹得越狠。</figcaption>
    </figure>
  {/if}
</div>

<style>
  .sw-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .sw-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); max-width: 100%; }
  .sw-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .sw-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin: 0.5em 0; }
  .sw-row button.small { font-size: 0.8em; }
  .sw-row button.on { border-color: var(--kb-chain); color: var(--kb-chain); }
  .sw-hint { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .sw-pool, .sw-quote, .sw-note { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .sw-quote b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .sw-steps { margin: 0.5em 0; padding-left: 0; list-style: none; font-size: 0.86em; }
  .sw-steps li { margin: 0.3em 0; padding: 0.35em 0.55em; border-left: 3px solid var(--sl-color-gray-4); background: var(--kb-surface); border-radius: 4px; }
  .sw-steps li.atk { border-left-color: var(--kb-warn); }
  .sw-steps li.you { border-left-color: var(--kb-def); }
  .sw-steps b { color: var(--sl-color-white); }
  .muted { color: var(--sl-color-gray-3); }
  .sw-fig { margin: 0.6em 0 0; }
  .sw-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .sw-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .bar { fill: var(--sl-color-gray-4); opacity: 0.75; }
  .bar.atk { fill: var(--kb-warn); }
  .bar.you { fill: var(--kb-def); }
  .val { font-size: 9px; fill: var(--sl-color-white); font-family: var(--sl-font-mono); }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .line { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .dot { fill: var(--kb-warn); stroke: var(--sl-color-white); stroke-width: 1; }
  .sw-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8em, 1fr)); gap: 0.4em; margin-top: 0.6em; }
  .sw-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .sw-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .sw-stats b { font-family: var(--sl-font-mono); font-size: 0.9em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .sw-stats b.bad { color: var(--kb-warn); }
  .sw-stats b.good { color: var(--kb-chain); }
  .sw-safe { margin: 0.6em 0; padding: 0.45em 0.6em; border: 1px solid var(--kb-def); border-radius: 6px; font-size: 0.88em; color: var(--sl-color-gray-1); }
</style>
