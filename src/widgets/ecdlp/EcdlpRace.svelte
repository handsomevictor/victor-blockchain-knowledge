<script lang="ts">
  import { untrack } from "svelte";
  import { RACE_CURVES, mulN, bruteForceChunk, rho, type NPt } from "./ecdlp";

  let { initialIndex = 3 }: { initialIndex?: number } = $props();

  // 假设（正文写明）：全网算力约 1e21 次/秒（比特币，截至 2026-12），且慷慨地假设一次点加法和一次哈希一样快。
  const WORLD_RATE = 1e21;
  const YEAR_S = 365.25 * 24 * 3600;

  let idx = $state(Math.min(RACE_CURVES.length - 1, Math.max(0, initialIndex)));
  const c = $derived(RACE_CURVES[idx]);
  const bits = $derived(Math.log2(c.n));

  function randInt(lo: number, hi: number): number {
    // [lo, hi] 里均匀取整数（运行时随机，只用于玩具曲线）
    const buf = new Uint32Array(1);
    const span = hi - lo + 1;
    const lim = Math.floor(2 ** 32 / span) * span;
    for (;;) { crypto.getRandomValues(buf); if (buf[0] < lim) return lo + (buf[0] % span); }
  }

  let k = $state(0);
  let Q: NPt = $state(null);
  let fwdSteps = $state(0);
  let ready = $state(false); // 水合（浏览器里运行）之前显示“加载中”

  // 暴力
  let bTried = $state(0), bFound: number | null = $state(null), bRunning = $state(false), bMs = $state(0);
  let token = 0;
  // rho
  let rSteps = $state(0), rFound: number | null = $state(null), rMs = $state(0), rRestarts = $state(0);

  function newPuzzle() {
    stopBrute();
    k = randInt(1, c.n - 1);
    Q = mulN(c, k, c.G);
    const b = k.toString(2);
    fwdSteps = b.length - 1 + (b.split("1").length - 2);
    ready = true;
    bTried = 0; bFound = null; bMs = 0;
    rSteps = 0; rFound = null; rMs = 0; rRestarts = 0;
  }
  function stopBrute() { token++; bRunning = false; }

  function runBrute() {
    if (!Q) return;
    stopBrute();
    const my = token;
    let st = { R: c.G as NPt, k: 1 };
    bRunning = true; bFound = null; bTried = 0;
    const t0 = performance.now();
    const tick = () => {
      if (my !== token) return;
      const r = bruteForceChunk(c, Q, st, 200_000);
      st = r.state;
      bTried = r.found ?? st.k - 1;
      bMs = performance.now() - t0;
      if (r.found !== null) { bFound = r.found; bRunning = false; return; }
      if (st.k > c.n) { bRunning = false; return; }
      setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
  }

  function runRho() {
    if (!Q) return;
    const t0 = performance.now();
    const r = rho(c, Q);
    rMs = performance.now() - t0;
    rSteps = r.steps; rFound = r.k; rRestarts = r.restarts;
  }

  $effect(() => { void idx; untrack(newPuzzle); });
  $effect(() => () => { token++; });

  const group = (v: number) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const ms = (t: number) => (t < 1 ? "不到 1 毫秒" : t < 1000 ? `${Math.round(t)} 毫秒` : `${(t / 1000).toFixed(1)} 秒`);
  const MAXLOG = Math.log10(RACE_CURVES[RACE_CURVES.length - 1].n);
  const bar = (v: number) => `${Math.max(1.5, (Math.log10(Math.max(v, 1)) / MAXLOG) * 100)}%`;

  // 256 位的账（n ≈ 2²⁵⁶）
  const N256 = 2 ** 256;
  const big = [
    { name: "正向：倍加法算 kG", steps: "最多 510 步（平均约 380 步）", years: "一眨眼" },
    { name: "反向：逐个试", steps: "平均约 5.8 × 10⁷⁶ 步", years: `约 ${(N256 / 2 / WORLD_RATE / YEAR_S).toExponential(1).replace(/e\+(\d+)/, " × 10^$1")} 年` },
    { name: "反向：Pollard rho", steps: "约 √n ≈ 3.4 × 10³⁸ 步", years: `约 ${(Math.sqrt(N256) / WORLD_RATE / YEAR_S).toExponential(1).replace(/e\+(\d+)/, " × 10^$1")} 年` },
  ];
  const sup = (s: string) => s.replace(/10\^(\d+)/, "10<sup>$1</sup>");
</script>

<div class="er">
  <label class="er-slider">
    <span>玩具曲线 y² = x³ + 7（mod p = {c.p}），群的大小 n = <b>{group(c.n)}</b>（约 {bits.toFixed(0)} 位）</span>
    <input type="range" min="0" max={RACE_CURVES.length - 1} step="1" bind:value={idx} aria-label="曲线大小" />
  </label>

  <div class="er-q">
    <p><span class="er-k">G =</span> ({c.G[0]}, {c.G[1]})　<span class="er-k">公钥 Q = kG =</span> {ready && Q ? `(${Q[0]}, ${Q[1]})` : "加载中……"}</p>
    <p><span class="er-k">秘密 k =</span> {bFound !== null || rFound !== null ? k : "？（藏起来了）"}　<span class="er-k">{ready ? `正向用倍加法只要 ${fwdSteps} 步` : "加载中……"}</span></p>
    <button type="button" onclick={newPuzzle}>换一道题（重新随机选 k）</button>
  </div>

  <div class="er-grid">
    <section class="er-card">
      <h4>反向 ①：逐个试 k = 1, 2, 3, …</h4>
      <div class="er-btns">
        <button type="button" onclick={runBrute} disabled={bRunning}>{bRunning ? "正在试……" : "开始暴力搜索"}</button>
        {#if bRunning}<button type="button" onclick={stopBrute}>停止</button>{/if}
      </div>
      <p class="er-res" class:done={bFound !== null} aria-live="polite">
        {#if bFound !== null}找到 k = {bFound}：试了 <b>{group(bTried)}</b> 次，用时 {ms(bMs)}。
        {:else if bRunning}已试 {group(bTried)} 次……
        {:else if bTried > 0}已停止（试了 {group(bTried)} 次）。
        {:else}平均要试约 n/2 ≈ {group(c.n / 2)} 次。{/if}
      </p>
    </section>
    <section class="er-card">
      <h4>反向 ②：Pollard rho（随机游走，等它撞上自己）</h4>
      <div class="er-btns"><button type="button" onclick={runRho}>运行 Pollard rho</button></div>
      <p class="er-res" class:done={rFound !== null} aria-live="polite">
        {#if rFound !== null}找到 k = {rFound}：走了 <b>{group(rSteps)}</b> 步{rRestarts ? `（中途重来 ${rRestarts} 次）` : ""}，用时 {ms(rMs)}。
        {:else}大约要走 √n ≈ {group(Math.sqrt(c.n))} 步（多次平均约 1.2√n）。{/if}
      </p>
    </section>
  </div>

  <div class="er-bars" aria-label="步数对比（对数刻度）">
    <p class="er-k">步数对比（对数刻度）：</p>
    <div class="er-bar"><span class="bl">正向</span><span class="tr"><span class="fill fwd" style:width={bar(fwdSteps)}></span></span><span class="bn">{ready ? group(fwdSteps) : "…"}</span></div>
    <div class="er-bar"><span class="bl">rho</span><span class="tr"><span class="fill rho" style:width={bar(rFound !== null ? rSteps : Math.sqrt(c.n))}></span></span><span class="bn">{rFound !== null ? group(rSteps) : `≈${group(Math.sqrt(c.n))}`}</span></div>
    <div class="er-bar"><span class="bl">逐个试</span><span class="tr"><span class="fill bru" style:width={bar(bFound !== null ? bTried : c.n / 2)}></span></span><span class="bn">{bFound !== null ? group(bTried) : `≈${group(c.n / 2)}`}</span></div>
  </div>

  <table class="er-big">
    <caption>换成比特币的曲线（n ≈ 2²⁵⁶），全世界比特币矿机一起算（每秒约 10<sup>21</sup> 次）：</caption>
    <tbody>
      {#each big as row}
        <tr><th>{row.name}</th><td>{row.steps}</td><td>{@html sup(row.years)}</td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .er-slider { display: flex; flex-direction: column; gap: 0.3em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .er-slider b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .er-slider input { width: 100%; accent-color: var(--kb-chain); }
  .er-k { color: var(--sl-color-gray-3); font-size: 0.92em; }
  .er-q { margin-top: 0.7em; font-size: 0.86em; }
  .er-q p { margin: 0.2em 0; font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .er-q button { margin-top: 0.4em; font-size: 0.85em; }
  .er-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 0.8em; margin-top: 0.8em; }
  .er-card { min-width: 0; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; padding: 0.6em 0.8em; background: var(--kb-surface); }
  .er-card h4 { margin: 0 0 0.5em; font-size: 0.92em; color: var(--sl-color-white); }
  .er-btns { display: flex; gap: 0.4em; flex-wrap: wrap; }
  .er-btns button { font-size: 0.85em; }
  .er-btns button:disabled { opacity: 0.5; cursor: default; }
  .er-res { margin: 0.6em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.86em; color: var(--sl-color-white); }
  .er-res.done { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .er-bars { margin-top: 1em; }
  .er-bars p { margin: 0 0 0.3em; }
  .er-bar { display: grid; grid-template-columns: 3.2em minmax(0, 1fr) auto; gap: 0.5em; align-items: center; margin: 0.3em 0; font-size: 0.85em; }
  .bl { color: var(--sl-color-gray-2); }
  .tr { height: 0.8em; background: var(--kb-surface-2); border-radius: 3px; overflow: hidden; }
  .fill { display: block; height: 100%; }
  .fill.fwd { background: var(--kb-def); }
  .fill.rho { background: var(--kb-chain); }
  .fill.bru { background: var(--kb-warn); }
  .bn { font-family: var(--sl-font-mono); color: var(--sl-color-white); white-space: nowrap; }
  .er-big { width: 100%; margin: 1em 0 0; border-collapse: collapse; font-size: 0.82em; display: table; }
  .er-big caption { caption-side: top; text-align: left; color: var(--sl-color-gray-3); padding-bottom: 0.3em; }
  .er-big th, .er-big td { padding: 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; vertical-align: top; }
  .er-big th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; }
  .er-big td { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
