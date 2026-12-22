<script lang="ts">
  import { simulate, binMarkets, brier, decompose, biasNote, noiseNote, validateCalib, DEFAULT_CALIB, type CalibParams } from "./calibration";
  import { parseNum as parseRaw } from "../margin/margin";
  import CalibChart from "./CalibChart.svelte";
  const parse = (t: string, min: number, max: number, name: string, eg: string) => {
    const r = parseRaw(t, min, max, name);
    return r.ok ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };
  const SCEN = [
    { id: "ok", label: "完美校准", k: 1, noise: 0 },
    { id: "long", label: "长尾偏差", k: 0.6, noise: 0 },
    { id: "ext", label: "价格太极端", k: 1.8, noise: 0 },
    { id: "noisy", label: "没偏差但有噪声", k: 1, noise: 1 },
  ];
  let k = $state(1), noise = $state(0);
  let nText = $state("200"), runText = $state("1");
  const pN = $derived(parse(nText, 10, 20_000, "市场个数", "200"));
  const pR = $derived(parse(runText, 0, 1_000_000, "随机编号", "7"));
  const params = $derived<CalibParams>({ ...DEFAULT_CALIB, k, noise, n: pN.ok ? pN.value : 200, run: pR.ok ? pR.value : 1 });
  const err = $derived(!pN.ok ? pN.error : !pR.ok ? pR.error : validateCalib(params));
  const obs = $derived(err ? [] : simulate(params));
  const bins = $derived(binMarkets(obs, params.bins));
  const note = $derived(biasNote(bins));
  const d = $derived(err ? null : decompose(obs, params.bins));
  const score = $derived(err ? 0 : brier(obs));
  const floor = $derived(obs.length ? obs.reduce((s, o) => s + o.p * (1 - o.p), 0) / obs.length : 0);
  const gap = $derived(obs.length ? obs.reduce((s, o) => s + (o.price - o.p) ** 2, 0) / obs.length : 0);
  const perfect = $derived(err ? 0 : brier(simulate({ ...params, k: 1, noise: 0 })));
  const scen = $derived(SCEN.find((s) => s.k === k && s.noise === noise)?.id ?? "");
  function next() { runText = String(((pR.ok && Number.isInteger(pR.value) ? pR.value : 0) + 1) % 1_000_001); }
  const f = (x: number) => x.toFixed(4);
</script>

<div class="cl">
  <div class="cl-row" role="group" aria-label="情景">
    {#each SCEN as s}<button type="button" class:on={scen === s.id} aria-pressed={scen === s.id} onclick={() => { k = s.k; noise = s.noise; }}>{s.label}</button>{/each}
  </div>
  <div class="cl-ctl">
    <label class="wide">偏差系数 k ＝ {k.toFixed(2)}<input type="range" min="0.2" max="3" step="0.05" bind:value={k} /></label>
    <label class="wide">噪声 ＝ {noise.toFixed(2)}<input type="range" min="0" max="2" step="0.05" bind:value={noise} /></label>
    <label>市场个数<input type="text" inputmode="numeric" bind:value={nText} aria-invalid={!pN.ok} /></label>
    <label>随机编号<input type="text" inputmode="numeric" bind:value={runText} aria-invalid={!pR.ok} /></label>
    <button type="button" class="go" onclick={next}>换一批市场</button>
  </div>
  <div class="cl-row"><span class="cl-lab">样本大小</span>{#each ["50", "200", "1000", "10000"] as t}<button type="button" class:on={nText === t} onclick={() => (nText = t)}>{t}</button>{/each}</div>
  {#if err || !d}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="cl-grid">
      <CalibChart {bins} label="模拟市场的校准图：每个点是一个价格区间，竖线是 95% 误差条，虚线对角线表示完美校准" />
      <div class="cl-out">
        <div class="ln hl"><span>这批的 Brier 分数</span><b>{f(score)}</b></div>
        <div class="ln"><span>同一批，若价格 ＝ 真实概率</span><b>{f(perfect)}</b></div>
        <hr />
        <div class="ln"><span>理论平均：事件本身的 p(1−p)</span><b>{f(floor)}</b></div>
        <div class="ln"><span>＋ 价格偏离 (价格−p)²</span><b>{f(gap)}</b></div>
        <div class="ln"><span>＝ 理论上的 Brier 分数</span><b>{f(floor + gap)}</b></div>
        <hr />
        <div class="ln"><span>可靠度（越小越好）</span><b>{f(d.reliability)}</b></div>
        <div class="ln"><span>分辨度（越大越好）</span><b>{f(d.resolution)}</b></div>
        <div class="ln"><span>不确定度（事件本身）</span><b>{f(d.uncertainty)}</b></div>
      </div>
    </div>
    <p class="cl-res" aria-live="polite">{note.text}{noiseNote(params, note.kind)}{#if params.n < 100}{" "}每格平均只有 {(params.n / params.bins).toFixed(0)} 个市场，误差条很长：样本这么小，图看着歪也说明不了什么。{/if}</p>
  {/if}
  <p class="cl-foot">模拟：真实概率在 2% 到 98% 之间均匀抽取；对数赔率乘以 k、再加正态噪声，就是价格；结果按真实概率掷出。随机编号只决定“抽到哪一批”，同一编号每次结果相同，和钱包无关。误差条是 95% 的 Wilson 区间；红色表示误差条没盖住对角线。</p>
</div>

<style>
  .cl-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.5em; }
  .cl-lab { font-size: 0.8em; color: var(--sl-color-gray-2); }
  .cl button { font-size: 0.8em; padding: 0.25em 0.65em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .cl button.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-white); }
  .cl button.go { align-self: flex-end; padding: 0.4em 1em; }
  .cl-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.5em; }
  .cl-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .cl-ctl .wide { flex: 1 1 10em; min-width: 9em; max-width: 15em; }
  .cl-ctl input[type="text"] { width: 6em; font-family: var(--sl-font-mono); }
  .cl-ctl input[type="range"] { width: 100%; accent-color: var(--kb-chain); }
  .cl-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .cl-grid :global(svg) { flex: 1 1 16em; min-width: 0; }
  .cl-out { flex: 1 1 15em; min-width: 0; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .ln { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1em 0.6em; font-size: 0.82em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .ln b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ln.hl b { color: var(--kb-chain); }
  hr { border: 0; border-top: 1px solid var(--sl-color-gray-5); margin: 0.35em 0; }
  .cl-res { margin: 0.5em 0 0; font-size: 0.86em; color: var(--sl-color-gray-1); }
  .cl-foot { margin: 0.4em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
