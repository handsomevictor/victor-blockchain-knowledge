<script lang="ts">
  import katex from "katex";
  import { mod, validateModulus, validateOperand } from "./mod";

  let { initialN = 12, initialA = 9, initialB = 5 }: { initialN?: number; initialA?: number; initialB?: number } = $props();

  let nText = $state(String(initialN));
  let aText = $state(String(initialA));
  let bText = $state(String(initialB));
  let op: "+" | "×" = $state("+");

  const nRes = $derived(validateModulus(nText));
  const aRes = $derived(validateOperand(aText));
  const bRes = $derived(validateOperand(bText));
  const error = $derived(!nRes.ok ? nRes.reason : !aRes.ok ? `a：${aRes.reason}` : !bRes.ok ? `b：${bRes.reason}` : "");

  const calc = $derived.by(() => {
    if (!nRes.ok || !aRes.ok || !bRes.ok) return null;
    const n = nRes.n, a = aRes.v, b = bRes.v;
    const raw = op === "+" ? a + b : a * b;
    const r = mod(raw, n);
    const q = (raw - r) / n;
    return { n, a, b, raw, r, q, ar: mod(a, n), br: mod(b, n) };
  });

  // 钟面几何：0 在正上方，顺时针。
  const R = 120, C = 150;
  const nNum = $derived(nRes.ok ? Number(nRes.n) : 12);
  const pos = (k: number, rad = R) => {
    const t = (2 * Math.PI * k) / nNum - Math.PI / 2;
    return { x: C + rad * Math.cos(t), y: C + rad * Math.sin(t) };
  };
  const labelEvery = $derived(nNum <= 24 ? 1 : nNum <= 60 ? 5 : Math.ceil(nNum / 12));
  const ticks = $derived(nNum <= 120 ? Array.from({ length: nNum }, (_, k) => k) : []);

  const tex = (s: string) => katex.renderToString(s, { throwOnError: false });
  const sym = $derived(op === "+" ? "+" : "\\times");
  const eq = $derived(
    calc
      ? tex(`${calc.a} ${sym} ${calc.b} = ${calc.raw} = ${calc.q} \\cdot ${calc.n} + ${calc.r}`) +
        "<br>" +
        tex(`\\Rightarrow\\ ${calc.a} ${sym} ${calc.b} \\equiv ${calc.r} \\pmod{${calc.n}}`)
      : "",
  );
  const shortcut = $derived(
    calc
      ? tex(`(${calc.a} \\bmod ${calc.n}) ${sym} (${calc.b} \\bmod ${calc.n}) = ${calc.ar} ${sym} ${calc.br} = ${op === "+" ? calc.ar + calc.br : calc.ar * calc.br} \\equiv ${calc.r}`)
      : "",
  );
</script>

<div class="mc">
  <div class="mc-controls">
    <label>a <input type="text" inputmode="numeric" bind:value={aText} size="6" /></label>
    <span class="mc-ops" role="group" aria-label="运算">
      <button type="button" aria-pressed={op === "+"} onclick={() => (op = "+")}>+</button>
      <button type="button" aria-pressed={op === "×"} onclick={() => (op = "×")}>×</button>
    </span>
    <label>b <input type="text" inputmode="numeric" bind:value={bText} size="6" /></label>
    <label>模数 n <input type="text" inputmode="numeric" bind:value={nText} size="5" /></label>
  </div>

  {#if error}
    <p class="kb-error" role="alert">{error}</p>
  {/if}

  <div class="mc-main">
    <svg viewBox="0 0 300 300" role="img" aria-label={calc ? `模 ${calc.n} 的钟面，结果是 ${calc.r}` : "模运算钟面"}>
      <circle cx={C} cy={C} r={R} class="rim" />
      {#each ticks as k}
        {@const p = pos(k)}
        {@const lp = pos(k, R + 16)}
        <circle cx={p.x} cy={p.y} r={nNum <= 60 ? 2.5 : 1.2} class="tick" />
        {#if k % labelEvery === 0}
          <text x={lp.x} y={lp.y} class="lbl">{k}</text>
        {/if}
      {/each}
      {#if calc}
        {@const pa = pos(Number(calc.ar), R - 26)}
        {@const pr = pos(Number(calc.r))}
        <line x1={C} y1={C} x2={pa.x} y2={pa.y} class="hand-a" />
        <line x1={C} y1={C} x2={pr.x} y2={pr.y} class="hand-r" />
        <circle cx={pr.x} cy={pr.y} r="7" class="dot-r" />
        <circle cx={C} cy={C} r="3.5" class="hub" />
      {/if}
    </svg>

    {#if calc}
      <div class="mc-explain">
        <p class="mc-k">先算出普通结果，再除以 n 取余数：</p>
        <div class="mc-eq">{@html eq}</div>
        <p class="mc-k">也可以先各自取余再算，结果一样（上面刚证明过）：</p>
        <div class="mc-eq">{@html shortcut}</div>
        <p class="mc-legend"><span class="sw a"></span>a 在钟面上的位置　<span class="sw r"></span>结果</p>
      </div>
    {/if}
  </div>
</div>

<style>
  .mc-controls { display: flex; flex-wrap: wrap; gap: 0.6em 1.2em; align-items: center; }
  .mc-controls label { display: inline-flex; gap: 0.45em; align-items: center; color: var(--sl-color-gray-2); }
  .mc-ops { display: inline-flex; gap: 0.3em; }
  .mc-main { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 1.4em; align-items: center; margin-top: 1em; }
  @media (max-width: 40rem) { .mc-main { grid-template-columns: 1fr; } svg { max-width: 300px; margin: 0 auto; } }
  svg { width: 100%; height: auto; display: block; }
  .rim { fill: none; stroke: var(--sl-color-gray-5); stroke-width: 1.5; }
  .tick { fill: var(--sl-color-gray-4); }
  .lbl { fill: var(--sl-color-gray-3); font-size: 11px; text-anchor: middle; dominant-baseline: middle; font-family: var(--sl-font-mono); }
  .hand-a { stroke: var(--kb-def); stroke-width: 3; stroke-linecap: round; }
  .hand-r { stroke: var(--kb-chain); stroke-width: 3; stroke-linecap: round; }
  .dot-r { fill: var(--kb-chain); }
  .hub { fill: var(--sl-color-white); }
  .mc-explain { min-width: 0; }
  .mc-k { margin: 0.4em 0 0.2em; font-size: 0.9em; color: var(--sl-color-gray-3); }
  .mc-eq { overflow-x: auto; line-height: 2.1; }
  .mc-legend { margin-top: 0.8em; font-size: 0.85em; color: var(--sl-color-gray-3); }
  .sw { display: inline-block; width: 0.9em; height: 3px; vertical-align: middle; margin-right: 0.3em; }
  .sw.a { background: var(--kb-def); }
  .sw.r { background: var(--kb-chain); margin-left: 0.8em; }
</style>
