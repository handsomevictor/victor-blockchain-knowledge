<script lang="ts">
  import { liqPrice, bankruptPrice, positionState, maintRate, parseNum, BACKSTOP_FRACTION, type Side } from "./margin";

  const ASSETS = [
    { key: "btc", label: "BTC（最大 40 倍）", maxLev: 40, entry: "45,000", size: "1" },
    { key: "eth", label: "ETH（最大 25 倍）", maxLev: 25, entry: "1,500", size: "10" },
    { key: "sol", label: "SOL（最大 20 倍）", maxLev: 20, entry: "60", size: "200" },
    { key: "hype", label: "HYPE（最大 10 倍）", maxLev: 10, entry: "65", size: "200" },
    { key: "small", label: "小币（最大 3 倍）", maxLev: 3, entry: "1", size: "10,000" },
  ] as const;

  let assetKey = $state<string>("btc");
  const asset = $derived(ASSETS.find((a) => a.key === assetKey)!);
  let side = $state<Side>(1);
  let entryText = $state("45,000");
  let sizeText = $state("1");
  let levText = $state("10");
  let markPct = $state(0); // 标记价相对入场价的变化，%

  function pickAsset(k: string) {
    assetKey = k;
    const a = ASSETS.find((x) => x.key === k)!;
    entryText = a.entry;
    sizeText = a.size;
    if (Number(levText) > a.maxLev) levText = String(a.maxLev);
    markPct = 0;
  }

  const entry = $derived(parseNum(entryText, 0.0001, 10_000_000, "入场价"));
  const size = $derived(parseNum(sizeText, 0.0001, 100_000_000, "仓位数量"));
  const lev = $derived(parseNum(levText, 1, 1000, "杠杆"));
  const err = $derived(
    !entry.ok ? entry.error
    : !size.ok ? size.error
    : !lev.ok ? lev.error
    : lev.value > asset.maxLev ? `这个币最多 ${asset.maxLev} 倍杠杆，请把杠杆调到 1–${asset.maxLev}。`
    : null,
  );

  const pos = $derived(
    !err && entry.ok && size.ok && lev.ok
      ? { side, entry: entry.value, size: size.value, margin: (entry.value * size.value) / lev.value, maxLev: asset.maxLev }
      : null,
  );
  const range = $derived(lev.ok ? Math.min(99, Math.ceil((150 / lev.value) * 1.0)) : 20); // 滑块范围（%）
  const mark = $derived(pos ? pos.entry * (1 + markPct / 100) : 0);
  const st = $derived(pos ? positionState({ ...pos, mark }) : null);
  const liq = $derived(pos ? liqPrice(pos) : null);
  const bk = $derived(pos ? bankruptPrice(pos) : 0);
  const backstopPx = $derived(pos ? (pos.entry - (pos.side * pos.margin) / pos.size) / (1 - pos.side * BACKSTOP_FRACTION * maintRate(pos.maxLev)) : 0);

  const fmt = (x: number) => {
    if (!Number.isFinite(x)) return "—";
    const a = Math.abs(x);
    const d = a >= 1000 ? 2 : a >= 1 ? 4 : 6;
    return x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: d });
  };
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

  const STAGE = {
    safe: { t: "安全", d: "账户价值高于维持保证金，不会被清算。" },
    market: { t: "触发清算：在订单簿上市价平仓", d: "账户价值跌破维持保证金。清算引擎把仓位当作市价单送进订单簿平掉（大仓位先平一部分）；平得掉，剩下的保证金还给你。" },
    backstop: { t: "后备清算：清算金库接管", d: "账户价值跌破维持保证金的 2/3，订单簿上来不及平。仓位连同剩余保证金一起转给 HLP 里的清算金库，你的这部分保证金全部归它。" },
    bankrupt: { t: "穿仓：保证金已经亏光", d: "价格越过破产价。如果仓位此前已被清算金库接管，这段亏损由 HLP 承担；如果账户价值本身变成负数，就触发自动减仓（ADL），让盈利最多、杠杆最高的对手方按上一个标记价被动平仓来填窟窿（15.5 节）。" },
  } as const;

  // 价格轴：把入场、强平、后备、破产、标记五个价格画在一条线上
  const axis = $derived.by(() => {
    if (!pos) return null;
    const pts = [pos.entry, mark, bk, backstopPx, liq ?? bk].filter((x) => x > 0);
    const lo = Math.min(...pts), hi = Math.max(...pts);
    const pad = (hi - lo) * 0.08 || pos.entry * 0.01;
    const x = (v: number) => ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100;
    return { x };
  });
</script>

<div class="mc">
  <div class="mc-tabs" role="group" aria-label="币种">
    {#each ASSETS as a}
      <button type="button" class:on={assetKey === a.key} aria-pressed={assetKey === a.key} onclick={() => pickAsset(a.key)}>{a.label}</button>
    {/each}
  </div>
  <div class="mc-tabs" role="group" aria-label="方向">
    <button type="button" class:on={side === 1} aria-pressed={side === 1} onclick={() => (side = 1)}>做多</button>
    <button type="button" class:on={side === -1} aria-pressed={side === -1} onclick={() => (side = -1)}>做空</button>
  </div>
  <div class="mc-ctl">
    <label>入场价（美元）<input type="text" inputmode="decimal" value={entryText} oninput={(e) => (entryText = e.currentTarget.value)} aria-invalid={!entry.ok} /></label>
    <label>仓位数量（个币）<input type="text" inputmode="decimal" value={sizeText} oninput={(e) => (sizeText = e.currentTarget.value)} aria-invalid={!size.ok} /></label>
    <label>杠杆（倍，1–{asset.maxLev}）<input type="text" inputmode="decimal" value={levText} oninput={(e) => (levText = e.currentTarget.value)} aria-invalid={!!err && (!lev.ok || (lev.ok && lev.value > asset.maxLev))} /></label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if pos && st && axis}
    <div class="mc-out">
      <div class="mc-line"><span>名义价值 = 入场价 × 数量</span><b>{fmt(pos.entry * pos.size)}</b></div>
      <div class="mc-line"><span>初始保证金 = 名义价值 ÷ 杠杆（逐仓投入）</span><b>{fmt(pos.margin)}</b></div>
      <div class="mc-line"><span>维持保证金率 = 1 ÷ (2 × {asset.maxLev})</span><b>{pct(maintRate(pos.maxLev))}</b></div>
      <div class="mc-line hl"><span>强平价</span><b>{liq === null ? "无（价格跌到 0 也不会被强平）" : `${fmt(liq)}（距入场 ${pct(Math.abs(liq / pos.entry - 1))}）`}</b></div>
      <div class="mc-line"><span>破产价（保证金亏光）</span><b>{bk > 0 ? fmt(bk) : "无"}</b></div>
    </div>

    <label class="mc-slider">标记价相对入场价：<b>{markPct > 0 ? "+" : ""}{markPct.toFixed(1)}%</b>（标记价 {fmt(mark)}）
      <input type="range" min={-range} max={range} step="0.1" value={markPct} oninput={(e) => (markPct = Number(e.currentTarget.value))} />
    </label>

    <div class="mc-axis" aria-hidden="true">
      <div class="mc-track"></div>
      {#if bk > 0}<span class="tick bk" style={`left:${axis.x(bk)}%`}><i></i><em>破产</em></span>{/if}
      {#if liq !== null}<span class="tick liq" style={`left:${axis.x(liq)}%`}><i></i><em>强平</em></span>{/if}
      <span class="tick en" style={`left:${axis.x(pos.entry)}%`}><i></i><em>入场</em></span>
      <span class="tick mk" style={`left:${axis.x(mark)}%`}><i></i><em>标记</em></span>
    </div>

    <div class="mc-out">
      <div class="mc-line"><span>未实现盈亏</span><b class:pos={st.pnl > 0} class:neg={st.pnl < 0}>{fmt(st.pnl)}</b></div>
      <div class="mc-line"><span>账户价值 = 保证金 + 盈亏</span><b>{fmt(st.equity)}</b></div>
      <div class="mc-line"><span>维持保证金 = 维持率 × 数量 × 标记价</span><b>{fmt(st.maint)}</b></div>
      <div class="mc-line"><span>保证金率 = 维持保证金 ÷ 账户价值（到 100% 触发清算）</span><b>{Number.isFinite(st.ratio) ? pct(st.ratio) : "—"}</b></div>
    </div>
    <p class="mc-stage {st.stage}" aria-live="polite"><b>{STAGE[st.stage].t}</b>　{STAGE[st.stage].d}</p>
  {/if}
  <p class="mc-foot">简化：逐仓、单一维持保证金率（不含大仓位的分档保证金），不计手续费与资金费；真实清算按标记价触发（15.4 节）。全仓模式下，“保证金”换成整个账户的价值，其他仓位的盈亏也算进来。</p>
</div>

<style>
  .mc-tabs { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.45em; }
  .mc-tabs button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .mc-tabs button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .mc-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.4em; }
  .mc-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .mc-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .mc-out { margin-top: 0.4em; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .mc-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.12em 0; }
  .mc-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .mc-line.hl b { color: var(--kb-chain); }
  .mc-line b.pos { color: var(--kb-def); }
  .mc-line b.neg { color: var(--kb-warn); }
  .mc-slider { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.83em; color: var(--sl-color-gray-2); margin-top: 0.6em; }
  .mc-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .mc-slider input { width: 100%; }
  .mc-axis { position: relative; height: 2.6em; margin: 0.3em 0.8em 0.2em; }
  .mc-track { position: absolute; left: 0; right: 0; top: 0.7em; height: 2px; background: var(--sl-color-gray-4); }
  .tick { position: absolute; top: 0; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; font-size: 0.7em; }
  .tick i { width: 2px; height: 1.4em; background: var(--sl-color-gray-3); }
  .tick em { font-style: normal; color: var(--sl-color-gray-2); white-space: nowrap; }
  .tick.liq i { background: var(--kb-chain); }
  .tick.bk i { background: var(--kb-warn); }
  .tick.mk i { background: var(--kb-def); width: 4px; }
  .tick.mk em { color: var(--kb-def); position: relative; top: 1.1em; }
  .mc-stage { margin: 0.5em 0 0; padding: 0.45em 0.6em; border-radius: 6px; font-size: 0.85em; color: var(--sl-color-gray-2); border: 1px solid var(--kb-def); }
  .mc-stage b { color: var(--sl-color-white); }
  .mc-stage.market { border-color: var(--kb-chain); }
  .mc-stage.backstop, .mc-stage.bankrupt { border-color: var(--kb-warn); }
  .mc-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
