<script lang="ts">
  import { parseCycleInput, powerCycle, generators } from "./cycle";

  let { initialP = 23, initialG = 5 }: { initialP?: number; initialG?: number } = $props();

  let pText = $state(String(initialP));
  let gText = $state(String(initialG));
  const input = $derived(parseCycleInput(pText, gText));
  const p = $derived(input.ok ? input.p : 23);
  const cyc = $derived(input.ok ? powerCycle(input.g, input.p) : []);
  const gens = $derived(input.ok ? generators(input.p) : []);

  // 已经画出几步（0 = 只有起点 g¹）。默认全部画出。
  let drawn = $state(1000);
  const k = $derived(Math.min(drawn, cyc.length - 1));
  let timer: ReturnType<typeof setInterval> | undefined;
  function stop() { if (timer) clearInterval(timer); timer = undefined; }
  function play() {
    stop();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { drawn = 1000; return; }
    drawn = 0;
    timer = setInterval(() => {
      if (drawn >= cyc.length - 1) { stop(); return; }
      drawn += 1;
    }, 380);
  }
  function step() { stop(); drawn = k >= cyc.length - 1 ? 0 : k + 1; }
  $effect(() => { void pText; void gText; stop(); drawn = 1000; });
  $effect(() => stop);

  // 1..p−1 按数值大小排成一圈（1 在正上方，顺时针）。
  const C = 150, R = 118;
  const pos = (v: number, rad = R) => {
    const t = (2 * Math.PI * (v - 1)) / (p - 1) - Math.PI / 2;
    return { x: C + rad * Math.cos(t), y: C + rad * Math.sin(t) };
  };
  const visited = $derived(new Set(cyc.slice(0, k + 1)));
  const nums = $derived(Array.from({ length: p - 1 }, (_, i) => i + 1));
  const isGen = $derived(input.ok && cyc.length === p - 1);
</script>

<div class="pc">
  <div class="pc-controls">
    <label>质数 p <input type="text" bind:value={pText} size="4" aria-label="质数 p" /></label>
    <label>底数 g <input type="text" bind:value={gText} size="4" aria-label="底数 g" /></label>
    <button type="button" onclick={play} disabled={!input.ok}>▶ 一步步画</button>
    <button type="button" onclick={step} disabled={!input.ok}>{k >= cyc.length - 1 ? "从头单步走" : "下一步"}</button>
  </div>

  {#if !input.ok}
    <p class="kb-error" role="alert">{input.reason}</p>
  {:else}
    <div class="pc-main">
      <svg viewBox="0 0 300 300" role="img" aria-label={`模 ${p} 下 ${input.g} 的幂依次跳到 ${cyc.join("、")}`}>
        <circle cx={C} cy={C} r={R} class="rim" />
        {#each cyc.slice(0, k) as v, i}
          {@const a = pos(v)}
          {@const b = pos(cyc[i + 1])}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="jump" class:last={i === k - 1} />
        {/each}
        {#each nums as v}
          {@const c = pos(v)}
          {@const l = pos(v, R + 17)}
          <circle cx={c.x} cy={c.y} r={p <= 31 ? 5 : 3.5} class="dot" class:on={visited.has(v)} class:cur={v === cyc[k]} />
          {#if p <= 53 || v % 2 === 1}
            <text x={l.x} y={l.y} class="lbl" class:on={visited.has(v)}>{v}</text>
          {/if}
        {/each}
      </svg>

      <div class="pc-explain">
        <p class="pc-k">依次计算 g¹, g², g³, …（每次乘以 {input.g} 再对 {p} 取余），直到回到 1：</p>
        <p class="pc-seq">
          {#each cyc as v, i}
            <span class:dim={i > k}>{input.g}<sup>{i + 1}</sup>≡<b class:one={v === 1}>{v}</b></span>{" "}
          {/each}
        </p>
        <p class="pc-verdict" class:ok={isGen} aria-live="polite">
          {#if isGen}
            {input.g} 的阶是 {cyc.length} = p − 1：它<b>跳遍了全部 {p - 1} 个数</b>，是一个<b>生成元</b>。
          {:else}
            {input.g} 的阶是 {cyc.length}：它只跳到 {cyc.length} 个数就回到 1 了，不是生成元。注意 {cyc.length} 整除 p − 1 = {p - 1}。
          {/if}
        </p>
        <div class="pc-gens">
          <span class="pc-k">模 {p} 的全部生成元（点一下试试）：</span>
          <span class="pc-chips">
            {#each gens as g}
              <button type="button" aria-pressed={g === input.g} onclick={() => (gText = String(g))}>{g}</button>
            {/each}
          </span>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .pc-controls { display: flex; flex-wrap: wrap; gap: 0.6em 1em; align-items: center; }
  .pc-controls label { display: inline-flex; gap: 0.45em; align-items: center; color: var(--sl-color-gray-2); }
  .pc-controls button:disabled, .pc-chips button:disabled { opacity: 0.45; cursor: default; }
  .pc-main { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 1.4em; align-items: start; margin-top: 1em; }
  @media (max-width: 40rem) { .pc-main { grid-template-columns: 1fr; } svg { max-width: 300px; margin: 0 auto; } }
  svg { width: 100%; height: auto; display: block; }
  .rim { fill: none; stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .jump { stroke: var(--kb-chain); stroke-width: 1.4; opacity: 0.55; }
  .jump.last { opacity: 1; stroke-width: 2.2; }
  .dot { fill: var(--sl-color-black); stroke: var(--sl-color-gray-4); stroke-width: 1.2; }
  .dot.on { fill: var(--kb-chain); stroke: var(--kb-chain); }
  .dot.cur { fill: var(--kb-def); stroke: var(--kb-def); }
  .lbl { fill: var(--sl-color-gray-4); font-size: 10px; text-anchor: middle; dominant-baseline: middle; font-family: var(--sl-font-mono); }
  .lbl.on { fill: var(--sl-color-white); }
  .pc-explain { min-width: 0; }
  .pc-k { margin: 0.3em 0; font-size: 0.88em; color: var(--sl-color-gray-3); }
  .pc-seq { font-family: var(--sl-font-mono); font-size: 0.88em; line-height: 1.9; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .pc-seq span { white-space: nowrap; margin-right: 0.5em; }
  .pc-seq .dim { opacity: 0.3; }
  .pc-seq b { color: var(--sl-color-white); font-weight: 600; }
  .pc-seq b.one { color: var(--kb-chain); }
  .pc-verdict { margin: 0.6em 0; padding: 0.5em 0.8em; border-radius: 6px; border: 1px solid var(--sl-color-gray-5); font-size: 0.92em; color: var(--sl-color-white); }
  .pc-verdict.ok { border-color: var(--kb-def); background: var(--kb-def-bg); }
  .pc-chips { display: flex; flex-wrap: wrap; gap: 0.3em; }
  .pc-chips button { font-family: var(--sl-font-mono); font-size: 0.82em; padding: 0.1em 0.55em; }
</style>
