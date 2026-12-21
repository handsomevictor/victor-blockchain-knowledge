<script lang="ts">
  import { split, PRESETS, parseShare, parseBase, parseRate, type Mode } from "./feesplit";

  let preset = $state("uni-after");
  let mode = $state<Mode>("trade");
  let bText = $state("1000000000");
  let rText = $state("0.3");
  let pText = $state("1/6");
  let hText = $state("100");
  let fText = $state("0");

  function choose(id: string) {
    const p = PRESETS.find((x) => x.id === id)!;
    preset = id; mode = p.inputs.mode;
    bText = String(p.inputs.base); rText = String(p.inputs.rate);
    pText = p.shareText; hText = String(p.inputs.holderShare); fText = String(p.inputs.frontFee);
  }
  function setMode(m: Mode) { mode = m; preset = ""; }

  const b = $derived(parseBase(bText));
  const r = $derived(parseRate(rText, mode === "trade" ? "交易费率" : "借款年利率", 0, mode === "trade" ? 10 : 100));
  const p = $derived(parseShare(pText, mode === "trade" ? "协议分成" : "储备因子"));
  const h = $derived(parseShare(hText, "给持有者的比例"));
  const f = $derived(parseRate(fText, "前端费率", 0, 10));
  const err = $derived(!b.ok ? b.error : !r.ok ? r.error : !p.ok ? p.error : !h.ok ? h.error : mode === "trade" && !f.ok ? f.error : null);
  const res = $derived(b.ok && r.ok && p.ok && h.ok && (mode === "lend" || f.ok)
    ? split({ mode, base: b.value, rate: r.value, protocolShare: p.value, holderShare: h.value, frontFee: f.ok ? f.value : 0 })
    : null);
  const note = $derived(PRESETS.find((x) => x.id === preset)?.note ?? "");

  const usd = (v: number) => {
    const a = Math.abs(v);
    if (a >= 1e8) return `${(v / 1e8).toLocaleString("en-US", { maximumFractionDigits: 2 })} 亿美元`;
    if (a >= 1e4) return `${(v / 1e4).toLocaleString("en-US", { maximumFractionDigits: 2 })} 万美元`;
    return `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })} 美元`;
  };
  const pct = (v: number, tot: number) => (tot > 0 ? (v / tot) * 100 : 0);
  const big = $derived(res ? Math.max(res.userCost, 1e-12) : 1);
</script>

<div class="fs">
  <div class="fs-row" role="group" aria-label="预设">
    {#each PRESETS as x}
      <button type="button" aria-pressed={preset === x.id} onclick={() => choose(x.id)}>{x.label}</button>
    {/each}
  </div>
  {#if note}<p class="fs-note">{note}</p>{/if}

  <div class="fs-row" role="group" aria-label="协议类型">
    <button type="button" aria-pressed={mode === "trade"} onclick={() => setMode("trade")}>交易类（DEX、永续）</button>
    <button type="button" aria-pressed={mode === "lend"} onclick={() => setMode("lend")}>借贷类</button>
  </div>
  <div class="fs-ctl">
    <label>{mode === "trade" ? "交易量（美元）" : "借出金额（美元，一年）"}<input type="text" inputmode="decimal" value={bText} oninput={(e) => { bText = e.currentTarget.value; preset = ""; }} aria-invalid={!b.ok} /></label>
    <label>{mode === "trade" ? "交易费率（%）" : "借款年利率（%）"}<input type="text" inputmode="decimal" value={rText} oninput={(e) => { rText = e.currentTarget.value; preset = ""; }} aria-invalid={!r.ok} /></label>
    <label>{mode === "trade" ? "协议分成（%，可写 1/6）" : "储备因子（%）"}<input type="text" value={pText} oninput={(e) => { pText = e.currentTarget.value; preset = ""; }} aria-invalid={!p.ok} /></label>
    <label>其中给持有者（%）<input type="text" value={hText} oninput={(e) => { hText = e.currentTarget.value; preset = ""; }} aria-invalid={!h.ok} /></label>
    {#if mode === "trade"}
      <label>前端另收（%）<input type="text" inputmode="decimal" value={fText} oninput={(e) => { fText = e.currentTarget.value; preset = ""; }} aria-invalid={!f.ok} /></label>
    {/if}
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res}
    <div class="fs-bar" role="img" aria-label="用户付的钱分给了谁">
      <i class="lp" style={`width:${pct(res.supplySide, big)}%`}></i>
      <i class="tr" style={`width:${pct(res.treasury, big)}%`}></i>
      <i class="ho" style={`width:${pct(res.holders, big)}%`}></i>
      <i class="fe" style={`width:${pct(res.frontend, big)}%`}></i>
    </div>
    <ul class="fs-legend">
      <li><span class="k lp"></span>{mode === "trade" ? "LP" : "存款人"}</li>
      <li><span class="k tr"></span>协议金库</li>
      <li><span class="k ho"></span>代币持有者</li>
      {#if mode === "trade"}<li><span class="k fe"></span>前端公司</li>{/if}
    </ul>
    <table class="fs-tab">
      <thead><tr><th>这笔钱</th><th>金额</th><th>DeFiLlama 口径</th></tr></thead>
      <tbody>
        <tr class="sum"><td>用户付给协议的全部</td><td>{usd(res.fees)}</td><td>费用 Fees</td></tr>
        <tr><td>　分给{mode === "trade" ? " LP" : "存款人"}</td><td>{usd(res.supplySide)}</td><td>供给方收入</td></tr>
        <tr class="sum"><td>　协议留下</td><td>{usd(res.revenue)}</td><td>收入 Revenue</td></tr>
        <tr><td>　　进金库</td><td>{usd(res.treasury)}</td><td>协议收入</td></tr>
        <tr><td>　　回购、销毁或分红</td><td>{usd(res.holders)}</td><td>持有者收入</td></tr>
        {#if mode === "trade"}
          <tr class="ext"><td>前端公司另收</td><td>{usd(res.frontend)}</td><td>记在前端名下</td></tr>
        {/if}
      </tbody>
    </table>
    <p class="fs-check">
      核对：{mode === "trade" ? "LP" : "存款人"} + 金库 + 持有者 = {usd(res.supplySide + res.treasury + res.holders)} = 费用。你一共付出 {usd(res.userCost)}{res.frontend > 0 ? `（其中 ${usd(res.frontend)} 给了前端公司，不算协议的费用）` : ""}。
    </p>
  {/if}
</div>

<style>
  .fs-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.4em; }
  .fs-row button { font-size: 0.82em; }
  .fs-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .fs-note { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.1em 0 0.5em; }
  .fs-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .fs-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .fs-ctl input { width: 8.5em; font-family: var(--sl-font-mono); }
  .fs-bar { display: flex; height: 16px; margin-top: 0.8em; border-radius: 4px; overflow: hidden; background: var(--kb-surface-2); }
  .fs-bar i { display: block; height: 100%; transition: width 0.3s; }
  @media (prefers-reduced-motion: reduce) { .fs-bar i { transition: none; } }
  .lp { background: var(--kb-def); }
  .tr { background: var(--sl-color-gray-3); }
  .ho { background: var(--kb-chain); }
  .fe { background: var(--kb-warn); }
  .fs-legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.2em 0.9em; padding: 0; margin: 0.35em 0 0; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .fs-legend li { margin: 0; }
  .k { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; margin-right: 0.3em; vertical-align: -0.05em; }
  .fs-tab { width: 100%; border-collapse: collapse; margin-top: 0.5em; font-size: 0.82em; display: table; }
  .fs-tab th, .fs-tab td { padding: 0.25em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; }
  .fs-tab td:nth-child(2) { font-family: var(--sl-font-mono); color: var(--sl-color-white); text-align: right; white-space: nowrap; }
  .fs-tab th:nth-child(2) { text-align: right; }
  .fs-tab td:nth-child(3) { color: var(--sl-color-gray-3); }
  .fs-tab tr.sum td:first-child { color: var(--sl-color-white); font-weight: 600; }
  .fs-tab tr.ext td { color: var(--kb-warn); }
  .fs-check { font-size: 0.8em; color: var(--sl-color-gray-2); margin: 0.45em 0 0; }
</style>
