<script lang="ts">
  import { simulateCoins, stats, theoryMean, basketLossRate, viewNote, basketNote, histogram, meanRange, rangeNote, fromInputs, top1Note, barWidth, validateTail, DEFAULT_TAIL, TOP, type TailParams } from "./longtail";
  import { parseNum as parseRaw } from "../margin/margin";
  const parse = (t: string, max: number, name: string, eg: string) => {
    const r = parseRaw(t, 0, max, name);
    return r.ok ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };
  let nT = $state(String(DEFAULT_TAIL.n)), runT = $state("1"), aliveT = $state("2"), kT = $state("10");
  let alpha = $state(DEFAULT_TAIL.alpha);
  const ps = $derived([parse(nT, 1e9, "币的数量", "1000"), parse(aliveT, 1e9, "存活率", "2"), parse(kT, 1e9, "每次买几个币", "10"), parse(runT, 1e12, "随机编号", "7")]);
  const bad = $derived(ps.find((x) => !x.ok));
  const v = $derived(ps.map((x) => (x.ok ? x.value : 0)));
  const params = $derived<TailParams>(fromInputs({ n: v[0], alivePct: v[1], basket: v[2], run: v[3], alpha }));
  const err = $derived(bad && !bad.ok ? bad.error : validateTail(params));
  const coins = $derived(err ? [] : simulateCoins(params));
  const s = $derived(err ? null : stats(coins));
  const h = $derived(err ? [] : histogram(coins));
  const top = $derived(Math.max(1, ...h.map((b) => b.count)));
  const loss = $derived(err ? 0 : basketLossRate(params));
  const range = $derived(err ? { lo: 0, hi: 0 } : meanRange(params));
  const y2 = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function next() { runT = String(((ps[3].ok && Number.isInteger(v[3]) ? v[3] : 0) + 1) % 1_000_001); }
</script>

<div class="lt">
  <div class="lt-ctl">
    <label>币的数量<input type="text" inputmode="numeric" bind:value={nT} aria-invalid={!ps[0].ok} /></label>
    <label>存活率（%）<input type="text" inputmode="decimal" bind:value={aliveT} aria-invalid={!ps[1].ok} /></label>
    <label>每次买几个币<input type="text" inputmode="numeric" bind:value={kT} aria-invalid={!ps[2].ok} /></label>
    <label>随机编号<input type="text" inputmode="numeric" bind:value={runT} aria-invalid={!ps[3].ok} /></label>
    <button type="button" onclick={next}>换一批币</button>
    <label class="wide">尾部指数 α ＝ {alpha.toFixed(1)}（越小，暴涨越夸张）<input type="range" min="1.1" max="3" step="0.1" bind:value={alpha} /></label>
  </div>
  {#if err || !s}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <table>
      <thead><tr><th>你看的是哪些币</th><th class="num">个数</th><th class="num">每投 1 元，平均剩</th></tr></thead>
      <tbody>
        <tr class="all"><td>全部的币</td><td class="num">{s.n.toLocaleString("en-US")}</td><td class="num" class:neg={s.mean < 1}>{y2(s.mean)}</td></tr>
        <tr><td>正中间的那个（中位数）</td><td class="num">—</td><td class="num" class:neg={s.median < 1}>{y2(s.median)}</td></tr>
        <tr><td>只看还活着的</td><td class="num">{s.aliveCount.toLocaleString("en-US")}</td><td class="num">{s.aliveMean === null ? "没有数据" : y2(s.aliveMean)}</td></tr>
        <tr><td>只看涨幅榜前 {TOP}</td><td class="num">{TOP}</td><td class="num">{y2(s.topMean)}</td></tr>
      </tbody>
    </table>
    <p class="lt-res" aria-live="polite">{viewNote(s)}</p>
    <div class="lt-h" role="img" aria-label="各档结局的币数，条长是对数刻度">
      {#each h as b}<div class="r"><span class="t">{b.label}</span><span class="b"><i class:good={b.lo >= 1} style={`width:${barWidth(b.count, top)}%`}></i></span><span class="c">{b.count.toLocaleString("en-US")}</span></div>{/each}
    </div>
    <p class="lt-cap">每投 1 元最后剩多少元，各档有几个币。条长是对数刻度，否则右边几档细得看不见。{top1Note(s)}</p>
    <ul>
      <li>{basketNote(params.basket, loss)}</li>
      <li>{rangeNote(range, theoryMean(params))}</li>
    </ul>
  {/if}
  <p class="lt-foot">示意模型，不是对真实市场的拟合：死掉的币剩 0–10%，活下来的倍数服从帕累托分布（最少 1 倍）。随机编号只决定“抽到哪一批”，同一编号每次结果相同，和钱包无关。</p>
</div>

<style>
  .lt-ctl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.5em 0.8em; margin-bottom: 0.6em; }
  .lt-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .lt-ctl input[type="text"] { width: 6.5em; font-family: var(--sl-font-mono); }
  .lt-ctl .wide { flex: 1 1 14em; max-width: 22em; }
  .lt-ctl input[type="range"] { width: 100%; accent-color: var(--kb-chain); }
  .lt button { font-size: 0.8em; padding: 0.35em 0.9em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .lt table { width: 100%; max-width: 34em; border-collapse: collapse; font-size: 0.84em; display: table; margin: 0; }
  .lt th, .lt td { padding: 0.25em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); }
  .lt th { color: var(--sl-color-gray-3); font-weight: 600; }
  .lt .num { text-align: right; font-family: var(--sl-font-mono); }
  .lt th.num { font-family: inherit; }
  .lt .all td { color: var(--sl-color-white); font-weight: 600; }
  .lt td.neg { color: var(--kb-warn); }
  .lt-res { margin: 0.5em 0; padding: 0.4em 0.65em; border-left: 3px solid var(--kb-chain); font-size: 0.86em; color: var(--sl-color-white); }
  .lt-h { max-width: 34em; }
  .r { display: flex; align-items: center; gap: 0.5em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .r .t { width: 6em; text-align: right; flex: none; }
  .r .b { flex: 1; height: 0.75em; }
  .r .b i { display: block; height: 100%; background: var(--kb-warn); border-radius: 2px; }
  .r .b i.good { background: var(--kb-def); }
  .r .c { width: 4em; flex: none; font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .lt-cap, .lt-foot { margin: 0.35em 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
  .lt ul { margin: 0.3em 0; padding-left: 1.2em; font-size: 0.84em; color: var(--sl-color-gray-1); }
</style>
