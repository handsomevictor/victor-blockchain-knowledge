<script lang="ts">
  import { bestSplit, outFor, marginal, type RPool } from "./router";
  import { parseNum } from "../sandwich/sandwich";

  const PRICE = 3000; // 三个虚构池子的起始价格都是 3000 USDC/ETH
  const NAMES = ["池 A", "池 B", "池 C"];
  let xText = $state("100000");
  let gasText = $state("2");
  let depthTexts = $state(["1000", "400", "150"]);
  let feeTexts = $state(["0.3", "0.05", "1"]);

  const X = $derived(parseNum(xText, 1, 100_000_000, "买入金额"));
  const gas = $derived(parseNum(gasText, 0, 10_000, "每个池子的 gas"));
  const depths = $derived(depthTexts.map((t, i) => parseNum(t, 1, 10_000_000, `${NAMES[i]}的深度`)));
  const fees = $derived(feeTexts.map((t, i) => parseNum(t, 0, 10, `${NAMES[i]}的手续费率`)));
  const err = $derived(
    !X.ok ? X.error : !gas.ok ? gas.error
    : (depths.find((d) => !d.ok) as { error: string } | undefined)?.error ?? (fees.find((f) => !f.ok) as { error: string } | undefined)?.error ?? null,
  );
  const pools = $derived<RPool[]>(
    err ? [] : depths.map((d, i) => {
      const e = d.ok ? d.value : 1;
      const f = fees[i];
      return { name: NAMES[i], x: e * PRICE, y: e, fee: f.ok ? f.value / 100 : 0 };
    }),
  );
  const best = $derived(!err && X.ok && gas.ok ? bestSplit(pools, X.value, gas.value, PRICE) : null);
  const rows = $derived.by(() => {
    if (!best || !X.ok || !gas.ok) return [];
    const g = gas.value / PRICE;
    const singles = pools.map((p, i) => {
      const a = [0, 0, 0]; a[i] = X.value;
      const out = outFor(pools, a);
      return { name: `全走${p.name}`, out, net: out - g };
    });
    const even = outFor(pools, [X.value / 3, X.value / 3, X.value / 3]);
    return [...singles, { name: "三个池子平分", out: even, net: even - 3 * g }, { name: "最优拆单", out: best.out, net: best.net, best: true }];
  });
  const bestSingle = $derived(rows.length ? Math.max(...rows.slice(0, 3).map((r) => r.net)) : 0);

  function f0(v: number) { return v.toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function f2(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function f4(v: number) { return v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 }); }

  // ---------- 图：每个池子的“边际价格”（再买 1 个 ETH 要多少 USDC）随分到的金额上升 ----------
  const W = 340, H = 190, L = 44, R = 10, T = 10, B = 28;
  const amax = $derived(X.ok ? X.value : 1);
  const mp = (p: RPool, a: number) => 1 / marginal(p, a); // USDC/ETH
  const yr = $derived.by(() => {
    if (!pools.length) return { lo: PRICE, hi: PRICE * 1.1 };
    const vals = pools.flatMap((p) => [mp(p, 0), mp(p, amax)]);
    return { lo: Math.min(...vals) * 0.995, hi: Math.min(Math.max(...vals), Math.min(...vals) * 3) * 1.01 };
  });
  const sx = (a: number) => L + (a / amax) * (W - L - R);
  const sy = (v: number) => T + (1 - (Math.min(v, yr.hi) - yr.lo) / (yr.hi - yr.lo)) * (H - T - B);
  const polys = $derived(pools.map((p) => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) { const a = (amax * i) / 60; pts.push(`${sx(a).toFixed(1)},${sy(mp(p, a)).toFixed(1)}`); }
    return pts.join(" ");
  }));
  const level = $derived(best ? 1 / best.lambda : null);
  const cls = ["pa", "pb", "pc"];
  function yt(lo: number, hi: number) {
    const span = hi - lo; const st = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => span / s <= 5) ?? 10000;
    const out: number[] = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(v); return out;
  }
  function setDepth(i: number, v: string) { depthTexts[i] = v; }
  function setFee(i: number, v: string) { feeTexts[i] = v; }
</script>

<div class="sr">
  <div class="sr-ctl">
    <label>用多少 USDC 买 ETH<input type="text" inputmode="decimal" value={xText} oninput={(e) => (xText = e.currentTarget.value)} aria-invalid={!X.ok} /></label>
    <label>每多用一个池子的 gas（美元）<input type="text" inputmode="decimal" value={gasText} oninput={(e) => (gasText = e.currentTarget.value)} aria-invalid={!gas.ok} /></label>
  </div>
  <div class="sr-pools">
    {#each NAMES as n, i}
      <fieldset class={cls[i]}>
        <legend>{n}</legend>
        <label>深度（ETH）<input type="text" inputmode="decimal" value={depthTexts[i]} oninput={(e) => setDepth(i, e.currentTarget.value)} aria-invalid={!depths[i].ok} /></label>
        <label>手续费（%）<input type="text" inputmode="decimal" value={feeTexts[i]} oninput={(e) => setFee(i, e.currentTarget.value)} aria-invalid={!fees[i].ok} /></label>
      </fieldset>
    {/each}
  </div>
  <p class="sr-note">三个虚构池子交易同一对币，起始价都是 3000 USDC/ETH，深度和手续费不同。</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if best && X.ok}
    <div class="sr-bar" aria-label="最优拆单的分配">
      {#each best.alloc as a, i}
        {#if a > 0}<div class={"seg " + cls[i]} style={`width:${(a / X.value) * 100}%`} title={`${NAMES[i]} ${f0(a)} USDC`}></div>{/if}
      {/each}
    </div>
    <p class="sr-note">最优拆法：{#each best.alloc as a, i}<span class={"lab " + cls[i]}>{NAMES[i]} {f0(a)}（{((a / X.value) * 100).toFixed(1)}%）</span>{/each}</p>
    <table class="sr-tab">
      <thead><tr><th>走法</th><th>换到 ETH</th><th>扣 gas 后</th></tr></thead>
      <tbody>
        {#each rows as r}
          <tr class:best={r.best}><td>{r.name}</td><td>{f4(r.out)}</td><td>{f4(r.net)}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="sr-note">最优拆单比最好的单个池子多换到 <b>{f4(best.net - bestSingle)}</b> ETH（扣 gas 后）。{#if best.used > 1}用到的池子，“再买 1 个 ETH 要付的价格”都被推到了同一水平：约 <b>{level ? f2(level) : ""}</b> USDC/ETH。{:else}这笔单子不大，多用一个池子省下的价格冲击抵不过多付的 gas，只走一个池子。{/if}</p>
  {/if}

  {#if pools.length && best}
    <figure class="sr-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="各池子的边际价格曲线">
        {#each yt(yr.lo, yr.hi) as t}
          <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} class="grid" />
          <text x={L - 4} y={sy(t) + 3} class="tick" text-anchor="end">{f0(t)}</text>
        {/each}
        {#each [0, 0.25, 0.5, 0.75, 1] as f}
          <text x={sx(amax * f)} y={H - B + 12} class="tick" text-anchor={f === 1 ? "end" : f === 0 ? "start" : "middle"}>{f0(amax * f)}</text>
        {/each}
        {#each polys as pts, i}<polyline points={pts} class={"ln " + cls[i]} />{/each}
        {#if level && best.used > 1}<line x1={L} x2={W - R} y1={sy(level)} y2={sy(level)} class="lvl" />{/if}
        {#each best.alloc as a, i}
          {#if a > 0}<circle cx={sx(a)} cy={sy(mp(pools[i], a))} r="4" class={"dt " + cls[i]} />{/if}
        {/each}
        <text x={W - R} y={H - 2} class="tick" text-anchor="end">分给这个池子的 USDC</text>
      </svg>
      <figcaption>每条线是一个池子“已经分到这么多 USDC 时，再买 1 个 ETH 要付多少 USDC”（含手续费），分得越多越贵。最优拆法像往几个高低不同的杯子里倒水：哪个池子最便宜就先往哪倒，直到各池子的边际价格一样高（虚线）。圆点是最优分配。</figcaption>
    </figure>
  {/if}
</div>

<style>
  .sr-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin: 0.4em 0; }
  .sr-ctl label, .sr-pools label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); max-width: 100%; }
  .sr-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .sr-pools { display: grid; grid-template-columns: repeat(auto-fit, minmax(6.5em, 1fr)); gap: 0.4em; margin: 0.5em 0; }
  .sr-pools fieldset { border: 1px solid var(--sl-color-gray-5); border-radius: 6px; padding: 0.3em 0.5em 0.5em; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 0.3em; }
  .sr-pools legend { font-size: 0.85em; font-weight: 600; padding: 0 0.2em; }
  .sr-pools input { width: 100%; box-sizing: border-box; font-family: var(--sl-font-mono); }
  fieldset.pa { border-left: 3px solid var(--kb-def); }
  fieldset.pb { border-left: 3px solid var(--kb-chain); }
  fieldset.pc { border-left: 3px solid var(--kb-warn); }
  .sr-note { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .sr-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .lab { margin-right: 0.6em; white-space: nowrap; }
  .lab.pa { color: var(--kb-def); } .lab.pb { color: var(--kb-chain); } .lab.pc { color: var(--kb-warn); }
  .sr-bar { display: flex; height: 14px; border-radius: 4px; overflow: hidden; border: 1px solid var(--sl-color-gray-5); margin-top: 0.5em; }
  .seg.pa { background: var(--kb-def); } .seg.pb { background: var(--kb-chain); } .seg.pc { background: var(--kb-warn); }
  .sr-tab { width: 100%; border-collapse: collapse; font-size: 0.85em; margin: 0.5em 0; display: table; }
  .sr-tab th, .sr-tab td { padding: 0.3em 0.45em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: right; font-family: var(--sl-font-mono); }
  .sr-tab th:first-child, .sr-tab td:first-child { text-align: left; font-family: inherit; color: var(--sl-color-gray-2); }
  .sr-tab th { color: var(--sl-color-gray-3); font-weight: 500; font-family: inherit; }
  .sr-tab tr.best td { color: var(--kb-chain); font-weight: 600; }
  .sr-fig { margin: 0.6em 0 0; }
  .sr-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .sr-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .ln { fill: none; stroke-width: 2; }
  .ln.pa { stroke: var(--kb-def); } .ln.pb { stroke: var(--kb-chain); } .ln.pc { stroke: var(--kb-warn); }
  .dt { stroke: var(--sl-color-white); stroke-width: 1; }
  .dt.pa { fill: var(--kb-def); } .dt.pb { fill: var(--kb-chain); } .dt.pc { fill: var(--kb-warn); }
  .lvl { stroke: var(--sl-color-gray-2); stroke-width: 1; stroke-dasharray: 4 3; }
</style>
