<script lang="ts">
  import { nakamotoP, exactP, catchUpFromBehind, monteCarlo, minConfirmations, validateInputs, MAX_Z } from "./catchup";

  let { initialQ = 0.1, initialZ = 6 }: { initialQ?: number; initialZ?: number } = $props();

  let qText = $state(String(initialQ));
  let zText = $state(String(initialZ));
  const num = (t: string) => (t.trim() === "" ? Number.NaN : Number(t));
  const q = $derived(num(qText));
  const z = $derived(num(zText));
  const err = $derived(validateInputs(q, z));

  const pW = $derived(err ? 0 : nakamotoP(q, z));
  const pE = $derived(err ? 0 : exactP(q, z));
  const pC = $derived(err ? 0 : catchUpFromBehind(q, z));

  const fmtP = (p: number) => {
    if (p >= 1) return "1（必然成功）";
    if (p === 0) return "0";
    if (p >= 0.001) return `${(p * 100).toPrecision(3)}%`;
    const e = Math.floor(Math.log10(p));
    return `${(p / 10 ** e).toFixed(2)} × 10<sup>${e}</sup>`;
  };
  const oneIn = (p: number) => (p > 0 && p < 0.5 ? `约 ${Math.round(1 / p).toLocaleString("en-US")} 次里成功 1 次` : "");

  // ---- 蒙特卡洛（分批运行，不卡页面）----
  const TRIALS = 10000;
  let mc: { q: number; z: number; done: number; succ: number } | null = $state(null);
  let mcRunning = $state(false);
  let token = 0;
  function runMC() {
    if (err) return;
    const my = ++token;
    const qq = q, zz = z;
    const seed0 = Math.floor(Math.random() * 1e9);
    mc = { q: qq, z: zz, done: 0, succ: 0 };
    mcRunning = true;
    let i = 0;
    const tick = () => {
      if (my !== token || !mc) return;
      const t0 = performance.now();
      while (mc.done < TRIALS && performance.now() - t0 < 14) {
        const n = Math.min(200, TRIALS - mc.done);
        const r = monteCarlo(qq, zz, n, seed0 + i++, 80, 10_000);
        mc.done += r.trials;
        mc.succ += r.successes;
      }
      mc = { ...mc };
      if (mc.done < TRIALS) setTimeout(tick, 0);
      else mcRunning = false;
    };
    setTimeout(tick, 0);
  }
  $effect(() => { void q; void z; token++; mc = null; mcRunning = false; });
  $effect(() => () => { token++; });

  // ---- 图：对数纵轴 ----
  const W = 320, H = 160, L = 38, R = 10, T = 8, B = 26;
  const pw = W - L - R, ph = H - T - B;
  const LOGMIN = -12;
  const yOf = (p: number) => {
    const lg = p <= 0 ? LOGMIN : Math.max(LOGMIN, Math.log10(p));
    return T + (lg / LOGMIN) * ph;
  };
  const yTicks = [0, -3, -6, -9, -12];
  const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  const sup = (n: number) => String(n).replace(/[-\d]/g, (c) => SUP[c]);

  // 图 1：固定 q，横轴 z
  const zMax = $derived(err ? 12 : Math.max(10, Math.min(MAX_Z, Math.ceil(z * 1.6))));
  const xz = (k: number) => L + (k / zMax) * pw;
  const lineZ = (f: (q: number, z: number) => number) => {
    if (err) return "";
    const pts: string[] = [];
    const step = Math.max(1, Math.ceil(zMax / 120));
    for (let k = 0; k <= zMax; k += step) pts.push(`${xz(k).toFixed(1)},${yOf(f(q, k)).toFixed(1)}`);
    return pts.join(" ");
  };
  const zTicks = $derived.by(() => {
    const step = zMax <= 12 ? 2 : zMax <= 30 ? 5 : zMax <= 120 ? 20 : 100;
    const out: number[] = [];
    for (let k = 0; k <= zMax; k += step) out.push(k);
    return out;
  });

  // 图 2：固定 z，横轴 q ∈ [0, 0.6]
  const QMAX = 0.6;
  const xq = (v: number) => L + (v / QMAX) * pw;
  const lineQ = (f: (q: number, z: number) => number) => {
    if (err) return "";
    const pts: string[] = [];
    for (let i = 0; i <= 120; i++) {
      const v = (i / 120) * QMAX;
      pts.push(`${xq(v).toFixed(1)},${yOf(f(v, z)).toFixed(1)}`);
    }
    return pts.join(" ");
  };
  const qTicks = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];

  const TABLE_Q = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45];
  const table = TABLE_Q.map((v) => ({ q: v, w: minConfirmations(v, 0.001, nakamotoP), e: minConfirmations(v, 0.001, exactP) }));
</script>

<div class="cu">
  <div class="cu-ctl">
    <label>
      <span>攻击者算力占比 q：<b>{Number.isFinite(q) ? `${(q * 100).toFixed(0)}%` : "?"}</b></span>
      <span class="cu-row">
        <input type="range" min="0" max="0.6" step="0.01" value={Number.isFinite(q) ? q : 0.1} oninput={(e) => (qText = e.currentTarget.value)} aria-label="攻击者算力占比（滑块）" />
        <input type="number" min="0" max="0.99" step="0.01" value={qText} oninput={(e) => (qText = e.currentTarget.value)} aria-label="攻击者算力占比 q" />
      </span>
    </label>
    <label>
      <span>商家等的确认数 z：<b>{Number.isFinite(z) ? z : "?"}</b></span>
      <span class="cu-row">
        <input type="range" min="1" max="60" step="1" value={Number.isFinite(z) ? Math.min(60, z) : 6} oninput={(e) => (zText = e.currentTarget.value)} aria-label="确认数（滑块）" />
        <input type="number" min="1" max={MAX_Z} step="1" value={zText} oninput={(e) => (zText = e.currentTarget.value)} aria-label="确认数 z" />
      </span>
    </label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <table class="cu-res">
      <tbody>
        <tr><th>白皮书公式（泊松近似）</th><td class="w">{@html fmtP(pW)}</td></tr>
        <tr><th>精确公式（负二项分布）</th><td class="e">{@html fmtP(pE)}</td></tr>
        <tr><th>只看“落后 z 块再追平”(q/p)<sup>z</sup></th><td>{@html fmtP(pC)}</td></tr>
      </tbody>
    </table>
    {#if q >= 0.5}
      <p class="cu-warn">q ≥ 50%：攻击者出块比诚实网络还快，<b>无论等多少个确认，迟早都能追上</b>。确认数只决定他要追多久，挡不住他。</p>
    {:else}
      <p class="cu-k">按精确公式，这样的攻击{oneIn(pE)}。确认数每加 1，概率大约再乘以一个小于 1 的数（指数下降）。</p>
    {/if}

    <div class="cu-mc">
      <button type="button" onclick={runMC} disabled={mcRunning}>蒙特卡洛：真的模拟 {TRIALS.toLocaleString("en-US")} 次比赛</button>
      {#if mc}
        <p aria-live="polite">
          {mcRunning ? "模拟中……" : "完成："}{mc.done.toLocaleString("en-US")} 次里攻击者成功 <b>{mc.succ.toLocaleString("en-US")}</b> 次 = <b>{((mc.succ / Math.max(1, mc.done)) * 100).toFixed(2)}%</b>
          {#if !mcRunning}
            {#if mc.succ === 0}（一次都没成功：说明概率远小于 1/{TRIALS.toLocaleString("en-US")}，要靠公式才算得出来）
            {:else if mc.q >= 0.5}（每次最多再比 1 万个区块；不限时长的话会是 100%）
            {:else}（精确公式给的是 {@html fmtP(pE)}，差别来自随机误差）{/if}
          {/if}
        </p>
      {/if}
    </div>

    <div class="cu-figs">
      <figure>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`攻击者占 ${(q * 100).toFixed(0)}% 算力时，成功概率随确认数的变化（对数纵轴）`}>
          {#each yTicks as t}
            <line x1={L} x2={W - R} y1={yOf(10 ** t)} y2={yOf(10 ** t)} class="grid" />
            <text x={L - 4} y={yOf(10 ** t) + 3} class="tick" text-anchor="end">{t === 0 ? "1" : `10${sup(t)}`}</text>
          {/each}
          <polyline class="lw" points={lineZ(nakamotoP)} />
          <polyline class="le" points={lineZ(exactP)} />
          {#if z <= zMax}<circle cx={xz(z)} cy={yOf(pE)} r="4" class="cur" />{/if}
          <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
          {#each zTicks as k}<text x={xz(k)} y={H - 12} class="tick" text-anchor="middle">{k}</text>{/each}
          <text x={L + pw / 2} y={H - 1} class="tick" text-anchor="middle">确认数 z（q = {(q * 100).toFixed(0)}%）</text>
        </svg>
      </figure>
      <figure>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`等 ${z} 个确认时，成功概率随攻击者算力占比的变化（对数纵轴）`}>
          {#each yTicks as t}
            <line x1={L} x2={W - R} y1={yOf(10 ** t)} y2={yOf(10 ** t)} class="grid" />
            <text x={L - 4} y={yOf(10 ** t) + 3} class="tick" text-anchor="end">{t === 0 ? "1" : `10${sup(t)}`}</text>
          {/each}
          <rect x={xq(0.5)} y={T} width={xq(QMAX) - xq(0.5)} height={ph} class="zone" />
          <text x={(xq(0.5) + xq(QMAX)) / 2} y={T + ph / 2} class="tick zl" text-anchor="middle">必然成功</text>
          <polyline class="lw" points={lineQ(nakamotoP)} />
          <polyline class="le" points={lineQ(exactP)} />
          {#if q <= QMAX}<circle cx={xq(q)} cy={yOf(pE)} r="4" class="cur" />{/if}
          <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
          {#each qTicks as v}<text x={xq(v)} y={H - 12} class="tick" text-anchor="middle">{Math.round(v * 100)}%</text>{/each}
          <text x={L + pw / 2} y={H - 1} class="tick" text-anchor="middle">攻击者算力占比 q（z = {z}）</text>
        </svg>
      </figure>
    </div>
    <p class="cu-legend"><span class="sw lw"></span>白皮书公式　<span class="sw le"></span>精确公式　<span class="sw cur"></span>当前选择。纵轴是对数刻度：10⁻⁶ 表示百万分之一。</p>
  {/if}

  <details class="cu-tab">
    <summary>白皮书的表：要让成功概率低于 0.1%，至少等几个确认？</summary>
    <table>
      <thead><tr><th>攻击者占比 q</th><th>白皮书公式</th><th>精确公式</th></tr></thead>
      <tbody>
        {#each table as r}<tr><th>{Math.round(r.q * 100)}%</th><td>{r.w}</td><td>{r.e}</td></tr>{/each}
      </tbody>
    </table>
  </details>
</div>

<style>
  .cu-ctl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: 0.6em 1em; }
  .cu-ctl label { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .cu-ctl b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .cu-row { display: flex; gap: 0.5em; align-items: center; }
  .cu-row input[type="range"] { flex: 1 1 auto; min-width: 0; accent-color: var(--kb-chain); }
  .cu-row input[type="number"] { width: 5em; font-family: var(--sl-font-mono); }
  .cu-res { width: 100%; margin: 0.8em 0 0; border-collapse: collapse; font-size: 0.86em; display: table; }
  .cu-res th, .cu-res td { padding: 0.3em 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; }
  .cu-res th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; }
  .cu-res td { font-family: var(--sl-font-mono); color: var(--sl-color-white); text-align: right; white-space: nowrap; }
  .cu-res td.w { color: var(--kb-chain); font-weight: 600; }
  .cu-res td.e { color: var(--kb-def); font-weight: 600; }
  .cu-warn { margin: 0.6em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--kb-warn); background: var(--kb-warn-bg); font-size: 0.88em; color: var(--sl-color-white); }
  .cu-k { margin: 0.5em 0 0; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .cu-mc { margin-top: 0.7em; font-size: 0.86em; color: var(--sl-color-gray-2); }
  .cu-mc p { margin: 0.4em 0 0; }
  .cu-mc b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cu-mc button:disabled { opacity: 0.5; cursor: default; }
  .cu-figs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); gap: 0.6em; margin-top: 0.8em; }
  .cu-figs figure { margin: 0; min-width: 0; }
  .cu-figs svg { width: 100%; height: auto; display: block; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .zl { fill: var(--kb-warn); }
  .zone { fill: var(--kb-warn-bg); }
  .lw { fill: none; stroke: var(--kb-chain); stroke-width: 2; }
  .le { fill: none; stroke: var(--kb-def); stroke-width: 2; stroke-dasharray: 5 3; }
  .cur { fill: var(--kb-def); stroke: var(--sl-color-black); stroke-width: 2; }
  .cu-legend { margin: 0.3em 0 0; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .sw { display: inline-block; width: 1em; height: 0; margin-right: 0.3em; vertical-align: 0.25em; border-top: 2px solid; }
  .sw.lw { border-color: var(--kb-chain); }
  .sw.le { border-top: 2px dashed var(--kb-def); }
  .sw.cur { width: 0.6em; height: 0.6em; border: none; border-radius: 50%; background: var(--kb-def); vertical-align: 0; }
  .cu-tab { margin-top: 0.8em; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .cu-tab summary { cursor: pointer; }
  .cu-tab table { width: 100%; margin-top: 0.5em; border-collapse: collapse; display: table; font-size: 0.92em; }
  .cu-tab th, .cu-tab td { padding: 0.2em 0.15em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; text-align: center; }
  .cu-tab td { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
