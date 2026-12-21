<script lang="ts">
  import { ALGOS, hashText, toHex, diffBits, hexDiff, utf8Length, mutateOneChar, type Algo } from "./avalanche";

  let { initialA = "Alice 付给 Bob 5 BTC", initialB = "Alice 付给 Bob 6 BTC", initialAlgo = "sha256" }: { initialA?: string; initialB?: string; initialAlgo?: Algo } = $props();

  const MAX_LEN = 5000;
  let algo: Algo = $state(initialAlgo);
  let a = $state(initialA);
  let b = $state(initialB);

  const info = $derived(ALGOS.find((x) => x.id === algo)!);
  const tooLong = $derived([...a].length > MAX_LEN || [...b].length > MAX_LEN);
  const ha = $derived(tooLong ? null : hashText(algo, a));
  const hb = $derived(tooLong ? null : hashText(algo, b));
  const hexA = $derived(ha ? toHex(ha) : "");
  const hexB = $derived(hb ? toHex(hb) : "");
  const bits = $derived(ha && hb ? diffBits(ha, hb) : []);
  const flipped = $derived(bits.filter(Boolean).length);
  const hexChanged = $derived(hexDiff(hexA, hexB));
  const hexChangedCount = $derived(hexChanged.filter(Boolean).length);
  const same = $derived(a === b);
  const charDiff = $derived.by(() => {
    const x = [...a], y = [...b];
    let d = Math.abs(x.length - y.length);
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) d++;
    return d;
  });

  const COLS = 16;
  const rows = $derived(Math.ceil(info.bits / COLS));
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

  // 批量实验：把 A 随机改一个字符，重复 200 次，看翻转比例的分布。
  let batch: { mean: number; min: number; max: number; n: number } | null = $state(null);
  function runBatch() {
    if (tooLong) return;
    const base = hashText(algo, a);
    const N = 200;
    let sum = 0, min = Infinity, max = 0;
    for (let i = 0; i < N; i++) {
      const c = diffBits(base, hashText(algo, mutateOneChar(a))).filter(Boolean).length;
      sum += c; min = Math.min(min, c); max = Math.max(max, c);
    }
    batch = { mean: sum / N, min, max, n: N };
  }
  $effect(() => { void algo; void a; batch = null; });
</script>

<div class="av">
  <div class="av-algos" role="group" aria-label="选择哈希算法">
    {#each ALGOS as x}
      <button type="button" aria-pressed={algo === x.id} onclick={() => (algo = x.id)}>{x.label}</button>
    {/each}
  </div>
  <p class="av-note">{info.label}：{info.note}。输出固定 {info.bits} 位 = {info.bits / 8} 字节 = {info.bits / 4} 个十六进制字符。</p>

  <label class="av-in">
    <span>输入 A（{utf8Length(a)} 字节）</span>
    <input type="text" bind:value={a} spellcheck="false" aria-label="输入 A" />
  </label>
  <label class="av-in">
    <span>输入 B（{utf8Length(b)} 字节；和 A 按位置逐个比较，有 {charDiff} 处字符不同）</span>
    <input type="text" bind:value={b} spellcheck="false" aria-label="输入 B" />
  </label>
  <div class="av-btns">
    <button type="button" onclick={() => (b = mutateOneChar(a))}>把 A 随机改一个字符 → B</button>
    <button type="button" onclick={() => (b = a)}>让 B = A</button>
  </div>

  {#if tooLong}
    <p class="kb-error" role="alert">输入太长了：这个演示最多 {MAX_LEN} 个字符（真实的哈希函数可以处理任意长度）。</p>
  {:else}
    <div class="av-hex">
      <p><span class="av-k">{info.label}(A) =</span> <code>{hexA}</code></p>
      <p><span class="av-k">{info.label}(B) =</span> <code>{#each [...hexB] as c, i}<span class:chg={hexChanged[i]}>{c}</span>{/each}</code></p>
    </div>

    <figure class="av-grid">
      <svg viewBox={`0 0 ${COLS * 10} ${rows * 10}`} role="img" aria-label={`${info.bits} 个位中有 ${flipped} 个翻转`}>
        {#each bits as d, i}
          <rect x={(i % COLS) * 10 + 0.8} y={Math.floor(i / COLS) * 10 + 0.8} width="8.4" height="8.4" rx="1.2" class:on={d} />
        {/each}
      </svg>
      <figcaption>每个小方块是输出的一位（从左上角开始，逐行读）。<span class="sw on"></span> = A、B 的哈希在这一位不同；<span class="sw"></span> = 相同。</figcaption>
    </figure>

    <p class="av-res" class:ok={same} aria-live="polite">
      {#if same}
        两个输入完全相同，哈希也完全相同：0 位不同。同样的输入永远得到同样的输出。
      {:else}
        输入只差 {charDiff} 个字符，输出却有 <b>{flipped} / {info.bits}</b> 位不同（<b>{pct(flipped / info.bits)}</b>）；{info.bits / 4} 个十六进制字符里变了 {hexChangedCount} 个。
      {/if}
    </p>

    <div class="av-batch">
      <button type="button" onclick={runBatch}>批量实验：把 A 随机改一个字符，重复 200 次</button>
      {#if batch}
        <p class="av-k" aria-live="polite">平均翻转 <b>{batch.mean.toFixed(1)}</b> 位（{pct(batch.mean / info.bits)}），最少 {batch.min} 位，最多 {batch.max} 位。理想的哈希应该接近一半：{info.bits / 2} 位。</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .av-algos { display: flex; flex-wrap: wrap; gap: 0.4em; }
  .av-note { margin: 0.6em 0 0; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .av-in { display: flex; flex-direction: column; gap: 0.25em; margin-top: 0.8em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .av-in input { width: 100%; box-sizing: border-box; font-family: var(--sl-font-mono); }
  .av-btns { display: flex; flex-wrap: wrap; gap: 0.5em; margin-top: 0.7em; }
  .av-hex { margin-top: 0.9em; }
  .av-hex p { margin: 0.35em 0 0; font-size: 0.82em; overflow-wrap: anywhere; }
  .av-hex code { font-family: var(--sl-font-mono); color: var(--sl-color-white); background: none; padding: 0; word-break: break-all; }
  .av-hex .chg { color: var(--kb-chain); font-weight: 700; }
  .av-k { color: var(--sl-color-gray-3); font-size: 0.92em; }
  .av-grid { margin: 0.9em 0 0; }
  .av-grid svg { width: 100%; max-width: 360px; height: auto; display: block; margin: 0 auto; }
  .av-grid rect { fill: var(--kb-surface-2); stroke: var(--sl-color-gray-5); stroke-width: 0.4; }
  .av-grid rect.on { fill: var(--kb-chain); stroke: none; }
  .av-grid figcaption { margin-top: 0.4em; font-size: 0.84em; color: var(--sl-color-gray-3); text-align: center; }
  .sw { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; vertical-align: -0.05em; background: var(--kb-surface-2); border: 1px solid var(--sl-color-gray-5); }
  .sw.on { background: var(--kb-chain); border-color: var(--kb-chain); }
  .av-res { margin: 0.8em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--kb-chain); background: var(--kb-surface); font-size: 0.9em; color: var(--sl-color-white); }
  .av-res.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .av-res b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .av-batch { margin-top: 0.8em; }
  .av-batch p { margin: 0.5em 0 0; }
  .av-batch b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
