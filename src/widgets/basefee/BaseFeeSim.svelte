<script lang="ts">
  import { simulate, walletFee, parseGwei, formatGwei, formatEth, chartAxis, MAX_SIM_BLOCKS, MAX_BASE_FEE_WEI, fmtRatio } from "./basefee";

  const LIMIT = 60_000_000n; // 截至 2026-12 主网区块 gas 上限
  const SHOW = 120; // 图上只显示最近这么多块

  let startText = $state("1");
  let tipText = $state("0.1");
  let pct = $state(100);
  let pcts = $state<number[]>([]);
  let maxFeeText = $state("2");
  let prioText = $state("0.1");

  const start = $derived(parseGwei(startText));
  const tip = $derived(parseGwei(tipText, 1000));
  const startErr = $derived(!start.ok ? start.error : start.wei === 0n ? "起始 base fee 要大于 0。" : null);
  const ok = $derived(start.ok && tip.ok && !startErr);
  const blocks = $derived(ok && start.ok && tip.ok ? simulate(start.wei, pcts, LIMIT, tip.wei) : []);
  const current = $derived(blocks.length ? blocks[blocks.length - 1].nextBaseFee : start.ok ? start.wei : 0n);
  const burned = $derived(blocks.reduce((s, b) => s + b.burned, 0n));
  const tips = $derived(blocks.reduce((s, b) => s + b.tips, 0n));
  const ratio = $derived(start.ok && start.wei > 0n ? Number(current) / Number(start.wei) : 1);

  let capMsg = $state<string | null>(null);
  const add = (xs: number[]) => {
    if (pcts.length + xs.length > MAX_SIM_BLOCKS) { capMsg = `最多模拟 ${MAX_SIM_BLOCKS} 个区块，请点“清空重来”。`; return; }
    capMsg = null;
    if (ok && start.ok && tip.ok) {
      const sim = simulate(start.wei, [...pcts, ...xs], LIMIT, tip.wei);
      const over = sim.findIndex((b) => b.nextBaseFee > MAX_BASE_FEE_WEI);
      if (over >= 0) {
        pcts = [...pcts, ...xs].slice(0, over);
        capMsg = "再出一块 base fee 就会超过 100 万 gwei（超出演示范围），已停止出块。请点“清空重来”。";
        return;
      }
    }
    pcts = [...pcts, ...xs];
  };
  const randomRun = () => add(Array.from({ length: 20 }, () => Math.round(Math.random() * 20) * 5));

  // 钱包计算
  const maxFee = $derived(parseGwei(maxFeeText));
  const prio = $derived(parseGwei(prioText, 1000));
  const wallet = $derived(maxFee.ok && prio.ok ? walletFee(current, maxFee.wei, prio.wei) : null);
  const walletErr = $derived(!maxFee.ok ? maxFee.error : !prio.ok ? prio.error : null);

  // 图
  const W = 340, H = 170, L = 38, R = 8, T = 12, B = 22;
  const pw = W - L - R, ph = H - T - B;
  // 只画最近 SHOW 块；计算始终从真实起点开始
  const off = $derived(Math.max(0, blocks.length - SHOW));
  const shown = $derived(blocks.slice(off));
  const series = $derived(
    (shown.length ? [shown[0].baseFee, ...shown.map((b) => b.nextBaseFee)] : [start.ok ? start.wei : 0n]).map((w) => Number(w) / 1e9),
  );
  const axis = $derived(chartAxis(Math.max(...series)));
  const n = $derived(Math.max(series.length - 1, 10));
  const x = (k: number) => L + (k / n) * pw;
  const y = (g: number) => T + ph - ((g * axis.scale) / axis.top) * ph;
  const yt = (t: number) => T + ph - (t / axis.top) * ph;
  const pts = $derived(series.map((g, k) => `${x(k).toFixed(1)},${y(g).toFixed(1)}`).join(" "));
</script>

<div class="bf">
  <div class="bf-ctl">
    <label>起始 base fee（gwei）<input type="text" inputmode="decimal" value={startText} oninput={(e) => { startText = e.currentTarget.value; pcts = []; }} aria-invalid={!!startErr} /></label>
    <label>每个交易平均小费（gwei）<input type="text" inputmode="decimal" value={tipText} oninput={(e) => (tipText = e.currentTarget.value)} aria-invalid={!tip.ok} /></label>
  </div>
  {#if startErr}<p class="kb-error" role="alert">{startErr}</p>{/if}
  {#if !tip.ok}<p class="kb-error" role="alert">小费：{tip.error}</p>{/if}

  {#if ok}
    <div class="bf-row">
      <label class="bf-slider">下一个区块装多满：<b>{pct}%</b>
        <input type="range" min="0" max="100" step="5" value={pct} oninput={(e) => (pct = Number(e.currentTarget.value))} aria-label="区块满载程度（百分比）" />
      </label>
      <button type="button" class="next" onclick={() => add([pct])}>出一个块</button>
    </div>
    <div class="bf-row" role="group" aria-label="预设">
      <button type="button" class="small" onclick={() => add(Array(20).fill(100))}>连续 20 个满块</button>
      <button type="button" class="small" onclick={() => add(Array(20).fill(0))}>连续 20 个空块</button>
      <button type="button" class="small" onclick={() => add(Array(20).fill(50))}>20 个半满块</button>
      <button type="button" class="small" onclick={randomRun}>随机 20 块</button>
      <button type="button" class="small" onclick={() => { pcts = []; capMsg = null; }} disabled={pcts.length === 0}>清空重来</button>
    </div>

    <figure class="bf-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="base fee 逐块变化">
        {#each axis.ticks as t, k}
          <line x1={L} x2={W - R} y1={yt(t)} y2={yt(t)} class="grid" />
          <text x={L - 4} y={yt(t) + 3} class="tick" text-anchor="end">{axis.labels[k]}</text>
        {/each}
        {#each shown as b, k}
          <rect x={x(k) + 0.5} width={Math.max(1, x(k + 1) - x(k) - 1)} y={T + ph - (b.pct / 100) * ph * 0.35} height={(b.pct / 100) * ph * 0.35} class="full" class:over={b.pct > 50} class:under={b.pct < 50}><title>第 {b.n} 块：装了 {b.pct}%，base fee {formatGwei(b.baseFee)} gwei</title></rect>
        {/each}
        <polyline class="line" points={pts} />
        <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
        <text x={L} y={H - 6} class="tick">第 {off} 块</text>
        <text x={W - R} y={H - 6} class="tick" text-anchor="end">第 {off + n} 块</text>
        <text x={L + 3} y={T + 2} class="tick">{axis.unit}</text>
      </svg>
      <figcaption>{#if off > 0}图上只显示最近 {SHOW} 块（第 {off + 1}–{blocks.length} 块）；下面的累计数字从第 1 块算起。{/if}{#if axis.unit === "wei"}base fee 已不到 0.001 gwei，纵轴改用 wei（1 gwei = 10⁹ wei）。{/if}<span class="sw line"></span>base fee　<span class="sw over"></span>超过一半满（下一块涨）　<span class="sw under"></span>不到一半满（下一块跌）。柱高表示装满程度。</figcaption>
    </figure>

    {#if capMsg}<p class="kb-error" role="alert">{capMsg}</p>{/if}
    <div class="bf-stats" aria-live="polite">
      <div><span>已出块</span><b>{blocks.length}</b></div>
      <div><span>当前 base fee</span><b>{formatGwei(current)} gwei</b></div>
      <div><span>是起点的</span><b>{fmtRatio(ratio)} 倍</b></div>
      <div><span>累计销毁</span><b>{formatEth(burned)} ETH</b></div>
      <div><span>累计小费（给出块者）</span><b>{formatEth(tips)} ETH</b></div>
    </div>
    {#if blocks.length > 0}
      {@const b = blocks[blocks.length - 1]}
      <p class="bf-last">最近一块：装了 {b.pct}%（{Number(b.gasUsed).toLocaleString("en-US")} gas，目标 30,000,000），base fee {formatGwei(b.baseFee)} gwei → 下一块 {formatGwei(b.nextBaseFee)} gwei；这一块销毁 {formatEth(b.burned)} ETH。</p>
    {/if}

    <div class="bf-wallet">
      <div class="bf-name">钱包里的两个数：按“当前 base fee = {formatGwei(current)} gwei”结算</div>
      <div class="bf-ctl">
        <label>Max fee（gwei）<input type="text" inputmode="decimal" value={maxFeeText} oninput={(e) => (maxFeeText = e.currentTarget.value)} aria-invalid={!maxFee.ok} /></label>
        <label>Priority fee（gwei）<input type="text" inputmode="decimal" value={prioText} oninput={(e) => (prioText = e.currentTarget.value)} aria-invalid={!prio.ok} /></label>
      </div>
      {#if walletErr}
        <p class="kb-error" role="alert">{walletErr}</p>
      {:else if wallet && !wallet.ok}
        <p class="kb-error" role="alert">{wallet.error}</p>
      {:else if wallet && wallet.ok}
        <p class="bf-res">每单位 gas 实付 <b>{formatGwei(wallet.price)}</b> gwei = base fee {formatGwei(current)}（销毁）+ 小费 <b>{formatGwei(wallet.priority)}</b>（给出块者）；比 Max fee 少付的 <b>{formatGwei(wallet.refund)}</b> gwei 不会被扣。一笔普通转账 21,000 gas，共付 <b>{formatEth(wallet.price * 21000n)}</b> ETH。{#if wallet.priority < (prio.ok ? prio.wei : 0n)}<br />注意：Max fee 只比 base fee 高一点，小费被压到了 {formatGwei(wallet.priority)} gwei。{/if}</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .bf-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.4em; }
  .bf-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .bf-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .bf-row { display: flex; flex-wrap: wrap; gap: 0.4em 0.7em; align-items: center; margin: 0.4em 0; }
  .bf-row button.small { font-size: 0.82em; }
  .bf-row .next { border-color: var(--kb-chain); }
  .bf-row button:disabled { opacity: 0.45; cursor: default; }
  .bf-slider { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .bf-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); min-width: 3em; display: inline-block; }
  .bf-slider input { width: 11em; max-width: 60vw; }
  .bf-fig { margin: 0.6em 0 0; }
  .bf-fig svg { width: 100%; max-width: 560px; height: auto; display: block; margin: 0 auto; }
  .bf-fig figcaption { margin-top: 0.3em; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .line { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .full { fill: var(--sl-color-gray-4); opacity: 0.6; }
  .full.over { fill: var(--kb-warn); }
  .full.under { fill: var(--kb-def); }
  .sw { display: inline-block; width: 1em; height: 0.6em; margin-right: 0.3em; vertical-align: 0.05em; }
  .sw.line { height: 0; border-top: 2px solid var(--kb-chain); vertical-align: 0.25em; }
  .sw.over { background: var(--kb-warn); opacity: 0.6; }
  .sw.under { background: var(--kb-def); opacity: 0.6; }
  .bf-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.4em; margin-top: 0.7em; }
  .bf-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .bf-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .bf-stats b { font-family: var(--sl-font-mono); font-size: 0.88em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .bf-last { margin: 0.6em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .bf-wallet { margin-top: 0.9em; padding: 0.6em 0.7em; border: 1px dashed var(--sl-color-gray-4); border-radius: 8px; }
  .bf-name { font-size: 0.82em; color: var(--sl-color-gray-2); margin-bottom: 0.4em; }
  .bf-res { margin: 0.3em 0 0; font-size: 0.86em; color: var(--sl-color-gray-2); }
  .bf-res b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
