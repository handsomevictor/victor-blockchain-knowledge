<script lang="ts">
  import { vaultMetrics, accrue, redeem, redemptionOrder, validateVault, DEFAULT_TROVES, REDEEM_SKIP_BELOW, type Mode } from "./cdpvault";
  import { parseNum as parseRaw } from "../margin/margin";
  const parseNum = (t: string, min: number, max: number, name: string, eg = "") => {
    const r = parseRaw(t, min, max, name);
    return r.ok || !eg ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };

  let tab = $state<"vault" | "redeem">("vault");

  // ---- 开金库 ----
  let qtyText = $state("10");
  let priceText = $state("1500");
  let debtText = $state("6000");
  let mcrText = $state("150");
  let feeText = $state("5");
  let daysText = $state("365");
  const pQ = $derived(parseNum(qtyText, 0.0001, 1e7, "ETH 数量", "10"));
  const pP = $derived(parseNum(priceText, 0.01, 1e7, "ETH 价格", "1500"));
  const pDebt = $derived(parseNum(debtText, 0, 1e12, "借出的稳定币", "6000"));
  const pMcr = $derived(parseNum(mcrText, 1, 1000, "最低抵押率", "150"));
  const pFee = $derived(parseNum(feeText, 0, 100, "稳定费", "5"));
  const pDays = $derived(parseNum(daysText, 0, 3650, "天数", "365"));
  const vErr = $derived.by(() => {
    for (const p of [pQ, pP, pDebt, pMcr, pFee, pDays]) if (!p.ok) return p.error;
    // 只检查最低抵押率；借得超过上限不报错，而是显示“可以被清算”（价格下跌时就是这种状态）
    const e = validateVault({ qty: 1, price: 1, debt: 0, mcr: pMcr.ok ? pMcr.value / 100 : 0 });
    return e;
  });
  const mcr = $derived(pMcr.ok ? pMcr.value / 100 : 1.5);
  const v0 = $derived(vErr ? null : vaultMetrics({ qty: pQ.ok ? pQ.value : 0, price: pP.ok ? pP.value : 0, debt: pDebt.ok ? pDebt.value : 0, mcr }));
  const debtT = $derived(vErr || !pDebt.ok ? 0 : accrue(pDebt.value, pFee.ok ? pFee.value / 100 : 0, pDays.ok ? pDays.value : 0));
  const vT = $derived(vErr ? null : vaultMetrics({ qty: pQ.ok ? pQ.value : 0, price: pP.ok ? pP.value : 0, debt: debtT, mcr }));
  // 抵押率刻度条：0 到 max(300%, 当前 × 1.2)
  const scaleMax = $derived(Math.max(3, Math.min(10, (v0?.cr ?? 3) * 1.15)));
  const at = (cr: number) => Math.max(0, Math.min(100, (Math.min(cr, scaleMax) / scaleMax) * 100));

  // ---- 赎回 ----
  let mode = $state<Mode>("cr");
  let rPriceText = $state("1500");
  let amtText = $state("20000");
  let rFeeText = $state("0.5");
  let mktText = $state("0.98");
  const pRP = $derived(parseNum(rPriceText, 0.01, 1e7, "ETH 价格", "1500"));
  const pAmt = $derived(parseNum(amtText, 1, 1e9, "赎回数量", "20000"));
  const pRF = $derived(parseNum(rFeeText, 0, 100, "赎回费", "0.5"));
  const pMkt = $derived(parseNum(mktText, 0.01, 2, "稳定币的市场价", "0.98"));
  const rErr = $derived.by(() => {
    for (const p of [pRP, pAmt, pRF, pMkt]) if (!p.ok) return p.error;
    if (pRF.ok && pRF.value >= 100) return "赎回费不能达到 100%。";
    return null;
  });
  const rp = $derived(pRP.ok ? pRP.value : 1500);
  const RMCR = $derived(REDEEM_SKIP_BELOW[mode]);
  const order = $derived(rErr ? [] : redemptionOrder(DEFAULT_TROVES, rp, mode, RMCR));
  const res = $derived(
    rErr ? null : redeem(DEFAULT_TROVES, { amount: pAmt.ok ? pAmt.value : 0, price: rp, mode, fee: pRF.ok ? pRF.value / 100 : 0, mcr: RMCR, feeTo: mode === "cr" ? "stakers" : "troves" }),
  );
  const filled = $derived(res ? (pAmt.ok ? pAmt.value : 0) - res.unfilled : 0);
  const cost = $derived(filled * (pMkt.ok ? pMkt.value : 1));
  const got = $derived(res ? res.redeemerColl * rp : 0);

  const num = (x: number, d = 0) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x: number, d = 1) => (x === Infinity ? "∞" : (x * 100).toFixed(d) + "%");
</script>

<div class="cv">
  <div class="cv-row" role="tablist" aria-label="视图">
    <button type="button" role="tab" class:on={tab === "vault"} aria-selected={tab === "vault"} onclick={() => (tab = "vault")}>① 开一个金库</button>
    <button type="button" role="tab" class:on={tab === "redeem"} aria-selected={tab === "redeem"} onclick={() => (tab = "redeem")}>② 赎回（价格下限）</button>
  </div>

  {#if tab === "vault"}
    <div class="cv-ctl">
      <label>抵押 ETH 数量<input type="text" inputmode="decimal" bind:value={qtyText} aria-invalid={!pQ.ok} /></label>
      <label>ETH 价格（美元）<input type="text" inputmode="decimal" bind:value={priceText} aria-invalid={!pP.ok} /></label>
      <label>借出稳定币<input type="text" inputmode="decimal" bind:value={debtText} aria-invalid={!pDebt.ok || !!vErr} /></label>
      <label>最低抵押率（%）<input type="text" inputmode="decimal" bind:value={mcrText} aria-invalid={!pMcr.ok} /></label>
      <label>稳定费（%/年）<input type="text" inputmode="decimal" bind:value={feeText} aria-invalid={!pFee.ok} /></label>
      <label>过了多少天<input type="text" inputmode="numeric" bind:value={daysText} aria-invalid={!pDays.ok} /></label>
    </div>
    <div class="cv-row">
      <input class="cv-range" type="range" min="300" max="3000" step="10" value={pP.ok ? Math.min(3000, Math.max(300, pP.value)) : 1500} oninput={(e) => (priceText = e.currentTarget.value)} aria-label="拖动 ETH 价格" />
    </div>
    {#if vErr || !v0 || !vT}
      <p class="kb-error" role="alert">{vErr}</p>
    {:else}
      <div class="cv-bar" aria-hidden="true">
        <div class="cv-fill" class:bad={v0.cr < mcr} style={`width:${at(v0.cr)}%`}></div>
        <div class="cv-mark" style={`left:${at(mcr)}%`}><span>最低 {pct(mcr, 0)}</span></div>
      </div>
      <div class="cv-out">
        <div class="cv-line hl"><span>抵押率 = 抵押价值 ÷ 债务</span><b class:neg={v0.cr < mcr}>{pct(v0.cr)}</b></div>
        <div class="cv-line"><span>抵押价值</span><b>{num(v0.collValue)} 美元</b></div>
        <div class="cv-line"><span>按最低抵押率最多能借</span><b>{num(v0.maxDebt)}</b></div>
        <div class="cv-line"><span>清算价 = 债务 × 最低抵押率 ÷ 数量</span><b>{v0.liqPrice === null ? "—（没有借款）" : num(v0.liqPrice, 2)}</b></div>
        <div class="cv-line"><span>ETH 再跌多少会被清算</span><b class:neg={v0.dropToLiq !== null && v0.dropToLiq < 0.15}>{v0.dropToLiq === null ? "—" : v0.dropToLiq <= 0 ? "已经低于清算线" : pct(v0.dropToLiq)}</b></div>
        <div class="cv-formula">{pDays.ok ? pDays.value : 0} 天后债务 = {num(pDebt.ok ? pDebt.value : 0)} × (1 + {pFee.ok ? pFee.value : 0}%)^({pDays.ok ? pDays.value : 0}/365) = <b>{num(debtT, 2)}</b><br />此时抵押率 {pct(vT.cr)}，清算价升到 {vT.liqPrice === null ? "—" : num(vT.liqPrice, 2)}</div>
      </div>
      <p class="cv-res" aria-live="polite">
        {#if v0.cr < mcr}
          <b class="neg">抵押率低于 {pct(mcr, 0)}：</b>开仓时协议不允许借这么多（最多 {num(v0.maxDebt)}）；如果是 ETH 价格跌到这里，这个金库现在就可以被清算。清算怎么进行、清算人赚多少，和第 22 章借贷协议是同一套逻辑。
        {:else if pDebt.ok && pDebt.value === 0}
          还没借钱：没有债务，就没有清算价。
        {:else}
          稳定币是金库“借”出来的新币：你押 {num(v0.collValue)} 美元的 ETH，铸出 {num(pDebt.ok ? pDebt.value : 0)} 个稳定币。稳定费让债务一天天变多，即使 ETH 不跌，清算价也会慢慢上移。
        {/if}
      </p>
    {/if}
  {:else}
    <div class="cv-row" role="group" aria-label="赎回顺序">
      <span class="cv-lab">谁先被赎回</span>
      <button type="button" class:on={mode === "cr"} aria-pressed={mode === "cr"} onclick={() => (mode = "cr")}>Liquity v1：抵押率最低的</button>
      <button type="button" class:on={mode === "rate"} aria-pressed={mode === "rate"} onclick={() => (mode = "rate")}>Liquity v2：利率最低的</button>
    </div>
    <div class="cv-ctl">
      <label>ETH 价格（美元）<input type="text" inputmode="decimal" bind:value={rPriceText} aria-invalid={!pRP.ok} /></label>
      <label>赎回数量（稳定币）<input type="text" inputmode="decimal" bind:value={amtText} aria-invalid={!pAmt.ok} /></label>
      <label>赎回费（%）<input type="text" inputmode="decimal" bind:value={rFeeText} aria-invalid={!pRF.ok} /></label>
      <label>稳定币市场价<input type="text" inputmode="decimal" bind:value={mktText} aria-invalid={!pMkt.ok} /></label>
    </div>
    {#if rErr || !res}
      <p class="kb-error" role="alert">{rErr}</p>
    {:else}
      <table class="cv-table">
        <thead><tr><th>金库（顺序）</th><th class="num">抵押率 ／ 利率</th><th class="num">债务 前 → 后</th><th class="num">ETH 前 → 后</th></tr></thead>
        <tbody>
          {#each DEFAULT_TROVES as t0, i}
            {@const t1 = res.troves[i]}
            {@const k = order.findIndex((x) => x.id === t0.id)}
            {@const hit = res.steps.some((s) => s.id === t0.id)}
            <tr class:hit>
              <td>{t0.id}{k >= 0 ? `（第 ${k + 1}）` : "（跳过）"}</td>
              <td class="num">{pct((t0.coll * rp) / t0.debt, 0)} ／ {pct(t0.rate, 1)}</td>
              <td class="num">{num(t0.debt)} → {num(t1.debt)}</td>
              <td class="num">{num(t0.coll, 2)} → {num(t1.coll, 2)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <div class="cv-out">
        <div class="cv-line"><span>烧掉的稳定币 = 被还掉的债务</span><b>{num(filled)}</b></div>
        <div class="cv-line"><span>被拿走的 ETH × 价格</span><b>{num(res.steps.reduce((a, s) => a + s.collTaken, 0), 4)} ETH ≈ {num(res.steps.reduce((a, s) => a + s.collTaken, 0) * rp)} 美元</b></div>
        <div class="cv-line"><span>其中赎回费（{mode === "cr" ? "付给 LQTY 质押者" : "留给被赎回的借款人"}）</span><b>{num(res.feeColl, 4)} ETH</b></div>
        <div class="cv-line hl"><span>赎回者拿到</span><b>{num(res.redeemerColl, 4)} ETH ≈ {num(got)} 美元</b></div>
        <div class="cv-line"><span>按市场价买这些稳定币要花</span><b>{num(cost)} 美元</b></div>
        <div class="cv-line"><span>赎回者毛利（未计 gas、卖 ETH 的滑点）</span><b class:neg={got - cost < 0}>{num(got - cost)} 美元</b></div>
        {#if res.unfilled > 0}<div class="cv-line"><span>可赎回的债务不够，没换成的</span><b class="neg">{num(res.unfilled)}</b></div>{/if}
      </div>
      <p class="cv-res" aria-live="polite">
        {#if got - cost > 0}
          市场价 {pMkt.ok ? pMkt.value : ""} 低于 1 − 赎回费 = {(1 - (pRF.ok ? pRF.value : 0) / 100).toFixed(4)}：买进来再赎回就赚钱。套利者一买，市场价就被推高，所以<b>价格很难长时间低于 1 − 赎回费</b>。
        {:else}
          市场价不低于 1 − 赎回费 = {(1 - (pRF.ok ? pRF.value : 0) / 100).toFixed(4)}，买来赎回不赚钱，没人会做。赎回只给价格托底，不给价格封顶。
        {/if}
        被赎回的借款人债务和 ETH 同时减少：{mode === "cr" ? "净值（ETH 价值 − 债务）不变，只是少了 ETH 的涨跌敞口" : "净值还多了那笔赎回费，但他们失去了 ETH 敞口——利率设得低，就排在前面被赎回"}。
      </p>
    {/if}
  {/if}
  <p class="cv-foot">简化：金库与参数都是虚构的；赎回页跳过抵押率过低的金库：v1 跳过低于 110%（最低抵押率）的，v2 只跳过低于 100% 的（规则见 Liquity v2 的 TroveManager 合约）；只有一种抵押品；赎回费为固定比例（真实的 Liquity 会随赎回量上调、随时间衰减）；稳定费按年复利。仅为机制演示，不构成投资建议。</p>
</div>

<style>
  .cv-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .cv-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .cv-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .cv-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .cv-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .cv-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .cv-ctl input { width: 7em; font-family: var(--sl-font-mono); }
  .cv-range { width: 100%; max-width: 24em; }
  .cv-bar { position: relative; height: 0.7em; border-radius: 4px; background: var(--kb-surface-2); margin: 1.5em 0 0.6em; }
  .cv-fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; background: var(--kb-def); }
  .cv-fill.bad { background: var(--kb-warn); }
  .cv-mark { position: absolute; top: -0.35em; bottom: -0.35em; width: 2px; background: var(--kb-warn); }
  .cv-mark span { position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); font-size: 0.7em; white-space: nowrap; color: var(--kb-warn); }
  .cv-out { padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); margin-top: 0.4em; }
  .cv-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .cv-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cv-line.hl b { color: var(--kb-chain); }
  .cv-formula { font-size: 0.76em; color: var(--sl-color-gray-2); margin: 0.3em 0 0.1em; padding: 0.3em 0.45em; background: var(--kb-surface-2); border-radius: 6px; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .cv-formula b { color: var(--kb-def); }
  .neg { color: var(--kb-warn) !important; }
  .cv-table { width: 100%; border-collapse: collapse; font-size: 0.78em; display: table; margin: 0.3em 0; }
  .cv-table th, .cv-table td { padding: 0.22em 0.3em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .cv-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .cv-table .num { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .cv-table tr.hit td { background: color-mix(in srgb, var(--kb-chain) 12%, transparent); }
  .cv-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .cv-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
