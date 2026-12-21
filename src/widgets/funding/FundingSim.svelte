<script lang="ts">
  import { premiumIndex, fundingRates, fundingPayment, impactPrices, parsePremium, premiumLabel, DEFAULT_PREMIUM_PCT, INTEREST_8H, CLAMP_8H, HOURLY_CAP } from "./funding";

  let oracleText = $state("1,500");
  let premPct = $state(DEFAULT_PREMIUM_PCT); // 本小时平均溢价指数，%
  let premText = $state(String(DEFAULT_PREMIUM_PCT));
  let premErr = $state<string | null>(null);
  let side = $state<1 | -1>(1);
  let sizeText = $state("10");

  const num = (t: string) => {
    const s = t.trim().replace(/[,，_]/g, "");
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN;
  };
  const oracle = $derived(num(oracleText));
  const size = $derived(num(sizeText));
  const err = $derived(
    !Number.isFinite(oracle) ? "预言机价要是数字，例如 1500。"
    : oracle <= 0 || oracle > 10_000_000 ? "预言机价要在 0 到 10,000,000 之间（不含 0）。"
    : !Number.isFinite(size) ? "仓位数量要是数字，例如 10。"
    : size <= 0 || size > 1e9 ? "仓位数量要大于 0、不超过 10 亿。"
    : premErr ? premErr
    : null,
  );
  function setPremText(t: string) {
    premText = t;
    const r = parsePremium(t);
    premErr = r.ok ? null : r.error;
    premPct = r.ok ? r.value : Number.NaN;
  }
  function setPremSlider(v: number) {
    premPct = v;
    premText = String(v);
    premErr = null;
  }

  const imp = $derived(Number.isFinite(oracle) && oracle > 0 ? impactPrices(oracle, premPct / 100, 0.0001) : null);
  const P = $derived(imp ? premiumIndex({ oracle, ...imp }) : 0);
  const r = $derived(fundingRates(P));
  const pay = $derived(err ? 0 : fundingPayment({ side, size, oracle, hourly: r.hourly }));
  const notional = $derived(err ? 0 : size * oracle);

  const pc = (x: number, d = 4) => `${(x * 100).toFixed(d)}%`;
  const usd = (x: number) => Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // 图：横轴溢价 P（−0.3%…+0.3%），纵轴 8 小时费率 F
  const W = 320, H = 170, XR = 0.003, YR = 0.003;
  const sx = (p: number) => 30 + ((p + XR) / (2 * XR)) * (W - 40);
  const sy = (f: number) => 10 + ((YR - f) / (2 * YR)) * (H - 30);
  const curve = $derived(
    [-XR, INTEREST_8H - CLAMP_8H, INTEREST_8H + CLAMP_8H, XR]
      .map((p) => `${sx(p).toFixed(1)},${sy(fundingRates(p).rate8h).toFixed(1)}`)
      .join(" "),
  );
  const inView = $derived(Math.abs(P) <= XR);
</script>

<div class="fs">
  <div class="fs-ctl">
    <label>预言机价（现货，美元）<input type="text" inputmode="decimal" value={oracleText} oninput={(e) => (oracleText = e.currentTarget.value)} aria-invalid={!Number.isFinite(oracle) || oracle <= 0} /></label>
    <label>本小时平均溢价指数 P（%）<input type="text" inputmode="decimal" value={premText} oninput={(e) => setPremText(e.currentTarget.value)} aria-invalid={!Number.isFinite(premPct)} /></label>
    <label>仓位数量（个币）<input type="text" inputmode="decimal" value={sizeText} oninput={(e) => (sizeText = e.currentTarget.value)} aria-invalid={!Number.isFinite(size) || size <= 0} /></label>
  </div>
  <label class="fs-slider">拖动溢价：<b>{premiumLabel(premPct)}</b>
    <input type="range" min="-0.5" max="0.5" step="0.01" value={Number.isFinite(premPct) ? Math.max(-0.5, Math.min(0.5, premPct)) : 0} oninput={(e) => setPremSlider(Number(e.currentTarget.value))} />
  </label>
  <div class="fs-tabs" role="group" aria-label="你的方向">
    <button type="button" class:on={side === 1} aria-pressed={side === 1} onclick={() => (side = 1)}>我持有多头</button>
    <button type="button" class:on={side === -1} aria-pressed={side === -1} onclick={() => (side = -1)}>我持有空头</button>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="fs-grid">
      <div class="fs-out">
        <div class="fs-line"><span>冲击买价 / 冲击卖价（示意）</span><b>{imp ? `${imp.impactBid.toFixed(2)} / ${imp.impactAsk.toFixed(2)}` : "—"}</b></div>
        <div class="fs-line"><span>溢价指数 P</span><b>{pc(P)}</b></div>
        <div class="fs-line"><span>利率 − P，夹在 ±0.05% 内</span><b>{pc(r.rate8h - P)}</b></div>
        <div class="fs-line"><span>8 小时费率 F = P + 上一行</span><b>{pc(r.rate8h)}</b></div>
        <div class="fs-line hl"><span>每小时费率 = F ÷ 8{r.capped ? "（已触顶 ±0.5%）" : ""}</span><b>{pc(r.hourly, 5)}</b></div>
        <div class="fs-line"><span>折合年化（假设一直不变）</span><b>{pc(r.annual, 2)}</b></div>
      </div>
      <svg class="fs-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="8 小时费率 F 随溢价 P 变化的折线：中间一段水平，等于利率 0.01%">
        <line x1={sx(-XR)} y1={sy(0)} x2={sx(XR)} y2={sy(0)} class="ax" />
        <line x1={sx(0)} y1={sy(-YR)} x2={sx(0)} y2={sy(YR)} class="ax" />
        <rect x={sx(INTEREST_8H - CLAMP_8H)} y={sy(YR)} width={sx(INTEREST_8H + CLAMP_8H) - sx(INTEREST_8H - CLAMP_8H)} height={sy(-YR) - sy(YR)} class="zone" />
        <polyline points={curve} class="curve" />
        {#if inView}<circle cx={sx(P)} cy={sy(r.rate8h)} r="5" class="dot" />{/if}
        <text x={sx(XR) - 2} y={sy(0) + 14} class="lab" text-anchor="end">P +0.3%</text>
        <text x={sx(-XR) + 2} y={sy(0) + 14} class="lab">−0.3%</text>
        <text x={sx(0) + 4} y={sy(YR) + 10} class="lab">F</text>
        <text x={(sx(INTEREST_8H - CLAMP_8H) + sx(INTEREST_8H + CLAMP_8H)) / 2} y={sy(-YR) - 4} class="lab" text-anchor="middle">平坦区：F = 0.01%</text>
        {#if !inView}<text x={sx(P > 0 ? XR : -XR) + (P > 0 ? -4 : 4)} y={20} class="lab warn" text-anchor={P > 0 ? "end" : "start"}>{P > 0 ? "→ 超出图示" : "← 超出图示"}</text>{/if}
      </svg>
    </div>
    <p class="fs-res" aria-live="polite">
      {#if r.hourly > 0}
        费率为正：<b>多头付给空头</b>。你的仓位名义价值 {usd(notional)} 美元（按预言机价），这一小时{pay < 0 ? "付出" : "收到"} <b>{usd(pay)}</b> 美元；照这个费率一天约 {usd(pay * 24)} 美元。
      {:else if r.hourly < 0}
        费率为负：<b>空头付给多头</b>。你的仓位名义价值 {usd(notional)} 美元，这一小时{pay < 0 ? "付出" : "收到"} <b>{usd(pay)}</b> 美元；照这个费率一天约 {usd(pay * 24)} 美元。
      {:else}
        费率为 0：这一小时多空双方都不付钱。
      {/if}
      协议不抽成：多头付出的总额正好等于空头收到的总额。
    </p>
  {/if}
  <p class="fs-foot">简化：真实的溢价每 5 秒采样一次、一小时取平均；冲击价是用固定金额（BTC、ETH 2 万美元，其他 6 千美元）去吃订单簿的成交均价，这里用“溢价”一个数代替。每小时上限 ±{HOURLY_CAP * 100}%（2026-09-27 宣布从 4% 下调）。</p>
</div>

<style>
  .fs-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.4em; }
  .fs-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .fs-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .fs-slider { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.83em; color: var(--sl-color-gray-2); margin: 0.3em 0 0.5em; }
  .fs-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .fs-slider input { width: 100%; }
  .fs-tabs { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.5em; }
  .fs-tabs button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .fs-tabs button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .fs-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .fs-out { flex: 1 1 16em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .fs-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.8em; font-size: 0.83em; color: var(--sl-color-gray-2); padding: 0.12em 0; }
  .fs-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .fs-line.hl b { color: var(--kb-chain); }
  .fs-chart { flex: 1 1 15em; min-width: 0; max-width: 22em; height: auto; }
  .fs-chart .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .fs-chart .zone { fill: color-mix(in srgb, var(--kb-def) 12%, transparent); }
  .fs-chart .curve { fill: none; stroke: var(--kb-chain); stroke-width: 2.5; }
  .fs-chart .dot { fill: var(--kb-def); stroke: var(--sl-color-white); stroke-width: 1.5; }
  .fs-chart .lab { font-size: 11px; fill: var(--sl-color-gray-2); }
  .fs-chart .lab.warn { fill: var(--kb-warn); }
  .fs-res { margin: 0.5em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .fs-res b { color: var(--sl-color-white); font-family: var(--sl-font-mono); }
  .fs-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
