<script lang="ts">
  import {
    MAX_LOCK_WEEKS, vePower, powerCurve, allocateEmissions, bribeDeal, parseAmount, parseWeeks, parsePercents, parseNonNeg,
  } from "./velock";

  // —— 第一部分：锁仓 → 投票权
  let aText = $state("10000000");
  let wText = $state("208");
  let elapsed = $state(0);
  const a = $derived(parseAmount(aText));
  const w = $derived(parseWeeks(wText));
  const lockErr = $derived(!a.ok ? a.error : !w.ok ? w.error : null);
  const weeks = $derived(w.ok ? w.value : 208);
  const amt = $derived(a.ok ? a.value : 0);
  const el = $derived(Math.min(elapsed, weeks));
  const p0 = $derived(lockErr ? 0 : vePower(amt, weeks, 0));
  const pNow = $derived(lockErr ? 0 : vePower(amt, weeks, el));

  // 图：横轴 0–208 周，纵轴 0–锁定数量
  const W = 320, H = 130, L = 40, R = 10, T = 10, B = 24;
  const pw = W - L - R, ph = H - T - B;
  const xOf = (wk: number) => L + (wk / MAX_LOCK_WEEKS) * pw;
  const yOf = (v: number) => T + ph - (amt > 0 ? (v / amt) * ph : 0);
  const curvePts = $derived(lockErr ? "" : powerCurve(amt, weeks).map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" "));
  const maxPts = $derived(lockErr ? "" : `${xOf(0)},${yOf(vePower(amt, MAX_LOCK_WEEKS, 0)).toFixed(1)} ${xOf(MAX_LOCK_WEEKS)},${yOf(0)}`);

  // —— 第二部分：投票分配排放 + 贿选
  const GAUGES = [
    { name: "A 稳定币池", others: 40_000_000 },
    { name: "B ETH 池", others: 30_000_000 },
    { name: "C 老项目池", others: 20_000_000 },
    { name: "D 新项目池", others: 5_000_000 },
  ];
  let vText = $state(["0", "0", "0", "100"]);
  let bText = $state("0.004");
  let eText = $state("1000000");
  let prText = $state("0.5");
  const v = $derived(parsePercents(vText));
  const bribe = $derived(parseNonNeg(bText, "每票贿赂", 100));
  const em = $derived(parseNonNeg(eText, "本周排放", 1e12));
  const pr = $derived(parseNonNeg(prText, "代币价格", 1e6));
  const voteErr = $derived(lockErr ? "先在上面填好锁仓数量和周数。" : !v.ok ? v.error : !bribe.ok ? bribe.error : !em.ok ? em.error : !pr.ok ? pr.error : null);
  const yours = $derived(v.ok ? v.value.map((p) => (pNow * p) / 100) : [0, 0, 0, 0]);
  const totals = $derived(GAUGES.map((g, i) => g.others + yours[i]));
  const emis = $derived(em.ok ? allocateEmissions(totals, em.value) : [0, 0, 0, 0]);
  const allVotes = $derived(totals.reduce((s, x) => s + x, 0));
  const deal = $derived(
    voteErr ? null : bribeDeal({
      othersToTarget: GAUGES[3].others,
      othersTotal: allVotes - yours[3],
      yourVotes: yours[3],
      bribePerVote: bribe.ok ? bribe.value : 0,
      emission: em.ok ? em.value : 0,
      price: pr.ok ? pr.value : 0,
    }),
  );

  const fmt = (x: number, d = 0) => x.toLocaleString("en-US", { maximumFractionDigits: d });
  const big = (x: number) => (Math.abs(x) >= 1e8 ? `${fmt(x / 1e8, 2)} 亿` : Math.abs(x) >= 1e4 ? `${fmt(x / 1e4, 2)} 万` : fmt(x, 2));
</script>

<div class="ve">
  <h4 class="ve-h">① 锁多久，就有多少票</h4>
  <div class="ve-ctl">
    <label>锁定数量（枚）<input type="text" inputmode="decimal" value={aText} oninput={(e) => (aText = e.currentTarget.value)} aria-invalid={!a.ok} /></label>
    <label>锁定周数（1–208）<input type="text" inputmode="numeric" value={wText} oninput={(e) => { wText = e.currentTarget.value; elapsed = 0; }} aria-invalid={!w.ok} /></label>
  </div>
  <div class="ve-btns" role="group" aria-label="常用锁定时长">
    {#each [[1, "1 周"], [52, "1 年"], [104, "2 年"], [208, "4 年（最长）"]] as [wk, lab]}
      <button type="button" aria-pressed={wText === String(wk)} onclick={() => { wText = String(wk); elapsed = 0; }}>{lab}</button>
    {/each}
  </div>
  {#if lockErr}
    <p class="kb-error" role="alert">{lockErr}</p>
  {:else}
    <label class="ve-slide">
      <span>锁定后过了 <b>{el}</b> 周（离解锁还有 {weeks - el} 周）</span>
      <input type="range" min="0" max={weeks} step="1" value={el} oninput={(e) => (elapsed = Number(e.currentTarget.value))} aria-label="锁定后过了多少周" />
    </label>
    <svg viewBox={`0 0 ${W} ${H}`} class="ve-svg" role="img" aria-label="投票权随时间线性衰减">
      {#each [0, 0.5, 1] as f}
        <line x1={L} x2={W - R} y1={T + ph - f * ph} y2={T + ph - f * ph} class="grid" />
        <text x={L - 4} y={T + ph - f * ph + 3} class="tick" text-anchor="end">{f * 100}%</text>
      {/each}
      {#if weeks < MAX_LOCK_WEEKS}<polyline points={maxPts} class="lmax" />{/if}
      <polyline points={curvePts} class="lcur" />
      <circle cx={xOf(el)} cy={yOf(pNow)} r="4" class="dot" />
      <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
      {#each [0, 52, 104, 156, 208] as t}
        <text x={xOf(t)} y={H - 10} class="tick" text-anchor="middle">{t / 52} 年</text>
      {/each}
      <text x={L + 4} y={T + 9} class="tick">投票权 ÷ 锁定数量</text>
    </svg>
    <p class="ve-cap">实线：你的投票权，从锁定那一刻起每周线性减少，到期归零。{#if weeks < MAX_LOCK_WEEKS}虚线：同样数量锁满 4 年的对比。{/if}</p>
    <table class="ve-res">
      <tbody>
        <tr><th>刚锁定时的投票权</th><td>{fmt(p0, 2)}</td></tr>
        <tr><th>每枚锁定换到的票</th><td>{(p0 / amt).toFixed(4)}</td></tr>
        <tr><th>现在的投票权</th><td><b>{fmt(pNow, 2)}</b></td></tr>
      </tbody>
    </table>
    {#if weeks === MAX_LOCK_WEEKS}<p class="ve-note">锁满也只有每枚约 0.997 票，不是整 1：合约把“4 年”定义为 1,460 天，又把解锁时间向下取整到整周（与每周四 0 点 UTC 对齐）。本组件按整周计，最多 208 周 = 1,456 天。</p>{/if}
  {/if}

  <h4 class="ve-h">② 用票决定排放流向哪个池子</h4>
  <p class="ve-note">四个虚构的池子，别人已经投了固定的票。把你现在的投票权（{lockErr ? "—" : big(pNow)} 票）按百分比分给它们，看本周排放怎样分配。项目方 D 为每张投给 D 的票付贿赂。</p>
  <div class="ve-gauges">
    {#each GAUGES as g, i}
      <label>{g.name}<span class="ve-in"><input type="text" inputmode="decimal" value={vText[i]} oninput={(e) => { const c = [...vText]; c[i] = e.currentTarget.value; vText = c; }} aria-invalid={!v.ok} />%</span></label>
    {/each}
  </div>
  <div class="ve-ctl">
    <label>本周排放（枚）<input type="text" inputmode="decimal" value={eText} oninput={(e) => (eText = e.currentTarget.value)} aria-invalid={!em.ok} /></label>
    <label>代币价格（美元）<input type="text" inputmode="decimal" value={prText} oninput={(e) => (prText = e.currentTarget.value)} aria-invalid={!pr.ok} /></label>
    <label>D 每票贿赂（美元）<input type="text" inputmode="decimal" value={bText} oninput={(e) => (bText = e.currentTarget.value)} aria-invalid={!bribe.ok} /></label>
  </div>
  {#if voteErr}
    <p class="kb-error" role="alert">{voteErr}</p>
  {:else}
    <table class="ve-tab">
      <thead><tr><th>池子</th><th>总票数</th><th>排放</th></tr></thead>
      <tbody>
        {#each GAUGES as g, i}
          <tr>
            <td>{g.name}{#if yours[i] > 0}<span class="ve-you">含你 {big(yours[i])}</span>{/if}</td>
            <td>{big(totals[i])}（{allVotes > 0 ? ((totals[i] / allVotes) * 100).toFixed(1) : "0"}%）</td>
            <td>{big(emis[i])}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if deal}
      {#if yours[3] > 0}
        <p class="ve-deal">
          你给 D 投了 {big(yours[3])} 票，收到贿赂 <b>{fmt(deal.bribePaid, 2)} 美元</b>。
          这些票让 D 本周多拿 {big(deal.extraEmission)} 枚排放，按 {pr.ok ? pr.value : 0} 美元约值 <b>{fmt(deal.extraValue, 2)} 美元</b>。
          {#if deal.valuePerDollar !== null}
            对项目方 D 来说：每付 1 美元贿赂，换来约 <b>{deal.valuePerDollar.toFixed(2)} 美元</b>的排放流向自己的池子{deal.valuePerDollar > 1 ? "，比直接拿钱补贴流动性划算" : "，不如直接拿钱补贴流动性"}。
          {:else}
            每票贿赂为 0，项目方不花钱。
          {/if}
        </p>
      {:else}
        <p class="ve-deal">你没有给 D 投票，所以也拿不到 D 的贿赂。</p>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .ve-h { margin: 0.6em 0 0.35em; font-size: 0.95em; color: var(--sl-color-white); }
  .ve-h:first-child { margin-top: 0; }
  .ve-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .ve-ctl label, .ve-gauges label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .ve-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .ve-btns { display: flex; flex-wrap: wrap; gap: 0.35em; margin: 0.45em 0 0.2em; }
  .ve-btns button { font-size: 0.82em; }
  .ve-btns button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ve-slide { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.85em; color: var(--sl-color-gray-2); margin-top: 0.4em; }
  .ve-slide input { width: 100%; accent-color: var(--kb-chain); }
  .ve-slide b { color: var(--kb-chain); }
  .ve-svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0.4em auto 0; }
  .ve-cap, .ve-note { font-size: 0.8em; color: var(--sl-color-gray-3); margin: 0.3em 0; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .lcur { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .lmax { fill: none; stroke: var(--sl-color-gray-3); stroke-width: 1.2; stroke-dasharray: 4 3; }
  .dot { fill: var(--kb-chain); stroke: var(--sl-color-black); stroke-width: 1.5; }
  .ve-res { width: 100%; border-collapse: collapse; font-size: 0.85em; margin-top: 0.3em; display: table; }
  .ve-res th, .ve-res td { padding: 0.25em 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; }
  .ve-res th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; white-space: nowrap; }
  .ve-res td { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .ve-res b, .ve-deal b { color: var(--kb-chain); }
  .ve-gauges { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4em 0.9em; margin-bottom: 0.5em; }
  .ve-in { display: flex; align-items: center; gap: 0.25em; }
  .ve-in input { width: 5em; font-family: var(--sl-font-mono); }
  .ve-tab { width: 100%; border-collapse: collapse; font-size: 0.82em; margin-top: 0.5em; display: table; }
  .ve-tab th, .ve-tab td { padding: 0.25em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; vertical-align: top; }
  .ve-tab td:nth-child(n + 2), .ve-tab th:nth-child(n + 2) { text-align: right; font-family: var(--sl-font-mono); white-space: nowrap; }
  .ve-you { display: block; font-size: 0.85em; color: var(--kb-chain); }
  .ve-deal { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.5em 0 0; }
</style>
