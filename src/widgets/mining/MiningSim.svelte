<script lang="ts">
  import {
    toyHeader, Miner, displayHex, leadingZeroBits, expectedTries, histogram, sampleStats,
    validateZeroBits, MIN_BITS, MAX_BITS, type ToyHeader,
  } from "./mining";

  let { initialBits = 12 }: { initialBits?: number } = $props();

  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;
  const hex8 = (n: number) => "0x" + (n >>> 0).toString(16).padStart(8, "0");

  let bitsText = $state(String(initialBits));
  const bitsNum = $derived(bitsText.trim() === "" ? Number.NaN : Number(bitsText));
  const err = $derived(validateZeroBits(bitsNum));
  let d = $state(initialBits); // 当前生效的难度（输入合法时才更新）
  $effect(() => { if (!err && bitsNum !== d) { stop(); d = bitsNum; samples = []; last = null; } });

  // extranonce：每挖一次换一个；起点随机，所以每位读者看到的结果都不同
  let run = $state(0);
  $effect(() => { run = Math.floor(Math.random() * 1e9); }); // 只在浏览器里运行一次，避免和服务端渲染的 HTML 不一致
  const header: ToyHeader = $derived(toyHeader(run, d));
  const mean = $derived(expectedTries(d));

  let running = $state(false);
  let tries = $state(0);
  let nonce = $state(0);
  let curHash = $state("");
  let curZeros = $state(0);
  let rate = $state(0);
  let last: { nonce: number; tries: number; hash: string; zeros: number; ms: number } | null = $state(null);
  let samples: number[] = $state([]);
  let batchLeft = $state(0);
  let token = 0;

  // 一次批量最多挖多少个块：让总尝试次数不超过约 300 万次
  const batchN = $derived(Math.max(1, Math.min(200, Math.floor(3_000_000 / mean))));

  function stop() { token++; running = false; batchLeft = 0; }

  function mineOne(onDone: () => void) {
    const my = ++token;
    const m = new Miner(toyHeader(run, d), d);
    running = true;
    tries = 0;
    const t0 = performance.now();
    const tick = () => {
      if (my !== token) return;
      const f0 = performance.now();
      let r: { found: number | null } = { found: null };
      // 每一帧最多占用约 14 毫秒，然后把控制权还给浏览器，页面不会卡住
      while (r.found === null && performance.now() - f0 < 14) r = m.step(500);
      tries = m.tries;
      nonce = m.nonce;
      curHash = displayHex(m.lastHash);
      curZeros = leadingZeroBits(m.lastHash);
      const el = performance.now() - t0;
      if (el > 0) rate = (m.tries / el) * 1000;
      if (r.found !== null) {
        last = { nonce: r.found, tries: m.tries, hash: curHash, zeros: curZeros, ms: el };
        samples = [...samples, m.tries];
        running = false;
        onDone();
        return;
      }
      setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
  }

  function mineSingle() {
    if (err || running) return;
    run += 1;
    mineOne(() => {});
  }

  function mineBatch() {
    if (err || running) return;
    batchLeft = batchN;
    const next = () => {
      if (batchLeft <= 0) return;
      batchLeft -= 1;
      run += 1;
      mineOne(() => { if (batchLeft > 0) next(); });
    };
    next();
  }

  function clearStats() { stop(); samples = []; last = null; tries = 0; }

  $effect(() => () => { token++; });

  const stats = $derived(sampleStats(samples));
  const bins = $derived(histogram(samples, mean, 4, 4));
  // 纵轴上限取整数（且为偶数），刻度 0、一半、上限都是整数
  const yTop = $derived.by(() => { const m = Math.ceil(Math.max(1, ...bins.map((b) => Math.max(b.count, b.expected)))); return m % 2 ? m + 1 : m; });
  const yMax = $derived(yTop * 1.05);
  const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  const sup = (n: number) => String(n).replace(/\d/g, (c) => SUP[c]);

  // 直方图几何
  const W = 320, H = 170, L = 34, R = 8, T = 10, B = 28;
  const pw = W - L - R, ph = H - T - B;
  const bw = $derived(pw / bins.length);
  const yOf = (v: number) => T + ph - (v / yMax) * ph;

  const bitsPreview = $derived(curHash ? [...curHash.slice(0, 8)].map((c) => parseInt(c, 16).toString(2).padStart(4, "0")).join("") : "");
</script>

<div class="mn">
  <div class="mn-ctl">
    <label class="mn-bits">
      <span>难度：要求哈希前 <b>{err ? "?" : d}</b> 位（二进制）是 0</span>
      <span class="mn-row">
        <input type="range" min={MIN_BITS} max={MAX_BITS} step="1" value={err ? d : bitsNum} oninput={(e) => (bitsText = e.currentTarget.value)} aria-label="前导 0 的位数（滑块）" />
        <input type="number" min={MIN_BITS} max={MAX_BITS} step="1" value={bitsText} oninput={(e) => (bitsText = e.currentTarget.value)} aria-label="前导 0 的位数" />
      </span>
    </label>
  </div>
  {#if err}<p class="kb-error" role="alert">{err}</p>{/if}
  <p class="mn-note">平均要试 2<sup>{d}</sup> = <b>{fmt(mean)}</b> 次才能挖到一个块（每次成功的概率是 1/{fmt(mean)}）。</p>

  <table class="mn-hdr" aria-label="玩具区块头">
    <tbody>
      <tr><th>版本</th><td>{hex8(header.version)}</td><td class="c">固定</td></tr>
      <tr><th>上一块哈希</th><td>{short(displayHex(header.prevHash))}</td><td class="c">固定（虚构）</td></tr>
      <tr><th>Merkle 根</th><td>{short(displayHex(header.merkleRoot))}</td><td class="c">每挖一次换 extranonce，它就变</td></tr>
      <tr><th>时间</th><td>{header.time}</td><td class="c">固定（玩具值）</td></tr>
      <tr><th>bits（目标）</th><td>{hex8(header.bits)}</td><td class="c">= 2<sup>{256 - d}</sup>，即前 {d} 位为 0</td></tr>
      <tr class="hot"><th>nonce</th><td>{fmt(running ? nonce : last ? last.nonce : 0)}</td><td class="c">0, 1, 2, … 逐个试</td></tr>
    </tbody>
  </table>

  <div class="mn-btns">
    <button type="button" onclick={mineSingle} disabled={!!err || running}>⛏ 挖一个块</button>
    <button type="button" onclick={mineBatch} disabled={!!err || running}>连续挖 {batchN} 个块（画分布）</button>
    <button type="button" onclick={stop} disabled={!running}>停止</button>
    <button type="button" onclick={clearStats} disabled={running || samples.length === 0}>清空统计</button>
  </div>

  <div class="mn-live" aria-live="polite">
    {#if running}
      <p>正在试……已试 <b>{fmt(tries)}</b> 次{batchLeft > 0 ? `（本批还剩 ${batchLeft} 个块）` : ""}，你的浏览器每秒约 {fmt(rate)} 次。</p>
      <p class="mn-hash"><span class="k">当前哈希</span> <code>{curHash}</code></p>
    {:else if last}
      <p class="mn-ok">✓ 挖到了！nonce = <b>{fmt(last.nonce)}</b>，这一次试了 <b>{fmt(last.tries)}</b> 次（平均应为 {fmt(mean)}），用时 {(last.ms / 1000).toFixed(2)} 秒。</p>
      <p class="mn-hash"><span class="k">区块哈希</span> <code><span class="z">{last.hash.slice(0, Math.floor(last.zeros / 4))}</span>{last.hash.slice(Math.floor(last.zeros / 4))}</code></p>
    {:else}
      <p class="k">点“挖一个块”开始。每试一个 nonce，就对 80 字节区块头做两次 SHA-256。</p>
    {/if}
    {#if bitsPreview}
      <p class="mn-bin"><span class="k">哈希开头 32 位（二进制）</span> <code>{#each [...bitsPreview] as c, i}<span class:need={i < d} class:bad={i < d && c === "1"}>{c}</span>{/each}</code></p>
      <p class="k mn-small">下划线标出的前 {d} 位必须全是 0；红色的 1 说明这一次没中。</p>
    {/if}
  </div>

  {#if samples.length > 0}
    <figure class="mn-hist">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`尝试次数直方图：共 ${stats.n} 次挖矿，平均 ${fmt(stats.mean)} 次`}>
        {#each [0, yTop / 2, yTop] as v}
          <line x1={L} x2={W - R} y1={yOf(v)} y2={yOf(v)} class="grid" />
          <text x={L - 4} y={yOf(v) + 3} class="tick" text-anchor="end">{v}</text>
        {/each}
        {#each bins as b, i}
          {#if b.count > 0}
            <rect x={L + i * bw + 1} y={yOf(b.count)} width={Math.max(1, bw - 2)} height={T + ph - yOf(b.count)} rx="1.5" class="bar"><title>{b.hi === Infinity ? `超过 ${fmt(b.lo)} 次` : `${fmt(b.lo)}–${fmt(b.hi)} 次`}：实际 {b.count} 次，理论约 {b.expected.toFixed(1)} 次</title></rect>
          {/if}
        {/each}
        <polyline class="theory" points={bins.map((b, i) => `${L + (i + 0.5) * bw},${yOf(b.expected)}`).join(" ")} />
        {#each bins as b, i}<circle cx={L + (i + 0.5) * bw} cy={yOf(b.expected)} r="2.2" class="tdot" />{/each}
        <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
        {#each [0, 1, 2, 3] as k}
          <text x={L + k * 4 * bw} y={H - 14} class="tick" text-anchor="middle">{k === 0 ? "0" : `${k}×`}</text>
        {/each}
        <text x={L + 16.5 * bw} y={H - 14} class="tick" text-anchor="middle">≥4×</text>
        <text x={L + pw / 2} y={H - 2} class="tick" text-anchor="middle">尝试次数（以平均值 2{sup(d)} 为单位）</text>
      </svg>
      <figcaption>
        <span class="sw bar"></span>实际次数　<span class="sw theory"></span>理论值（几何分布）。
        共挖了 <b>{stats.n}</b> 个块：平均 <b>{fmt(stats.mean)}</b> 次（理论 {fmt(mean)}），中位数 <b>{fmt(stats.median)}</b> 次（理论约 0.69 × {fmt(mean)} = {fmt(mean * Math.LN2)}），最多 <b>{fmt(stats.max)}</b> 次。
      </figcaption>
    </figure>
  {/if}
</div>

<style>
  .mn-ctl { display: flex; flex-wrap: wrap; gap: 0.5em; }
  .mn-bits { display: flex; flex-direction: column; gap: 0.3em; font-size: 0.92em; color: var(--sl-color-gray-2); width: 100%; }
  .mn-bits b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .mn-row { display: flex; gap: 0.6em; align-items: center; }
  .mn-row input[type="range"] { flex: 1 1 auto; min-width: 0; accent-color: var(--kb-chain); }
  .mn-row input[type="number"] { width: 4.5em; font-family: var(--sl-font-mono); }
  .mn-note { margin: 0.5em 0 0; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .mn-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .mn-hdr { width: 100%; margin: 0.7em 0 0; border-collapse: collapse; font-size: 0.8em; display: table; table-layout: fixed; }
  .mn-hdr th, .mn-hdr td { padding: 0.25em 0.35em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; vertical-align: top; overflow-wrap: anywhere; }
  .mn-hdr th { width: 6.5em; font-weight: 500; color: var(--sl-color-gray-2); text-align: left; }
  .mn-hdr td { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .mn-hdr td.c { font-family: var(--sl-font); color: var(--sl-color-gray-3); width: 38%; }
  .mn-hdr tr.hot th, .mn-hdr tr.hot td:not(.c) { color: var(--kb-chain); font-weight: 600; }
  .mn-btns { display: flex; flex-wrap: wrap; gap: 0.45em; margin-top: 0.8em; }
  .mn-btns button:disabled { opacity: 0.5; cursor: default; }
  .mn-live { margin-top: 0.7em; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .mn-live p { margin: 0.35em 0 0; }
  .mn-live b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .mn-ok { padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--kb-def); background: var(--kb-def-bg); color: var(--sl-color-white); }
  .mn-hash code, .mn-bin code { font-family: var(--sl-font-mono); font-size: 0.9em; color: var(--sl-color-white); background: none; padding: 0; word-break: break-all; }
  .mn-hash .z { color: var(--kb-chain); font-weight: 700; }
  .mn-bin .need { text-decoration: underline; text-decoration-color: var(--kb-chain); text-underline-offset: 3px; }
  .mn-bin .bad { color: var(--kb-warn); font-weight: 700; }
  .k { color: var(--sl-color-gray-3); }
  .mn-small { font-size: 0.9em; }
  .mn-hist { margin: 0.9em 0 0; }
  .mn-hist svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .bar { fill: var(--kb-def); }
  .theory { fill: none; stroke: var(--kb-chain); stroke-width: 2; stroke-dasharray: 4 3; }
  .tdot { fill: var(--kb-chain); }
  .mn-hist figcaption { margin-top: 0.4em; font-size: 0.84em; color: var(--sl-color-gray-3); }
  .mn-hist figcaption b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .sw { display: inline-block; width: 0.9em; height: 0.6em; margin-right: 0.3em; vertical-align: 0.05em; }
  .sw.bar { background: var(--kb-def); border-radius: 2px; }
  .sw.theory { height: 0; border-top: 2px dashed var(--kb-chain); }
</style>
