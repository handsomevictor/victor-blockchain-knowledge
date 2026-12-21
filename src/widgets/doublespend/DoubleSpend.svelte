<script lang="ts">
  import { simulate, ledgerAt, TXS, type TxId } from "./doublespend";

  let { initialSeed = 1 }: { initialSeed?: number } = $props();

  let seed = $state(initialSeed);
  let doubleSpend = $state(true);
  let consensus = $state(false);

  const sim = $derived(simulate({ doubleSpend, consensus, seed }));

  // 时间轴：默认停在最后，直接看到结果；“播放”从 0 开始重放。
  let t = $state(10000);
  let raf = 0;
  const now = $derived(Math.min(t, sim.endTime));
  const done = $derived(now >= sim.endTime);

  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  function play() {
    stop();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { t = sim.endTime; return; }
    const end = sim.endTime, dur = 2600, t0 = performance.now();
    const tick = (ts: number) => {
      const k = Math.min(1, (ts - t0) / dur);
      t = Math.round(k * end);
      raf = k < 1 ? requestAnimationFrame(tick) : 0;
    };
    t = 0;
    raf = requestAnimationFrame(tick);
  }
  function reroll() {
    stop();
    let s = seed;
    while (s === seed) s = 1 + Math.floor(Math.random() * 9999);
    seed = s;
    t = 10000;
  }
  function set(fn: () => void) { stop(); fn(); t = 10000; }
  $effect(() => stop);

  const who = (w: TxId | null) => (w === "bob" ? "Bob" : w === "carol" ? "Carol" : "还没人");
  const verdict = $derived.by(() => {
    const { tally, consistent } = sim;
    if (consistent) {
      const w = sim.nodes[0].winner;
      return { ok: true, text: `4 个节点的账本完全一致：这 10 元给了 ${who(w)}。` };
    }
    return {
      ok: false,
      text: `账本分裂了：${tally.bob} 个节点认为钱给了 Bob，${tally.carol} 个认为给了 Carol。两人都可能已经发货——Alice 用 10 元换到了 20 元的东西。`,
    };
  });
  const kindMark: Record<string, string> = { accept: "✓", reject: "✗", pending: "…", block: "■", ignore: "·" };
</script>

<div class="ds">
  <div class="ds-row">
    <span class="ds-k">Alice（只有 10 元）</span>
    <span class="ds-group" role="group" aria-label="Alice 的操作">
      <button type="button" aria-pressed={!doubleSpend} onclick={() => set(() => (doubleSpend = false))}>只付给 Bob</button>
      <button type="button" aria-pressed={doubleSpend} onclick={() => set(() => (doubleSpend = true))}>同时付给 Bob 和 Carol</button>
    </span>
  </div>
  <div class="ds-row">
    <span class="ds-k">统一排序规则</span>
    <span class="ds-group" role="group" aria-label="统一排序规则">
      <button type="button" aria-pressed={!consensus} onclick={() => set(() => (consensus = false))}>关：各自先到先得</button>
      <button type="button" aria-pressed={consensus} onclick={() => set(() => (consensus = true))}>开：照出块者的区块记账</button>
    </span>
  </div>
  <div class="ds-row">
    <button type="button" onclick={reroll}>换一种网络延迟</button>
    <button type="button" onclick={play}>▶ 从头播放</button>
    <span class="ds-seed">网络 #{seed}</span>
  </div>

  <label class="ds-time">
    <span>时间 <b>{now}</b> ms</span>
    <input type="range" min="0" max={sim.endTime} step="1" value={now}
      oninput={(e) => { stop(); t = Number((e.currentTarget as HTMLInputElement).value); }}
      aria-label="时间（毫秒）" />
  </label>

  <p class="ds-verdict" class:ok={done && verdict.ok} class:bad={done && !verdict.ok} aria-live="polite">
    {#if done}{verdict.ok ? "✓ " : "✗ "}{verdict.text}
    {:else}消息还在路上……（拖到最右或等播放结束看结果）{/if}
  </p>

  <div class="ds-nodes">
    {#each sim.nodes as node, i}
      {@const l = ledgerAt(node, now)}
      {@const w = l.Bob > 0 ? "bob" : l.Carol > 0 ? "carol" : null}
      <section class="ds-node" class:bob={w === "bob"} class:carol={w === "carol"}>
        <header>
          <span class="ds-name">{node.name}</span>
          {#if sim.proposer === i}<span class="ds-badge">本轮出块者</span>{/if}
        </header>
        <table>
          <tbody>
            <tr><th>Alice</th><td>{l.Alice}</td><th>Bob</th><td class="b">{l.Bob}</td><th>Carol</th><td class="c">{l.Carol}</td></tr>
          </tbody>
        </table>
        <ol class="ds-log">
          {#each node.events as e}
            {#if e.t <= now}
              <li class={e.kind}><span class="ds-t">{e.t} ms</span><span class="ds-m" aria-hidden="true">{kindMark[e.kind]}</span><span>{e.note}</span></li>
            {/if}
          {/each}
          {#if node.events.every((e) => e.t > now)}<li class="wait"><span>还什么都没收到</span></li>{/if}
        </ol>
        <p class="ds-says">{#if w}这个节点认为：钱给了 <b>{who(w)}</b>{:else}这个节点认为：钱还没付给任何人{/if}</p>
      </section>
    {/each}
  </div>

  <p class="ds-legend">
    <span class="sw b"></span>{TXS.bob.label}　<span class="sw c"></span>{TXS.carol.label}
    {#if consensus}　<span class="blk">■</span> 区块　… 待确认（不算数）{/if}
  </p>
</div>

<style>
  .ds-row { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; align-items: center; margin-bottom: 0.6em; }
  .ds-k { color: var(--sl-color-gray-2); font-size: 0.92em; min-width: 9em; }
  .ds-group { display: inline-flex; flex-wrap: wrap; gap: 0.35em; }
  .ds-seed { font-family: var(--sl-font-mono); font-size: 0.85em; color: var(--sl-color-gray-3); }
  .ds-time { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3em 0.9em; margin: 0.4em 0 0.2em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .ds-time b { font-family: var(--sl-font-mono); color: var(--sl-color-white); font-weight: 600; display: inline-block; min-width: 2.5em; text-align: right; }
  .ds-time input { flex: 1 1 12em; min-width: 0; accent-color: var(--kb-chain); }
  .ds-verdict { margin: 0.6em 0 0.9em; padding: 0.55em 0.8em; border-radius: 6px; border: 1px solid var(--sl-color-gray-5); color: var(--sl-color-gray-2); font-size: 0.93em; }
  .ds-verdict.ok { border-color: var(--kb-def); color: var(--sl-color-white); background: var(--kb-def-bg); }
  .ds-verdict.bad { border-color: var(--kb-warn); color: var(--sl-color-white); background: var(--kb-warn-bg); }
  .ds-nodes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 0.7em; }
  .ds-node { min-width: 0; border: 1px solid var(--sl-color-gray-5); border-left-width: 4px; border-radius: 6px; padding: 0.55em 0.7em; background: var(--kb-surface); }
  .ds-node.bob { border-left-color: var(--kb-def); }
  .ds-node.carol { border-left-color: var(--kb-chain); }
  .ds-node header { display: flex; align-items: center; justify-content: space-between; gap: 0.5em; }
  .ds-name { font-weight: 600; color: var(--sl-color-white); }
  .ds-badge { font-size: 0.78em; padding: 0.05em 0.5em; border-radius: 4px; border: 1px solid var(--kb-chain); color: var(--kb-chain); }
  table { width: 100%; margin: 0.4em 0; border-collapse: collapse; font-size: 0.85em; display: table; }
  th, td { padding: 0.15em 0.25em; border: none; background: none; text-align: left; }
  th { color: var(--sl-color-gray-3); font-weight: 500; }
  td { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  td.b { color: var(--kb-def); }
  td.c { color: var(--kb-chain); }
  .ds-log { list-style: none; margin: 0; padding: 0; font-size: 0.8em; line-height: 1.5; min-height: 4.5em; }
  .ds-log li { display: grid; grid-template-columns: 3.9em 1.1em minmax(0, 1fr); gap: 0.2em; margin: 0.15em 0; color: var(--sl-color-gray-2); }
  .ds-log li.wait { display: block; color: var(--sl-color-gray-3); }
  .ds-t { font-family: var(--sl-font-mono); color: var(--sl-color-gray-3); }
  .ds-m { text-align: center; }
  .ds-log li.accept .ds-m { color: var(--kb-def); }
  .ds-log li.reject .ds-m { color: var(--kb-warn); }
  .ds-log li.block .ds-m { color: var(--kb-chain); }
  .ds-log li.block { color: var(--sl-color-white); }
  .ds-says { margin: 0.4em 0 0; font-size: 0.85em; color: var(--sl-color-gray-3); }
  .ds-node.bob .ds-says b { color: var(--kb-def); }
  .ds-node.carol .ds-says b { color: var(--kb-chain); }
  .ds-legend { margin-top: 0.8em; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .sw { display: inline-block; width: 0.9em; height: 3px; vertical-align: middle; margin-right: 0.3em; }
  .sw.b { background: var(--kb-def); }
  .sw.c { background: var(--kb-chain); }
  .ds-legend .blk { color: var(--kb-chain); }
</style>
