<script lang="ts">
  import { checkAddress, randomBytes20Addresses, mutateAt, editableFrom, exhaustiveSingleErrors, diffSummary, type CheckResult } from "./addr";

  // 地址由 20 个随机字节直接拼成，没有任何人知道对应的私钥；只用来演示“打错字”。
  type Fmt = "p2pkh" | "p2wpkh" | "eth";
  const FMTS: { id: Fmt; label: string; how: string }[] = [
    { id: "p2pkh", label: "1…（Base58Check）", how: "末尾藏着 4 字节校验和（32 位）" },
    { id: "p2wpkh", label: "bc1q…（Bech32）", how: "末尾 6 个字符是校验码，专门为抓输入错误设计" },
    { id: "eth", label: "0x…（EIP-55）", how: "没有额外字符，校验信息藏在字母的大小写里" },
  ];
  const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));

  let fmt: Fmt = $state("p2wpkh");
  let originals = $state(randomBytes20Addresses(rnd));
  let text = $state(originals.p2wpkh);
  let stats: { tried: number; caught: number } | null = $state(null);

  const original = $derived(originals[fmt]);
  function reset() { text = originals[fmt]; stats = null; }
  function pick(f: Fmt) { fmt = f; reset(); }

  const res: CheckResult = $derived(checkAddress(text));
  const diff = $derived.by(() => {
    const a = original, b = text;
    return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({ c: b[i] ?? "", bad: a[i] !== b[i] }));
  });
  const change = $derived(diffSummary(original, text));

  function typo() {
    const from = editableFrom(original);
    const i = from + Math.floor(Math.random() * (original.length - from));
    text = mutateAt(original, i, Math.random);
  }
  function flipCase() {
    // 只对以太坊：把某个字母的大小写反过来
    const idx = [...original].map((c, i) => (i >= 2 && /[a-fA-F]/.test(c) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return;
    const i = idx[Math.floor(Math.random() * idx.length)];
    const c = original[i];
    text = original.slice(0, i) + (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()) + original.slice(i + 1);
  }
  function fresh() { originals = randomBytes20Addresses(rnd); reset(); }
  function runAll() { stats = exhaustiveSingleErrors(original); }
  const pct = (a: number, b: number) => (b === 0 ? "—" : `${((100 * a) / b).toFixed(2)}%`);
</script>

<div class="cd">
  <div class="cd-row" role="group" aria-label="地址格式">
    {#each FMTS as f}
      <button type="button" aria-pressed={fmt === f.id} onclick={() => pick(f.id)}>{f.label}</button>
    {/each}
  </div>
  <p class="cd-k">{FMTS.find((f) => f.id === fmt)!.how}。这些地址由 20 个随机字节直接拼成，<b>没有任何人知道它们的私钥</b>，往里打钱等于烧掉。</p>

  <label class="cd-in">
    <span>地址（可以直接改，或者用下面的按钮）</span>
    <input type="text" bind:value={text} spellcheck="false" autocomplete="off" aria-label="待检查的地址" />
  </label>
  <div class="cd-diff" aria-hidden="true">
    {#each diff as d}<span class:bad={d.bad}>{d.c || "·"}</span>{/each}
  </div>
  <div class="cd-btns">
    <button type="button" onclick={typo}>随机打错一个字符</button>
    {#if fmt === "eth"}<button type="button" onclick={flipCase}>只改一个字母的大小写</button>{/if}
    <button type="button" onclick={() => { text = original; }} disabled={text === original}>恢复</button>
    <button type="button" onclick={fresh}>换一个随机地址</button>
  </div>

  <p class="cd-res" class:ok={res.ok && res.verified} class:meh={res.ok && !res.verified} class:bad={!res.ok} aria-live="polite">
    {#if res.ok && res.verified}✓ 通过：{:else if res.ok}⚠ 无法判断：{:else}✗ 拦下：{/if}{res.reason}
    {#if text !== original}
      <br /><span class="cd-k">（和原地址相比有 {change.count} 处不同{change.position !== null ? `，在第 ${change.position + 1} 个字符` : ""}。{res.ok && res.verified ? "校验没发现：这是极小概率事件，或者你只是改回了原样。" : ""}）</span>
    {/if}
  </p>

  <div class="cd-batch">
    <button type="button" onclick={runAll}>把每一位都换成每一个别的字符，全部试一遍</button>
    {#if stats}
      <p class="cd-k" aria-live="polite">一共试了 <b>{stats.tried}</b> 种“只错一个字符”，校验拦下 <b>{stats.caught}</b> 种（{pct(stats.caught, stats.tried)}）。
        {#if fmt === "p2wpkh"}Bech32 保证：错 4 个字符以内一定能发现。{:else if fmt === "p2pkh"}Base58Check 没有“一定”的保证，但每个错误漏网的概率只有约 2⁻³² ≈ 2.3 × 10⁻¹⁰。{:else}EIP-55 是“碰运气”式的：平均约 15 个字母参与校验，每处错误约有万分之几的概率漏网；改成全小写则完全不校验。{/if}
      </p>
    {/if}
  </div>
</div>

<style>
  .cd-row, .cd-btns { display: flex; flex-wrap: wrap; gap: 0.45em; }
  .cd-btns { margin-top: 0.6em; }
  .cd-btns button:disabled { opacity: 0.45; cursor: default; }
  .cd-k { color: var(--sl-color-gray-3); font-size: 0.88em; }
  .cd-k b { color: var(--sl-color-gray-1); }
  .cd-in { display: flex; flex-direction: column; gap: 0.25em; margin-top: 0.7em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .cd-in input { width: 100%; box-sizing: border-box; font-family: var(--sl-font-mono); font-size: 0.92em; }
  .cd-diff { margin-top: 0.35em; font-family: var(--sl-font-mono); font-size: 0.84em; color: var(--sl-color-gray-2); overflow-wrap: anywhere; word-break: break-all; line-height: 1.6; }
  .cd-diff .bad { color: var(--kb-warn); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
  .cd-res { margin: 0.8em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.9em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .cd-res.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .cd-res.meh { border-left-color: var(--kb-chain); background: var(--sl-color-accent-low); }
  .cd-res.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .cd-batch { margin-top: 0.9em; padding-top: 0.6em; border-top: 1px dashed var(--sl-color-gray-5); }
  .cd-batch p { margin: 0.5em 0 0; }
</style>
