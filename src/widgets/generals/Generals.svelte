<script lang="ts">
  import { runOM1, defaultLies, failingScenario, type V, type Tie } from "./generals";

  let { initialN = 4 }: { initialN?: 3 | 4 } = $props();

  let n: 3 | 4 = $state(initialN);
  let traitor: number | null = $state(initialN === 4 ? 3 : 2);
  let order: V = $state("attack");
  let tie: Tie = $state("retreat");
  let lies: Record<number, V> = $state(defaultLies(initialN, initialN === 4 ? 3 : 2, "attack"));
  let step = $state(3);
  let note = $state("");

  const NAMES = ["司令 S", "副官 B", "副官 C", "副官 D"];
  const SHORT = ["S", "B", "C", "D"];
  const word = (v: V) => (v === "attack" ? "进攻" : "撤退");
  const flip = (v: V): V => (v === "attack" ? "retreat" : "attack");

  function reset(fn: () => void) {
    fn();
    if (traitor !== null && traitor >= n) traitor = n - 1;
    lies = defaultLies(n, traitor, order);
    note = "";
  }
  function flipLie(to: number) {
    lies = { ...lies, [to]: flip(lies[to] ?? "attack") };
    note = "";
  }
  function findFail() {
    const s = failingScenario(n, tie);
    if (!s) { note = "找不到：4 位将军、1 个叛徒时，OM(1) 对叛徒的每一种发法都成功（测试里逐一枚举过）。"; return; }
    traitor = s.traitor; order = s.order; lies = { ...s.lies }; step = 3;
    note = `找到了：叛徒是${NAMES[s.traitor!]}，见下方结果。`;
  }

  const r = $derived(runOM1({ n, traitor, order, lies, tie }));
  const lts = $derived(Array.from({ length: n - 1 }, (_, i) => i + 1));
  const lieTargets = $derived(traitor === null ? [] : lts.filter((x) => x !== traitor));

  // ---- 图 ----
  const W = 320, H = 168, NW = 70, NH = 34;
  const pos = $derived.by(() => {
    const p: { x: number; y: number }[] = [{ x: W / 2, y: 22 }];
    const xs = n === 3 ? [85, 235] : [50, 160, 270];
    xs.forEach((x) => p.push({ x, y: 128 }));
    return p;
  });
  // 线段从节点框边缘出发
  function seg(a: { x: number; y: number }, b: { x: number; y: number }) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const tx = dx === 0 ? Infinity : (NW / 2 + 2) / Math.abs(dx);
    const ty = dy === 0 ? Infinity : (NH / 2 + 2) / Math.abs(dy);
    const k = Math.min(tx, ty);
    return { x1: a.x + dx * k, y1: a.y + dy * k, x2: b.x - dx * k, y2: b.y - dy * k };
  }
</script>

<div class="bg">
  <div class="bg-row">
    <span class="bg-k">将军人数</span>
    <span class="bg-group" role="group" aria-label="将军人数">
      <button type="button" aria-pressed={n === 3} onclick={() => reset(() => { n = 3; if (traitor === 3) traitor = 2; })}>3 位（1 司令 + 2 副官）</button>
      <button type="button" aria-pressed={n === 4} onclick={() => reset(() => (n = 4))}>4 位（1 司令 + 3 副官）</button>
    </span>
  </div>
  <div class="bg-row">
    <span class="bg-k">叛徒是</span>
    <span class="bg-group" role="group" aria-label="叛徒是谁">
      <button type="button" aria-pressed={traitor === null} onclick={() => reset(() => (traitor = null))}>没有</button>
      {#each Array.from({ length: n }, (_, i) => i) as i}
        <button type="button" aria-pressed={traitor === i} onclick={() => reset(() => (traitor = i))}>{NAMES[i]}</button>
      {/each}
    </span>
  </div>
  {#if traitor !== 0}
    <div class="bg-row">
      <span class="bg-k">忠诚司令的命令</span>
      <span class="bg-group" role="group" aria-label="司令的命令">
        <button type="button" aria-pressed={order === "attack"} onclick={() => reset(() => (order = "attack"))}>进攻</button>
        <button type="button" aria-pressed={order === "retreat"} onclick={() => reset(() => (order = "retreat"))}>撤退</button>
      </span>
    </div>
  {/if}
  {#if n === 3}
    <div class="bg-row">
      <span class="bg-k">平票（1 比 1）时</span>
      <span class="bg-group" role="group" aria-label="平票规则">
        <button type="button" aria-pressed={tie === "retreat"} onclick={() => { tie = "retreat"; note = ""; }}>默认撤退</button>
        <button type="button" aria-pressed={tie === "attack"} onclick={() => { tie = "attack"; note = ""; }}>默认进攻</button>
        <button type="button" aria-pressed={tie === "commander"} onclick={() => { tie = "commander"; note = ""; }}>听司令的</button>
      </span>
    </div>
  {/if}
  {#if traitor !== null}
    <div class="bg-row">
      <span class="bg-k">叛徒说的话<br /><small>（点一下改成相反的）</small></span>
      <span class="bg-group" role="group" aria-label="叛徒发出的消息">
        {#each lieTargets as to}
          <button type="button" class="bg-lie" onclick={() => flipLie(to)}>
            {traitor === 0 ? `对 ${SHORT[to]} 说：${word(lies[to] ?? "attack")}` : `对 ${SHORT[to]} 转告：“司令说${word(lies[to] ?? "attack")}”`}
          </button>
        {/each}
      </span>
    </div>
  {/if}

  <div class="bg-row bg-steps">
    <span class="bg-group" role="group" aria-label="步骤">
      <button type="button" aria-pressed={step === 1} onclick={() => (step = 1)}>① 司令下令</button>
      <button type="button" aria-pressed={step === 2} onclick={() => (step = 2)}>② 副官互相转告</button>
      <button type="button" aria-pressed={step === 3} onclick={() => (step = 3)}>③ 各自取多数</button>
    </span>
    <button type="button" onclick={findFail}>找一个让它失败的叛徒</button>
  </div>
  {#if note}<p class="bg-note" role="status">{note}</p>{/if}

  <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`第 ${step} 步的消息图`}>
    <defs>
      <marker id="bg-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" class="bg-head" />
      </marker>
    </defs>
    {#if step >= 1}
      {#each lts as L}
        {@const s = seg(pos[0], pos[L])}
        {@const m = r.step1[L]}
        <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} class={`bg-edge ${traitor === 0 ? "lie" : ""} ${step > 1 ? "faint" : ""}`} marker-end="url(#bg-arr)" />
        <text x={(s.x1 + s.x2) / 2 + (pos[L].x < W / 2 ? -14 : pos[L].x > W / 2 ? 14 : 12)} y={(s.y1 + s.y2) / 2} class={`bg-elabel ${m.value}`}>{word(m.value)}</text>
      {/each}
    {/if}
    {#if step >= 2}
      {#each lts as a}
        {#each lts as b}
          {#if a < b}
            {@const pa = pos[a]}
            {@const pb = pos[b]}
            {@const dist = Math.abs(pb.x - pa.x)}
            {@const lie = a === traitor || b === traitor}
            <path d={`M ${pa.x + (pb.x > pa.x ? 1 : -1) * 10} ${pa.y + NH / 2} Q ${(pa.x + pb.x) / 2} ${pa.y + NH / 2 + dist * 0.12 + 6} ${pb.x - (pb.x > pa.x ? 1 : -1) * 10} ${pb.y + NH / 2}`} class={`bg-edge relay ${lie ? "lie" : ""}`} marker-start="url(#bg-arr)" marker-end="url(#bg-arr)" />
          {/if}
        {/each}
      {/each}
    {/if}
    {#each Array.from({ length: n }, (_, i) => i) as i}
      {@const d = r.decisions[i]}
      <g class={`bg-node ${i === traitor ? "traitor" : ""} ${step === 3 && d ? d : ""}`}>
        <rect x={pos[i].x - NW / 2} y={pos[i].y - NH / 2} width={NW} height={NH} rx="6" />
        <text x={pos[i].x} y={pos[i].y - 3} class="bg-nlabel">{NAMES[i]}</text>
        <text x={pos[i].x} y={pos[i].y + 11} class="bg-nsub">{i === traitor ? "叛徒" : step === 3 && d ? `决定：${word(d)}` : "忠诚"}</text>
      </g>
    {/each}
  </svg>

  {#if step === 1}
    <p class="bg-explain">司令把命令发给每个副官。{traitor === 0 ? "叛徒司令可以对不同的人说不同的话。" : "忠诚的司令对每个人说的都一样。"}</p>
  {:else}
    <ul class="bg-recv">
      {#each lts as L}
        <li class:traitor={L === traitor}>
          <b>{SHORT[L]}</b> 收到：
          {#each r.received[L] as m, k}
            <span class={`chip ${m.value}`}>{m.from === 0 ? "S 说" : `${SHORT[m.from]} 转告`}{word(m.value)}</span>{k < r.received[L].length - 1 ? " " : ""}
          {/each}
          {#if step === 3}
            {#if L === traitor}<span class="bg-dim">（叛徒，不管它怎么做）</span>
            {:else}<span class="nw">⇒ <b class={`dec ${r.decisions[L]}`}>{word(r.decisions[L]!)}</b></span>{/if}
          {/if}
        </li>
      {/each}
    </ul>
    {#if step === 2}<p class="bg-explain">每个副官把“司令跟我说了什么”转告其他副官。{traitor !== null && traitor > 0 ? "叛徒副官可以转告假话。" : ""}一共 {r.messages} 条消息。</p>{/if}
  {/if}

  {#if step === 3}
    <div class="bg-verdict">
      <p class={r.ic1 ? "ok" : "bad"}><b>{r.ic1 ? "✓" : "✗"} 一致</b>：所有忠诚副官{r.ic1 ? "做了同样的决定" : "的决定不一样——有人进攻、有人撤退"}。</p>
      {#if r.ic2 === null}
        <p class="muted"><b>— 有效</b>：司令是叛徒，不要求“服从命令”，只要求忠诚副官彼此一致。</p>
      {:else}
        <p class={r.ic2 ? "ok" : "bad"}><b>{r.ic2 ? "✓" : "✗"} 有效</b>：忠诚司令下令“{word(order)}”，忠诚副官{r.ic2 ? "都照做了" : "没有全部照做"}。</p>
      {/if}
      {#if n === 3 && (!r.ic1 || r.ic2 === false)}
        <p class="bg-explain">3 位将军时，换哪种平票规则都会在某种叛徒安排下失败：点“找一个让它失败的叛徒”试试三种规则。</p>
      {:else if n === 4 && traitor !== null}
        <p class="bg-explain">4 位将军时，每个忠诚副官手里有 3 条消息，叛徒最多污染其中 1 条，多数票总是对的。随便改叛徒的话试试。</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .bg-row { display: flex; flex-wrap: wrap; gap: 0.35em 0.6em; align-items: center; margin-bottom: 0.5em; }
  .bg-k { font-size: 0.85em; color: var(--sl-color-gray-2); min-width: 6.5em; }
  .bg-k small { color: var(--sl-color-gray-3); }
  .bg-group { display: flex; flex-wrap: wrap; gap: 0.35em; }
  .bg-lie { border-color: var(--kb-warn); }
  .bg-steps { margin-top: 0.4em; }
  .bg-note { margin: 0 0 0.3em; font-size: 0.85em; color: var(--sl-color-gray-2); }
  svg { width: 100%; max-width: 420px; height: auto; display: block; margin: 0.4em auto 0; }
  .bg-head { fill: var(--sl-color-gray-3); }
  .bg-edge { stroke: var(--sl-color-gray-3); stroke-width: 1.4; fill: none; }
  .bg-edge.lie { stroke: var(--kb-warn); stroke-dasharray: 4 3; }
  .bg-edge.faint { opacity: 0.45; }
  .bg-elabel { font-size: 11px; text-anchor: middle; dominant-baseline: middle; paint-order: stroke; stroke: var(--sl-color-black); stroke-width: 4px; stroke-linejoin: round; }
  .bg-elabel.attack { fill: var(--kb-chain); }
  .bg-elabel.retreat { fill: var(--kb-def); }
  .bg-node rect { fill: var(--kb-surface); stroke: var(--sl-color-gray-4); stroke-width: 1.2; }
  .bg-node.traitor rect { stroke: var(--kb-warn); stroke-width: 2.2; }
  .bg-node.attack rect { stroke: var(--kb-chain); stroke-width: 2.2; }
  .bg-node.retreat rect { stroke: var(--kb-def); stroke-width: 2.2; }
  .bg-nlabel { font-size: 11.5px; font-weight: 600; text-anchor: middle; fill: var(--sl-color-white); }
  .bg-nsub { font-size: 10px; text-anchor: middle; fill: var(--sl-color-gray-2); }
  .bg-node.traitor .bg-nsub { fill: var(--kb-warn); }
  .bg-recv { list-style: none; padding: 0; margin: 0.6em 0 0; font-size: 0.86em; color: var(--sl-color-gray-2); }
  .bg-recv li { padding: 0.3em 0; border-top: 1px solid var(--sl-color-gray-5); line-height: 1.9; }
  .bg-recv li.traitor { opacity: 0.6; }
  .bg-recv b { color: var(--sl-color-white); }
  .chip { display: inline-block; padding: 0 0.4em; border-radius: 4px; font-size: 0.92em; line-height: 1.6; border: 1px solid var(--sl-color-gray-4); white-space: nowrap; }
  .chip.attack { border-color: var(--kb-chain); color: var(--kb-chain); }
  .chip.retreat { border-color: var(--kb-def); color: var(--kb-def); }
  .dec.attack { color: var(--kb-chain); }
  .dec.retreat { color: var(--kb-def); }
  .nw { white-space: nowrap; }
  .bg-dim { color: var(--sl-color-gray-3); }
  .bg-explain { margin: 0.5em 0 0; font-size: 0.84em; color: var(--sl-color-gray-3); }
  .bg-verdict { margin-top: 0.6em; font-size: 0.88em; }
  .bg-verdict p { margin: 0.3em 0 0; padding: 0.35em 0.7em; border-radius: 5px; color: var(--sl-color-white); }
  .bg-verdict p.ok { border-left: 3px solid var(--kb-def); background: color-mix(in srgb, var(--kb-def) 10%, transparent); }
  .bg-verdict p.bad { border-left: 3px solid var(--kb-warn); background: var(--kb-warn-bg); }
  .bg-verdict p.muted { border-left: 3px solid var(--sl-color-gray-4); color: var(--sl-color-gray-2); }
  .bg-verdict p.bg-explain { padding: 0; background: none; border: none; color: var(--sl-color-gray-3); }
</style>
