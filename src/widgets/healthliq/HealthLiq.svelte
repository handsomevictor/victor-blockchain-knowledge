<script lang="ts">
  import { metrics, liqPriceFor, uniformDropToLiq, liquidate, checkConservation, DEFAULT_ACCOUNT, type Account, type LiqParams } from "./healthliq";
  import { parseNum } from "../margin/margin";

  const OPEN = { ETH: 1500, SOL: 58, USDC: 1 } as Record<string, number>;
  type Row = { id: string; qty: string; price: string; ltv: string; lt: string; fixedPrice?: boolean };
  let rows = $state<Row[]>(
    DEFAULT_ACCOUNT.collaterals.map((c) => ({ id: c.id, qty: String(c.qty), price: String(c.price), ltv: String(c.ltv * 100), lt: String(c.lt * 100), fixedPrice: c.id === "USDC" })),
  );
  let debtText = $state(String(DEFAULT_ACCOUNT.debt));
  let view = $state<"fixed" | "ramp">("fixed");
  let bonusText = $state("5");
  let closeRule = $state<"aave" | "0.5" | "1">("aave");
  let minText = $state("2");
  let maxText = $state("8");
  let stepText = $state("20");
  let shareText = $state("10");
  let costText = $state("1");
  let first = $state("ETH");

  const parsed = $derived(
    rows.map((r) => ({
      q: parseNum(r.qty, 0, 1e9, `${r.id} 的数量`),
      p: r.fixedPrice ? ({ ok: true, value: 1 } as const) : parseNum(r.price, 0.000001, 1e9, `${r.id} 的价格`),
      ltv: parseNum(r.ltv, 0, 99, `${r.id} 的 LTV`),
      lt: parseNum(r.lt, 0.1, 99, `${r.id} 的清算阈值`),
    })),
  );
  const pd = $derived(parseNum(debtText, 0.01, 1e12, "借款金额"));
  const pBonus = $derived(parseNum(bonusText, 0, 50, "清算罚金"));
  const pMin = $derived(parseNum(minText, 0, 50, "最低罚金"));
  const pMax = $derived(parseNum(maxText, 0, 50, "最高罚金"));
  const pStep = $derived(parseNum(stepText, 1, 100, "每次最多清算的比例"));
  const pShare = $derived(parseNum(shareText, 0, 100, "协议分成"));
  const pCost = $derived(parseNum(costText, 0, 50, "清算人的成本"));

  const inputErr = $derived.by(() => {
    for (let i = 0; i < rows.length; i++) {
      const x = parsed[i];
      for (const p of [x.q, x.p, x.ltv, x.lt]) if (!p.ok) return p.error;
      if (x.ltv.ok && x.lt.ok && x.ltv.value >= x.lt.value) return `${rows[i].id} 的 LTV 要小于清算阈值：两者之间的缓冲，是为了让你借到上限后不会马上被清算。`;
    }
    if (!pd.ok) return pd.error;
    return null;
  });
  const acct = $derived<Account | null>(
    inputErr
      ? null
      : {
          debt: pd.ok ? pd.value : 0,
          collaterals: rows.map((r, i) => {
            const x = parsed[i];
            return { id: r.id, qty: x.q.ok ? x.q.value : 0, price: x.p.ok ? x.p.value : 0, ltv: x.ltv.ok ? x.ltv.value / 100 : 0, lt: x.lt.ok ? x.lt.value / 100 : 0 };
          }),
        },
  );
  const openAcct = $derived(acct ? { ...acct, collaterals: acct.collaterals.map((c) => ({ ...c, price: OPEN[c.id] })) } : null);
  const openLimit = $derived(openAcct ? metrics(openAcct).borrowLimit : 0);
  const overLimit = $derived(acct ? acct.debt > openLimit + 1e-9 : false);
  const m = $derived(acct ? metrics(acct) : null);
  const uniK = $derived(acct ? uniformDropToLiq(acct) : null);

  const liqErr = $derived.by(() => {
    for (const p of [pShare, pCost]) if (!p.ok) return p.error;
    if (view === "fixed" && !pBonus.ok) return pBonus.error;
    if (view === "ramp") {
      for (const p of [pMin, pMax, pStep]) if (!p.ok) return p.error;
      if (pMin.ok && pMax.ok && pMin.value > pMax.value) return "最低罚金不能高于最高罚金。";
    }
    return null;
  });
  const share = $derived(pShare.ok ? pShare.value / 100 : 0.1);
  const order = $derived([first, ...rows.map((r) => r.id).filter((x) => x !== first)]);
  const fixedP = $derived<LiqParams>({ mode: "fixed", bonus: pBonus.ok ? pBonus.value / 100 : 0.05, closeRule: closeRule === "aave" ? "aave" : (Number(closeRule) as 0.5 | 1), protocolShare: share, order, fullBelow: closeRule === "aave" ? 2000 : 0 });
  const rampP = $derived<LiqParams>({ mode: "ramp", minBonus: pMin.ok ? pMin.value / 100 : 0.02, maxBonus: pMax.ok ? pMax.value / 100 : 0.08, stepFrac: pStep.ok ? pStep.value / 100 : 0.2, protocolShare: share, order, fullBelow: 0, badDebtBonus: 0.0099, fullAboveLtv: 0.95, lowestLtFirst: true });
  const rFixed = $derived(acct && m && m.hf < 1 && !liqErr ? liquidate(acct, fixedP) : null);
  const rRamp = $derived(acct && m && m.hf < 1 && !liqErr ? liquidate(acct, rampP) : null);
  const shown = $derived(view === "fixed" ? rFixed : rRamp);
  const cost = $derived(pCost.ok ? pCost.value / 100 : 0);
  const seized = (r: NonNullable<typeof rFixed>) => r.steps.reduce((s, x) => s + x.seizedValue, 0);
  const net = (r: NonNullable<typeof rFixed>) => r.liquidatorProfit - cost * seized(r);

  function setPrice(id: string, v: number) {
    rows = rows.map((r) => (r.id === id ? { ...r, price: String(+v.toFixed(2)) } : r));
  }
  function drop(k: number) {
    setPrice("ETH", OPEN.ETH * k);
    setPrice("SOL", OPEN.SOL * k);
  }
  function edit(i: number, key: "qty" | "price" | "ltv" | "lt", v: string) {
    rows = rows.map((r, j) => (j === i ? { ...r, [key]: v } : r));
  }

  const usd = (x: number, d = 0) => (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x: number, d = 1) => (x * 100).toFixed(d) + "%";
  const hfText = (h: number) => (h === Infinity ? "∞" : h.toFixed(3));
  const hfClass = (h: number) => (h < 1 ? "bad" : h < 1.15 ? "warn" : "good");
  const gauge = (h: number) => Math.max(0, Math.min(1, (h === Infinity ? 2.5 : h) / 2.5));
</script>

<div class="hl">
  <div class="hl-assets">
    {#each rows as r, i}
      <div class="hl-asset">
        <span class="hl-name">{r.id}</span>
        <label>数量<input type="text" inputmode="decimal" value={r.qty} oninput={(e) => edit(i, "qty", e.currentTarget.value)} aria-invalid={!parsed[i].q.ok} /></label>
        <label>现价（美元）{#if r.fixedPrice}<input type="text" value="1" disabled />{:else}<input type="text" inputmode="decimal" value={r.price} oninput={(e) => edit(i, "price", e.currentTarget.value)} aria-invalid={!parsed[i].p.ok} />{/if}</label>
        <label>LTV（%）<input type="text" inputmode="decimal" class="sm" value={r.ltv} oninput={(e) => edit(i, "ltv", e.currentTarget.value)} aria-invalid={!parsed[i].ltv.ok} /></label>
        <label>清算阈值（%）<input type="text" inputmode="decimal" class="sm" value={r.lt} oninput={(e) => edit(i, "lt", e.currentTarget.value)} aria-invalid={!parsed[i].lt.ok} /></label>
      </div>
    {/each}
    <div class="hl-asset">
      <span class="hl-name">借款</span>
      <label>USDC<input type="text" inputmode="decimal" value={debtText} oninput={(e) => (debtText = e.currentTarget.value)} aria-invalid={!pd.ok} /></label>
    </div>
  </div>
  <div class="hl-row" role="group" aria-label="价格情景">
    <span class="hl-lab">ETH 和 SOL 相对开仓价（1,500 / 58）</span>
    {#each [[1, "不变"], [0.8, "一起跌 20%"], [0.65, "跌 35%"], [0.5, "跌 50%"], [0.4, "跳空跌 60%"]] as [k, label]}
      <button type="button" onclick={() => drop(k as number)}>{label}</button>
    {/each}
  </div>

  {#if inputErr}
    <p class="kb-error" role="alert">{inputErr}</p>
  {:else if acct && m}
    {#if overLimit}
      <p class="kb-error" role="alert">按开仓价（ETH 1,500、SOL 58），借款上限只有 {usd(openLimit)} USDC，借 {usd(acct.debt)} 协议不会放款。下面仍按你填的数算，方便看清算。</p>
    {/if}
    <div class="hl-out">
      <div class="hl-line"><span>抵押品总值</span><b>{usd(m.collValue)}</b></div>
      <div class="hl-line"><span>借款上限 Σ(价值 × LTV)</span><b>{usd(m.borrowLimit)}</b></div>
      <div class="hl-line"><span>加权抵押 Σ(价值 × 清算阈值)</span><b>{usd(m.weighted)}</b></div>
      <div class="hl-line hl-hf"><span>健康因子 HF = {usd(m.weighted)} ÷ {usd(acct.debt)}</span><b class={hfClass(m.hf)}>{hfText(m.hf)}</b></div>
      <div class="hl-gauge" aria-hidden="true"><div class={`fill ${hfClass(m.hf)}`} style={`width:${gauge(m.hf) * 100}%`}></div><div class="one" style={`left:${(1 / 2.5) * 100}%`}></div></div>
      <div class="hl-line"><span>当前 LTV（债务 ÷ 抵押）／加权清算线</span><b>{pct(m.ltvNow)} ／ {pct(m.liqLtv)}</b></div>
      {#each ["ETH", "SOL"] as id}
        {@const lp = liqPriceFor(acct, id)}
        <div class="hl-line"><span>{id} 清算价（其他不动）</span><b>{lp === null ? "无（其余抵押已够）" : usd(lp, 2)}</b></div>
      {/each}
      <div class="hl-line"><span>ETH、SOL 从现价一起再跌</span><b>{uniK === null ? "—" : uniK >= 1 ? "已在清算线以下" : pct(1 - uniK, 1)}</b></div>
    </div>

    {#if m.hf >= 1}
      <p class="hl-res" aria-live="polite">HF = {hfText(m.hf)} ≥ 1，仓位安全，没人能清算你。点上面的“跌 35%”“跌 50%”或“跳空跌 60%”，看 HF 跌破 1 之后发生什么。</p>
    {:else}
      <p class="hl-res bad" aria-live="polite"><b>HF = {hfText(m.hf)} &lt; 1：任何人都可以来清算。</b>{m.collValue < acct.debt ? `抵押品只值 ${usd(m.collValue)}，已经少于债务 ${usd(acct.debt)}：无论怎么清算，都会留下坏账。` : ""}</p>
      <div class="hl-row" role="group" aria-label="清算规则">
        <span class="hl-lab">看哪种清算</span>
        <button type="button" class:on={view === "fixed"} aria-pressed={view === "fixed"} onclick={() => (view = "fixed")}>固定罚金（Aave 式）</button>
        <button type="button" class:on={view === "ramp"} aria-pressed={view === "ramp"} onclick={() => (view = "ramp")}>渐进清算（Kamino 式）</button>
      </div>
      <div class="hl-ctl">
        {#if view === "fixed"}
          <label>清算罚金（%）<input type="text" inputmode="decimal" value={bonusText} oninput={(e) => (bonusText = e.currentTarget.value)} aria-invalid={!pBonus.ok} /></label>
          <label>每次最多还
            <select bind:value={closeRule} aria-label="可清算比例">
              <option value="aave">Aave v3.3 规则</option>
              <option value="0.5">一律 50%</option>
              <option value="1">一律 100%</option>
            </select>
          </label>
        {:else}
          <label>最低罚金（%）<input type="text" inputmode="decimal" value={minText} oninput={(e) => (minText = e.currentTarget.value)} aria-invalid={!pMin.ok} /></label>
          <label>最高罚金（%）<input type="text" inputmode="decimal" value={maxText} oninput={(e) => (maxText = e.currentTarget.value)} aria-invalid={!pMax.ok} /></label>
          <label>每次最多还债务的（%）<input type="text" inputmode="decimal" value={stepText} oninput={(e) => (stepText = e.currentTarget.value)} aria-invalid={!pStep.ok} /></label>
        {/if}
        <label>罚金里协议分成（%）<input type="text" inputmode="decimal" value={shareText} oninput={(e) => (shareText = e.currentTarget.value)} aria-invalid={!pShare.ok} /></label>
        <label>清算人卖出成本（%）<input type="text" inputmode="decimal" value={costText} oninput={(e) => (costText = e.currentTarget.value)} aria-invalid={!pCost.ok} /></label>
        {#if view === "fixed"}
        <label>清算人先拿哪种抵押品
          <select bind:value={first} aria-label="先拿哪种抵押品">
            {#each rows as r}<option value={r.id}>{r.id}</option>{/each}
          </select>
        </label>
        {:else}
          <span class="hl-note">Kamino 规则：先拿清算阈值最低的抵押品</span>
        {/if}
      </div>
      {#if liqErr}
        <p class="kb-error" role="alert">{liqErr}</p>
      {:else if shown && rFixed && rRamp}
        <ol class="hl-steps">
          {#each shown.steps.slice(0, 6) as s, i}
            <li>HF {hfText(s.hfBefore)}：还 <b>{usd(s.repaid)}</b> USDC（{pct(s.repaid / s.debtBefore, 0)} 的债务），罚金 {pct(s.bonus, 1)}，拿走 {s.seizedQty.toLocaleString("en-US", { maximumFractionDigits: 4 })} {s.asset}（值 {usd(s.seizedValue)}）{#if s.badDebt > 0}→ 抵押品清空，剩下 <b class="bad">{usd(s.badDebt)}</b> 债务注销、记为坏账{:else if s.hfAfter === Infinity}→ 债务还清{:else}→ HF <b class={hfClass(s.hfAfter)}>{hfText(s.hfAfter)}</b>{/if}</li>
          {/each}
          {#if shown.steps.length > 6}<li class="more">……共 {shown.steps.length} 次{shown.badDebt > 0 ? `，最后抵押品清空，留下 ${usd(shown.badDebt)} 坏账` : `，最后 HF ${hfText(metrics(shown.final).hf)}`}</li>{/if}
        </ol>
        <table class="hl-table">
          <thead><tr><th>结果</th><th class="num">固定罚金</th><th class="num">渐进清算</th></tr></thead>
          <tbody>
            <tr><td>清算次数</td><td class="num">{rFixed.steps.length}</td><td class="num">{rRamp.steps.length}</td></tr>
            <tr><td>共替你还债</td><td class="num">{usd(rFixed.totalRepaid)}</td><td class="num">{usd(rRamp.totalRepaid)}</td></tr>
            <tr><td>拿走抵押品（价值）</td><td class="num">{usd(seized(rFixed))}</td><td class="num">{usd(seized(rRamp))}</td></tr>
            <tr><td>借款人净值损失</td><td class="num">{usd(rFixed.borrowerLoss)}</td><td class="num">{usd(rRamp.borrowerLoss)}</td></tr>
            <tr><td>清算人毛利</td><td class="num">{usd(rFixed.liquidatorProfit)}</td><td class="num">{usd(rRamp.liquidatorProfit)}</td></tr>
            <tr><td>扣卖出成本后</td><td class="num" class:neg={net(rFixed) < 0}>{usd(net(rFixed))}</td><td class="num" class:neg={net(rRamp) < 0}>{usd(net(rRamp))}</td></tr>
            <tr><td>协议分成</td><td class="num">{usd(rFixed.protocolFee)}</td><td class="num">{usd(rRamp.protocolFee)}</td></tr>
            <tr><td>坏账</td><td class="num" class:neg={rFixed.badDebt > 0}>{usd(rFixed.badDebt)}</td><td class="num" class:neg={rRamp.badDebt > 0}>{usd(rRamp.badDebt)}</td></tr>
            <tr><td>清算后 HF</td><td class="num">{rFixed.final.debt === 0 ? "债务清零" : hfText(metrics(rFixed.final).hf)}</td><td class="num">{rRamp.final.debt === 0 ? "债务清零" : hfText(metrics(rRamp.final).hf)}</td></tr>
          </tbody>
        </table>
        <p class="hl-check">守恒检查（{view === "fixed" ? "固定罚金" : "渐进清算"}）：借款人损失 {usd(shown.borrowerLoss, 2)} = 清算人毛利 {usd(shown.liquidatorProfit, 2)} + 协议分成 {usd(shown.protocolFee, 2)} − 坏账 {usd(shown.badDebt, 2)}（误差 {Math.abs(checkConservation(acct, shown)).toExponential(1)}）</p>
        {#if shown.borrowerLoss < 0}<p class="hl-res">借款人“损失”是负数：清算前他的净值（抵押 − 债务 = {usd(metrics(acct).collValue - acct.debt)}）已经是负的，抵押品被拿光后剩下的债被注销，他不会再亏，这部分亏损变成了坏账，落到存款人或协议身上。</p>{/if}
        {#if net(shown) < 0}<p class="hl-res bad">按你填的卖出成本，清算人做这笔会亏钱：现实中没人愿意来清算，仓位会继续恶化，直到罚金够付成本或变成坏账。</p>{/if}
      {/if}
    {/if}
  {/if}
  <p class="hl-foot">简化：借款只有 USDC；清算人每次只拿一种抵押品，用完再换下一种；“Aave v3.3 规则”按单个资产算：被拿走的那种抵押品价值 ≥ 2,000 美元、债务 ≥ 2,000 美元且 HF > 0.95 时，每次最多还 50%，否则可还 100%；清算后这种抵押品和债务若都没清空，剩余都要 ≥ 1,000 美元（防零头）：可清 100% 时清空其中一边，上限 50% 时清算人只能少还；渐进清算按 Kamino 文档的规则：先拿清算阈值最低的抵押品，每次最多还 20% 的债务（LTV 超过 95% 时可还 100%），罚金 = 当前 LTV 超出清算线的部分，夹在最低与最高之间，并不超过 1 − 当前 LTV，LTV ≥ 99% 时约 1%。参数都是示意值，各协议各资产不同。仅为机制演示，不构成任何建议。</p>
</div>

<style>
  .hl-assets { display: flex; flex-direction: column; gap: 0.35em; margin-bottom: 0.5em; }
  .hl-asset { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.35em 0.7em; padding: 0.3em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .hl-name { font-weight: 700; color: var(--sl-color-white); font-size: 0.85em; min-width: 3em; align-self: center; }
  .hl-asset label, .hl-ctl label { display: flex; flex-direction: column; gap: 0.1em; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .hl-asset input, .hl-ctl input { width: 6.5em; font-family: var(--sl-font-mono); }
  .hl-asset input.sm { width: 4.2em; }
  .hl-ctl select, .hl-ctl input { font-size: 1em; }
  .hl-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .hl-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .hl-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .hl-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .hl-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.5em; }
  .hl-out { padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .hl-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .hl-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .hl-hf b { font-size: 1.15em; }
  b.good { color: var(--kb-def) !important; }
  b.warn { color: var(--kb-chain) !important; }
  b.bad, .neg { color: var(--kb-warn) !important; }
  .hl-gauge { position: relative; height: 0.45em; background: var(--kb-surface-2); border-radius: 4px; margin: 0.2em 0 0.35em; overflow: hidden; }
  .hl-gauge .fill { height: 100%; }
  .hl-gauge .fill.good { background: var(--kb-def); }
  .hl-gauge .fill.warn { background: var(--kb-chain); }
  .hl-gauge .fill.bad { background: var(--kb-warn); }
  .hl-gauge .one { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--sl-color-white); }
  .hl-res { margin: 0.5em 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .hl-res.bad b, p.hl-res.bad { color: var(--kb-warn); }
  .hl-steps { margin: 0.3em 0 0.4em; padding-left: 1.4em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .hl-steps li { margin: 0.15em 0; }
  .hl-steps b { color: var(--sl-color-white); font-family: var(--sl-font-mono); }
  .hl-steps .more { list-style: none; color: var(--sl-color-gray-3); }
  .hl-table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0.3em 0; }
  .hl-table th, .hl-table td { padding: 0.22em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .hl-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .hl-table .num { font-family: var(--sl-font-mono); text-align: right; white-space: nowrap; color: var(--sl-color-white); }
  .hl-check { margin: 0.3em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
  .hl-note { font-size: 0.75em; color: var(--sl-color-gray-3); align-self: flex-end; }
  .hl-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
