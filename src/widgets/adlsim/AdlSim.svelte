<script lang="ts">
  import { runWaterfall, DEFAULT_POSITIONS, DEFAULT_PARAMS, START_PRICE, type Status } from "./adlsim";
  import { parseNum } from "../margin/margin";

  let markText = $state(String(DEFAULT_PARAMS.mark));
  let fundText = $state(DEFAULT_PARAMS.fund.toLocaleString("en-US"));
  let slip = $state(DEFAULT_PARAMS.slip);
  let penalty = $state(DEFAULT_PARAMS.penalty);

  const pm = $derived(parseNum(markText, 1, 100_000, "跳价后的价格"));
  const pfRaw = $derived(fundText.trim().replace(/[,，_]/g, ""));
  const pf = $derived(pfRaw === "0" ? ({ ok: true, value: 0 } as const) : parseNum(fundText, 0, 1e9, "保险基金"));
  const ex = (e: string, v: string) => e.replace(/例如 [\d.,]+/, `例如 ${v}`);
  const err = $derived(!pm.ok ? ex(pm.error, "1375") : !pf.ok ? ex(pf.error, "1000") : null);
  const r = $derived(err ? null : runWaterfall(DEFAULT_POSITIONS, { mark: pm.ok ? pm.value : START_PRICE, maint: DEFAULT_PARAMS.maint, penalty, slip, fund: pf.ok ? pf.value : 0 }));
  const mark = $derived(pm.ok ? pm.value : START_PRICE);

  const usd = (x: number, d = 0) => (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const STATUS: Record<Status, string> = {
    safe: "安全",
    liquidated: "清算：市场平仓",
    fund: "清算：穿仓，保险基金垫付",
    "adl-source": "清算：穿仓，改走 ADL",
    "adl-hit": "被 ADL 减仓",
  };
  const hitSide = $derived(r && r.adl.length ? DEFAULT_POSITIONS.find((p) => p.id === r.adl[0].to)!.side : null);
  const queueSide = $derived(hitSide ?? (mark < START_PRICE ? -1 : 1));
  const queue = $derived(r ? r.queue.filter((q) => q.side === queueSide) : []);
  const PRESETS = [
    { v: 1375, label: "跌到 1,375" },
    { v: 1200, label: "暴跌到 1,200" },
    { v: 1700, label: "涨到 1,700" },
    { v: 1900, label: "暴涨到 1,900" },
  ];
</script>

<div class="ad">
  <div class="ad-row" role="group" aria-label="价格跳到">
    <span class="ad-lab">ETH 从 1,500 突然跳到</span>
    {#each PRESETS as p}
      <button type="button" class:on={pm.ok && pm.value === p.v} aria-pressed={pm.ok && pm.value === p.v} onclick={() => (markText = String(p.v))}>{p.label}</button>
    {/each}
  </div>
  <div class="ad-ctl">
    <label>跳价后的标记价<input type="text" inputmode="decimal" value={markText} oninput={(e) => (markText = e.currentTarget.value)} aria-invalid={!pm.ok} /></label>
    <label>保险基金（美元）<input type="text" inputmode="decimal" value={fundText} oninput={(e) => (fundText = e.currentTarget.value)} aria-invalid={!pf.ok} /></label>
  </div>
  <div class="ad-row" role="group" aria-label="清算单的滑点">
    <span class="ad-lab">清算单的滑点</span>
    {#each [0, 0.01, 0.03, 0.08] as v}
      <button type="button" class:on={slip === v} aria-pressed={slip === v} onclick={() => (slip = v)}>{v * 100}%</button>
    {/each}
    <span class="ad-lab ad-gap">清算罚金</span>
    {#each [0, 0.005, 0.01] as v}
      <button type="button" class:on={penalty === v} aria-pressed={penalty === v} onclick={() => (penalty = v)}>{v * 100}%</button>
    {/each}
  </div>

  {#if err || !r}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="ad-sum">
      <div><span>保险基金</span><b>{usd(r.fundBefore)} → {usd(r.fundAfter)}</b></div>
      <div><span>罚金流入</span><b>+{usd(r.penaltiesIn)}</b></div>
      <div><span>垫付穿仓</span><b>{r.fundPaid > 0 ? "−" : ""}{usd(r.fundPaid)}</b></div>
      <div><span>付给外部接盘方的滑点</span><b>{usd(r.slippageOut)}</b></div>
      <div><span>ADL 次数</span><b>{r.adl.length}</b></div>
    </div>

    {#if r.steps.length}
      <ol class="ad-steps" aria-label="处理顺序">
        {#each r.steps as s}
          <li>
            {#if s.kind === "liquidated"}<b>{s.id}</b> 在市场上平掉，剩余保证金扣 {usd(s.amount)} 罚金进保险基金，其余还给交易者。
            {:else if s.kind === "fund"}<b>{s.id}</b> 平完是负数（穿仓），保险基金垫付 {usd(s.amount)}。
            {:else if s.amount > 0}<b>{s.id}</b> 的窟窿比保险基金剩下的钱大，整笔改走 <b>ADL</b>：按它的破产价，和对面排在最前面的仓位直接成交。
            {:else}<b>{s.id}</b> 按标记价还有 {usd(-s.amount)} 美元，但在市场上平会因滑点穿仓、保险基金又不够：改走 <b>ADL</b>，按<b>标记价</b>和对面成交（对面不多不少）。
            {/if}
            <span class="ad-fund">基金余额 {usd(s.fundAfter)}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="ad-ok">没有仓位跌破维持保证金，什么都不会发生。</p>
    {/if}

    <div class="ad-tablewrap">
      <table class="ad-table">
        <thead><tr><th>仓位</th><th class="num">账户价值 / 维持保证金</th><th>结果</th><th class="num">最终价值</th></tr></thead>
        <tbody>
          {#each r.rows as x}
            <tr class={x.status}>
              <td class="pos"><span class="nw"><b>{x.id}</b> {x.side === 1 ? "多" : "空"} {x.lev.toFixed(0)} 倍</span><br /><span class="sm nw">{x.size} ETH @ {usd(x.entry)}</span></td>
              <td class="num">{usd(x.markEquity)}<br /><span class="sm">/ {usd(x.maintMargin)}</span></td>
              <td>{x.status === "adl-source" && x.markEquity >= 0 ? "清算：改走 ADL（按标记价）" : STATUS[x.status]}{#if x.status === "adl-hit"}<br /><span class="sm">减掉 {x.reducedQty.toFixed(0)} ETH</span>{/if}</td>
              <td class="num">{usd(x.finalValue)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <p class="ad-queue">
      ADL 排队（{queueSide === -1 ? "空头" : "多头"}，分数 = 盈利率 × 有效杠杆，高的先减）：
      {#each queue as q, i}<span class="q"><b>{q.id}</b> {Number.isFinite(q.score) ? q.score.toFixed(2) : "—"}</span>{i < queue.length - 1 ? " → " : ""}{/each}
    </p>
    {#if r.adl.length}
      <ul class="ad-adl">
        {#each r.adl as e}
          <li><b>{e.to}</b> 被按 {usd(e.price, 1)} 强制平掉 {e.qty.toFixed(0)} ETH（对手是 {e.from}），{e.givenUp > 0.005 ? `比按标记价平少拿 ${usd(e.givenUp)} 美元。` : "价格就是标记价，不多不少。"}</li>
        {/each}
      </ul>
    {/if}
    {#if r.badDebt > 0}
      <p class="kb-error" role="alert">对面已经没有仓位可减，保险基金被打穿 {usd(r.badDebt)} 美元：这就是平台坏账，只能“社会化”分摊或由平台自己补。</p>
    {/if}
    <p class="ad-check">守恒检查：跳价后所有仓位的账户价值 + 保险基金 = 最终价值合计 + 保险基金余额 + 外部滑点（{usd(r.rows.reduce((s, x) => s + x.markEquity, 0) + r.fundBefore)} = {usd(r.rows.reduce((s, x) => s + x.finalValue, 0) + r.fundAfter + r.slippageOut)}）。</p>
  {/if}
  <p class="ad-foot">8 个虚构的逐仓仓位，多空各 100 ETH；维持保证金率 2%。简化：价格一步跳到位；先处理最危险的仓位；保险基金不够填某一笔，就整笔走 ADL（不动用基金）；按标记价已穿仓的仓位，ADL 在它的破产价成交（被减仓者少拿的正好是窟窿），按标记价还有余额、只因滑点才会穿仓的，ADL 在标记价成交——所以被减仓者按 ADL 价平仓从不比按标记价更好。各交易所的细节不同（第 15.5 节是 Hyperliquid 的版本）。</p>
</div>

<style>
  .ad-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .ad-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .ad-gap { margin-left: 0.6em; }
  .ad-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .ad-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .ad-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.5em; }
  .ad-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ad-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .ad-sum { display: flex; flex-wrap: wrap; gap: 0.3em 1em; padding: 0.4em 0.6em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ad-sum b { font-family: var(--sl-font-mono); color: var(--sl-color-white); margin-left: 0.3em; }
  .ad-steps { margin: 0.5em 0 0.3em; padding-left: 1.4em; font-size: 0.83em; color: var(--sl-color-gray-2); }
  .ad-steps li { margin: 0.15em 0; }
  .ad-steps b { color: var(--sl-color-white); }
  .ad-fund { font-family: var(--sl-font-mono); font-size: 0.92em; color: var(--kb-def); margin-left: 0.3em; white-space: nowrap; }
  .ad-ok { font-size: 0.85em; color: var(--sl-color-gray-2); }
  .ad-tablewrap { max-width: 100%; overflow-x: auto; margin-top: 0.4em; }
  .ad-table { width: 100%; border-collapse: collapse; font-size: 0.78em; display: table; }
  .ad-table th, .ad-table td { padding: 0.25em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; vertical-align: top; color: var(--sl-color-gray-2); }
  .ad-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .ad-table td b { color: var(--sl-color-white); }
  .ad-table .num { font-family: var(--sl-font-mono); text-align: right; white-space: nowrap; }
  .ad-table .sm { font-size: 0.9em; color: var(--sl-color-gray-3); }
  .ad-table .nw { white-space: nowrap; }
  .ad-table th.num { white-space: normal; }
  .ad-table tr.liquidated td:nth-child(3) { color: var(--kb-chain); }
  .ad-table tr.fund td:nth-child(3) { color: var(--kb-def); }
  .ad-table tr.adl-source td:nth-child(3), .ad-table tr.adl-hit td:nth-child(3) { color: var(--kb-warn); }
  .ad-queue { margin: 0.5em 0 0.2em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ad-queue .q { font-family: var(--sl-font-mono); white-space: nowrap; }
  .ad-queue b { color: var(--sl-color-white); }
  .ad-adl { margin: 0.2em 0; padding-left: 1.3em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ad-adl b { color: var(--kb-warn); }
  .ad-check { margin: 0.4em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .ad-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
