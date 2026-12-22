<script lang="ts">
  import { churnPerDay, queueDays, lstBand, arbAnnualReturn, breakEvenDays, simulateLst, validateLstDisc, queueTrend, DEFAULT_LSTD, type LstDiscParams, type ChurnRule } from "./lstdiscount";
  import { parseNum as parseRaw } from "../margin/margin";
  const parseNum = (t: string, min: number, max: number, name: string, eg = "") => {
    const r = parseRaw(t, min, max, name);
    return r.ok || !eg ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };

  type Texts = { start: string; queue: string; extra: string; cap: string; risk: string; fee: string; arb: string; sell: string; days: string; depth: string; A: string; open: boolean; rule: ChurnRule };
  const T0: Texts = { start: "0.97", queue: "1376000", extra: "1", cap: "4", risk: "2", fee: "0", arb: "30000", sell: "0", days: "10", depth: "200000", A: "50", open: true, rule: "electra" };
  const SCEN: { id: string; label: string; t: Partial<Texts> }[] = [
    { id: "now", label: "2026-12 的队列（约 25 天）", t: {} },
    { id: "empty", label: "队列为空", t: { queue: "0" } },
    { id: "panic", label: "持续抛售", t: { start: "0.995", sell: "33000", arb: "30000", days: "15" } },
    { id: "closed", label: "2022：提款没开放", t: { start: "0.99", open: false, sell: "8000" } },
    { id: "g8061", label: "退出提速（EIP-8061）", t: { rule: "eip8061" } },
  ];
  let t = $state<Texts>({ ...T0 });
  let scen = $state("now");
  function pick(id: string) {
    scen = id;
    t = { ...T0, ...SCEN.find((s) => s.id === id)!.t };
  }

  const pStart = $derived(parseNum(t.start, 0.5, 1, "起始价格", "0.97"));
  const pQ = $derived(parseNum(t.queue, 0, 50_000_000, "退出队列", "1376000"));
  const pX = $derived(parseNum(t.extra, 0, 60, "固定等待", "1"));
  const pC = $derived(parseNum(t.cap, 0, 100, "资金成本", "4"));
  const pRk = $derived(parseNum(t.risk, 0, 100, "风险溢价", "2"));
  const pF = $derived(parseNum(t.fee, 0, 49, "赎回费", "0.1"));
  const pArb = $derived(parseNum(t.arb, 1, 1e8, "套利资金", "30000"));
  const pS = $derived(parseNum(t.sell, 0, 1e8, "每天抛售", "20000"));
  const pN = $derived(parseNum(t.days, 1, 60, "模拟天数", "10"));
  const pDp = $derived(parseNum(t.depth, 1000, 1e8, "池子每边", "200000"));
  const pA = $derived(parseNum(t.A, 0, 5000, "放大系数 A", "50"));
  const params = $derived<LstDiscParams>({
    ...DEFAULT_LSTD,
    startPrice: pStart.ok ? pStart.value : 1,
    queueEth: pQ.ok ? pQ.value : 0,
    extraDays: pX.ok ? pX.value : 0,
    capital: pC.ok ? pC.value / 100 : 0,
    risk: pRk.ok ? pRk.value / 100 : 0,
    fee: pF.ok ? pF.value / 100 : 0,
    cap: pArb.ok ? pArb.value : 1,
    sellPerRound: pS.ok ? pS.value : 0,
    rounds: pN.ok ? pN.value : 1,
    depth: pDp.ok ? pDp.value : DEFAULT_LSTD.depth,
    A: pA.ok ? pA.value : 50,
    withdrawalsOpen: t.open,
    rule: t.rule,
  });
  const err = $derived.by(() => {
    for (const p of [pStart, pQ, pX, pC, pRk, pF, pArb, pS, pN, pDp, pA]) if (!p.ok) return p.error;
    if (pN.ok && !Number.isInteger(pN.value)) return "模拟天数要是整数。";
    return validateLstDisc(params);
  });

  const churn = $derived(churnPerDay(params.totalStake, params.rule));
  const d0 = $derived(queueDays(params.queueEth, churn, params.extraDays));
  const band0 = $derived(lstBand({ fee: params.fee, days: d0, capital: params.capital, risk: params.risk }));
  const ret0 = $derived(arbAnnualReturn(params.startPrice, params.fee, Math.max(d0, 1e-9)));
  const be0 = $derived(breakEvenDays(params.startPrice, params.fee, params.capital + params.risk));
  const sim = $derived(err ? null : simulateLst(params));
  const last = $derived(sim ? sim.rows.at(-1)! : null);

  const f4 = (x: number) => x.toFixed(4);
  const int = (x: number) => Math.round(x).toLocaleString("en-US");
  const pct = (x: number, d = 2) => (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(d) + "%";
  const dd = (x: number) => (x === Infinity ? "无限" : x.toFixed(1));

  // 图：每天套利后的价格（折线）与当天的下沿（虚线）
  const W = 320, H = 130, PL = 40, PR = 8, PT = 10, PB = 20;
  const lo = $derived(sim ? Math.min(...sim.rows.map((r) => Math.min(r.priceAfterSell, r.low)), params.startPrice) - 0.002 : 0.9);
  const sx = (i: number) => PL + (sim && sim.rows.length > 1 ? i / (sim.rows.length - 1) : 0.5) * (W - PL - PR);
  const sy = (v: number) => PT + (1 - (v - lo) / (1.0005 - lo || 1)) * (H - PT - PB);
  const line = (k: "priceAfter" | "low") => (sim ? sim.rows.map((r, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(r[k]).toFixed(1)}`).join(" ") : "");
</script>

<div class="ld">
  <div class="ld-row" role="group" aria-label="情景">
    <span class="ld-lab">情景</span>
    {#each SCEN as s}
      <button type="button" class:on={scen === s.id} aria-pressed={scen === s.id} onclick={() => pick(s.id)}>{s.label}</button>
    {/each}
  </div>
  <div class="ld-ctl">
    <label>起始价格（ETH）<input type="text" inputmode="decimal" bind:value={t.start} aria-invalid={!pStart.ok} /></label>
    <label>退出队列（ETH）<input type="text" inputmode="numeric" bind:value={t.queue} aria-invalid={!pQ.ok} /></label>
    <label>排到后再等（天）<input type="text" inputmode="decimal" bind:value={t.extra} aria-invalid={!pX.ok} /></label>
    <label>资金成本（%/年）<input type="text" inputmode="decimal" bind:value={t.cap} aria-invalid={!pC.ok} /></label>
    <label>风险溢价（%/年）<input type="text" inputmode="decimal" bind:value={t.risk} aria-invalid={!pRk.ok} /></label>
    <label>赎回费（%）<input type="text" inputmode="decimal" bind:value={t.fee} aria-invalid={!pF.ok} /></label>
    <label>套利资金（ETH/天）<input type="text" inputmode="numeric" bind:value={t.arb} aria-invalid={!pArb.ok} /></label>
    <label>恐慌抛售（ETH/天）<input type="text" inputmode="numeric" bind:value={t.sell} aria-invalid={!pS.ok} /></label>
    <label>模拟天数<input type="text" inputmode="numeric" bind:value={t.days} aria-invalid={!pN.ok} /></label>
    <label>池子每边（ETH）<input type="text" inputmode="numeric" bind:value={t.depth} aria-invalid={!pDp.ok} /></label>
    <label>放大系数 A<input type="text" inputmode="numeric" bind:value={t.A} aria-invalid={!pA.ok} /></label>
  </div>
  <div class="ld-row">
    <label class="ld-check"><input type="checkbox" bind:checked={t.open} /> 可以申请提款（不勾 = 2023 年 4 月之前）</label>
    <label class="ld-check">退出速度
      <select bind:value={t.rule}>
        <option value="electra">现行 Electra：每天 {int(churnPerDay(DEFAULT_LSTD.totalStake, "electra"))} ETH</option>
        <option value="eip8061">EIP-8061：每天约 {int(churnPerDay(DEFAULT_LSTD.totalStake, "eip8061"))} ETH</option>
      </select>
    </label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if sim && last}
    <div class="ld-grid">
      <div class="ld-out">
        <div class="ld-line"><span>现在排队要等</span><b>{params.withdrawalsOpen ? `${dd(d0)} 天` : "取不出来"}</b></div>
        <div class="ld-formula">下沿 = (1 − 赎回费) ÷ (1 + (资金成本 + 风险溢价) × 天数 ÷ 365)<br />= {pct(1 - params.fee, 1)} ÷ (1 + {pct(params.capital + params.risk, 1)} × {dd(d0)} ÷ 365) = <b>{params.withdrawalsOpen ? f4(band0.low) : "—"}</b></div>
        <div class="ld-line hl"><span>无套利区间</span><b>{params.withdrawalsOpen ? `${f4(band0.low)} ～ 1` : "没有下沿（只能在市场上卖）"}</b></div>
        <div class="ld-line"><span>按 {f4(params.startPrice)} 买入排队赎回的年化</span><b class:neg={params.withdrawalsOpen && ret0 < params.capital + params.risk}>{params.withdrawalsOpen ? pct(ret0) : "—"}</b></div>
        <div class="ld-line"><span>这个价格最多值得等</span><b>{dd(be0)} 天</b></div>
        <div class="ld-line"><span>第 {last.day} 天结束：价格 ／ 队列</span><b>{f4(last.priceAfter)} ／ {int(last.queueAfter)}</b></div>
        <div class="ld-line"><span>套利者合计赎回 ／ 利润</span><b>{int(sim.totalRedeemed)} ／ {sim.totalProfit.toFixed(1)} ETH</b></div>
      </div>
      <div class="ld-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每天套利之后的价格与当天的无套利下沿">
          <line x1={PL} y1={sy(1)} x2={W - PR} y2={sy(1)} class="one" />
          <text x={PL - 3} y={sy(1) + 3} class="lab" text-anchor="end">1.0000</text>
          <text x={PL - 3} y={sy(lo) + 3} class="lab" text-anchor="end">{f4(lo)}</text>
          {#if params.withdrawalsOpen}<path d={line("low")} class="lowl" />{/if}
          <path d={line("priceAfter")} class="pl" />
          {#each sim.rows as r, i}<circle cx={sx(i)} cy={sy(r.priceAfterSell)} r="2" class="dot" />{/each}
          <text x={PL} y={H - 5} class="lab">第 1 天</text>
          <text x={W - PR} y={H - 5} class="lab" text-anchor="end">第 {last.day} 天</text>
        </svg>
        <p class="ld-legend"><span class="k1">━</span> 套利后的价格 <span class="k2">┅</span> 当天的下沿 <span class="k3">●</span> 恐慌抛售之后、套利之前</p>
      </div>
    </div>
    <table class="ld-table">
      <thead><tr><th>天</th><th class="num">队列 ／ 要等</th><th class="num">价格：抛后 → 套利后</th><th class="num">赎回 ／ 利润</th></tr></thead>
      <tbody>
        {#each sim.rows.filter((_, i) => i < 8 || i === sim.rows.length - 1) as r}
          <tr>
            <td>{r.day}</td>
            <td class="num">{int(r.queueBefore)} ／ {dd(r.days)} 天</td>
            <td class="num">{f4(r.priceAfterSell)} → {f4(r.priceAfter)}</td>
            <td class="num">{r.redeemed > 0 ? `${int(r.redeemed)} ／ ${r.profit.toFixed(1)}` : (r.note ?? "—")}</td>
          </tr>
          {#if r.day === 8 && sim.rows.length > 9}<tr><td colspan="4" class="gap">……</td></tr>{/if}
        {/each}
      </tbody>
    </table>
    <p class="ld-res" aria-live="polite">
      {#if !params.withdrawalsOpen}
        <b class="neg">提款还没开放：</b>没有任何人能把 LST 换回 ETH，价格没有下沿，只看市场上谁愿意接；恐慌抛售一路把价格往下压。这就是 2022 年 6 月 stETH 的处境。
      {:else if sim.totalRedeemed === 0}
        价格已经在无套利区间里：按这个价格买入、排队 {dd(d0)} 天赎回，年化回报还不够资金成本加风险溢价，套利者不出手。折价在这里不是“脱锚”，而是“排队的利息”。
      {:else}
        套利者在折价时买入并申请提款，把价格往当天的下沿推。每天的套利资金要多于抛售，才能一天天推近下沿；两者相等时价格只能停在原地，套利资金更少时价格越来越低。他们交去赎回的 LST 也排进退出队列。
        {#if queueTrend(sim.rows) === "grow"}
          每天赎回的比退出额度（约 {int(sim.churn)} ETH）还多，排在前面的队列从第 1 天的约 {int(sim.rows[0].queueBefore)} 涨到第 {last.day} 天的约 {int(last.queueBefore)} ETH，后来的人要等更久，下沿跟着往下移。
        {:else if queueTrend(sim.rows) === "shrink"}
          每天的退出额度（约 {int(sim.churn)} ETH）比赎回多，排在前面的队列从第 1 天的约 {int(sim.rows[0].queueBefore)} 缩短到第 {last.day} 天的约 {int(last.queueBefore)} ETH，下沿跟着往上移；赎回越多，队列缩短得越慢。要看到下沿下降，每天的赎回得超过退出额度{#if params.rule === "electra"}（试试把套利资金和恐慌抛售都调到每天 6 万以上）{/if}。
        {:else if last.queueBefore === 0}
          每天的退出额度（约 {int(sim.churn)} ETH）足够把赎回处理完，队列最后回到起点，下沿也在原处。
        {:else}
          这段时间里队列长度没有变化，下沿不动。
        {/if}
      {/if}
    </p>
  {/if}
  <p class="ld-foot">简化：二级市场是一个虚构的 LST/ETH StableSwap 池（与 20.5、23.6 节相同的公式，不收手续费）；每一轮代表一天，先过去一天的退出额度，再有恐慌抛售，最后套利者做一次最优套利；全网质押按 4,460 万 ETH 计算退出速度；假设协议没有可用的缓冲 ETH，赎回全部要靠退出验证者兑付（真实的 Lido 会先用缓冲金，所以通常更快）。不计 gas、价格风险。仅为机制演示，不构成投资建议。</p>
</div>

<style>
  .ld-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .ld-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .ld-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .ld-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .ld-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .ld-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .ld-ctl input { width: 7.5em; font-family: var(--sl-font-mono); }
  .ld-check { font-size: 0.8em; color: var(--sl-color-gray-2); display: flex; flex-wrap: wrap; align-items: center; gap: 0.3em; }
  .ld-check select { font-size: 1em; max-width: 100%; }
  .ld-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .ld-out { flex: 1 1 17em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .ld-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.82em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .ld-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ld-line.hl b { color: var(--kb-chain); }
  .ld-formula { font-size: 0.78em; color: var(--sl-color-gray-2); margin: 0.3em 0; padding: 0.3em 0.45em; background: var(--kb-surface-2); border-radius: 6px; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .ld-formula b { color: var(--kb-def); }
  .neg { color: var(--kb-warn) !important; }
  .ld-chart { flex: 1 1 15em; min-width: 0; max-width: 24em; }
  .ld-chart svg { width: 100%; height: auto; }
  .one { stroke: var(--sl-color-gray-4); stroke-width: 1; stroke-dasharray: 2 3; }
  .pl { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .lowl { fill: none; stroke: var(--kb-chain); stroke-width: 1.5; stroke-dasharray: 5 3; }
  .dot { fill: var(--kb-warn); }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .ld-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .k1 { color: var(--kb-def); } .k2 { color: var(--kb-chain); } .k3 { color: var(--kb-warn); }
  .ld-table { width: 100%; border-collapse: collapse; font-size: 0.78em; display: table; margin: 0.5em 0 0.3em; }
  .ld-table th, .ld-table td { padding: 0.22em 0.3em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .ld-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .ld-table .num { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .ld-table .gap { text-align: center; color: var(--sl-color-gray-3); }
  .ld-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .ld-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
