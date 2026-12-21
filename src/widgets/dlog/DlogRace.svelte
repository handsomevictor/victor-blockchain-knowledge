<script lang="ts">
  import { PRIMES, BRUTE_MAX_BITS, modPow, bruteForceChunk, scatter, formatYears, formatCount } from "./dlog";

  let { initialBits = 20 }: { initialBits?: number } = $props();

  // 假设（正文里写明）：全网算力约 1e21 次/秒（比特币，截至 2026-12）；宇宙年龄约 138 亿年。
  const WORLD_RATE = 1e21;
  const UNIVERSE_YEARS = 1.38e10;
  const YEAR_S = 365.25 * 24 * 3600;

  let idx = $state(Math.max(0, PRIMES.findIndex((e) => e.bits === initialBits)));
  const e = $derived(PRIMES[idx]);
  const canBrute = $derived(e.bits <= BRUTE_MAX_BITS);
  const decDigits = $derived(e.p.toString().length);

  let x: bigint | null = $state(null);
  let fwd: { value: bigint; squarings: number; multiplies: number } | null = $state(null);
  let fwdMs = $state(0);

  function randomBelow(n: bigint): bigint {
    // 在 [0, n) 里均匀取数（拒绝采样）。
    const bytes = Math.ceil(n.toString(2).length / 8);
    const buf = new Uint8Array(bytes);
    const mask = (1n << BigInt(n.toString(2).length)) - 1n;
    for (;;) {
      crypto.getRandomValues(buf);
      let v = 0n;
      for (const b of buf) v = (v << 8n) | BigInt(b);
      v &= mask;
      if (v < n) return v;
    }
  }

  function pick() {
    cancelBrute();
    const { p, g } = e;
    const nx = 1n + randomBelow(p - 2n); // x ∈ [1, p − 2]
    const t0 = performance.now();
    let r = modPow(g, nx, p);
    for (let i = 0; i < 49; i++) r = modPow(g, nx, p);
    fwdMs = (performance.now() - t0) / 50;
    x = nx;
    fwd = r;
  }

  // ---- 暴力搜索（只在 p 不超过 24 位时真跑）----
  let tried = $state(0);
  let found: number | null = $state(null);
  let running = $state(false);
  let bruteMs = $state(0);
  let token = 0;

  function cancelBrute() { token++; running = false; tried = 0; found = null; bruteMs = 0; }

  function runBrute() {
    if (!fwd || !canBrute) return;
    cancelBrute();
    const my = token;
    const g = Number(e.g), y = Number(fwd.value), p = Number(e.p);
    let from = 1;
    running = true;
    const t0 = performance.now();
    const CHUNK = 400_000;
    const tick = () => {
      if (my !== token) return;
      const r = bruteForceChunk(g, y, p, from, CHUNK);
      tried = r.found ?? r.next - 1;
      from = r.next;
      bruteMs = performance.now() - t0;
      if (r.found !== null) { found = r.found; running = false; return; }
      if (from >= p) { running = false; return; }
      setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
  }

  // ---- 实测：这台设备每秒能试多少次（与真跑时用同一种算法）----
  let rate = $state(0);
  function calibrate() {
    const { p, g } = e;
    const t0 = performance.now();
    let n = 0;
    if (canBrute) {
      const P = Number(p), G = Number(g);
      while (performance.now() - t0 < 25) { bruteForceChunk(G, 0, P, 1, 20_000); n += 20_000; }
    } else {
      let v = g;
      while (performance.now() - t0 < 25) { for (let i = 0; i < 500; i++) v = (v * g) % p; n += 500; }
    }
    rate = (n / (performance.now() - t0)) * 1000;
  }

  $effect(() => { void idx; pick(); calibrate(); });
  $effect(() => () => { token++; });

  const avgTries = $derived(Number(e.p) / 2);
  const fastSteps = $derived(fwd ? fwd.squarings + fwd.multiplies : 0);
  const youYears = $derived(rate > 0 ? avgTries / rate / YEAR_S : 0);
  const worldYears = $derived(avgTries / WORLD_RATE / YEAR_S);
  const pts = $derived(scatter(e.g, e.p, 150));

  const MAXLOG = Math.log10(Number(PRIMES[PRIMES.length - 1].p) / 2);
  const bar = (v: number) => `${Math.max(1.5, (Math.log10(Math.max(v, 1)) / MAXLOG) * 100)}%`;
  const sup = (s: string) => s.replace(/10\^(\d+)/, "10<sup>$1</sup>");
</script>

<div class="dl">
  <label class="dl-slider">
    <span>p 的大小：<b>{e.bits}</b> 位二进制（{decDigits} 位十进制）</span>
    <input type="range" min="0" max={PRIMES.length - 1} step="1" bind:value={idx} aria-label="p 的二进制位数" />
  </label>
  <p class="dl-p"><span class="dl-k">p =</span> {e.p}　<span class="dl-k">g =</span> {e.g}</p>

  <div class="dl-grid">
    <section class="dl-card">
      <h4>正向：给 x，算 y = g<sup>x</sup> mod p</h4>
      <button type="button" onclick={pick}>换一个随机的 x</button>
      {#if x !== null && fwd}
        <p class="dl-v"><span class="dl-k">x =</span> {x}</p>
        <p class="dl-v"><span class="dl-k">y =</span> {fwd.value}</p>
        <p class="dl-res ok">快速幂：{fwd.squarings} 次平方 + {fwd.multiplies} 次乘法 = <b>{fastSteps}</b> 次乘法，用时 {fwdMs < 1 ? "不到 1 毫秒" : `${fwdMs.toFixed(1)} 毫秒`}。</p>
      {/if}
    </section>

    <section class="dl-card">
      <h4>反向：只给 y，找回 x</h4>
      {#if canBrute}
        <button type="button" onclick={runBrute} disabled={running || !fwd}>{running ? "正在逐个试……" : "暴力搜索：x = 1, 2, 3, … 逐个试"}</button>
        <p class="dl-res" class:bad={found !== null} aria-live="polite">
          {#if found !== null}
            找到了 x = {found}：试了 <b>{@html sup(formatCount(tried))}</b> 次，用时 {bruteMs < 1000 ? `${Math.round(bruteMs)} 毫秒` : `${(bruteMs / 1000).toFixed(1)} 秒`}。
          {:else if running}
            已试 {@html sup(formatCount(tried))} 次……
          {:else}
            点上面的按钮，真的跑一遍。
          {/if}
        </p>
      {:else}
        <p class="dl-res bad">p 超过 {BRUTE_MAX_BITS} 位，这里不真跑了，只看下面的估算。</p>
      {/if}
      <p class="dl-k dl-est-h">估算：平均要试约 p/2 = {@html sup(formatCount(avgTries))} 次，需要多久？</p>
      <table class="dl-est">
        <tbody>
          <tr><th>你的设备（刚实测：每秒约 {@html sup(formatCount(rate))} 次）</th><td>{@html sup(formatYears(youYears))}</td></tr>
          <tr><th>全世界比特币矿机一起上（每秒 10<sup>21</sup> 次）</th><td>{@html sup(formatYears(worldYears))}</td></tr>
          {#if worldYears > UNIVERSE_YEARS}
            <tr><th>相当于宇宙年龄（138 亿年）的</th><td>{@html sup(formatCount(worldYears / UNIVERSE_YEARS))} 倍</td></tr>
          {/if}
        </tbody>
      </table>
    </section>
  </div>

  <div class="dl-bars" aria-label="步数对比（对数刻度）">
    <p class="dl-k">要做多少步：正向是这次实际的乘法次数，反向是平均尝试次数（对数刻度：每往右一点都是成倍增长）</p>
    <div class="dl-bar"><span class="dl-bl">正向</span><span class="dl-track"><span class="fill fast" style:width={bar(fastSteps)}></span></span><span class="dl-bn">{fastSteps}</span></div>
    <div class="dl-bar"><span class="dl-bl">反向</span><span class="dl-track"><span class="fill slow" style:width={bar(avgTries)}></span></span><span class="dl-bn">{@html sup(formatCount(avgTries))}</span></div>
  </div>

  <figure class="dl-scatter">
    <svg viewBox="0 0 320 150" role="img" aria-label="x 与 g 的 x 次方模 p 的散点图，看不出规律">
      <line x1="20" y1="135" x2="315" y2="135" class="ax" />
      <line x1="20" y1="135" x2="20" y2="5" class="ax" />
      {#each pts as q}
        <circle cx={20 + q.x * 292} cy={133 - q.y * 126} r="1.9" class="pt" />
      {/each}
      <text x="315" y="147" class="axl" text-anchor="end">x →</text>
      <text x="16" y="10" class="axl" text-anchor="end">y</text>
    </svg>
    <figcaption>横轴是 x（从 1 到 p − 1{e.p > 151n ? "，均匀取 150 个" : ""}），纵轴是 y = g<sup>x</sup> mod p。点像撒在纸上的芝麻：知道 y 在哪，猜不出 x 在哪。</figcaption>
  </figure>
</div>

<style>
  .dl-slider { display: flex; flex-direction: column; gap: 0.3em; font-size: 0.92em; color: var(--sl-color-gray-2); }
  .dl-slider b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .dl-slider input { width: 100%; accent-color: var(--kb-chain); }
  .dl-p { margin: 0.5em 0 0; font-family: var(--sl-font-mono); font-size: 0.82em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .dl-k { color: var(--sl-color-gray-3); font-size: 0.92em; }
  .dl-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); gap: 0.8em; margin-top: 0.9em; }
  .dl-card { min-width: 0; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; padding: 0.6em 0.8em; background: var(--kb-surface); }
  .dl-card h4 { margin: 0 0 0.5em; font-size: 0.95em; color: var(--sl-color-white); }
  .dl-card button:disabled { opacity: 0.5; cursor: default; }
  .dl-v { margin: 0.4em 0 0; font-family: var(--sl-font-mono); font-size: 0.82em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .dl-res { margin: 0.6em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.88em; color: var(--sl-color-white); }
  .dl-res.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .dl-res.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .dl-est-h { margin: 0.8em 0 0; }
  .dl-est { width: 100%; margin: 0.6em 0 0; border-collapse: collapse; font-size: 0.82em; display: table; }
  .dl-est th, .dl-est td { padding: 0.3em 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; vertical-align: top; }
  .dl-est th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; }
  .dl-est td { font-family: var(--sl-font-mono); color: var(--sl-color-white); text-align: right; white-space: nowrap; }
  .dl-bars { margin-top: 1em; }
  .dl-bar { display: grid; grid-template-columns: 2.6em minmax(0, 1fr) auto; gap: 0.5em; align-items: center; margin: 0.3em 0; font-size: 0.85em; }
  .dl-bl { color: var(--sl-color-gray-2); }
  .dl-track { height: 0.8em; background: var(--kb-surface-2); border-radius: 3px; overflow: hidden; }
  .fill { display: block; height: 100%; }
  .fill.fast { background: var(--kb-def); }
  .fill.slow { background: var(--kb-warn); }
  .dl-bn { font-family: var(--sl-font-mono); color: var(--sl-color-white); white-space: nowrap; }
  .dl-scatter { margin: 1em 0 0; }
  .dl-scatter svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .ax { stroke: var(--sl-color-gray-4); stroke-width: 1; }
  .axl { fill: var(--sl-color-gray-3); font-size: 10px; font-family: var(--sl-font-mono); }
  .pt { fill: var(--kb-chain); }
  .dl-scatter figcaption { margin-top: 0.4em; font-size: 0.84em; color: var(--sl-color-gray-3); text-align: center; }
</style>
