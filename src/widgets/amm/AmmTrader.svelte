<script lang="ts">
  import { swap, arbitrage, spot, makePool, parseNum, parseAmount, type AmmPool, type Dir } from "./amm";

  const P0 = 3000; // 虚构池子的初始价格（USDC/ETH）

  let depthText = $state("1000");
  let feeText = $state("0.3");
  let dir = $state<Dir>("buy");
  let amtText = $state("30000");
  let extText = $state("3000");

  const depth = $derived(parseNum(depthText, 1, 1_000_000, "池子深度"));
  const fee = $derived(parseNum(feeText, 0, 5, "手续费率"));
  const ext = $derived(parseNum(extText, 1, 1_000_000, "外部价格"));

  let pool = $state<AmmPool>(makePool(1000, P0, 0.003));
  type Log = { text: string; kind: "you" | "arb" | "info" };
  let log = $state<Log[]>([]);

  // 改深度或手续费：重建池子
  function rebuild() {
    if (depth.ok && fee.ok) {
      pool = makePool(depth.value, P0, fee.value / 100);
      log = [{ text: `新建池子：${f0(depth.value)} ETH + ${f0(depth.value * P0)} USDC，价格 ${f0(P0)}，手续费 ${fee.value}%。`, kind: "info" }];
    }
  }

  const amt = $derived(parseAmount(amtText, pool, dir));
  const setupErr = $derived(!depth.ok ? depth.error : !fee.ok ? fee.error : null);
  const pre = $derived(amt.ok ? swap(pool, dir, amt.value) : null);
  const arbPre = $derived(ext.ok ? arbitrage(pool, ext.value) : null);

  function trade() {
    if (!pre) return;
    const what = dir === "buy" ? `用 ${f2(pre.amountIn)} USDC 买到 ${f4(pre.out)} ETH` : `卖 ${f4(pre.amountIn)} ETH 换到 ${f2(pre.out)} USDC`;
    log = [{ text: `你：${what}，均价 ${f2(pre.avgPrice)}；池价 ${f2(pre.spotBefore)} → ${f2(pre.spotAfter)}。`, kind: "you" as const }, ...log].slice(0, 6);
    pool = pre.pool;
  }
  function arb() {
    if (!arbPre || !ext.ok) return;
    if (!arbPre.dir) {
      log = [{ text: `套利者：池价 ${f2(spot(pool))} 和外部价 ${f2(ext.value)} 的差距小于手续费，无利可图，不出手。`, kind: "info" as const }, ...log].slice(0, 6);
      return;
    }
    const what = arbPre.dir === "buy" ? `用 ${f2(arbPre.amountIn)} USDC 从池子买 ${f4(arbPre.out)} ETH，到外面按 ${f2(ext.value)} 卖掉` : `在外面按 ${f2(ext.value)} 买 ${f4(arbPre.amountIn)} ETH，卖进池子换 ${f2(arbPre.out)} USDC`;
    log = [{ text: `套利者：${what}，赚约 ${f2(arbPre.profit)} USDC；池价 ${f2(spot(pool))} → ${f2(arbPre.spotAfter)}。`, kind: "arb" as const }, ...log].slice(0, 6);
    pool = arbPre.pool;
  }
  function reset() { rebuild(); }

  function f0(v: number) { return v.toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function f2(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function f4(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 }); }
  function pct(v: number, d = 2) { return (v * 100).toFixed(d) + "%"; }

  // ---------- 双曲线图：横轴池里的 ETH（y），纵轴池里的 USDC（x） ----------
  const W = 340, H = 220, L = 50, R = 12, T = 12, B = 30;
  const view = $derived.by(() => {
    const ys = [pool.y, pre ? pre.pool.y : pool.y];
    const lo = Math.max(1e-9, Math.min(...ys) * 0.75), hi = Math.max(...ys) * 1.3;
    const k = pool.x * pool.y;
    const xs = [k / hi, k / lo, pool.x, pre ? pre.pool.x : pool.x];
    return { lo, hi, xlo: Math.min(...xs) * 0.9, xhi: Math.max(...xs) * 1.05, k };
  });
  const sx = (e: number) => L + ((e - view.lo) / (view.hi - view.lo)) * (W - L - R);
  const sy = (u: number) => T + (1 - (u - view.xlo) / (view.xhi - view.xlo)) * (H - T - B);
  const curve = $derived.by(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const e = view.lo + ((view.hi - view.lo) * i) / 80;
      pts.push(`${sx(e).toFixed(1)},${sy(view.k / e).toFixed(1)}`);
    }
    return pts.join(" ");
  });
  // 当前点的切线：斜率 = −x/y（池价）
  const tangent = $derived.by(() => {
    const e0 = pool.y, u0 = pool.x, s = -u0 / e0;
    const d = (view.hi - view.lo) * 0.22;
    return { x1: sx(e0 - d), y1: sy(u0 - s * d), x2: sx(e0 + d), y2: sy(u0 + s * d) };
  });
  function ticks(lo: number, hi: number) {
    const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 3)));
    const m = [1, 2, 5, 10].find((m) => (hi - lo) / (m * step) <= 4) ?? 10;
    const st = m * step, out: number[] = [];
    for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(v);
    return out;
  }
  function short(v: number) {
    if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
    if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
    return v.toFixed(v < 10 ? 1 : 0);
  }
</script>

<div class="am">
  <div class="am-ctl">
    <label>池子深度（ETH）<input type="text" inputmode="decimal" value={depthText} oninput={(e) => (depthText = e.currentTarget.value)} onchange={rebuild} aria-invalid={!depth.ok} /></label>
    <label>手续费率（%）<input type="text" inputmode="decimal" value={feeText} oninput={(e) => (feeText = e.currentTarget.value)} onchange={rebuild} aria-invalid={!fee.ok} /></label>
    <button type="button" onclick={reset} disabled={!!setupErr}>重置池子</button>
  </div>
  {#if setupErr}<p class="kb-error" role="alert">{setupErr}</p>{/if}
  <p class="am-pool">当前池子：<b>{f4(pool.y)}</b> ETH + <b>{f2(pool.x)}</b> USDC，池价 <b>{f2(spot(pool))}</b> USDC/ETH，k = {short(pool.x * pool.y)}，手续费 {(pool.fee * 100).toFixed(2)}%（虚构池子，起始价 3000）</p>

  <div class="am-row" role="group" aria-label="交易方向">
    <button type="button" aria-pressed={dir === "buy"} onclick={() => { dir = "buy"; amtText = "30000"; }}>用 USDC 买 ETH</button>
    <button type="button" aria-pressed={dir === "sell"} onclick={() => { dir = "sell"; amtText = "10"; }}>卖 ETH 换 USDC</button>
  </div>
  <div class="am-ctl">
    <label>{dir === "buy" ? "放进多少 USDC" : "放进多少 ETH"}<input type="text" inputmode="decimal" value={amtText} oninput={(e) => (amtText = e.currentTarget.value)} aria-invalid={!amt.ok} /></label>
    <button type="button" class="go" onclick={trade} disabled={!pre}>成交</button>
  </div>

  {#if !amt.ok}
    <p class="kb-error" role="alert">{amt.error}</p>
  {:else if pre}
    <div class="am-stats" aria-live="polite">
      <div><span>你拿到</span><b>{dir === "buy" ? f4(pre.out) + " ETH" : f2(pre.out) + " USDC"}</b></div>
      <div><span>平均成交价（含手续费）</span><b>{f2(pre.avgPrice)}</b></div>
      <div><span>价格冲击（不含手续费）</span><b class="bad">{pct(pre.impact, 3)}</b></div>
      <div><span>付给池子的手续费</span><b>{dir === "buy" ? f2(pre.feePaid) + " USDC" : f4(pre.feePaid) + " ETH"}</b></div>
      <div><span>池价：交易前 → 交易后</span><b>{f2(pre.spotBefore)} → {f2(pre.spotAfter)}</b></div>
      <div><span>k：交易后 ÷ 交易前</span><b>{(pre.kAfter / pre.kBefore).toFixed(6)}</b></div>
    </div>
    <p class="am-note">价格冲击 ≈ 你放进去的币占池子里同种币的比例（这里 {pct(pre.amountIn / (dir === "buy" ? pool.x : pool.y), 3)}）；池价被推动的幅度约是它的两倍（{pct(pre.spotAfter / pre.spotBefore - 1, 3)}）。手续费留在池子里，所以 k 只增不减。</p>
  {/if}

  <figure class="am-fig">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="恒定乘积曲线与交易前后的池子状态">
      {#each ticks(view.lo, view.hi) as t}
        <line x1={sx(t)} x2={sx(t)} y1={T} y2={H - B} class="grid" />
        <text x={sx(t)} y={H - B + 12} class="tick" text-anchor="middle">{short(t)}</text>
      {/each}
      {#each ticks(view.xlo, view.xhi) as t}
        <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} class="grid" />
        <text x={L - 4} y={sy(t) + 3} class="tick" text-anchor="end">{short(t)}</text>
      {/each}
      <polyline points={curve} class="curve" />
      <line {...tangent} class="tan" />
      {#if pre && pre.amountIn > 0}
        <line x1={sx(pool.y)} y1={sy(pool.x)} x2={sx(pre.pool.y)} y2={sy(pre.pool.x)} class="move" />
        <circle cx={sx(pre.pool.y)} cy={sy(pre.pool.x)} r="4.5" class="after" />
      {/if}
      <circle cx={sx(pool.y)} cy={sy(pool.x)} r="4.5" class="before" />
      <text x={W - R} y={H - 3} class="tick" text-anchor="end">池里的 ETH →</text>
      <text x={4} y={T + 2} class="tick">USDC</text>
    </svg>
    <figcaption>曲线是 x·y = k：池子只能沿着它移动。<span class="c-b">●</span> 现在的池子，<span class="c-a">●</span> 这笔交易之后；虚线是现在这一点的切线，它的斜率就是池价（每个 ETH 值多少 USDC）。买 ETH 时点往左上走，曲线越来越陡，ETH 越来越贵。</figcaption>
  </figure>

  <div class="am-arb">
    <div class="am-ctl">
      <label>外部价格（如中心化交易所，USDC/ETH）<input type="text" inputmode="decimal" value={extText} oninput={(e) => (extText = e.currentTarget.value)} aria-invalid={!ext.ok} /></label>
      <button type="button" class="go" onclick={arb} disabled={!arbPre}>让套利者出手</button>
    </div>
    {#if !ext.ok}
      <p class="kb-error" role="alert">{ext.error}</p>
    {:else if arbPre}
      <p class="am-note">
        {#if arbPre.dir === "buy"}池价 {f2(spot(pool))} 低于外部价：套利者会从池子买入约 {f4(arbPre.out)} ETH，把池价推到约 {f2(arbPre.spotAfter)}，赚约 <b>{f2(arbPre.profit)}</b> USDC（未扣 gas）。
        {:else if arbPre.dir === "sell"}池价 {f2(spot(pool))} 高于外部价：套利者会卖进约 {f4(arbPre.amountIn)} ETH，把池价压到约 {f2(arbPre.spotAfter)}，赚约 <b>{f2(arbPre.profit)}</b> USDC（未扣 gas）。
        {:else}池价 {f2(spot(pool))} 和外部价的差距在手续费以内，套利无利可图。{/if}
      </p>
    {/if}
  </div>

  {#if log.length}
    <ol class="am-log" aria-label="操作记录（最新在上）">
      {#each log as l}<li class={l.kind}>{l.text}</li>{/each}
    </ol>
  {/if}
</div>

<style>
  .am-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; align-items: flex-end; margin: 0.4em 0; }
  .am-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); max-width: 100%; }
  .am-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .am-row { display: flex; flex-wrap: wrap; gap: 0.4em; margin: 0.6em 0 0.2em; }
  .am-pool, .am-note { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .am-pool b, .am-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  button.go { border-color: var(--kb-chain); }
  .am-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5em, 1fr)); gap: 0.4em; margin-top: 0.5em; }
  .am-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .am-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .am-stats b { font-family: var(--sl-font-mono); font-size: 0.88em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .am-stats b.bad { color: var(--kb-warn); }
  .am-fig { margin: 0.7em 0 0; }
  .am-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .am-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .curve { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .tan { stroke: var(--sl-color-gray-2); stroke-width: 1; stroke-dasharray: 4 3; }
  .move { stroke: var(--kb-chain); stroke-width: 1.5; }
  .before { fill: var(--kb-def); stroke: var(--sl-color-white); stroke-width: 1; }
  .after { fill: var(--kb-chain); stroke: var(--sl-color-white); stroke-width: 1; }
  .c-b { color: var(--kb-def); }
  .c-a { color: var(--kb-chain); }
  .am-arb { margin-top: 0.8em; padding-top: 0.4em; border-top: 1px dashed var(--sl-color-gray-5); }
  .am-log { margin: 0.6em 0 0; padding-left: 0; list-style: none; font-size: 0.8em; }
  .am-log li { margin: 0.25em 0; padding: 0.3em 0.5em; border-left: 3px solid var(--sl-color-gray-4); background: var(--kb-surface); border-radius: 4px; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .am-log li.you { border-left-color: var(--kb-def); }
  .am-log li.arb { border-left-color: var(--kb-chain); }
</style>
