<script lang="ts">
  import { makeProgram, runDispute, roundsNeeded, parseSteps, type Party, type LiarStyle } from "./bisect";

  const START = 100;
  let nText = $state("64");
  let cheat = $state(37);
  let liar = $state<Party>("sequencer");
  let style = $state<LiarStyle>("consistent");
  let variant = $state(7);
  let k = $state(0); // 已展示的轮数（含最后 L1 裁决那一步）

  const parsed = $derived(parseSteps(nText, 2, 1024));
  const N = $derived(parsed.ok ? parsed.value : 0);
  const c = $derived(Math.min(Math.max(1, cheat), Math.max(1, N)));
  const prog = $derived(parsed.ok ? makeProgram(N, variant) : []);
  const d = $derived(parsed.ok ? runDispute(prog, START, c, style, liar) : null);
  const total = $derived(d ? d.rounds.length + 1 : 0);
  const shown = $derived(d ? d.rounds.slice(0, Math.min(k, d.rounds.length)) : []);
  const done = $derived(d ? k >= total : false);
  // 图上每行：这一轮之后剩下的区间 [lo, hi]，以及这一轮查的中点
  const rows = $derived([{ lo: 0, hi: N, mid: -1 }, ...shown.map((r) => (r.agree ? { lo: r.mid, hi: r.hi, mid: r.mid } : { lo: r.lo, hi: r.mid, mid: r.mid }))]);

  const name = (p: Party) => (p === "sequencer" ? "排序器" : "挑战者");
  const honestP = $derived<Party>(liar === "sequencer" ? "challenger" : "sequencer");

  function reset() { k = 0; }
  function setN(v: string) { nText = v; const p = parseSteps(v, 2, 1024); if (p.ok && cheat > p.value) cheat = Math.max(1, Math.round(p.value * 0.6)); k = 0; }

  // 图：每轮一行，显示当前争议区间
  const W = 340, L = 40, R = 8, ROW = 17, TOP = 16;
  const H = $derived(TOP + (roundsNeeded(Math.max(2, N)) + 1) * ROW + 22);
  const x = (i: number) => L + (i / Math.max(1, N)) * (W - L - R);
  let reduce = $state(false);
  $effect(() => { reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; });
</script>

<div class="bg">
  <div class="bg-ctl">
    <label>执行轨迹的步数 N
      <input type="text" inputmode="numeric" value={nText} oninput={(e) => setN(e.currentTarget.value)} aria-invalid={!parsed.ok} />
    </label>
    <div class="bg-row" role="group" aria-label="步数预设">
      {#each ["8", "64", "1024"] as v}
        <button type="button" class="small" class:on={nText === v} onclick={() => setN(v)}>{v}</button>
      {/each}
      <button type="button" class="small" onclick={() => { variant += 1; k = 0; }}>换一段程序</button>
    </div>
  </div>

  {#if !parsed.ok}
    <p class="kb-error" role="alert">{parsed.error}</p>
  {:else if d}
    <label class="bg-slider"><span>撒谎的一方在第 <b>{c}</b> 步算错（共 {N} 步）</span>
      <input type="range" min="1" max={N} value={c} oninput={(e) => { cheat = Number(e.currentTarget.value); k = 0; }} />
    </label>
    <div class="bg-row" role="group" aria-label="谁在撒谎">
      <span class="bg-hint">谁撒谎：</span>
      <button type="button" class="small" class:on={liar === "sequencer"} aria-pressed={liar === "sequencer"} onclick={() => { liar = "sequencer"; reset(); }}>排序器交了错的状态根</button>
      <button type="button" class="small" class:on={liar === "challenger"} aria-pressed={liar === "challenger"} onclick={() => { liar = "challenger"; reset(); }}>挑战者恶意乱挑战</button>
    </div>
    <div class="bg-row" role="group" aria-label="撒谎方式">
      <span class="bg-hint">撒谎方式：</span>
      <button type="button" class="small" class:on={style === "consistent"} aria-pressed={style === "consistent"} onclick={() => { style = "consistent"; reset(); }}>从错的那步一直错下去</button>
      <button type="button" class="small" class:on={style === "sneaky"} aria-pressed={style === "sneaky"} onclick={() => { style = "sneaky"; reset(); }}>中间点装老实</button>
    </div>

    <p class="bg-claim">
      双方都同意起点 s₀ = {START}。程序每步“x ← x + aᵢ”（aᵢ 是 1–9 的小数）。<br />
      排序器声称跑完 {N} 步后 s<sub>{N}</sub> = <b>{d.seqFinal}</b>；挑战者算出 <b>{d.chalFinal}</b>。对不上，开始二分。
    </p>

    <figure class="bg-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每一轮二分后的争议区间">
        <text x={L} y={10} class="tick" text-anchor="start">0</text>
        <text x={W - R} y={10} class="tick" text-anchor="end">{N}</text>
        <line x1={x(c - 0.5)} x2={x(c - 0.5)} y1={TOP - 3} y2={H - 20} class="cheat" />
        {#each rows as r, i}
          {@const y = TOP + i * ROW}
          <text x={L - 4} y={y + 11} class="tick" text-anchor="end">{i === 0 ? "开始" : `第${i}轮`}</text>
          <rect x={L} y={y + 2} width={W - L - R} height={ROW - 6} class="track" />
          <rect x={x(r.lo)} y={y + 2} width={Math.max(1.5, x(r.hi) - x(r.lo))} height={ROW - 6} class="span" class:anim={!reduce} />
          {#if r.mid >= 0}<line x1={x(r.mid)} x2={x(r.mid)} y1={y} y2={y + ROW - 2} class="mid" />{/if}
        {/each}
        {#if done}
          {@const y = TOP + (shown.length + 1) * ROW}
          <text x={L - 4} y={y + 11} class="tick" text-anchor="end">L1</text>
          <circle cx={x(d.step - 0.5)} cy={y + 6} r="5" class="final" />
          <text x={Math.min(Math.max(x(d.step - 0.5), L + 40), W - R - 40)} y={y + 20} class="tick" text-anchor="middle">只执行第 {d.step} 步</text>
        {/if}
      </svg>
      <figcaption>每行是一轮之后还在争的区间（琥珀色）；竖细线是这一轮查的中点；红色虚线是撒谎者真正算错的位置（双方事先都不知道，这里只是让你看）。</figcaption>
    </figure>

    <div class="bg-row" role="group" aria-label="单步控制">
      <button type="button" onclick={() => (k = Math.max(0, k - 1))} disabled={k === 0}>上一步</button>
      <button type="button" onclick={() => (k = Math.min(total, k + 1))} disabled={done}>下一步</button>
      <button type="button" onclick={() => (k = total)} disabled={done}>一次走完</button>
      <button type="button" onclick={reset} disabled={k === 0}>重来</button>
      <span class="bg-hint">{Math.min(k, d.rounds.length)} / {d.rounds.length} 轮（⌈log₂{N}⌉ = {roundsNeeded(N)}）</span>
    </div>

    <ol class="bg-log" aria-live="polite">
      {#each shown as r, i}
        <li>
          <b>第 {i + 1} 轮</b>：争议区间 [{r.lo}, {r.hi}]，查中点 {r.mid}。排序器说 s<sub>{r.mid}</sub> = {r.seq}，挑战者说 {r.chal}。
          {#if r.agree}<span class="ok">一致</span> → 错误在后半段 [{r.mid}, {r.hi}]。{:else}<span class="bad">不一致</span> → 错误在前半段 [{r.lo}, {r.mid}]。{/if}
        </li>
      {/each}
      {#if done}
        <li class="verdict">
          <b>L1 裁决</b>：只剩一步：第 {d.step} 步（“x ← x + {d.op}”）。双方都同意 s<sub>{d.lo}</sub> = {d.preState}，L1 合约自己算 {d.preState} + {d.op} = <b>{d.l1Result}</b>。
          排序器说 {d.seqClaim}，挑战者说 {d.chalClaim}。
          <span class="bad">{name(d.loser)}输了</span>，押金被罚没；
          {d.loser === "sequencer" ? "错误的状态根被作废，按正确结果重来。" : "排序器的状态根继续有效。"}
          {#if style === "sneaky" && d.step !== c}（撒谎者在中间点装老实，二分被引到了第 {d.step} 步，但那一步它照样对不上，照样输。）{/if}
        </li>
        <li class="sum">对比：让 L1 重放全部 {N} 步，要算 {N} 次；二分只用了 {d.rounds.length} 轮“对答案”，L1 只算了 <b>1</b> 步。{name(honestP)}只要诚实，一个人就够赢。</li>
      {/if}
    </ol>
  {/if}
</div>

<style>
  .bg-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; align-items: flex-end; }
  .bg-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .bg-ctl input { width: 6em; font-family: var(--sl-font-mono); }
  .bg-row { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin: 0.45em 0; }
  .bg-row button.small { font-size: 0.8em; }
  .bg-row button.on { border-color: var(--kb-chain); color: var(--kb-chain); }
  .bg-hint { font-size: 0.82em; color: var(--sl-color-gray-3); }
  .bg-slider { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.85em; color: var(--sl-color-gray-2); margin-top: 0.5em; }
  .bg-slider input { width: 100%; max-width: 420px; }
  .bg-claim { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.5em 0; }
  .bg-claim b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bg-fig { margin: 0.4em 0 0; }
  .bg-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .bg-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .track { fill: var(--kb-surface-2); }
  .span { fill: var(--kb-chain); opacity: 0.85; }
  .span.anim { transition: x 0.3s, width 0.3s; }
  .mid { stroke: var(--sl-color-white); stroke-width: 1.2; }
  .cheat { stroke: var(--kb-warn); stroke-width: 1.2; stroke-dasharray: 3 3; }
  .final { fill: var(--kb-warn); stroke: var(--sl-color-white); stroke-width: 1; }
  .bg-log { margin: 0.4em 0 0; padding-left: 0; list-style: none; font-size: 0.84em; }
  .bg-log li { margin: 0.25em 0; padding: 0.3em 0.55em; border-left: 3px solid var(--sl-color-gray-4); background: var(--kb-surface); border-radius: 4px; overflow-wrap: anywhere; }
  .bg-log li.verdict { border-left-color: var(--kb-warn); }
  .bg-log li.sum { border-left-color: var(--kb-def); }
  .bg-log b { color: var(--sl-color-white); }
  .ok { color: var(--kb-def); font-weight: 600; }
  .bad { color: var(--kb-warn); font-weight: 600; }
</style>
