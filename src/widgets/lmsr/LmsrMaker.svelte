<script lang="ts">
  import { prices, tradeCost, maxLoss, makerLossIf, sharesToReach, pathPrices, impactNote, reachNote, validateLmsr, validateTrade } from "./lmsr";
  import { parseNum as parseRaw } from "../margin/margin";
  const parse = (t: string, min: number, max: number, name: string, eg: string) => {
    const r = parseRaw(t, min, max, name);
    return r.ok ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };
  const NAMES = ["甲", "乙", "丙", "丁"];
  let n = $state(2);
  let bText = $state("100");
  let sText = $state("50");
  let pick = $state(0);
  let q = $state<number[]>([0, 0]);
  let paid = $state(0);
  let log = $state("");

  const pB = $derived(parse(bText, 1, 100_000, "流动性参数 b", "100"));
  const pS = $derived(parse(sText, 1, 1_000_000, "份数", "50"));
  const err = $derived(!pB.ok ? pB.error : !pS.ok ? pS.error : validateLmsr({ b: pB.value, shares: pS.value }));
  const b = $derived(pB.ok ? pB.value : 100);
  const s = $derived(pS.ok ? pS.value : 1);

  function restart(k = n) { n = k; q = Array(k).fill(0); paid = 0; log = ""; if (pick >= k) pick = 0; }
  function setB(t: string) { bText = t; restart(); }
  const p = $derived(prices(q, b));
  const after = $derived(prices(q.map((x, j) => (j === pick ? x + s : x)), b));
  const c = $derived(tradeCost(q, pick, s, b));
  const TARGET = 0.8;
  const need = $derived(sharesToReach(q, pick, TARGET, b));
  const sellErr = $derived(validateTrade(q, pick, -s));
  const buyErr = $derived(validateTrade(q, pick, s));

  function trade(sign: 1 | -1) {
    const x = sign * s;
    const e = validateTrade(q, pick, x);
    if (e || err) { log = e ?? ""; return; }
    const cc = tradeCost(q, pick, x, b), p0 = p[pick];
    const q2 = q.map((v, j) => (j === pick ? v + x : v));
    q = q2; paid += cc;
    log = `${sign > 0 ? "买入" : "卖回"} ${s.toLocaleString("en-US")} 份“${NAMES[pick]}”，${sign > 0 ? "付" : "收"} ${m2(Math.abs(cc))} 美元（平均每份 ${(Math.abs(cc) / s).toFixed(4)}）。${impactNote(p0, prices(q2, b)[pick])}`;
  }
  const m2 = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pc = (x: number) => (x * 100).toFixed(1) + "%";
  const pl = (loss: number) => (Math.abs(loss) < 0.005 ? "0.00" : loss > 0 ? "−" + m2(loss) : "+" + m2(-loss));

  // 图：买入所选结果时的价格曲线，现在的 b 与 4 倍 b 对比
  const W = 330, H = 170, PL = 40, PR = 10, PT = 10, PB = 28;
  const xmax = $derived(Math.max(s, 3 * b));
  const sx = (v: number) => PL + (v / xmax) * (W - PL - PR);
  const sy = (v: number) => PT + (1 - v) * (H - PT - PB);
  const path = (bb: number) => pathPrices(q.map((v) => (v * bb) / b), pick, xmax, bb, 61).map((t, i) => `${i ? "L" : "M"}${sx(t.s).toFixed(1)},${sy(t.p).toFixed(1)}`).join(" ");
</script>

<div class="lm">
  <div class="lm-row">
    <span class="lm-lab">结果个数</span>
    {#each [2, 3, 4] as k}<button type="button" class:on={n === k} aria-pressed={n === k} onclick={() => restart(k)}>{k}</button>{/each}
    <span class="lm-lab gap">b</span>
    {#each ["10", "100", "1000"] as t}<button type="button" class:on={bText === t} aria-pressed={bText === t} onclick={() => setB(t)}>{t}</button>{/each}
    <button type="button" onclick={() => restart()}>重新开市</button>
  </div>
  <div class="lm-ctl">
    <label>流动性参数 b<input type="text" inputmode="decimal" value={bText} oninput={(e) => setB(e.currentTarget.value)} aria-invalid={!pB.ok} /></label>
    <label>买卖哪个结果
      <select bind:value={pick}>{#each q as _, i}<option value={i}>{NAMES[i]}</option>{/each}</select>
    </label>
    <label>份数<input type="text" inputmode="decimal" bind:value={sText} aria-invalid={!pS.ok} /></label>
    <button type="button" class="go" disabled={!!err || !!buyErr} onclick={() => trade(1)}>买入</button>
    <button type="button" class="go" disabled={!!err || !!sellErr} onclick={() => trade(-1)}>卖回</button>
  </div>
  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="lm-pre">
      <p>现在买 {s.toLocaleString("en-US")} 份“{NAMES[pick]}”：付 <b>{m2(c)}</b> 美元，平均每份 <b>{(c / s).toFixed(4)}</b>。{impactNote(p[pick], after[pick])}</p>
      {#if buyErr}<p class="warn">{buyErr}</p>{/if}
      <p>{reachNote(need, TARGET)}</p>
    </div>
    {#if log}<p class="lm-log" aria-live="polite">{log}</p>{/if}
    <table>
      <thead><tr><th>结果</th><th class="num">已卖出</th><th>价格（合计 100%）</th><th class="num">它发生时做市商盈亏</th></tr></thead>
      <tbody>
        {#each q as v, i}
          <tr>
            <td>{NAMES[i]}</td><td class="num">{v.toLocaleString("en-US")}</td>
            <td><span class="bar" style={`width:${Math.max(1, p[i] * 55)}%`}></span> <span class="mono">{pc(p[i])}</span></td>
            <td class="num" class:neg={makerLossIf(q, i, b) > 0.005}>{pl(makerLossIf(q, i, b))}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="lm-sum">交易者一共付进来 <b>{m2(paid)}</b> 美元。做市商最多亏 b × ln {n} ＝ {b.toLocaleString("en-US")} × {Math.log(n).toFixed(4)} ＝ <b>{m2(maxLoss(b, n))}</b> 美元，不管大家怎么买。</p>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`买入“${NAMES[pick]}”时价格随份数上升的曲线，b 越大越平缓`}>
      {#each [0, 0.5, 1] as g}<line x1={PL} y1={sy(g)} x2={W - PR} y2={sy(g)} class="grid" /><text x={PL - 4} y={sy(g) + 3} text-anchor="end" class="lab">{g * 100}%</text>{/each}
      <path d={path(4 * b)} class="big" />
      <path d={path(b)} class="cur" />
      {#if s <= xmax}<line x1={sx(s)} x2={sx(s)} y1={sy(0)} y2={sy(after[pick])} class="drop" /><circle cx={sx(s)} cy={sy(after[pick])} r="3.5" class="dot" />{/if}
      <text x={PL} y={H - 14} class="lab">0</text>
      <text x={W - PR} y={H - 14} text-anchor="end" class="lab">{Math.round(xmax).toLocaleString("en-US")} 份</text>
      <text x={(W + PL) / 2} y={H - 3} text-anchor="middle" class="lab">再买多少份“{NAMES[pick]}”</text>
    </svg>
    <p class="lm-leg"><span class="k1">━</span> 现在的 b ＝ {b.toLocaleString("en-US")}　<span class="k2">┅</span> b 放大到 4 倍（从同一价格出发）　<span class="k3">●</span> 你这笔单子之后</p>
  {/if}
  <p class="lm-foot">换 b 或换结果个数会重新开市（真实的 LMSR 开市后 b 是固定的）。每份赢了兑 1 美元。不计手续费。仅为机制演示，不是下注建议。</p>
</div>

<style>
  .lm-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.5em; }
  .lm-lab { font-size: 0.8em; color: var(--sl-color-gray-2); }
  .lm-lab.gap { margin-left: 0.6em; }
  .lm button { font-size: 0.8em; padding: 0.25em 0.65em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .lm button.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-white); }
  .lm button.go { align-self: flex-end; padding: 0.4em 1em; }
  .lm button:disabled { opacity: 0.45; cursor: not-allowed; }
  .lm-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-bottom: 0.4em; }
  .lm-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .lm-ctl input { width: 6.5em; font-family: var(--sl-font-mono); }
  .lm-pre { padding: 0.35em 0.65em; background: var(--kb-surface-2); border-radius: 6px; }
  .lm-pre p { margin: 0.15em 0; font-size: 0.84em; color: var(--sl-color-gray-1); }
  .lm-pre b, .lm-sum b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .lm-pre .warn { color: var(--kb-warn); }
  .lm-log { margin: 0.4em 0; padding: 0.3em 0.65em; border-left: 3px solid var(--kb-chain); font-size: 0.84em; color: var(--sl-color-white); }
  .lm table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0.5em 0 0.3em; }
  .lm th, .lm td { padding: 0.25em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); }
  .lm th { color: var(--sl-color-gray-3); font-weight: 600; }
  .lm th:nth-child(3) { width: 40%; }
  .lm .num { text-align: right; font-family: var(--sl-font-mono); }
  .lm th.num { font-family: inherit; }
  .mono { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bar { display: inline-block; height: 0.7em; background: var(--kb-def); border-radius: 2px; vertical-align: middle; }
  .neg { color: var(--kb-warn) !important; }
  .lm-sum { margin: 0.3em 0 0.5em; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .lm svg { width: 100%; max-width: 30em; height: auto; display: block; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .cur { fill: none; stroke: var(--kb-def); stroke-width: 2.2; }
  .big { fill: none; stroke: var(--kb-chain); stroke-width: 1.8; stroke-dasharray: 5 4; }
  .drop { stroke: var(--sl-color-gray-3); stroke-dasharray: 2 3; }
  .dot { fill: var(--kb-warn); }
  .lm-leg { margin: 0; font-size: 0.76em; color: var(--sl-color-gray-2); }
  .k1 { color: var(--kb-def); } .k2 { color: var(--kb-chain); } .k3 { color: var(--kb-warn); }
  .lm-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
