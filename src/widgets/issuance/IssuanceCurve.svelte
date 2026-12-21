<script lang="ts">
  import { annualIssuance, apr, curve, parseNum, niceTicks, baseRewardPerIncrement } from "./issuance";

  const NOW_M = 44.6; // 截至 2026-12，validatorqueue.com
  const SUPPLY_M = 122.32; // 截至 2026-12-21，ultrasound.money
  const LO = 1, HI = 120;

  let text = $state(String(NOW_M));
  const parsed = $derived(parseNum(text, { min: LO, max: HI, label: "总质押", unit: " 百万 ETH" }));
  let lastGood = $state(NOW_M);
  $effect(() => { if (parsed.ok) lastGood = parsed.value; });
  const S = $derived(parsed.ok ? parsed.value : lastGood);

  const pts = curve(LO * 1e6, HI * 1e6, 119);
  const W = 340, H = 210, L = 34, R = 40, T = 14, B = 30;
  const pw = W - L - R, ph = H - T - B;
  const aprTicks = niceTicks(Math.max(...pts.map((p) => p.apr * 100)));
  const issTicks = niceTicks(Math.max(...pts.map((p) => p.issuance / 1e4)));
  const aprTop = aprTicks[aprTicks.length - 1];
  const issTop = issTicks[issTicks.length - 1];
  const x = (m: number) => L + ((m - 0) / HI) * pw;
  const yA = (pct: number) => T + ph - (pct / aprTop) * ph;
  const yI = (wanEth: number) => T + ph - (wanEth / issTop) * ph;
  const aprPath = pts.map((p) => `${x(p.staked / 1e6).toFixed(1)},${yA(p.apr * 100).toFixed(1)}`).join(" ");
  const issPath = pts.map((p) => `${x(p.staked / 1e6).toFixed(1)},${yI(p.issuance / 1e4).toFixed(1)}`).join(" ");
  const xTicks = [0, 20, 40, 60, 80, 100, 120];

  const cur = $derived({ apr: apr(S * 1e6), iss: annualIssuance(S * 1e6) });
  const perVal = $derived(cur.apr * 32);
  const brpi = $derived(baseRewardPerIncrement(S * 1e6));

  let svg: SVGSVGElement | undefined = $state();
  let dragging = false;
  function setFromPointer(e: PointerEvent) {
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    const m = Math.min(HI, Math.max(LO, ((vx - L) / pw) * HI));
    text = String(Math.round(m * 10) / 10);
  }
  const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const wan = (eth: number) => `${fmt(eth / 1e4)} 万`;
</script>

<div class="ic">
  <label class="ic-ctl">
    <span>全网总质押：<b>{fmt(S * 100)} 万 ETH</b></span>
    <span class="ic-row">
      <input type="range" min={LO} max={HI} step="0.1" value={S} oninput={(e) => (text = e.currentTarget.value)} aria-label="总质押（百万 ETH，滑块）" />
      <input type="text" inputmode="decimal" value={text} oninput={(e) => (text = e.currentTarget.value)} aria-label="总质押（百万 ETH）" aria-invalid={!parsed.ok} />
      <span class="ic-unit">百万 ETH</span>
    </span>
  </label>
  {#if !parsed.ok}<p class="kb-error" role="alert">{parsed.error}（图上仍显示上一个有效值。）</p>{/if}
  <div class="ic-presets" role="group" aria-label="预设">
    <button type="button" onclick={() => (text = "10")}>1,000 万</button>
    <button type="button" onclick={() => (text = String(NOW_M))}>当前约 4,460 万</button>
    <button type="button" onclick={() => (text = "100")}>1 亿</button>
    <button type="button" onclick={() => (text = "120")}>几乎全部 ETH</button>
  </div>

  <figure class="ic-fig">
    <svg bind:this={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="总质押与共识层收益率、年发行量的关系"
      onpointerdown={(e) => { dragging = true; (e.currentTarget as Element).setPointerCapture(e.pointerId); setFromPointer(e); }}
      onpointermove={(e) => { if (dragging) setFromPointer(e); }}
      onpointerup={() => (dragging = false)} onpointercancel={() => (dragging = false)}>
      {#each aprTicks as t}
        <line x1={L} x2={W - R} y1={yA(t)} y2={yA(t)} class="grid" />
        <text x={L - 4} y={yA(t) + 3} class="tick a" text-anchor="end">{t}%</text>
      {/each}
      {#each issTicks as t}
        <text x={W - R + 4} y={yI(t) + 3} class="tick i">{t}</text>
      {/each}
      {#each xTicks as t}
        <text x={x(t)} y={H - B + 12} class="tick" text-anchor="middle">{t === 0 ? "0" : `${t}`}</text>
      {/each}
      <text x={L + pw / 2} y={H - 4} class="tick" text-anchor="middle">总质押（百万 ETH）</text>
      <text x={L - 4} y={T - 4} class="tick a" text-anchor="end">年化</text>
      <text x={W - R + 4} y={T - 4} class="tick i">万/年</text>
      <polyline points={aprPath} class="line a" />
      <polyline points={issPath} class="line i" />
      <line x1={x(S)} x2={x(S)} y1={T} y2={T + ph} class="cursor" />
      <circle cx={x(S)} cy={yA(cur.apr * 100)} r="4" class="dot a" />
      <circle cx={x(S)} cy={yI(cur.iss / 1e4)} r="4" class="dot i" />
      <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
    </svg>
    <figcaption><span class="sw a"></span>共识层年化收益率（左轴）　<span class="sw i"></span>全网一年新发行（右轴，单位“万 ETH”）。可以在图上拖动竖线。</figcaption>
  </figure>

  <div class="ic-stats" aria-live="polite">
    <div><span>共识层年化（理想）</span><b>{fmt(cur.apr * 100, 2)}%</b></div>
    <div><span>全网一年新发行</span><b>约 {wan(cur.iss)} ETH</b></div>
    <div><span>占全部 ETH（约 1.22 亿）</span><b>{fmt((cur.iss / (SUPPLY_M * 1e6)) * 100, 2)}%/年</b></div>
    <div><span>一个 32 ETH 验证者一年</span><b>约 {fmt(perVal, 3)} ETH</b></div>
  </div>
  <p class="ic-note">
    规范里的计算：每 1 ETH 有效余额每个 epoch 的基础奖励 = 10⁹ × 64 ÷ ⌊√(总质押，单位 gwei)⌋ = <b>{brpi.toString()} gwei</b>；
    一年按 365.25 天 × 225 个 epoch。“理想”指所有验证者都按时投票、出块，不含小费和 MEV，也不含复利。
    质押变成 4 倍时，收益率变成一半、发行变成 2 倍。
  </p>
</div>

<style>
  .ic-ctl { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .ic-ctl b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .ic-row { display: flex; gap: 0.5em; align-items: center; flex-wrap: wrap; }
  .ic-row input[type="range"] { flex: 1 1 10em; min-width: 0; accent-color: var(--kb-chain); }
  .ic-row input[type="text"] { width: 5.5em; font-family: var(--sl-font-mono); }
  .ic-unit { color: var(--sl-color-gray-3); font-size: 0.9em; }
  .ic-presets { display: flex; flex-wrap: wrap; gap: 0.4em; margin: 0.5em 0; }
  .ic-presets button { font-size: 0.82em; }
  .ic-fig { margin: 0.4em 0 0; }
  .ic-fig svg { width: 100%; max-width: 560px; height: auto; display: block; margin: 0 auto; touch-action: none; cursor: ew-resize; }
  .ic-fig figcaption { margin-top: 0.3em; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .tick.a { fill: var(--kb-chain); }
  .tick.i { fill: var(--kb-def); }
  .line { fill: none; stroke-width: 2; }
  .line.a { stroke: var(--kb-chain); }
  .line.i { stroke: var(--kb-def); }
  .dot.a { fill: var(--kb-chain); }
  .dot.i { fill: var(--kb-def); }
  .cursor { stroke: var(--sl-color-white); stroke-width: 1.2; stroke-dasharray: 3 3; }
  .sw { display: inline-block; width: 1em; height: 0; border-top: 2px solid; margin-right: 0.3em; vertical-align: 0.25em; }
  .sw.a { border-color: var(--kb-chain); }
  .sw.i { border-color: var(--kb-def); }
  .ic-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.4em; margin-top: 0.7em; }
  .ic-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .ic-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .ic-stats b { font-family: var(--sl-font-mono); font-size: 0.88em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .ic-note { margin: 0.6em 0 0; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .ic-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
