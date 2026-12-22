<script lang="ts">
  import { parseNum } from "../margin/margin";
  import { dist, solve, notes, lossShare, validate, DEFAULTS, MAX_N, type Params } from "./spreadrisk";
  let n = $state(DEFAULTS.n), shared = $state(0), pT = $state("5"), mT = $state("10000");
  const pp = $derived(parseNum(pT, 0, 100, "出事概率")), pm = $derived(parseNum(mT, 1, 1e9, "本金"));
  const bad = $derived(!pp.ok ? pp.error : !pm.ok ? pm.error : null);
  const x = $derived<Params>({ n, p: pp.ok ? pp.value / 100 : 0, money: pm.ok ? pm.value : 1, shared: shared / 100 });
  const err = $derived(bad ?? validate(x));
  const d = $derived(err ? [] : dist(x));
  const r = $derived(err ? null : solve(x));
  const top = $derived(Math.max(...d, 1e-9));
  const show = (v: number) => (v >= 0.0005 ? `${(v * 100).toFixed(1)}%` : v > 1e-12 ? "<0.1%" : "0%");
  const rows = $derived(d.map((q, k) => ({ k, q })).filter((y) => y.k <= 5 || y.k === n || y.q >= 0.0005));
</script>

<div class="sr">
  <div class="ctl">
    <label class="w">放进几个协议：{n}<input type="range" min="1" max={MAX_N} step="1" bind:value={n} /></label>
    <label>每个协议一年内出事的概率（%）<input type="text" inputmode="decimal" bind:value={pT} aria-invalid={!pp.ok} /></label>
    <label>总共多少钱（元）<input type="text" inputmode="numeric" bind:value={mT} aria-invalid={!pm.ok} /></label>
    <label class="w">风险里有多少是大家共同的：{shared}%<input type="range" min="0" max="100" step="10" bind:value={shared} /></label>
  </div>
  {#if err || !r}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div role="img" aria-label="一年内有几个协议出事，各自的概率">
      {#each rows as y}
        <div class="r"><span class="t">{y.k} 个出事</span><span class="b"><i class:z={y.k === 0} class:h={y.k > 0 && 2 * y.k >= n} style={`width:${(y.q / top) * 100}%`}></i></span><span class="c">{show(y.q)}</span><span class="l">{lossShare(y.k, n)}</span></div>
      {/each}
    </div>
    <p class="key">蓝：没有出事　橙：亏掉不到一半　红：亏掉一半或更多。最右边是亏掉本金的比例。</p>
    <ul aria-live="polite">{#each notes(x) as t}<li>{t}</li>{/each}</ul>
  {/if}
  <p class="ft">概率是你自己填的假设，不是对任何协议的估计。“出事”按那一份全部亏光算。“共同风险”指一出事就全体一起出事的部分，例如同一条链、同一座桥、同一个稳定币、同一把钥匙。</p>
</div>

<style>
  .ctl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.6em 1.1em; margin-bottom: 0.7em; }
  .ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ctl .w { flex: 1 1 14em; }
  .ctl input[type="text"] { width: 9em; }
  .ctl input[type="range"] { width: 100%; accent-color: var(--kb-chain); }
  .r { display: grid; grid-template-columns: 5em minmax(0, 1fr) 3.8em 4.4em; gap: 0.5em; align-items: center; font-size: 0.82em; padding: 0.14em 0; color: var(--sl-color-gray-1); }
  .b { height: 0.85em; background: var(--kb-surface-2); border-radius: 2px; }
  .b i { display: block; height: 100%; background: var(--kb-chain); border-radius: 2px; }
  .b i.z { background: var(--kb-def); }
  .b i.h { background: var(--kb-warn); }
  .c, .l { text-align: right; font-variant-numeric: tabular-nums; }
  .l { color: var(--sl-color-gray-3); }
  .sr p { margin: 0.4em 0 0; }
  .sr .key, .sr .ft { font-size: 0.77em; color: var(--sl-color-gray-3); }
  .sr ul { margin: 0.6em 0 0; padding: 0.45em 0.7em 0.45em 1.7em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.87em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .sr li { margin: 0; }
</style>
