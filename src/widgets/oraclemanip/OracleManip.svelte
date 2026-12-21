<script lang="ts">
  import { attack, bestAttack, parseNum, FAIR, type Kind } from "./oraclemanip";

  let depthText = $state("1000000");
  let lendText = $state("5000000");
  let fText = $state("500000");
  let kind = $state<Kind>("spot");
  let nText = $state("30");
  let kText = $state("1");
  let j = $state(1);
  let note = $state("");

  const LTV = 0.75;
  const depth = $derived(parseNum(depthText, 1000, 1e11, "池子深度"));
  const lend = $derived(parseNum(lendText, 1000, 1e11, "协议可借出的金额"));
  const F = $derived(parseNum(fText, 0, 1e13, "砸盘金额"));
  const N = $derived(kind === "twap" ? parseIntIn(nText, 1, 200, "TWAP 窗口") : { ok: true as const, value: 30 });
  const k = $derived(kind === "twap" && N.ok ? parseIntIn(kText, 0, N.value, "撑住高价的区块数") : { ok: true as const, value: 1 });
  const err = $derived(!depth.ok ? depth.error : !lend.ok ? lend.error : !F.ok ? F.error : !N.ok ? N.error : !k.ok ? k.error : null);

  function parseIntIn(t: string, min: number, max: number, name: string) {
    const s = t.trim();
    if (s === "") return { ok: false as const, error: `请填写${name}。` };
    if (!/^\d+$/.test(s)) return { ok: false as const, error: `${name}要填一个整数。` };
    const v = Number(s);
    if (v < min || v > max) return { ok: false as const, error: `${name}要在 ${min} 到 ${max} 之间。` };
    return { ok: true as const, value: v };
  }

  const setup = $derived(
    err === null && depth.ok && lend.ok && F.ok && N.ok && k.ok
      ? { depth: depth.value, lendable: lend.value, ltv: LTV, kind, N: N.value, k: k.value, j, F: F.value }
      : null,
  );
  const r = $derived(setup ? attack(setup) : null);

  function optimize() {
    if (!setup) return;
    const b = bestAttack(setup);
    if (!b.worth) { note = "怎么砸都不划算：攻击者最优的选择是不动手。"; fText = "0"; return; }
    fText = String(Math.round(b.F));
    if (kind === "twap") kText = String(b.k);
    note = `攻击者最优：砸 ${usd(b.F)}${kind === "twap" ? `，撑 ${b.k} 个区块` : ""}，净赚 ${usd(b.result.profit)}。`;
  }
  function setDepth(v: number) { depthText = String(v); note = ""; }

  function usd(v: number) {
    const a = Math.abs(v);
    if (a > 0 && a < 1) return v < 0 ? "−<$1" : "<$1";
    const s = a >= 1e8 ? `${(a / 1e8).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} 亿`
      : a >= 1e4 ? `${(a / 1e4).toLocaleString("en-US", { maximumFractionDigits: a >= 1e6 ? 0 : 1 })} 万`
      : a.toLocaleString("en-US", { maximumFractionDigits: 0 });
    return `${v < 0 ? "−" : ""}$${s}`;
  }
  const price = (v: number) => (v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : v.toFixed(2));
  const bars = $derived(r ? [
    { name: "公允价", v: FAIR, cls: "" },
    { name: "池子被砸到", v: r.pumpedPrice, cls: "atk" },
    { name: "预言机报出", v: r.oraclePrice, cls: "or" },
  ] : []);
  const maxP = $derived(Math.max(FAIR * 1.5, ...bars.map((b) => b.v)));
  const width = (v: number) => Math.max(3, (Math.log(v / FAIR + 1) / Math.log(maxP / FAIR + 1)) * 100);
  const kinds: { id: Kind; label: string }[] = [
    { id: "spot", label: "池子现货价" },
    { id: "twap", label: "TWAP 平均价" },
    { id: "median", label: "三个来源取中位数" },
  ];
</script>

<div class="om">
  <div class="om-row" role="group" aria-label="池子深度预设">
    <span class="om-hint">池子深度：</span>
    {#each [1e5, 1e6, 1e7, 1e8, 1e9] as d}
      <button type="button" class="small" aria-pressed={depthText === String(d)} onclick={() => setDepth(d)}>{usd(d)}</button>
    {/each}
  </div>
  <div class="om-row" role="group" aria-label="预言机类型">
    <span class="om-hint">借贷协议的预言机：</span>
    {#each kinds as kk}
      <button type="button" aria-pressed={kind === kk.id} onclick={() => { kind = kk.id; note = ""; }}>{kk.label}</button>
    {/each}
  </div>
  <div class="om-ctl">
    <label>池子深度（USDC 一侧）<input type="text" inputmode="decimal" value={depthText} oninput={(e) => { depthText = e.currentTarget.value; note = ""; }} aria-invalid={!depth.ok} /></label>
    <label>协议最多能借出（USDC）<input type="text" inputmode="decimal" value={lendText} oninput={(e) => { lendText = e.currentTarget.value; note = ""; }} aria-invalid={!lend.ok} /></label>
    <label>砸盘金额（USDC）<input type="text" inputmode="decimal" value={fText} oninput={(e) => { fText = e.currentTarget.value; note = ""; }} aria-invalid={!F.ok} /></label>
    {#if kind === "twap"}
      <label>TWAP 窗口（区块数）<input type="text" inputmode="numeric" value={nText} oninput={(e) => { nText = e.currentTarget.value; note = ""; }} aria-invalid={!N.ok} /></label>
      <label>攻击者撑住高价的区块数<input type="text" inputmode="numeric" value={kText} oninput={(e) => { kText = e.currentTarget.value; note = ""; }} aria-invalid={!k.ok} /></label>
    {/if}
    {#if kind === "median"}
      <div class="om-j" role="group" aria-label="被操纵的来源数">
        <span>被操纵的来源数</span>
        <div>{#each [1, 2, 3] as x}<button type="button" class="small" aria-pressed={j === x} onclick={() => { j = x; note = ""; }}>{x} / 3</button>{/each}</div>
      </div>
    {/if}
  </div>
  <p class="om-pool">虚构的 XYZ/USDC 池子，公允价 10 USDC，手续费 0.3%；闪电贷手续费按 0.05% 算；借贷协议接受 XYZ 作抵押，按预言机价的 75% 放贷。攻击者的抵押品是事先按公允价买好的 XYZ；砸盘买到的 XYZ 最后原样卖回。净利 = 借走 − 抵押品公允价值 − 成本。{kind === "twap" ? "撑住 0 个区块 = 只用闪电贷（同一笔交易里砸完就卖回）。" : ""}</p>
  <button type="button" class="om-best" onclick={optimize} disabled={!setup}>让攻击者选最优的砸法</button>
  {#if note}<p class="om-note" aria-live="polite">{note}</p>{/if}

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if r}
    <div class="om-bars" aria-label="三个价格">
      {#each bars as b}
        <div class="om-bar"><span class="nm">{b.name}</span><span class="track"><i class={b.cls} style={`width:${width(b.v)}%`}></i></span><b>{price(b.v)}</b></div>
      {/each}
      <p class="om-cap">横条按对数比例画（价格可能被砸高几百倍）。</p>
    </div>
    <div class="om-stats" aria-live="polite">
      <div><span>攻击者押上的抵押品（按公允价）</span><b>{usd(r.collateral)}</b></div>
      <div><span>按公允价本来只能借</span><b>{usd(r.fairBorrow)}</b></div>
      <div><span>实际借走</span><b>{usd(r.borrowed)}</b></div>
      <div class:bad={r.extraBorrow > 0}><span>多借的</span><b>{usd(r.extraBorrow)}</b></div>
      <div class:bad={r.badDebt > 0}><span>协议坏账（借走的 − 抵押品）</span><b>{usd(r.badDebt)}</b></div>
      <div><span>攻击成本（手续费、滑点{kind === "twap" && setup && setup.k > 0 ? "、撑价损失" : ""}）</span><b>{usd(r.cost)}</b></div>
      <div class={r.profit > 0 ? "bad" : "good"}><span>攻击者净利</span><b>{usd(r.profit)}</b></div>
    </div>
    <p class="om-verdict" class:bad={r.profit > 0}>
      {#if r.borrowed === 0}
        预言机价只有公允价的 {r.ratio.toFixed(2)} 倍，乘上 75% 不到 1：押 1 美元的抵押品借不出超过 1 美元，攻击者无利可图{r.cost > 0 ? `，还白付了 ${usd(r.cost)}` : ""}。
      {:else if r.profit > 0}
        攻击成功：预言机把抵押品高估成 {r.ratio.toFixed(2)} 倍，攻击者押上 {usd(r.collateral)} 借走 {usd(r.borrowed)}，然后不还。协议留下 {usd(r.badDebt)} 坏账，由存款人承担。
      {:else}
        借得出来，但赚不回成本：坏账 {usd(r.badDebt)} 小于攻击成本 {usd(r.cost)}，攻击不划算。
      {/if}
    </p>
  {/if}
</div>

<style>
  .om-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin-bottom: 0.45em; }
  .om-row button { font-size: 0.82em; }
  .om-row button[aria-pressed="true"], .om-j button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .om-hint { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .om-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .om-ctl label, .om-j { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .om-ctl input { width: 8.5em; font-family: var(--sl-font-mono); }
  .om-j div { display: flex; gap: 0.3em; }
  .om-j button { font-size: 0.95em; }
  .om-pool { font-size: 0.82em; color: var(--sl-color-gray-3); margin: 0.5em 0; }
  .om-best { font-size: 0.85em; border-color: var(--kb-warn); color: var(--kb-warn); }
  .om-note { font-size: 0.85em; color: var(--sl-color-gray-1); margin: 0.4em 0 0; }
  .om-bars { margin-top: 0.7em; }
  .om-bar { display: grid; grid-template-columns: 5.6em 1fr auto; gap: 0.4em; align-items: center; font-size: 0.8em; margin: 0.2em 0; }
  .om-bar .nm { color: var(--sl-color-gray-2); }
  .om-bar .track { height: 0.7em; background: var(--kb-surface-2); border-radius: 3px; overflow: hidden; }
  .om-bar i { display: block; height: 100%; background: var(--sl-color-gray-3); transition: width 0.3s; }
  .om-bar i.atk { background: var(--kb-warn); }
  .om-bar i.or { background: var(--kb-chain); }
  @media (prefers-reduced-motion: reduce) { .om-bar i { transition: none; } }
  .om-bar b { font-family: var(--sl-font-mono); color: var(--sl-color-white); min-width: 4em; text-align: right; }
  .om-cap { font-size: 0.75em; color: var(--sl-color-gray-3); margin: 0.1em 0 0; }
  .om-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5em, 1fr)); gap: 0.4em; margin-top: 0.6em; }
  .om-stats div { padding: 0.3em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .om-stats span { font-size: 0.74em; color: var(--sl-color-gray-3); }
  .om-stats b { font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .om-stats .bad b { color: var(--kb-warn); }
  .om-stats .good b { color: var(--kb-chain); }
  .om-verdict { margin: 0.6em 0 0; padding: 0.45em 0.6em; border: 1px solid var(--kb-def); border-radius: 6px; font-size: 0.86em; color: var(--sl-color-gray-1); }
  .om-verdict.bad { border-color: var(--kb-warn); }
</style>
