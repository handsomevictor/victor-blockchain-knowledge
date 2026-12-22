<script lang="ts">
  import { simulate, validatePeg, arbTarget, DEFAULT_PEG, type PegParams } from "./pegarb";
  import { parseNum as parseRaw } from "../margin/margin";
  // margin.ts 的提示在小数时举例“2.5”，这里换成每个输入框合适的例子
  const parseNum = (t: string, min: number, max: number, name: string, eg = "") => {
    const r = parseRaw(t, min, max, name);
    return r.ok || !eg ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };

  type Texts = { start: string; rfee: string; mfee: string; days: string; rate: string; cap: string; min: string; sell: string; A: string; rounds: string; paused: boolean };
  const T0: Texts = { start: "0.97", rfee: "0.1", mfee: "0", days: "1", rate: "5", cap: "300000", min: "100000", sell: "0", A: "100", rounds: "8", paused: false };
  const SCEN: { id: string; label: string; t: Partial<Texts> }[] = [
    { id: "down", label: "跌到 0.97", t: {} },
    { id: "up", label: "涨到 1.03", t: { start: "1.03" } },
    { id: "fee", label: "赎回费 1%", t: { start: "0.97", rfee: "1" } },
    { id: "slow", label: "到账要 30 天", t: { start: "0.97", days: "30", rate: "10" } },
    { id: "sell", label: "持续抛售", t: { start: "0.99", sell: "320000", cap: "300000" } },
    { id: "pause", label: "一级市场关闭", t: { start: "0.97", paused: true, sell: "20000" } },
  ];
  let t = $state<Texts>({ ...T0 });
  let scen = $state("down");
  function pick(id: string) {
    scen = id;
    t = { ...T0, ...SCEN.find((s) => s.id === id)!.t };
  }

  const pStart = $derived(parseNum(t.start, 0.5, 1.5, "起始价格", "0.97"));
  const pR = $derived(parseNum(t.rfee, 0, 49, "赎回费", "0.1"));
  const pM = $derived(parseNum(t.mfee, 0, 49, "铸造费", "0.1"));
  const pD = $derived(parseNum(t.days, 0, 365, "到账天数", "1"));
  const pC = $derived(parseNum(t.rate, 0, 100, "资金成本", "5"));
  const pCap = $derived(parseNum(t.cap, 1, 1e9, "每轮上限", "300000"));
  const pMin = $derived(parseNum(t.min, 0, 1e9, "最低额", "100000"));
  const pSell = $derived(parseNum(t.sell, 0, 900000, "每轮抛售量", "20000"));
  const pA = $derived(parseNum(t.A, 0, 5000, "放大系数 A", "100"));
  const pN = $derived(parseNum(t.rounds, 1, 30, "轮数", "8"));
  const params = $derived<PegParams>({
    ...DEFAULT_PEG,
    startPrice: pStart.ok ? pStart.value : 1,
    redeemFee: pR.ok ? pR.value / 100 : 0,
    mintFee: pM.ok ? pM.value / 100 : 0,
    delayDays: pD.ok ? pD.value : 0,
    capitalRate: pC.ok ? pC.value / 100 : 0,
    cap: pCap.ok ? pCap.value : 1,
    minRedeem: pMin.ok ? pMin.value : 0,
    sellPerRound: pSell.ok ? pSell.value : 0,
    A: pA.ok ? pA.value : 100,
    rounds: pN.ok ? Math.round(pN.value) : 1,
    paused: t.paused,
  });
  const err = $derived.by(() => {
    for (const p of [pStart, pR, pM, pD, pC, pCap, pMin, pSell, pA, pN]) if (!p.ok) return p.error;
    if (pStart.ok && (pStart.value <= 0.5 || pStart.value >= 1.5)) return "起始价格要在 0.5 到 1.5 之间（不含端点）。";
    if (pN.ok && !Number.isInteger(pN.value)) return "轮数要是整数。";
    return validatePeg(params);
  });
  const sim = $derived(err ? null : simulate(params));
  const band = $derived(arbTarget(params));

  const f4 = (x: number) => x.toFixed(4);
  const int = (x: number) => Math.round(x).toLocaleString("en-US");
  const pct = (x: number, d = 2) => (x * 100).toFixed(d) + "%";

  // 价格走势图
  const W = 320, H = 150, PL = 40, PR = 8, PT = 10, PB = 20;
  const pts = $derived.by(() => {
    if (!sim) return [] as { x: number; y: number }[];
    const out = [{ x: 0, y: sim.rows[0].priceStart }];
    sim.rows.forEach((r) => {
      if (Math.abs(r.priceAfterSell - r.priceStart) > 1e-9) out.push({ x: r.round - 0.5, y: r.priceAfterSell });
      out.push({ x: r.round, y: r.priceAfter });
    });
    return out;
  });
  const yr = $derived.by(() => {
    const ys = [...pts.map((p) => p.y), band.low, Math.min(band.high, 1.06), 1];
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const pad = Math.max((hi - lo) * 0.12, 0.002);
    return { lo: lo - pad, hi: hi + pad };
  });
  const n = $derived(sim ? sim.rows.length : 1);
  const sx = (x: number) => PL + (x / n) * (W - PL - PR);
  const sy = (y: number) => PT + (1 - (y - yr.lo) / (yr.hi - yr.lo)) * (H - PT - PB);
  const clampY = (y: number) => Math.min(Math.max(y, yr.lo), yr.hi);
  const path = $derived(pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" "));
  const last = $derived(sim ? sim.rows.at(-1)! : null);
  const kindText = (k: string, amt: number) => (k === "redeem" ? `买入并赎回 ${int(amt)}` : k === "mint" ? `铸造并卖出 ${int(amt)}` : "不套利");
</script>

<div class="pa">
  <div class="pa-row" role="group" aria-label="情景">
    <span class="pa-lab">情景</span>
    {#each SCEN as s}
      <button type="button" class:on={scen === s.id} aria-pressed={scen === s.id} onclick={() => pick(s.id)}>{s.label}</button>
    {/each}
  </div>
  <div class="pa-ctl">
    <label>起始池内价格<input type="text" inputmode="decimal" bind:value={t.start} aria-invalid={!pStart.ok} /></label>
    <label>赎回费（%）<input type="text" inputmode="decimal" bind:value={t.rfee} aria-invalid={!pR.ok} /></label>
    <label>铸造费（%）<input type="text" inputmode="decimal" bind:value={t.mfee} aria-invalid={!pM.ok} /></label>
    <label>到账天数<input type="text" inputmode="decimal" bind:value={t.days} aria-invalid={!pD.ok} /></label>
    <label>资金成本（%/年）<input type="text" inputmode="decimal" bind:value={t.rate} aria-invalid={!pC.ok} /></label>
    <label>每轮最多铸 / 赎<input type="text" inputmode="numeric" bind:value={t.cap} aria-invalid={!pCap.ok} /></label>
    <label>单笔最低额<input type="text" inputmode="numeric" bind:value={t.min} aria-invalid={!pMin.ok} /></label>
    <label>每轮恐慌抛售<input type="text" inputmode="numeric" bind:value={t.sell} aria-invalid={!pSell.ok} /></label>
    <label>池子放大系数 A<input type="text" inputmode="decimal" bind:value={t.A} aria-invalid={!pA.ok} /></label>
    <label>轮数<input type="text" inputmode="numeric" bind:value={t.rounds} aria-invalid={!pN.ok} /></label>
  </div>
  <label class="pa-check"><input type="checkbox" bind:checked={t.paused} /> 一级市场关闭（不能找发行方铸造或赎回，例如银行周末不开门）</label>

  {#if err || !sim || !last}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="pa-grid">
      <div class="pa-out">
        <div class="pa-line hl"><span>无套利区间</span><b>{f4(band.low)} ～ {f4(band.high)}</b></div>
        <div class="pa-formula">下沿 = (1 − 赎回费) ÷ (1 + 持有成本)<br />持有成本 = {pct(params.capitalRate, 1)} × {params.delayDays} ÷ 365 = {pct(band.h, 3)}</div>
        <div class="pa-line"><span>起始 → 最后一轮之后</span><b>{f4(sim.rows[0].priceStart)} → {f4(last.priceAfter)}</b></div>
        <div class="pa-line"><span>流通量变化</span><b>{sim.supplyEnd >= sim.supplyStart ? "+" : "−"}{int(Math.abs(sim.supplyEnd - sim.supplyStart))}</b></div>
        <div class="pa-line"><span>发行方收的铸赎费</span><b>{int(sim.feeIncome)} 美元</b></div>
        <div class="pa-line"><span>套利者合计利润</span><b>{int(sim.totalProfit)} 美元</b></div>
      </div>
      <div class="pa-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每轮之后 S 的池内价格">
          <rect x={PL} y={sy(clampY(band.high))} width={W - PL - PR} height={Math.max(0, sy(clampY(band.low)) - sy(clampY(band.high)))} class="band" />
          <line x1={PL} y1={sy(1)} x2={W - PR} y2={sy(1)} class="one" />
          <text x={PL - 3} y={sy(1) + 3} class="lab" text-anchor="end">1.000</text>
          {#if Math.abs(sy(1) - (PT + 5)) > 14}<text x={PL - 3} y={PT + 8} class="lab" text-anchor="end">{yr.hi.toFixed(3)}</text>{/if}
          {#if Math.abs(sy(1) - (H - PB)) > 14}<text x={PL - 3} y={H - PB} class="lab" text-anchor="end">{yr.lo.toFixed(3)}</text>{/if}
          <line x1={PL} y1={H - PB} x2={W - PR} y2={H - PB} class="ax" />
          <path d={path} class="pl" />
          {#each pts as p}<circle cx={sx(p.x)} cy={sy(p.y)} r="2.2" class="dot" />{/each}
          <text x={PL} y={H - 5} class="lab">开始</text>
          <text x={W - PR} y={H - 5} class="lab" text-anchor="end">第 {n} 轮</text>
        </svg>
        <p class="pa-legend">折线是池内价格：每轮先有恐慌抛售（若设置），再有套利。浅色带是无套利区间，价格进到带里，套利者就停手。</p>
      </div>
    </div>
    <table class="pa-table">
      <thead><tr><th>轮</th><th class="num">套利后价格</th><th>套利者做了什么</th><th class="num">利润</th></tr></thead>
      <tbody>
        {#each sim.rows as r}
          <tr><td>{r.round}</td><td class="num">{f4(r.priceAfter)}</td><td>{kindText(r.kind, r.amountS)}{r.kind === "none" && r.note ? `（${r.note}）` : ""}</td><td class="num">{int(r.profit)}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="pa-res" aria-live="polite">
      {#if params.paused}
        <b class="neg">一级市场关闭：</b>没有人能按 1 美元赎回，价格只由池子里的买卖决定{params.sellPerRound > 0 ? "，抛售一轮轮把它往下压" : "，停在原地"}。锚靠的是“随时能换回 1 美元”，这条路一断，锚就只剩信心。
      {:else if (last.priceAfter < band.low - 1e-6 || last.priceAfter > band.high + 1e-6) && last.kind === "none"}
        <b class="neg">价格还在区间{last.priceAfter < 1 ? "下沿以下" : "上沿以上"}，但没人套利：</b>把价格拉回区间只需要很少的量，而按单笔最低额 {int(params.minRedeem)} 硬做反而亏钱（或者最低额超过了每轮上限）。池子越浅，这种“门槛内的偏离”越大。
      {:else if last.priceAfter < band.low - 1e-6}
        <b class="neg">价格还在区间下沿以下：</b>{params.sellPerRound > params.cap ? "每轮抛售量大于赎回上限，套利者赎回的速度追不上抛售。" : "每轮能赎回的量有限，还没把价格拉回来。"}
      {:else if last.priceAfter > band.high + 1e-6}
        价格还在区间上沿以上：每轮能铸造的量有限，还没把价格压回来。
      {:else if Math.abs(last.priceAfter - 1) < 1e-4}
        价格回到了 1 附近：铸赎几乎没有成本时，套利会把价格拉回 1。
      {:else}
        价格停在 {f4(last.priceAfter)}，不再回到 1：在区间里再买卖，套利者扣掉铸赎费用和资金成本后赚不到钱，所以没人去做。
      {/if}
    </p>
  {/if}
  <p class="pa-foot">虚构池子：平衡时 S 与 USDC 各 100 万枚，StableSwap 公式与 20.5 节组件相同、不收池子手续费；A = 0 时就是恒定乘积。发行方起始流通 1 亿个 S、储备 1 亿美元。每轮套利者只做一次最优交易（把价格推到区间边上，或做到每轮上限）。不计 gas、价格风险和发行方的信用风险。仅为机制演示，不构成投资建议。</p>
</div>

<style>
  .pa-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .pa-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .pa-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .pa-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .pa-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.3em; }
  .pa-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .pa-ctl input { width: 7em; font-family: var(--sl-font-mono); }
  .pa-check { display: block; font-size: 0.8em; color: var(--sl-color-gray-2); margin: 0.2em 0 0.5em; }
  .pa-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .pa-out { flex: 1 1 16em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .pa-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .pa-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .pa-line.hl b { color: var(--kb-chain); }
  .pa-formula { font-size: 0.76em; color: var(--sl-color-gray-2); margin: 0.2em 0 0.3em; padding: 0.3em 0.45em; background: var(--kb-surface-2); border-radius: 6px; font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .pa-chart { flex: 1 1 15em; min-width: 0; max-width: 24em; }
  .pa-chart svg { width: 100%; height: auto; }
  .band { fill: var(--kb-def); opacity: 0.16; }
  .one { stroke: var(--sl-color-gray-3); stroke-width: 1; stroke-dasharray: 4 3; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .pl { fill: none; stroke: var(--kb-chain); stroke-width: 1.8; }
  .dot { fill: var(--kb-chain); }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .pa-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .pa-table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0.5em 0 0.3em; }
  .pa-table th, .pa-table td { padding: 0.22em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .pa-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .pa-table .num { font-family: var(--sl-font-mono); text-align: right; white-space: nowrap; color: var(--sl-color-white); }
  .pa-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .neg { color: var(--kb-warn) !important; }
  .pa-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
