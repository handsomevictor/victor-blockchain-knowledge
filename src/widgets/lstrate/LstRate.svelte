<script lang="ts">
  import { growth, netApr, netApy, rebaseState, wrappedState, rewardSplit, series, cachedRebasePool, syncedRebasePool, wrappedPool, validateLst, DEFAULT_LST, type LstParams } from "./lstrate";
  import { parseNum as parseRaw } from "../margin/margin";
  // margin.ts 的提示在小数时举例“2.5”，这里换成每个输入框合适的例子
  const parseNum = (t: string, min: number, max: number, name: string, eg = "") => {
    const r = parseRaw(t, min, max, name);
    return r.ok || !eg ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };

  let depText = $state("10");
  let aprText = $state("2.6");
  let feeText = $state("10");
  let daysText = $state("365");
  let rateText = $state("1.25");

  const pD = $derived(parseNum(depText, 0.000001, 1e9, "存入数量", "10"));
  const pA = $derived(parseNum(aprText, 0, 100, "毛年化", "2.6"));
  const pF = $derived(parseNum(feeText, 0, 99.99, "协议抽成", "10"));
  const pN = $derived(parseNum(daysText, 0, 3650, "天数", "365"));
  const pR = $derived(parseNum(rateText, 0.000001, 100, "起始汇率", "1.25"));
  const params = $derived<LstParams>({
    deposit: pD.ok ? pD.value : DEFAULT_LST.deposit,
    apr: pA.ok ? pA.value / 100 : 0,
    fee: pF.ok ? pF.value / 100 : 0,
    days: pN.ok ? pN.value : 0,
    rate0: pR.ok ? pR.value : 1,
  });
  const err = $derived.by(() => {
    for (const p of [pD, pA, pF, pN, pR]) if (!p.ok) return p.error;
    return validateLst(params);
  });

  const g = $derived(err ? 1 : growth(params.apr, params.fee, params.days));
  const rb = $derived(rebaseState(params, params.days));
  const rb0 = $derived(rebaseState(params, 0));
  const wr = $derived(wrappedState(params, params.days));
  const split = $derived(rewardSplit(params));
  const pts = $derived(err ? [] : series(params, 40));

  // 池子演示：rebase 池 1,000 个代币 + 1,000 ETH；包装池 1,000 ÷ 起始汇率 个包装代币 + 1,000 ETH；手续费 0.3%
  const POOL_ETH = 1000, POOL_FEE = 0.003;
  const cached = $derived(cachedRebasePool({ tokens: 1000, eth: POOL_ETH, fee: POOL_FEE }, g));
  const synced = $derived(syncedRebasePool({ tokens: 1000, eth: POOL_ETH, fee: POOL_FEE }, g));
  const wpool = $derived(wrappedPool({ tokens: POOL_ETH / params.rate0, eth: POOL_ETH, fee: POOL_FEE }, params.rate0, g));

  const num = (x: number, d = 4) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x: number, d = 2) => (x * 100).toFixed(d) + "%";

  // 图：余额随天数变化（两条线）
  const W = 320, H = 130, PL = 36, PR = 8, PT = 10, PB = 20;
  const yMax = $derived(pts.length ? Math.max(...pts.map((p) => Math.max(p.rebaseBalance, p.wrappedBalance))) * 1.04 : 1);
  const yMin = $derived(pts.length ? Math.min(...pts.map((p) => Math.min(p.rebaseBalance, p.wrappedBalance))) * 0.96 : 0);
  const sx = (d: number) => PL + (params.days > 0 ? d / params.days : 0) * (W - PL - PR);
  const sy = (v: number) => PT + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - PT - PB);
  const path = (key: "rebaseBalance" | "wrappedBalance") => pts.map((p, i) => `${i ? "L" : "M"}${sx(p.day).toFixed(1)},${sy(p[key]).toFixed(1)}`).join(" ");
</script>

<div class="lr">
  <div class="lr-ctl">
    <label>存入（ETH）<input type="text" inputmode="decimal" value={depText} oninput={(e) => (depText = e.currentTarget.value)} aria-invalid={!pD.ok} /></label>
    <label>毛年化（%）<input type="text" inputmode="decimal" value={aprText} oninput={(e) => (aprText = e.currentTarget.value)} aria-invalid={!pA.ok} /></label>
    <label>协议抽成（%）<input type="text" inputmode="decimal" value={feeText} oninput={(e) => (feeText = e.currentTarget.value)} aria-invalid={!pF.ok} /></label>
    <label>天数<input type="text" inputmode="numeric" value={daysText} oninput={(e) => (daysText = e.currentTarget.value)} aria-invalid={!pN.ok} /></label>
    <label>包装代币起始汇率<input type="text" inputmode="decimal" value={rateText} oninput={(e) => (rateText = e.currentTarget.value)} aria-invalid={!pR.ok} /></label>
  </div>
  <input class="lr-range" type="range" min="0" max="1825" step="1" value={pN.ok ? Math.min(1825, pN.value) : 0} oninput={(e) => (daysText = e.currentTarget.value)} aria-label="天数" />

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="lr-formula">增长倍数 g = (1 + {pct(params.apr)} × (1 − {pct(params.fee, 1)}) ÷ 365)<sup>{params.days}</sup> = <b>{num(g, 6)}</b></div>
    <div class="lr-cards">
      <div class="lr-card">
        <div class="lr-h">rebase 代币（如 stETH）</div>
        <div class="lr-line"><span>余额</span><b>{num(rb0.balance)} → {num(rb.balance)}</b></div>
        <div class="lr-line"><span>每个值多少 ETH</span><b>1（不变）</b></div>
        <div class="lr-line"><span>背后的份额</span><b>{num(rb.shares)}（不变）</b></div>
        <div class="lr-line hl"><span>价值（ETH）</span><b>{num(rb.value)}</b></div>
      </div>
      <div class="lr-card">
        <div class="lr-h">汇率代币（如 wstETH）</div>
        <div class="lr-line"><span>余额</span><b>{num(wr.balance)}（不变）</b></div>
        <div class="lr-line"><span>每个值多少 ETH</span><b>{num(params.rate0)} → {num(wr.rate)}</b></div>
        <div class="lr-line"><span>余额 × 汇率</span><b>{num(wr.balance)} × {num(wr.rate)}</b></div>
        <div class="lr-line hl"><span>价值（ETH）</span><b>{num(wr.value)}</b></div>
      </div>
    </div>
    <p class="lr-eq">两边价值相差 {Math.abs(rb.value - wr.value) < 1e-9 ? "0" : num(Math.abs(rb.value - wr.value), 12)} ETH：同一笔存款，只是“记账方式”不同。</p>
    <div class="lr-grid">
      <div class="lr-out">
        <div class="lr-line"><span>验证者赚到的毛奖励</span><b>{num(split.gross)} ETH</b></div>
        <div class="lr-line"><span>协议抽走（= 净奖励 × f ÷ (1 − f)）</span><b>{num(split.fee)} ETH</b></div>
        <div class="lr-line hl"><span>归你的净奖励</span><b>{num(split.net)} ETH</b></div>
        <div class="lr-line"><span>净年化 APR ／ 按天复利的 APY</span><b>{pct(netApr(params.apr, params.fee), 3)} ／ {pct(netApy(params.apr, params.fee), 3)}</b></div>
      </div>
      <div class="lr-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="两种代币的余额随时间变化">
          <line x1={PL} y1={H - PB} x2={W - PR} y2={H - PB} class="ax" />
          <path d={path("rebaseBalance")} class="l1" />
          <path d={path("wrappedBalance")} class="l2" />
          <text x={PL - 3} y={sy(yMax / 1.04) + 3} class="lab" text-anchor="end">{num(yMax / 1.04, 2)}</text>
          <text x={PL - 3} y={sy(yMin / 0.96) + 3} class="lab" text-anchor="end">{num(yMin / 0.96, 2)}</text>
          <text x={PL} y={H - 5} class="lab">第 0 天</text>
          <text x={W - PR} y={H - 5} class="lab" text-anchor="end">第 {params.days} 天</text>
        </svg>
        <p class="lr-legend"><span class="k1">━</span> rebase 代币的余额（一天天变多） <span class="k2">━</span> 汇率代币的余额（一直不变）</p>
      </div>
    </div>

    <div class="lr-h2">放进一个 x·y = k 池子（第 20 章的公式，手续费 0.3%）</div>
    <table class="lr-table">
      <thead><tr><th>池子</th><th>{params.days} 天后发生了什么</th><th class="num">被谁拿走（ETH）</th></tr></thead>
      <tbody>
        <tr><td>① rebase 代币 1,000 + 1,000 ETH，储备记在变量里（Uniswap v2 式）</td><td>合约里的代币变成 {num(cached.actual, 2)} 个，但记账的储备还是 1,000，池价仍是 1。多出来的 {num(cached.skimmable, 2)} 个不在储备里：谁先调用 skim 就归谁；没人 skim 时，下一笔交易会把它并进储备，LP 不一定拿得到。</td><td class="num">{num(cached.skimmable, 2)}（先动手的人）</td></tr>
        <tr><td>② 同一个池子，有人先调用 sync</td><td>储备变成 {num(cached.actual, 2)} 个，收益进了储备、算在 LP 名下，但池价从 1 跌到 {num(synced.spotBefore)}；套利者买走便宜的代币，池价回到 {num(synced.spotAfter)}。</td><td class="num">{num(synced.arbProfit, 4)}（套利者）</td></tr>
        <tr><td>③ 包装代币 {num(POOL_ETH / params.rate0, 2)} + 1,000 ETH</td><td>余额和储备都不变；公允汇率从 {num(params.rate0)} 涨到 {num(wpool.fair)}，池价还停在 {num(wpool.spotBefore)}，套利者买入后池价到 {num(wpool.spotAfter)}。</td><td class="num">{num(wpool.arbProfit, 4)}（套利者）</td></tr>
      </tbody>
    </table>
    <p class="lr-res" aria-live="polite">② 和 ③ 被套利拿走的差不多（不收手续费时完全相等）：价值上两种代币没有区别。真正的麻烦是 ①：不认识 rebase 的合约会让收益落到先动手的人手里，而不是 LP。这就是 DeFi 更喜欢包装版（wstETH、weETH）的原因。</p>
  {/if}
  <p class="lr-foot">简化：奖励按天发放、留在池子里按天复利，忽略罚没、提款与 gas；真实的 stETH 每天在预言机报告时 rebase 一次。抽成按奖励的比例收取。起始汇率 1.25 接近 2026-12 wstETH 对 stETH 的兑换比（本书按 DeFiLlama 价格估算），仅作示意。不构成投资建议。</p>
</div>

<style>
  .lr-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .lr-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .lr-ctl input { width: 7em; font-family: var(--sl-font-mono); }
  .lr-range { width: 100%; max-width: 24em; margin-bottom: 0.4em; }
  .lr-formula { font-size: 0.8em; color: var(--sl-color-gray-2); margin: 0.3em 0; padding: 0.3em 0.45em; background: var(--kb-surface-2); border-radius: 6px; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .lr-formula b { color: var(--kb-def); }
  .lr-cards { display: flex; flex-wrap: wrap; gap: 0.6em; }
  .lr-card, .lr-out { flex: 1 1 15em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .lr-h { font-size: 0.85em; font-weight: 600; color: var(--sl-color-white); margin-bottom: 0.2em; }
  .lr-h2 { font-size: 0.85em; font-weight: 600; color: var(--sl-color-white); margin: 0.8em 0 0.2em; }
  .lr-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.82em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .lr-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); font-weight: 600; }
  .lr-line.hl b { color: var(--kb-chain); }
  .lr-eq { font-size: 0.8em; color: var(--sl-color-gray-2); margin: 0.35em 0; }
  .lr-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; margin-top: 0.3em; }
  .lr-chart { flex: 1 1 15em; min-width: 0; max-width: 24em; }
  .lr-chart svg { width: 100%; height: auto; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .l1 { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .l2 { fill: none; stroke: var(--kb-chain); stroke-width: 2; stroke-dasharray: 5 3; }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .lr-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .k1 { color: var(--kb-def); } .k2 { color: var(--kb-chain); }
  .lr-table { width: 100%; border-collapse: collapse; font-size: 0.78em; display: table; margin: 0.3em 0; }
  .lr-table th, .lr-table td { padding: 0.25em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; vertical-align: top; color: var(--sl-color-gray-2); }
  .lr-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .lr-table .num { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .lr-res { margin: 0.4em 0 0; font-size: 0.83em; color: var(--sl-color-gray-2); }
  .lr-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
