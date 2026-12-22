<script lang="ts">
  import { spiral, stableThreshold, validateSpiral, PRESETS, type SpiralParams } from "./terraspiral";
  import { parseNum as parseRaw } from "../margin/margin";
  const parseNum = (t: string, min: number, max: number, name: string, eg = "") => {
    const r = parseRaw(t, min, max, name);
    return r.ok || !eg ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };

  const toTexts = (p: SpiralParams) => ({
    ust: String(p.ust / 1e8),
    supply: String(p.lunaSupply / 1e8),
    price: String(p.lunaPrice),
    r: String(Math.round(p.redeemFrac * 100)),
    e: String(p.elasticity),
    n: String(p.rounds),
  });
  let pid = $state(PRESETS[0].id);
  let t = $state(toTexts(PRESETS[0].params));
  function pick(id: string) {
    pid = id;
    t = toTexts(PRESETS.find((p) => p.id === id)!.params);
  }

  const pU = $derived(parseNum(t.ust, 0.01, 1e6, "UST 供应", "180"));
  const pS = $derived(parseNum(t.supply, 0.0001, 1e6, "LUNA 供应", "3.5"));
  const pP = $derived(parseNum(t.price, 0.000001, 1e6, "LUNA 价格", "80"));
  const pR = $derived(parseNum(t.r, 1, 99, "每轮赎回比例", "10"));
  const pE = $derived(parseNum(t.e, 0, 10, "价格弹性", "2"));
  const pN = $derived(parseNum(t.n, 1, 40, "轮数", "15"));
  const params = $derived<SpiralParams>({
    ust: pU.ok ? pU.value * 1e8 : 1,
    lunaSupply: pS.ok ? pS.value * 1e8 : 1,
    lunaPrice: pP.ok ? pP.value : 1,
    redeemFrac: pR.ok ? pR.value / 100 : 0.1,
    elasticity: pE.ok ? pE.value : 1,
    rounds: pN.ok ? pN.value : 1,
  });
  const err = $derived.by(() => {
    for (const p of [pU, pS, pP, pR, pE, pN]) if (!p.ok) return p.error;
    if (pN.ok && !Number.isInteger(pN.value)) return "轮数要是整数。";
    return validateSpiral(params);
  });
  const sim = $derived(err ? null : spiral(params));
  const cStar = $derived(stableThreshold(params.redeemFrac, params.elasticity));
  const last = $derived(sim ? sim.rows.at(-1)! : null);

  // 科学记数法：指数写成上标，如 1.27 × 10¹⁶
  const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻", "+": "" };
  function sci(x: number, digits: number): string {
    const [m, e] = x.toExponential(digits).split("e");
    return `${m} × 10${[...e].map((ch) => SUP[ch] ?? ch).join("")}`;
  }
  // 大数用“万 / 亿 / 万亿”
  function big(x: number): string {
    if (!Number.isFinite(x)) return "∞";
    const a = Math.abs(x);
    if (a >= 1e16) return sci(x, 2);
    const f3 = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toPrecision(3));
    if (a >= 1e12) return f3(x / 1e12) + " 万亿";
    if (a >= 1e8) return f3(x / 1e8) + " 亿";
    if (a >= 1e4) return f3(x / 1e4) + " 万";
    return f3(x);
  }
  function price(x: number): string {
    if (x >= 0.01) return x.toFixed(x >= 100 ? 1 : 2);
    if (x <= 0) return "0";
    return sci(x, 1);
  }
  const cov = (c: number) => (c >= 0.01 ? c.toFixed(c >= 10 ? 1 : 2) : c <= 0 ? "0" : sci(c, 1));

  // 图：赎回 1 UST 实际卖出多少美元（0–1）
  const W = 320, H = 130, PL = 30, PR = 8, PT = 10, PB = 20;
  const n = $derived(sim ? sim.rows.length : 1);
  const sx = (k: number) => PL + ((k - 0.5) / n) * (W - PL - PR);
  const sy = (v: number) => PT + (1 - v) * (H - PT - PB);
  const bw = $derived(((W - PL - PR) / n) * 0.7);
</script>

<div class="ts">
  <div class="ts-row" role="group" aria-label="示意情景">
    <span class="ts-lab">示意情景</span>
    {#each PRESETS as p}
      <button type="button" class:on={pid === p.id} aria-pressed={pid === p.id} onclick={() => pick(p.id)}>{p.label}</button>
    {/each}
  </div>
  <div class="ts-ctl">
    <label>UST 供应（亿美元）<input type="text" inputmode="decimal" bind:value={t.ust} aria-invalid={!pU.ok} /></label>
    <label>LUNA 供应（亿枚）<input type="text" inputmode="decimal" bind:value={t.supply} aria-invalid={!pS.ok} /></label>
    <label>LUNA 价格（美元）<input type="text" inputmode="decimal" bind:value={t.price} aria-invalid={!pP.ok} /></label>
    <label>每轮赎回 UST（%）<input type="text" inputmode="decimal" bind:value={t.r} aria-invalid={!pR.ok} /></label>
    <label>价格弹性 e<input type="text" inputmode="decimal" bind:value={t.e} aria-invalid={!pE.ok} /></label>
    <label>轮数<input type="text" inputmode="numeric" bind:value={t.n} aria-invalid={!pN.ok} /></label>
  </div>

  {#if err || !sim || !last}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="ts-grid">
      <div class="ts-out">
        <div class="ts-line"><span>开始时 LUNA 市值</span><b>{big(sim.start.lunaMcap)} 美元</b></div>
        <div class="ts-line hl"><span>覆盖率 = LUNA 市值 ÷ UST</span><b>{cov(sim.start.coverage)} → {cov(last.coverage)}</b></div>
        <div class="ts-line"><span>分界线（低于它就越来越糟）</span><b>{cStar === 0 ? "无（e ≤ 1 不会螺旋）" : cov(cStar)}</b></div>
        <div class="ts-line"><span>LUNA 供应</span><b class:neg={last.lunaSupply / params.lunaSupply > 100}>{big(params.lunaSupply)} → {big(last.lunaSupply)} 枚</b></div>
        <div class="ts-line"><span>LUNA 价格</span><b class:neg={last.lunaPrice < params.lunaPrice * 0.1}>{price(params.lunaPrice)} → {price(last.lunaPrice)}</b></div>
        <div class="ts-line"><span>剩下的 UST</span><b>{big(last.ust)} 美元</b></div>
      </div>
      <div class="ts-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每轮赎回 1 UST 实际卖出多少美元">
          <line x1={PL} y1={sy(1)} x2={W - PR} y2={sy(1)} class="one" />
          <text x={PL - 3} y={sy(1) + 3} class="lab" text-anchor="end">1</text>
          <text x={PL - 3} y={sy(0.5) + 3} class="lab" text-anchor="end">0.5</text>
          <text x={PL - 3} y={sy(0) + 3} class="lab" text-anchor="end">0</text>
          <line x1={PL} y1={sy(0)} x2={W - PR} y2={sy(0)} class="ax" />
          {#each sim.rows as r}
            <rect x={sx(r.round) - bw / 2} y={sy(Math.max(0, Math.min(1, r.ustValue)))} width={bw} height={sy(0) - sy(Math.max(0, Math.min(1, r.ustValue)))} class="bar" class:low={r.ustValue < 0.9} />
          {/each}
          <text x={PL} y={H - 5} class="lab">第 1 轮</text>
          <text x={W - PR} y={H - 5} class="lab" text-anchor="end">第 {n} 轮</text>
        </svg>
        <p class="ts-legend">每根柱子：这一轮赎回 1 UST 拿到新 LUNA，边卖边跌，实际卖出多少美元。它低于 1，二级市场上 UST 就会跌破 1。</p>
      </div>
    </div>
    <table class="ts-table">
      <thead><tr><th>轮</th><th class="num">LUNA 供应（枚）</th><th class="num">LUNA 价格</th><th class="num">覆盖率</th></tr></thead>
      <tbody>
        {#each sim.rows.filter((_, i) => i < 8 || i === sim.rows.length - 1) as r}
          <tr><td>{r.round}</td><td class="num">{big(r.lunaSupply)}</td><td class="num">{price(r.lunaPrice)}</td><td class="num" class:neg={r.coverage < 1}>{cov(r.coverage)}</td></tr>
          {#if r.round === 8 && sim.rows.length > 9}<tr><td colspan="4" class="gap">……</td></tr>{/if}
        {/each}
      </tbody>
    </table>
    <p class="ts-res" aria-live="polite">
      {#if sim.halted !== null}
        <b class="neg">第 {sim.halted} 轮“停链”：</b>LUNA 已被稀释到 {big(last.lunaSupply)} 枚、价格接近 0，模型在这里停下（真实的 Terra 在 LUNA 约 6.5 万亿枚时停链）。每一轮的 UST 都要换成更多的 LUNA，LUNA 越多越不值钱，下一轮就要更多——这就是死亡螺旋。
      {:else if last.coverage < sim.start.coverage}
        <b class="neg">覆盖率一路下降：</b>开始时 {cov(sim.start.coverage)} 低于分界线 {cov(cStar)}。每轮增发的 LUNA 把价格压得比 UST 减少得更快。
      {:else}
        覆盖率在上升：LUNA 市值相对 UST 足够大（{cov(sim.start.coverage)} 高于分界线 {cStar === 0 ? "0" : cov(cStar)}），每轮赎回只把 LUNA 稀释一点点。但这依赖“LUNA 有人接盘”——把弹性调高、赎回比例调大，再看。
      {/if}
    </p>
  {/if}
  <p class="ts-foot"><b>示意模型，不是历史回放。</b>只保留铸烧规则（1 UST 换 1 美元的 LUNA），价格对增发的反应用一个固定的弹性 e 代替（供应多 1%，价格跌 e%）；不含 Terra 兑换模块的点差和虚拟池限额（按 PoolRecoveryPeriod 逐块恢复）、Anchor、LFG 的比特币储备，也不含 UST 在交易所的价格。历史数字见正文表格。不构成投资建议。</p>
</div>

<style>
  .ts-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .ts-lab { font-size: 0.8em; color: var(--sl-color-gray-2); margin-right: 0.2em; }
  .ts-row button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .ts-row button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .ts-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.5em; }
  .ts-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .ts-ctl input { width: 7em; font-family: var(--sl-font-mono); }
  .ts-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .ts-out { flex: 1 1 16em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .ts-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .ts-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ts-line.hl b { color: var(--kb-chain); }
  .neg { color: var(--kb-warn) !important; }
  .ts-chart { flex: 1 1 15em; min-width: 0; max-width: 24em; }
  .ts-chart svg { width: 100%; height: auto; }
  .one { stroke: var(--sl-color-gray-3); stroke-width: 1; stroke-dasharray: 4 3; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .bar { fill: var(--kb-def); opacity: 0.85; }
  .bar.low { fill: var(--kb-warn); }
  .lab { font-size: 9.5px; fill: var(--sl-color-gray-2); }
  .ts-legend { margin: 0; font-size: 0.75em; color: var(--sl-color-gray-2); }
  .ts-table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0.5em 0 0.3em; }
  .ts-table th, .ts-table td { padding: 0.22em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .ts-table th { color: var(--sl-color-gray-3); font-weight: 600; }
  .ts-table .num { font-family: var(--sl-font-mono); text-align: right; white-space: nowrap; color: var(--sl-color-white); }
  .ts-table .gap { text-align: center; color: var(--sl-color-gray-3); }
  .ts-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .ts-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
