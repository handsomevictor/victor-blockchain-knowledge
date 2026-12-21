<script lang="ts">
  import { parseEuclidInput, extendedEuclid } from "./euclid";

  let { initialA = "7", initialN = "40" }: { initialA?: string; initialN?: string } = $props();

  let aText = $state(initialA);
  let nText = $state(initialN);
  let shown = $state(1);

  const input = $derived(parseEuclidInput(aText, nText));
  const res = $derived(input.ok ? extendedEuclid(input.a, input.n) : null);

  // 帧：每个除法步骤一帧，（若 gcd = 1）每行回代一帧，最后结论一帧。
  const m = $derived(res ? res.steps.length : 0);
  const nb = $derived(res && res.gcd === 1n ? Math.max(res.back.length, 1) : 0);
  const total = $derived(res ? m + nb + 1 : 0);
  const k = $derived(Math.min(shown, total));
  const divShown = $derived(Math.min(k, m));
  const backShown = $derived(Math.max(0, Math.min(k - m, nb)));
  const finalShown = $derived(res !== null && k >= total);

  $effect(() => { void aText; void nText; shown = 1; });

  const MINUS = "−";
  const num = (v: bigint) => (v < 0n ? `(${MINUS}${-v})` : `${v}`);
  const plain = (v: bigint) => (v < 0n ? `${MINUS}${-v}` : `${v}`);

  const presets = [
    { a: "7", n: "40", label: "7 模 40" },
    { a: "3", n: "7", label: "3 模 7" },
    { a: "6", n: "9", label: "6 模 9（没有逆元）" },
    { a: "104337680126063932214876885506702502363607019564348313138977257186921065314264", n: "115792089237316195423570985008687907853269984665640564039457584007908834671663", label: "模比特币的 p（78 位）" },
  ];
  function preset(p: { a: string; n: string }) { aText = p.a; nText = p.n; }
</script>

<div class="eu">
  <div class="eu-controls">
    <label>a <input type="text" bind:value={aText} size="10" aria-label="a" /></label>
    <label>模数 n <input type="text" bind:value={nText} size="10" aria-label="模数 n" /></label>
  </div>
  <div class="eu-presets" role="group" aria-label="例子">
    <span class="eu-k">例子：</span>
    {#each presets as p}
      <button type="button" aria-pressed={aText === p.a && nText === p.n} onclick={() => preset(p)}>{p.label}</button>
    {/each}
  </div>

  {#if !input.ok}
    <p class="kb-error" role="alert">{input.reason}</p>
  {:else if res}
    <div class="eu-nav">
      <button type="button" onclick={() => (shown = Math.max(1, k - 1))} disabled={k <= 1}>上一步</button>
      <button type="button" onclick={() => (shown = k + 1)} disabled={k >= total}>下一步</button>
      <button type="button" onclick={() => (shown = total)} disabled={k >= total}>全部显示</button>
      <span class="eu-status" aria-live="polite">第 {k} / {total} 步</span>
    </div>

    {#if input.a !== res.aRed}
      <p class="eu-note">先把 a 换成它的余数：{plain(input.a)} mod {res.n} = {res.aRed}。下面用 {res.aRed} 来算。</p>
    {/if}

    <h4 class="eu-h">第一阶段：辗转相除，求 gcd({res.n}, {res.aRed})</h4>
    {#if m === 0}
      <p class="eu-note">a 是 n 的倍数，余数为 0。gcd(n, 0) = n = {res.n}，一步都不用除。</p>
    {:else}
      <ol class="eu-rows">
        {#each res.steps.slice(0, divShown) as s, i}
          <li class:cur={k === i + 1} class:zero={s.r === 0n}>
            <span class="eu-no">第 {i + 1} 步</span>
            <span class="eu-eq"><b>{s.a}</b> = <span class="q">{s.q}</span> × <b>{s.b}</b> + <span class="r">{s.r}</span></span>
          </li>
        {/each}
      </ol>
      {#if divShown === m}
        <p class="eu-note">余数变成 0，停。最后一个除数就是 <b>gcd = {res.gcd}</b>。</p>
      {/if}
    {/if}

    {#if res.gcd === 1n && backShown > 0}
      <h4 class="eu-h">第二阶段：回代，把 1 写成 n 和 a 的组合</h4>
      <ol class="eu-rows">
        {#if res.back.length === 0}
          <li class:cur={k === m + 1}>
            <span class="eu-no">直接</span>
            <span class="eu-eq">1 = 0 × {res.n} + 1 × {res.aRed}</span>
          </li>
        {:else}
          {#each res.back.slice(0, backShown) as b, i}
            {@const s = res.steps[b.j]}
            <li class:cur={k === m + i + 1}>
              <span class="eu-no">{i === 0 ? `第 ${b.j + 1} 步移项` : `代入第 ${b.j + 1} 步`}</span>
              <span class="eu-eq">1 = {plain(b.x)} × <b>{b.lo}</b> + {num(b.y)} × <b>{b.hi}</b></span>
              <span class="eu-why">{s.r} = {s.a} − {s.q} × {s.b}</span>
            </li>
          {/each}
        {/if}
      </ol>
    {/if}

    {#if finalShown}
      <div class="eu-final" class:ok={res.inverse !== null} class:bad={res.inverse === null} role="status">
        {#if res.inverse !== null}
          <p>最后一行是 1 = {plain(res.x)} × n + {num(res.y)} × a。两边对 n 取余，n 的倍数消失：{num(res.y)} × a ≡ 1。</p>
          <p class="eu-ans">所以 {res.aRed}<sup>−1</sup> ≡ {plain(res.y)} mod {res.n} = <b>{res.inverse}</b></p>
          <p class="eu-check">验算：{res.aRed} × {res.inverse} = {res.aRed * res.inverse} = {(res.aRed * res.inverse) / res.n} × {res.n} + {(res.aRed * res.inverse) % res.n} ✓</p>
        {:else}
          <p>gcd = {res.gcd} ≠ 1，所以 <b>{res.aRed} 在模 {res.n} 下没有逆元</b>。</p>
          <p class="eu-check">原因：{res.aRed} 和 {res.n} 都是 {res.gcd} 的倍数，{res.aRed} × x 减去任意个 {res.n}，结果还是 {res.gcd} 的倍数，永远凑不出 1。</p>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .eu-controls { display: flex; flex-wrap: wrap; gap: 0.6em 1.2em; align-items: center; }
  .eu-controls label { display: inline-flex; gap: 0.45em; align-items: center; color: var(--sl-color-gray-2); min-width: 0; }
  .eu-controls input { min-width: 0; max-width: 14em; }
  .eu-presets { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; margin-top: 0.7em; }
  .eu-k { font-size: 0.88em; color: var(--sl-color-gray-3); }
  .eu-presets button { font-size: 0.82em; }
  .eu-nav { display: flex; flex-wrap: wrap; gap: 0.4em 0.6em; align-items: center; margin-top: 0.9em; }
  .eu-nav button:disabled { opacity: 0.45; cursor: default; }
  .eu-status { font-family: var(--sl-font-mono); font-size: 0.85em; color: var(--sl-color-gray-3); }
  .eu-note { font-size: 0.9em; color: var(--sl-color-gray-2); margin: 0.6em 0 0; overflow-wrap: anywhere; }
  .eu-h { margin: 1em 0 0.3em; font-size: 0.95em; color: var(--sl-color-white); }
  .eu-rows { list-style: none; margin: 0; padding: 0; max-height: 24em; overflow-y: auto; }
  .eu-rows li {
    display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: 0.1em 0.6em; align-items: baseline;
    padding: 0.3em 0.5em; margin: 0.2em 0; border-left: 3px solid var(--sl-color-gray-5); background: var(--kb-surface);
    font-size: 0.9em;
  }
  .eu-rows li.cur { border-left-color: var(--kb-chain); }
  .eu-rows li.zero .r { color: var(--sl-color-gray-3); }
  .eu-no { color: var(--sl-color-gray-3); font-size: 0.88em; }
  .eu-eq { font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .eu-eq b { color: var(--kb-def); font-weight: 600; }
  .eu-eq .q { color: var(--sl-color-gray-2); }
  .eu-eq .r { color: var(--kb-chain); font-weight: 600; }
  .eu-why { grid-column: 2; font-family: var(--sl-font-mono); font-size: 0.85em; color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
  .eu-final { margin-top: 1em; padding: 0.6em 0.9em; border-radius: 6px; border: 1px solid var(--sl-color-gray-5); font-size: 0.92em; overflow-wrap: anywhere; }
  .eu-final.ok { border-color: var(--kb-def); background: var(--kb-def-bg); }
  .eu-final.bad { border-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .eu-final p { margin: 0.25em 0; color: var(--sl-color-white); }
  .eu-ans { font-family: var(--sl-font-mono); font-size: 1.05em; }
  .eu-ans b { color: var(--kb-chain); }
  .eu-check { color: var(--sl-color-gray-2) !important; font-family: var(--sl-font-mono); font-size: 0.88em; }
</style>
