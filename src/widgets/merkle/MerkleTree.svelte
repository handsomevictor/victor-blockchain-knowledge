<script lang="ts">
  import { txid, buildLevels, proof, verifyProof, proofNodes, changedNodes } from "./merkle";
  import { bytesToHex } from "@noble/hashes/utils.js";

  let { initialCount = 8 }: { initialCount?: number } = $props();

  const MIN = 4, MAX = 16;
  const NAMES = ["Alice", "Bob", "Carol", "Dave", "Erin", "Frank", "Grace", "Heidi", "Ivan", "Judy", "Mallory", "Niaj", "Olivia", "Peggy", "Rupert", "Sybil", "Trent"];
  const original = (i: number) => `${NAMES[i]} → ${NAMES[i + 1]} ${((i * 3) % 7) + 1} BTC`;

  let count = $state(Math.min(MAX, Math.max(MIN, initialCount)));
  let txs: string[] = $state(Array.from({ length: Math.min(MAX, Math.max(MIN, initialCount)) }, (_, i) => original(i)));
  let sel = $state(2);

  // “出块”时记下的树：区块头里的 Merkle 根来自它。改变交易笔数 = 出一个新块。
  let committed = $state(buildLevels(Array.from({ length: Math.min(MAX, Math.max(MIN, initialCount)) }, (_, i) => txid(original(i)))));
  function newBlock(n: number) {
    count = n;
    txs = Array.from({ length: n }, (_, i) => original(i));
    committed = buildLevels(txs.map(txid));
    if (sel >= n) sel = n - 1;
  }
  const restore = () => (txs = txs.map((_, i) => original(i)));
  function tamper() {
    const t = txs[sel];
    txs[sel] = /\d+/.test(t) ? t.replace(/\d+/, (m) => String(Number(m) * 10)) : t + "!";
  }

  const levels = $derived(buildLevels(txs.map(txid)));
  const headerRoot = $derived(committed.at(-1)![0]);
  const changed = $derived(changedNodes(committed, levels));
  const steps = $derived(proof(levels, sel));
  const nodes = $derived(proofNodes(levels, sel));
  const ok = $derived(verifyProof(levels[0][sel], steps, headerRoot));
  const dupCount = $derived(steps.filter((s) => s.duplicated).length);
  const tamperedCount = $derived(txs.filter((t, i) => t !== original(i)).length);
  const short = (h: Uint8Array, n = 4) => bytesToHex(h).slice(0, n);
  const isIn = (list: [number, number][], k: number, i: number) => list.some(([a, b]) => a === k && b === i);

  // ---- 布局：叶子等距排开，父节点在两个孩子正中；奇数层的“复制节点”画成虚线框 ----
  const SLOT = 50, NW = 42, NH = 24, ROW = 54, PAD = 6, TOP = 22;
  const geo = $derived.by(() => {
    const L = levels.length;
    const xs: number[][] = [];
    const ghosts: (number | null)[] = [];
    for (let k = 0; k < L; k++) {
      const len = levels[k].length;
      const row: number[] = [];
      if (k === 0) for (let i = 0; i < len; i++) row.push(PAD + SLOT / 2 + i * SLOT);
      else {
        const prev = xs[k - 1], g = ghosts[k - 1];
        for (let i = 0; i < len; i++) {
          const l = prev[2 * i], r = 2 * i + 1 < prev.length ? prev[2 * i + 1] : (g ?? l);
          row.push((l + r) / 2);
        }
      }
      xs.push(row);
      ghosts.push(len > 1 && len % 2 === 1 ? row[len - 1] + SLOT * 2 ** k : null);
    }
    const right = Math.max(...xs.flat(), ...ghosts.filter((g): g is number => g !== null));
    const y = (k: number) => TOP + (L - 1 - k) * ROW;
    return { xs, ghosts, y, width: right + NW / 2 + PAD, height: TOP + (L - 1) * ROW + NH + 22 };
  });

  function nodeClass(k: number, i: number): string {
    const c: string[] = [];
    if (changed[k]?.[i]) c.push("chg");
    if (isIn(nodes.siblings, k, i)) c.push("sib");
    if (isIn(nodes.path, k, i)) c.push("path");
    return c.join(" ");
  }
  function onKey(e: KeyboardEvent, i: number) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sel = i; }
  }
</script>

<div class="mk">
  <div class="mk-row">
    <span class="mk-k">交易笔数</span>
    <button type="button" onclick={() => newBlock(count - 1)} disabled={count <= MIN} aria-label="减少一笔交易">−</button>
    <b class="mk-n">{count}</b>
    <button type="button" onclick={() => newBlock(count + 1)} disabled={count >= MAX} aria-label="增加一笔交易">+</button>
    <span class="mk-k">（{MIN}–{MAX} 笔；改笔数相当于出一个新区块）</span>
  </div>

  <div class="mk-scroll">
    <svg viewBox={`0 0 ${geo.width} ${geo.height}`} style:min-width={`${Math.round(geo.width * 0.78)}px`} style:max-width={`${geo.width * 1.15}px`} role="img" aria-label="Merkle 树：底层是交易，顶端是 Merkle 根">
      {#each levels as row, k}
        {#if k > 0}
          {#each row as _, i}
            {@const cx = geo.xs[k][i]}
            {@const lx = geo.xs[k - 1][2 * i]}
            {@const rx = 2 * i + 1 < geo.xs[k - 1].length ? geo.xs[k - 1][2 * i + 1] : (geo.ghosts[k - 1] ?? lx)}
            <line x1={cx} y1={geo.y(k) + NH} x2={lx} y2={geo.y(k - 1)} class="edge" class:hot={isIn(nodes.path, k - 1, 2 * i) && isIn(nodes.path, k, i)} />
            <line x1={cx} y1={geo.y(k) + NH} x2={rx} y2={geo.y(k - 1)} class="edge" class:hot={isIn(nodes.path, k - 1, 2 * i + 1) && isIn(nodes.path, k, i)} />
          {/each}
        {/if}
      {/each}
      {#each levels as row, k}
        {#each row as h, i}
          {@const x = geo.xs[k][i] - NW / 2}
          {#if k === 0}
            <g class={`node leaf ${nodeClass(k, i)}`} class:selnode={i === sel} role="button" tabindex="0" aria-label={`交易 T${i + 1}：${txs[i]}`} aria-pressed={i === sel}
              onclick={() => (sel = i)} onkeydown={(e) => onKey(e, i)}>
              <rect x={x} y={geo.y(k)} width={NW} height={NH} rx="4" />
              <text x={geo.xs[k][i]} y={geo.y(k) + NH / 2} class="hx">{short(h)}</text>
              <text x={geo.xs[k][i]} y={geo.y(k) + NH + 13} class="lbl">T{i + 1}</text>
            </g>
          {:else}
            <g class={`node ${nodeClass(k, i)}`}>
              <rect x={x} y={geo.y(k)} width={NW} height={NH} rx="4" />
              <text x={geo.xs[k][i]} y={geo.y(k) + NH / 2} class="hx">{short(h)}</text>
            </g>
          {/if}
        {/each}
        {#if geo.ghosts[k] !== null}
          <g class="node ghost" class:chg={changed[k]?.[row.length - 1]}>
            <rect x={geo.ghosts[k]! - NW / 2} y={geo.y(k)} width={NW} height={NH} rx="4" />
            <text x={geo.ghosts[k]!} y={geo.y(k) + NH / 2} class="hx">{short(row[row.length - 1])}</text>
          </g>
        {/if}
      {/each}
      <text x={geo.xs.at(-1)![0]} y={TOP - 7} class="lbl root">Merkle 根</text>
    </svg>
  </div>
  <p class="mk-legend">
    <span class="sw path"></span>选中交易到根的路径　<span class="sw sib"></span>证明里要给的兄弟哈希　<span class="sw chg"></span>和出块时不同（被篡改）　<span class="sw ghost"></span>奇数个时复制最后一个。方块里是哈希的前 4 个十六进制字符；点底层方块选交易；树太宽时可以左右滑动。
  </p>

  <div class="mk-panel">
    <label class="mk-in">
      <span>交易 T{sel + 1} 的内容（直接改它就是“篡改”）</span>
      <input type="text" bind:value={txs[sel]} spellcheck="false" aria-label={`交易 T${sel + 1} 的内容`} />
    </label>
    <div class="mk-btns">
      <button type="button" onclick={tamper}>篡改 T{sel + 1}：金额 × 10</button>
      <button type="button" onclick={restore} disabled={tamperedCount === 0}>全部恢复</button>
    </div>
    {#if txs[sel].length === 0}
      <p class="mk-k">提示：内容为空也能算哈希，但真实交易不会是空的。</p>
    {/if}

    <p class="mk-k mk-h">轻节点验证 T{sel + 1}：一路上要用 {steps.length} 个兄弟哈希，而不是全部 {count} 笔交易。{#if dupCount > 0}其中 {dupCount} 个是奇数层复制出来的（图中没标蓝），就是它自己，轻节点自己就能算出来；真正要对方给的只有 {steps.length - dupCount} 个（{(steps.length - dupCount) * 32} 字节）。{:else}全部由对方给出，共 {steps.length} × 32 = {steps.length * 32} 字节。{/if}</p>
    <ol class="mk-steps">
      <li><code>h = {short(levels[0][sel], 8)}…</code>　T{sel + 1} 的交易 ID</li>
      {#each steps as s, k}
        <li><code>h = H({s.side === "left" ? `${short(s.sibling, 8)}… ‖ h` : `h ‖ ${short(s.sibling, 8)}…`})</code>　{s.duplicated ? "这一层是奇数个，兄弟就是它自己的复制" : `兄弟在${s.side === "left" ? "左" : "右"}边`}</li>
      {/each}
    </ol>
    <p class="mk-res" class:ok={ok} class:bad={!ok} aria-live="polite">
      算出的根 <code>{short(levels.at(-1)![0], 8)}…</code>　区块头里的根 <code>{short(headerRoot, 8)}…</code><br />
      {#if ok}
        ✓ 一致：T{sel + 1} 确实在这个区块里，而且内容没被改过。
      {:else}
        ✗ 不一致：{changed[0][sel] ? `T${sel + 1} 被改过` : "别的交易被改了，连带改变了路径上的某个兄弟哈希"}，证明失败。想蒙混过关，就得找到另一份内容，哈希出完全相同的值——这正是抗第二原像说“做不到”的事。
      {/if}
    </p>
  </div>
</div>

<style>
  .mk-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45em; font-size: 0.92em; }
  .mk-row button { min-width: 2.2em; }
  .mk-row button:disabled, .mk-btns button:disabled { opacity: 0.45; cursor: default; }
  .mk-n { font-family: var(--sl-font-mono); color: var(--kb-chain); min-width: 1.4em; text-align: center; }
  .mk-k { color: var(--sl-color-gray-3); font-size: 0.9em; }
  .mk-scroll { margin-top: 0.8em; overflow-x: auto; overflow-y: hidden; }
  .mk-scroll svg { display: block; width: 100%; height: auto; margin: 0 auto; }
  .edge { stroke: var(--sl-color-gray-4); stroke-width: 1.2; }
  .edge.hot { stroke: var(--kb-chain); stroke-width: 2; }
  .node rect { fill: var(--kb-surface); stroke: var(--sl-color-gray-4); stroke-width: 1.2; }
  .node .hx { font-family: var(--sl-font-mono); font-size: 12px; fill: var(--sl-color-white); text-anchor: middle; dominant-baseline: middle; }
  .lbl { font-size: 11px; fill: var(--sl-color-gray-3); text-anchor: middle; dominant-baseline: middle; }
  .lbl.root { fill: var(--sl-color-gray-2); }
  .node.leaf { cursor: pointer; }
  .node.leaf:focus { outline: none; }
  .node.leaf:focus-visible rect { stroke-width: 2; stroke: var(--sl-color-white); stroke-dasharray: 3 2; }
  .node.sib rect { fill: var(--kb-def-bg); stroke: var(--kb-def); stroke-width: 1.6; }
  .node.path rect { stroke: var(--kb-chain); stroke-width: 2.2; }
  .node.chg rect { fill: var(--kb-warn-bg); }
  .node.chg .hx { fill: var(--kb-warn); font-weight: 700; }
  .node.selnode .lbl { fill: var(--kb-chain); font-weight: 700; }
  .node.ghost rect { fill: none; stroke-dasharray: 4 3; stroke: var(--sl-color-gray-3); }
  .node.ghost .hx { fill: var(--sl-color-gray-3); }
  .node.ghost.chg rect { stroke: var(--kb-warn); }
  .node.ghost.chg .hx { fill: var(--kb-warn); }
  .mk-legend { margin: 0.5em 0 0; font-size: 0.82em; color: var(--sl-color-gray-3); line-height: 1.9; }
  .sw { display: inline-block; width: 0.9em; height: 0.9em; border-radius: 2px; vertical-align: -0.1em; margin-right: 0.25em; border: 1.5px solid var(--sl-color-gray-4); background: var(--kb-surface); }
  .sw.path { border-color: var(--kb-chain); border-width: 2px; }
  .sw.sib { border-color: var(--kb-def); background: var(--kb-def-bg); }
  .sw.chg { border-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .sw.ghost { border-style: dashed; background: none; }
  .mk-panel { margin-top: 0.9em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; padding: 0.6em 0.8em; background: var(--kb-surface); min-width: 0; }
  .mk-in { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .mk-in input { width: 100%; box-sizing: border-box; font-family: var(--sl-font-mono); }
  .mk-btns { display: flex; flex-wrap: wrap; gap: 0.5em; margin-top: 0.6em; }
  .mk-h { margin: 0.9em 0 0; }
  .mk-steps { margin: 0.4em 0 0; padding-left: 1.4em; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .mk-steps li { margin: 0.2em 0; overflow-wrap: anywhere; }
  .mk-steps code, .mk-res code { font-family: var(--sl-font-mono); color: var(--sl-color-white); background: none; padding: 0; }
  .mk-res { margin: 0.7em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.88em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .mk-res.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .mk-res.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
</style>
