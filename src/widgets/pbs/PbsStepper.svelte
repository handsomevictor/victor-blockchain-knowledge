<script lang="ts">
  import { SCENARIOS, BUILDERS, BUILDER_NOTES, DEFAULT_BIDS, LOCAL_VALUE, steps, parseBid, pickWinner, type ScenarioId, type Actor } from "./pbs";

  let scen = $state<ScenarioId>("boost-ok");
  let bidTexts = $state(DEFAULT_BIDS.map(String));
  let k = $state(0);

  const parsed = $derived(bidTexts.map(parseBid));
  const bad = $derived(parsed.findIndex((p) => !p.ok));
  const err = $derived(bad >= 0 ? `${BUILDERS[bad]}：${(parsed[bad] as { ok: false; error: string }).error}` : null);
  const bids = $derived(parsed.map((p) => (p.ok ? p.value : 0)));
  const list = $derived(err ? [] : steps(scen, bids));
  const step = $derived(list[Math.min(k, list.length - 1)]);
  const epbs = $derived(scen.startsWith("epbs"));
  const winner = $derived(pickWinner(bids));
  const isLocal = $derived(list.at(-1)?.final?.slot === "local");

  function choose(id: ScenarioId) { scen = id; k = 0; }
  function setBid(i: number, v: string) { bidTexts[i] = v; k = 0; }

  // 图：各角色的位置
  const W = 340, H = 262;
  type Box = { x: number; y: number; w: number; h: number; label: string; sub?: string };
  const boxes = $derived<Record<Actor, Box>>({
    searcher: { x: 120, y: 4, w: 100, h: 36, label: "搜索者", sub: "bundle" },
    b0: { x: 4, y: 72, w: 104, h: 40, label: BUILDERS[0], sub: `出价 ${bids[0]}` },
    b1: { x: 118, y: 72, w: 104, h: 40, label: BUILDERS[1], sub: `出价 ${bids[1]}` },
    b2: { x: 232, y: 72, w: 104, h: 40, label: BUILDERS[2], sub: `出价 ${bids[2]}` },
    relay: { x: 110, y: 144, w: 120, h: 38, label: "中继", sub: epbs ? "ePBS 下不需要" : "转交、核实" },
    proposer: { x: 22, y: 214, w: 130, h: 40, label: "提议者", sub: step?.proposerSigned ? "已签名" : "等出价" },
    net: { x: 188, y: 214, w: 130, h: 40, label: "全网 / 链上" },
  });
  const ctr = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  function seg(a: Actor, b: Actor) {
    const A = boxes[a], B = boxes[b];
    const p = ctr(A), q = ctr(B);
    const dx = q.x - p.x, dy = q.y - p.y;
    // 从框边出发、到框边结束
    const clip = (bx: Box, sx: number, sy: number) => {
      const tx = sx === 0 ? Infinity : bx.w / 2 / Math.abs(sx);
      const ty = sy === 0 ? Infinity : bx.h / 2 / Math.abs(sy);
      return Math.min(tx, ty);
    };
    const t0 = clip(A, dx, dy), t1 = clip(B, dx, dy);
    return { x1: p.x + dx * t0, y1: p.y + dy * t0, x2: q.x - dx * (t1 + 0.02), y2: q.y - dy * (t1 + 0.02) };
  }
  const order: Actor[] = ["searcher", "b0", "b1", "b2", "relay", "proposer", "net"];
  const f = (v: number) => `${Number(v.toFixed(6))} ETH`;
</script>

<div class="pb">
  <div class="pb-scen" role="group" aria-label="选择场景">
    {#each ["MEV-Boost", "ePBS"] as g}
      <div class="pb-grp">
        <span class="pb-gname">{g === "MEV-Boost" ? "今天：MEV-Boost" : "Glamsterdam 之后：ePBS"}</span>
        {#each SCENARIOS.filter((s) => s.group === g) as s}
          <button type="button" class="small" class:on={scen === s.id} aria-pressed={scen === s.id} onclick={() => choose(s.id)}>{s.label}</button>
        {/each}
      </div>
    {/each}
  </div>

  <div class="pb-bids">
    {#each BUILDERS as name, i}
      <label>{name}出价（ETH）<input type="text" inputmode="decimal" value={bidTexts[i]} oninput={(e) => setBid(i, e.currentTarget.value)} aria-invalid={!parsed[i].ok} /><span class="pb-note">{BUILDER_NOTES[i]}</span></label>
    {/each}
  </div>
  <p class="pb-hint">提议者自己建块（只装公开内存池交易）能拿到约 {f(LOCAL_VALUE)} 小费。</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if step}
    <figure class="pb-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="PBS 各角色与当前步骤">
        <defs>
          <marker id="pb-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" class="ah" />
          </marker>
        </defs>
        {#each step.arrows as [a, b]}
          {@const s = seg(a, b)}
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} class="arr" marker-end="url(#pb-arr)" />
        {/each}
        {#each order as id}
          {@const b = boxes[id]}
          {@const ghost = id === "relay" && epbs}
          {@const isWin = step.proposerSigned && id === `b${winner}` && !isLocal}
          <g class="node" class:act={step.active.includes(id)} class:ghost class:win={isWin}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="6" />
            <text x={b.x + b.w / 2} y={b.y + (b.sub ? b.h / 2 - 3 : b.h / 2 + 4)} class="lbl" text-anchor="middle">{b.label}</text>
            {#if b.sub}<text x={b.x + b.w / 2} y={b.y + b.h / 2 + 11} class="sub" text-anchor="middle">{b.sub}</text>{/if}
          </g>
        {/each}
      </svg>
    </figure>

    <div class="pb-step" aria-live="polite">
      <div class="pb-title">{step.title}<span class="pb-count">第 {Math.min(k, list.length - 1) + 1} / {list.length} 步</span></div>
      <p>{step.text}</p>
      <p class="pb-eye">提议者{step.proposerSeesContents ? "已经看得到区块里的交易" : "看不到区块里有哪些交易"}{step.proposerSigned ? "，已经签了名" : ""}。</p>
      {#if step.final}
        {@const o = step.final}
        <div class="pb-out" class:bad={o.slot === "empty"}>
          <div><span>本槽</span><b>{o.slot === "full" ? "完整区块（外部建块者）" : o.slot === "local" ? "提议者自己建的块" : "空：没有交易"}</b></div>
          <div><span>提议者收入</span><b>{f(o.proposerGets)}</b></div>
          {#if o.builderLoss > 0}<div><span>{BUILDERS[o.winner ?? 0]}白付</span><b>{f(o.builderLoss)}</b></div>{/if}
        </div>
      {/if}
    </div>

    <div class="pb-nav">
      <button type="button" onclick={() => (k = Math.max(0, k - 1))} disabled={k === 0}>◀ 上一步</button>
      <button type="button" class="next" onclick={() => (k = Math.min(list.length - 1, k + 1))} disabled={k >= list.length - 1}>下一步 ▶</button>
      <button type="button" class="small" onclick={() => (k = 0)}>⟲ 重来</button>
    </div>
  {/if}
</div>

<style>
  .pb-scen { display: flex; flex-direction: column; gap: 0.35em; }
  .pb-grp { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; }
  .pb-gname { font-size: 0.8em; color: var(--sl-color-gray-3); min-width: 9.5em; }
  .pb-grp button.small { font-size: 0.8em; }
  .pb-grp button.on { border-color: var(--kb-chain); color: var(--kb-chain); }
  .pb-bids { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-top: 0.6em; }
  .pb-bids label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 11em; }
  .pb-bids input { width: 6.5em; font-family: var(--sl-font-mono); }
  .pb-note { font-size: 0.9em; color: var(--sl-color-gray-3); }
  .pb-hint { font-size: 0.8em; color: var(--sl-color-gray-3); margin: 0.4em 0 0; }
  .pb-fig { margin: 0.6em 0 0; }
  .pb-fig svg { width: 100%; max-width: 460px; height: auto; display: block; margin: 0 auto; }
  .node rect { fill: var(--kb-surface); stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .node .lbl { font-size: 11px; fill: var(--sl-color-gray-2); }
  .node .sub { font-size: 9px; fill: var(--sl-color-gray-3); }
  .node.act rect { stroke: var(--kb-def); stroke-width: 2; }
  .node.act .lbl { fill: var(--sl-color-white); font-weight: 600; }
  .node.win rect { stroke: var(--kb-chain); stroke-width: 2.5; }
  .node.ghost rect { stroke-dasharray: 4 3; fill: none; opacity: 0.6; }
  .node.ghost .lbl, .node.ghost .sub { opacity: 0.6; }
  .arr { stroke: var(--kb-chain); stroke-width: 1.8; }
  .ah { fill: var(--kb-chain); }
  .pb-step { margin-top: 0.5em; padding: 0.5em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); font-size: 0.88em; }
  .pb-title { font-weight: 600; color: var(--sl-color-white); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.3em; }
  .pb-count { font-weight: 400; font-size: 0.85em; color: var(--sl-color-gray-3); }
  .pb-step p { margin: 0.35em 0 0; color: var(--sl-color-gray-2); }
  .pb-eye { font-size: 0.92em; color: var(--sl-color-gray-3) !important; }
  .pb-out { display: grid; grid-template-columns: repeat(auto-fit, minmax(9em, 1fr)); gap: 0.4em; margin-top: 0.5em; }
  .pb-out div { padding: 0.3em 0.5em; border: 1px solid var(--kb-chain); border-radius: 6px; display: flex; flex-direction: column; }
  .pb-out.bad div { border-color: var(--kb-warn); }
  .pb-out span { font-size: 0.78em; color: var(--sl-color-gray-3); }
  .pb-out b { font-family: var(--sl-font-mono); font-size: 0.92em; color: var(--sl-color-white); }
  .pb-nav { display: flex; flex-wrap: wrap; gap: 0.4em; margin-top: 0.5em; }
  .pb-nav .next { border-color: var(--kb-chain); }
  .pb-nav button:disabled { opacity: 0.45; cursor: default; }
</style>
