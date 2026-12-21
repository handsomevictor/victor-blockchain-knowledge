<script lang="ts">
  import {
    quorumSize, minOverlap, worstHonestOverlap, isSafe, maxTolerable,
    analyze, worstPair, randomPair, byzantineSet, validateQuorumInputs, MAX_N,
  } from "./quorum";

  let { initialN = 4, initialF = 1 }: { initialN?: number; initialF?: number } = $props();

  let nText = $state(String(initialN));
  let fText = $state(String(initialF));
  const num = (t: string) => (t.trim() === "" ? Number.NaN : Number(t));
  const n = $derived(num(nText));
  const f = $derived(num(fText));
  const err = $derived(validateQuorumInputs(n, f));

  const q = $derived(err ? 0 : quorumSize(n, f));
  const byz = $derived(err ? [] : byzantineSet(n, f));

  // 两个集合：默认“最坏情况”。n、f 一变就重置。
  // svelte-ignore state_referenced_locally
  const init = validateQuorumInputs(initialN, initialF) ? { A: [], B: [] } : worstPair(initialN, initialF);
  let A: number[] = $state(init.A);
  let B: number[] = $state(init.B);
  let how = $state("worst");
  function setWorst() {
    if (err) return;
    const p = worstPair(n, f);
    A = p.A; B = p.B; how = "worst";
  }
  function setRandom() {
    if (err) return;
    const p = randomPair(n, q, Math.floor(Math.random() * 1e9));
    A = p.A; B = p.B; how = "random";
  }
  $effect(() => { void n; void f; if (!validateQuorumInputs(n, f)) { const p = worstPair(n, f); A = p.A; B = p.B; how = "worst"; } });

  // 点一下节点：不在 → A → B → A 和 B → 不在
  function cycle(i: number) {
    const a = A.includes(i), b = B.includes(i);
    const st = a && b ? 3 : b ? 2 : a ? 1 : 0;
    const nx = (st + 1) % 4;
    A = nx === 1 || nx === 3 ? [...A.filter((x) => x !== i), i].sort((x, y) => x - y) : A.filter((x) => x !== i);
    B = nx === 2 || nx === 3 ? [...B.filter((x) => x !== i), i].sort((x, y) => x - y) : B.filter((x) => x !== i);
    how = "manual";
  }

  const r = $derived(err ? null : analyze(n, q, byz, A, B));
  const safe = $derived(err ? false : isSafe(n, f));
  const name = (i: number) => `#${i + 1}`;
  const list = (xs: number[]) => (xs.length ? xs.map(name).join("、") : "无");
  const stateOf = (i: number) => (A.includes(i) && B.includes(i) ? "ab" : A.includes(i) ? "a" : B.includes(i) ? "b" : "none");
  const stateText: Record<string, string> = { ab: "在 A 和 B 里", a: "只在 A 里", b: "只在 B 里", none: "不在任何集合" };
</script>

<div class="qm">
  <div class="qm-ctl">
    <label>
      <span>节点总数 n：<b>{Number.isFinite(n) ? n : "?"}</b></span>
      <span class="qm-row">
        <input type="range" min="3" max={MAX_N} step="1" value={Number.isFinite(n) ? Math.min(MAX_N, Math.max(3, n)) : 4} oninput={(e) => (nText = e.currentTarget.value)} aria-label="节点总数（滑块）" />
        <input type="number" min="3" max={MAX_N} step="1" value={nText} oninput={(e) => (nText = e.currentTarget.value)} aria-label="节点总数 n" />
      </span>
    </label>
    <label>
      <span>拜占庭（作恶）节点数 f：<b>{Number.isFinite(f) ? f : "?"}</b></span>
      <span class="qm-row">
        <input type="range" min="0" max={Number.isFinite(n) ? Math.max(0, Math.min(MAX_N, n) - 1) : 3} step="1" value={Number.isFinite(f) ? f : 1} oninput={(e) => (fText = e.currentTarget.value)} aria-label="拜占庭节点数（滑块）" />
        <input type="number" min="0" max={MAX_N - 1} step="1" value={fText} oninput={(e) => (fText = e.currentTarget.value)} aria-label="拜占庭节点数 f" />
      </span>
    </label>
  </div>

  {#if err || !r}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <p class="qm-rule">
      每个节点最多只能等 <b>n − f = {q}</b> 张票（f 个坏节点可能一直不回话），所以凑够 <b>{q}</b> 张就算“法定人数”。
      {#if n >= 3 * f + 1}
        n = {n} 时最多能容忍 {maxTolerable(n)} 个坏节点。
      {/if}
    </p>

    <div class="qm-btns">
      <button type="button" aria-pressed={how === "worst"} onclick={setWorst}>最坏情况</button>
      <button type="button" aria-pressed={how === "random"} onclick={setRandom}>随机抽两组</button>
      <span class="qm-hint">也可以直接点节点：不在 → A → B → A 和 B</span>
    </div>

    <div class="qm-nodes" role="group" aria-label="节点（点击切换所属集合）">
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        <button
          type="button"
          class={`qm-node ${stateOf(i)} ${byz.includes(i) ? "byz" : ""}`}
          onclick={() => cycle(i)}
          aria-label={`节点 ${name(i)}，${byz.includes(i) ? "拜占庭节点" : "诚实节点"}，${stateText[stateOf(i)]}`}
        >
          <span class="qm-num">{i + 1}</span>
          {#if byz.includes(i)}<span class="qm-bad" aria-hidden="true">坏</span>{/if}
        </button>
      {/each}
    </div>
    <p class="qm-legend">
      <span class="sw a"></span>集合 A（投了“进攻”）　<span class="sw b"></span>集合 B（投了“撤退”）　<span class="sw ab"></span>两边都在　<span class="sw byz"></span>红框 = 拜占庭节点
    </p>

    <table class="qm-res">
      <tbody>
        <tr><th>集合 A / 集合 B 的人数</th><td>{r.sizeA} / {r.sizeB}<span class="qm-dim">（需要 {q}）</span></td></tr>
        <tr><th>交集</th><td>{r.overlap.length} 个：{list(r.overlap)}</td></tr>
        <tr><th>交集里的诚实节点</th><td class={r.honestOverlap.length ? "ok" : "bad"}>{r.honestOverlap.length} 个：{list(r.honestOverlap)}</td></tr>
      </tbody>
    </table>

    {#if !r.aIsQuorum || !r.bIsQuorum}
      <p class="qm-note">
        {#if !r.aIsQuorum}集合 A 只有 {r.sizeA} 个节点，{/if}{#if !r.bIsQuorum}集合 B 只有 {r.sizeB} 个节点，{/if}不够法定人数 {q}，凑不够票就什么也确认不了。再点几个节点补齐看看。
      </p>
    {:else if r.conflictPossible}
      <p class="qm-verdict bad" role="status">
        <b>危险：</b>交集里{r.overlap.length ? "全是坏节点" : "一个节点都没有"}。坏节点可以对 A 说“进攻”、对 B 说“撤退”，两组都凑够了 {q} 票，<b>两个冲突的结果都会被确认</b>。
      </p>
    {:else}
      <p class="qm-verdict ok" role="status">
        <b>安全：</b>交集里有诚实节点 {name(r.honestOverlap[0])}。诚实节点同一轮只投一票，不会既投“进攻”又投“撤退”，所以 A 和 B 不可能确认两个相反的结果。
      </p>
    {/if}

    <div class="qm-math">
      <p>
        {#if 2 * q - n > 0}
          无论怎么选，两个 {q} 人的集合至少重叠 2 × {q} − {n} = <b>{minOverlap(n, q)}</b> 个（可以更多）。
        {:else}
          2 × {q} − {n} ≤ 0：两个 {q} 人的集合<b>可以完全不重叠</b>。
        {/if}
        {#if safe}
          坏节点最多 {f} 个，就算全在重叠里，重叠里也至少还有 <b>{worstHonestOverlap(n, f)}</b> 个诚实节点。
        {:else if f === 0}
          这时不用坏人，两组诚实节点各自就能凑够票。
        {:else}
          坏人会把重叠安排成正好由 <b>{Math.min(f, q)}</b> 个坏节点组成，一个诚实节点都不留。
        {/if}
      </p>
      <p class={safe ? "ok" : "bad"}>
        {#if safe}
          n = {n} ≥ 3f + 1 = {3 * f + 1}：<b>永远安全</b>，“最坏情况”按钮也找不到冲突。
        {:else}
          n = {n} &lt; 3f + 1 = {3 * f + 1}：<b>存在冲突的选法</b>，按“最坏情况”就能看到。要容忍 {f} 个坏节点，至少需要 {3 * f + 1} 个节点。
        {/if}
      </p>
    </div>
  {/if}
</div>

<style>
  .qm-ctl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 0.6em 1em; }
  .qm-ctl label { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .qm-ctl b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .qm-row { display: flex; gap: 0.5em; align-items: center; }
  .qm-row input[type="range"] { flex: 1 1 auto; min-width: 0; accent-color: var(--kb-chain); }
  .qm-row input[type="number"] { width: 4.5em; font-family: var(--sl-font-mono); }
  .qm-rule { margin: 0.7em 0 0; font-size: 0.86em; color: var(--sl-color-gray-2); }
  .qm-rule b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .qm-btns { display: flex; flex-wrap: wrap; gap: 0.5em; align-items: center; margin-top: 0.7em; }
  .qm-hint { font-size: 0.8em; color: var(--sl-color-gray-3); }
  .qm-nodes { display: flex; flex-wrap: wrap; gap: 0.55em; margin-top: 0.8em; padding: 0.45em 0.5em 0 0; }
  .qm-node {
    position: relative; width: 2.6em; height: 2.6em; padding: 0; border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    font-family: var(--sl-font-mono); font-size: 0.9em;
    border: 2px solid var(--sl-color-gray-4); background: var(--kb-surface-2); color: var(--sl-color-white);
  }
  .qm-node.a { background: color-mix(in srgb, var(--kb-chain) 45%, var(--kb-surface)); }
  .qm-node.b { background: color-mix(in srgb, var(--kb-def) 45%, var(--kb-surface)); }
  .qm-node.ab { background: linear-gradient(90deg, color-mix(in srgb, var(--kb-chain) 55%, var(--kb-surface)) 50%, color-mix(in srgb, var(--kb-def) 55%, var(--kb-surface)) 50%); }
  .qm-node.byz { border: 3px solid var(--kb-warn); }
  .qm-num { font-weight: 600; }
  .qm-bad { position: absolute; top: -0.5em; right: -0.35em; font-size: 0.62em; line-height: 1; padding: 0.15em 0.25em; border-radius: 4px; background: var(--kb-warn); color: var(--sl-color-black); font-family: var(--sl-font-system); }
  .qm-legend { margin: 0.5em 0 0; font-size: 0.8em; color: var(--sl-color-gray-3); line-height: 1.8; }
  .sw { display: inline-block; width: 0.9em; height: 0.9em; border-radius: 50%; vertical-align: -0.1em; margin-right: 0.25em; border: 1px solid var(--sl-color-gray-4); }
  .sw.a { background: color-mix(in srgb, var(--kb-chain) 45%, var(--kb-surface)); }
  .sw.b { background: color-mix(in srgb, var(--kb-def) 45%, var(--kb-surface)); }
  .sw.ab { background: linear-gradient(90deg, color-mix(in srgb, var(--kb-chain) 55%, var(--kb-surface)) 50%, color-mix(in srgb, var(--kb-def) 55%, var(--kb-surface)) 50%); }
  .sw.byz { background: transparent; border: 2px solid var(--kb-warn); }
  .qm-res { width: 100%; margin: 0.7em 0 0; border-collapse: collapse; font-size: 0.86em; display: table; }
  .qm-res th, .qm-res td { padding: 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; }
  .qm-res th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; width: 42%; }
  .qm-res td { font-family: var(--sl-font-mono); color: var(--sl-color-white); word-break: break-word; }
  .qm-res td.ok { color: var(--kb-def); font-weight: 600; }
  .qm-res td.bad { color: var(--kb-warn); font-weight: 600; }
  .qm-dim { color: var(--sl-color-gray-3); font-family: var(--sl-font-system); }
  .qm-note { margin: 0.6em 0 0; font-size: 0.86em; color: var(--sl-color-gray-2); }
  .qm-verdict { margin: 0.6em 0 0; padding: 0.45em 0.7em; border-radius: 5px; font-size: 0.88em; color: var(--sl-color-white); }
  .qm-verdict.ok { border-left: 3px solid var(--kb-def); background: color-mix(in srgb, var(--kb-def) 10%, transparent); }
  .qm-verdict.bad { border-left: 3px solid var(--kb-warn); background: var(--kb-warn-bg); }
  .qm-math { margin-top: 0.7em; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .qm-math p { margin: 0.3em 0 0; }
  .qm-math b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .qm-math .ok b { color: var(--kb-def); }
  .qm-math .bad b { color: var(--kb-warn); }
</style>
