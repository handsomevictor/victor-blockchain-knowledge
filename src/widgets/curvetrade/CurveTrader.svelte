<script lang="ts">
  import {
    PUMP, startState, trade, migrate, runBoost, price, marketCap, progress, outstanding, priceAtSold, poolPath, feeRate,
    tradeNote, positionNote, multipleNote, migrateNote, boostNote, holdingsText, axisLabel, percentText, previewNote, validateTradeInput, perM, type CurveState, type Who, type Dir,
  } from "./curvetrade";
  import { parseNum as parseRaw } from "../margin/margin";
  const SOL_USD = 58; // 2026-12-21 UTC 中午，与全书快照一致
  const parse = (t: string, max: number, name: string, eg: string) => {
    const r = parseRaw(t, 0, max, name);
    return r.ok ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };
  let s = $state<CurveState>(startState());
  let grad = $state<CurveState | null>(null); // 刚迁移完的池子，用来画外盘曲线
  let who = $state<Who>("you");
  let dir = $state<Dir>("buy");
  let buyText = $state("1"), sellText = $state("100");
  let log = $state<string[]>([]);

  const p = $derived(dir === "buy" ? parse(buyText, 1e9, "买入金额", "1.5") : parse(sellText, 1e9, "卖出比例", "50"));
  const err = $derived(!p.ok ? p.error : validateTradeInput(s, who, dir, p.value));
  const preview = $derived(p.ok && !err ? trade(s, who, dir, p.value) : null);

  const push = (t: string) => { log = [t, ...log].slice(0, 4); };
  function go() { if (!preview) return; push(tradeNote(preview)); s = preview.state; }
  function toPool() {
    const b = s; s = migrate(b); grad = s;
    push(migrateNote(b, s));
  }
  function boost() {
    const b = s, r = runBoost(b); s = r.state; grad = r.state;
    push(boostNote(b, r));
  }
  function reset() { s = startState(); grad = null; log = []; }
  /** 其他人一口气把曲线买满 */
  function fill() { const r = trade(s, "others", "buy", 500); push(tradeNote(r)); s = r.state; }

  const n2 = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const n0 = (x: number) => Math.round(x).toLocaleString("en-US");

  // 图：横轴 = 大家手里的枚数（百万），纵轴 = 每百万枚多少 SOL
  const W = 340, H = 210, PL = 34, PR = 12, PT = 12, PB = 32;
  const ymax = $derived(Math.max(0.6, Math.ceil(price(s) * 1e6 * 11) / 10));
  const sx = (q: number) => PL + (q / 1e9) * (W - PL - PR);
  const sy = (v: number) => PT + (1 - Math.min(v, ymax) / ymax) * (H - PT - PB);
  const line = (f: (q: number) => number, a: number, b: number) => {
    let d = "", pen = false;
    for (let i = 0; i <= 120; i++) {
      const q = a + ((b - a) * i) / 120, v = f(q) * 1e6;
      if (v > ymax) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${sx(q).toFixed(1)},${sy(v).toFixed(1)} `; pen = true;
    }
    return d;
  };
  const curvePath = $derived.by(() => { void ymax; return line(priceAtSold, 0, PUMP.curveTok); });
  const poolLine = $derived(grad ? poolPath(grad, ymax / 1e6).map((a, i) => `${i ? "L" : "M"}${sx(a.q).toFixed(1)},${sy(a.p * 1e6).toFixed(1)}`).join(" ") : "");
  const fillPath = $derived.by(() => {
    if (s.phase === "pool" || outstanding(s) < 1) return "";
    const q = outstanding(s);
    return `${line(priceAtSold, 0, q)} L${sx(q).toFixed(1)},${sy(0)} L${sx(0)},${sy(0)} Z`;
  });
  const ticks = $derived([0, ymax / 2, ymax]);
</script>

<div class="cv">
  <div class="cv-row">
    <span class="cv-lab">谁</span>
    <button type="button" class:on={who === "you"} aria-pressed={who === "you"} onclick={() => (who = "you")}>你</button>
    <button type="button" class:on={who === "others"} aria-pressed={who === "others"} onclick={() => (who = "others")}>其他人</button>
    <span class="cv-lab gap">做什么</span>
    <button type="button" class:on={dir === "buy"} aria-pressed={dir === "buy"} onclick={() => (dir = "buy")}>买入</button>
    <button type="button" class:on={dir === "sell"} aria-pressed={dir === "sell"} onclick={() => (dir = "sell")}>卖出</button>
  </div>
  <div class="cv-row">
    {#if dir === "buy"}
      <label>金额（SOL，含手续费）<input type="text" inputmode="decimal" bind:value={buyText} aria-invalid={!!err} /></label>
      {#each ["0.5", "1", "10", "30"] as t}<button type="button" class:on={buyText === t} onclick={() => (buyText = t)}>{t}</button>{/each}
    {:else}
      <label>卖出持仓的百分之几<input type="text" inputmode="decimal" bind:value={sellText} aria-invalid={!!err} /></label>
      {#each ["25", "50", "100"] as t}<button type="button" class:on={sellText === t} onclick={() => (sellText = t)}>{t}%</button>{/each}
    {/if}
    <button type="button" class="go" disabled={!preview} onclick={go}>成交</button>
  </div>
  {#if err}<p class="kb-error" role="alert">{err}</p>{:else if preview}<p class="cv-pre">{previewNote(preview)}</p>{/if}
  <div class="cv-row">
    {#if s.phase === "curve" && !s.complete}<button type="button" onclick={fill}>让其他人把曲线买满</button>{/if}
    {#if s.complete}<button type="button" class="on" onclick={toPool}>迁移到外盘</button>{/if}
    {#if s.phase === "pool" && !s.boosted}<button type="button" onclick={boost}>跑完 BOOST（买入并销毁）</button>{/if}
    <button type="button" onclick={reset}>重新开始</button>
  </div>

  <div class="cv-grid">
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="联合曲线：横轴是大家手里的枚数，纵轴是价格；卖出越多价格越高，毕业后换成外盘池的曲线">
        {#each ticks as g}<line x1={PL} y1={sy(g)} x2={W - PR} y2={sy(g)} class="grid" /><text x={PL - 4} y={sy(g) + 3} text-anchor="end" class="lab">{axisLabel(g)}</text>{/each}
        <path d={fillPath} class="area" />
        <line x1={sx(PUMP.curveTok)} x2={sx(PUMP.curveTok)} y1={PT} y2={sy(0)} class="gradline" />
        <text x={sx(PUMP.curveTok) - 4} y={PT + 8} text-anchor="end" class="lab">毕业：卖出 7.931 亿枚</text>
        {#if poolLine}<path d={poolLine} class="pool" />{/if}
        <path d={curvePath} class="curve" class:done={s.phase === "pool"} />
        <circle cx={sx(outstanding(s))} cy={sy(price(s) * 1e6)} r="4.5" class="dot" />
        {#each [0, 2.5, 5, 7.5, 10] as t}<text x={sx(t * 1e8)} y={H - 18} text-anchor="middle" class="lab">{t}</text>{/each}
        <text x={(W + PL) / 2} y={H - 4} text-anchor="middle" class="lab">大家手里的枚数（亿枚）</text>
      </svg>
      <figcaption><span class="k1">━</span> 联合曲线　<span class="k2">┅</span> 外盘池（毕业后）　<span class="k3">●</span> 现在。纵轴：每百万枚多少 SOL</figcaption>
    </figure>
    <div class="cv-out">
      <div class="ln hl"><span>现价（SOL / 百万枚）</span><b>{perM(price(s))}</b></div>
      <div class="ln"><span>市值（现价 × 10 亿枚）</span><b>{n2(marketCap(s))} SOL</b></div>
      <div class="ln sub"><span>按 1 SOL ＝ {SOL_USD} 美元</span><b>约 {n0(marketCap(s) * SOL_USD)} 美元</b></div>
      <div class="ln"><span>毕业进度（按枚数）</span><b>{percentText(progress(s), 1)}</b></div>
      <div class="bar"><i style={`width:${progress(s) * 100}%`}></i></div>
      <div class="ln"><span>{s.phase === "pool" ? "池子里的真实 SOL" : "曲线里的真实 SOL"}</span><b>{n2(s.realSol)}</b></div>
      <div class="ln"><span>只参与定价的虚拟 SOL</span><b>{n2(s.phase === "pool" ? s.virtualSol : PUMP.vSol)}</b></div>
      <div class="ln"><span>现在的总费率</span><b>{percentText(feeRate(s))}</b></div>
      <div class="ln"><span>你 / 其他人手里（万枚）</span><b>{holdingsText(s)}</b></div>
      {#if s.burned}<div class="ln"><span>已销毁（万枚）</span><b>{n0(s.burned / 1e4)}</b></div>{/if}
      <div class="ln"><span>累计手续费（SOL）</span><b>{s.fees.toFixed(4)}</b></div>
    </div>
  </div>
  <p class="cv-pos" aria-live="polite">{multipleNote(s)}{positionNote(s)}</p>
  {#if log.length}<ol class="cv-log">{#each log as t}<li>{t}</li>{/each}</ol>{/if}
  <p class="cv-foot">参数取自链上配置（2026-12-22 读取）。简化：不含网络费、平台界面费和同区块附加费；买到上限自动截断（官方新指令会接着去外盘买）；BOOST 真实情况是约 5 分钟内分批买。仅为机制演示，不是交易建议。</p>
</div>

<style>
  .cv-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.35em; margin-bottom: 0.5em; }
  .cv-lab { font-size: 0.8em; color: var(--sl-color-gray-2); align-self: center; }
  .cv-lab.gap { margin-left: 0.6em; }
  .cv button { font-size: 0.8em; padding: 0.3em 0.7em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .cv button.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-white); }
  .cv button.go { padding: 0.3em 1.1em; }
  .cv button:disabled { opacity: 0.45; cursor: not-allowed; }
  .cv label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .cv input { width: 8em; font-family: var(--sl-font-mono); }
  .cv-pre { margin: 0 0 0.5em; padding: 0.35em 0.65em; background: var(--kb-surface-2); border-radius: 6px; font-size: 0.82em; color: var(--sl-color-gray-1); }
  .cv-grid { display: flex; flex-wrap: wrap; gap: 0.8em; align-items: flex-start; }
  .cv figure { flex: 1 1 17em; min-width: 0; max-width: 30em; margin: 0; }
  .cv figcaption { font-size: 0.76em; color: var(--sl-color-gray-2); }
  .cv svg { width: 100%; height: auto; display: block; }
  .cv-out { flex: 1 1 15em; min-width: 0; font-size: 0.84em; }
  .ln { display: flex; justify-content: space-between; gap: 0.6em; padding: 0.12em 0; color: var(--sl-color-gray-2); }
  .ln b { font-family: var(--sl-font-mono); font-weight: 500; color: var(--sl-color-white); text-align: right; }
  .ln.hl b { color: var(--kb-chain); font-weight: 700; }
  .ln.sub { font-size: 0.92em; }
  .bar { height: 6px; border-radius: 3px; background: var(--sl-color-gray-5); overflow: hidden; margin: 0.15em 0 0.3em; }
  .bar i { display: block; height: 100%; background: var(--kb-chain); }
  .cv-pos { margin: 0.5em 0 0.4em; padding: 0.35em 0.65em; border-left: 3px solid var(--kb-chain); font-size: 0.86em; color: var(--sl-color-white); }
  .cv-log { margin: 0 0 0.4em; padding-left: 1.4em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .cv-log li { margin: 0.15em 0; }
  .cv-log li:first-child { color: var(--sl-color-gray-1); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .gradline { stroke: var(--sl-color-gray-3); stroke-dasharray: 3 3; }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .area { fill: var(--kb-def); opacity: 0.18; }
  .curve { fill: none; stroke: var(--kb-def); stroke-width: 2.2; }
  .curve.done { opacity: 0.55; }
  .pool { fill: none; stroke: var(--kb-chain); stroke-width: 2; stroke-dasharray: 5 4; }
  .dot { fill: var(--kb-warn); stroke: var(--kb-surface); stroke-width: 1.5; }
  .k1 { color: var(--kb-def); } .k2 { color: var(--kb-chain); } .k3 { color: var(--kb-warn); }
  .cv-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
