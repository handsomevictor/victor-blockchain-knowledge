<script lang="ts">
  import { waterfall, liqPrice, backstopPrice, bankruptPrice, type Position } from "./margin";

  // 固定的例子：100 个 ETH 多头，入场 1,500 美元，10 倍杠杆（逐仓保证金 15,000），ETH 最大 25 倍 → 维持保证金率 2%
  const pos: Position = { side: 1, entry: 1500, size: 100, margin: 15_000, maxLev: 25 };
  const liq = liqPrice(pos)!;
  const bsp = backstopPrice(pos);
  const bk = bankruptPrice(pos);

  let gap = $state(1375);
  let bookAbsorbs = $state(true);
  let unwind = $state(1360);

  const w = $derived(waterfall({ pos, gap, bookAbsorbs, unwind }));
  const f = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${f(Math.abs(x))}`;

  const STEPS = [
    { key: "safe", t: "没有清算", d: `标记价高于强平价 ${f(liq)}` },
    { key: "book", t: "第 1 道：订单簿市价平仓", d: "谁都可以接这笔单；剩余保证金还给你" },
    { key: "backstop", t: "第 2 道：清算金库（HLP）接管", d: `账户价值跌破维持保证金的 2/3（约 ${f(bsp)}）` },
    { key: "adl", t: "第 3 道：自动减仓（ADL）", d: `价格越过破产价 ${f(bk)}，账户价值为负` },
  ] as const;
</script>

<div class="wf">
  <p class="wf-pos">例子：100 个 ETH <b>多头</b>，入场 1,500 美元，10 倍杠杆，逐仓保证金 15,000 美元；ETH 最大 25 倍，维持保证金率 2%。强平价 <b>{f(liq)}</b>，后备线 <b>{f(bsp)}</b>，破产价 <b>{f(bk)}</b>。</p>

  <label class="wf-slider">价格突然跳到（标记价）：<b>{f(gap)}</b>
    <input type="range" min="1300" max="1450" step="1" value={gap} oninput={(e) => (gap = Number(e.currentTarget.value))} />
  </label>
  <label class="wf-check"><input type="checkbox" checked={bookAbsorbs} onchange={(e) => (bookAbsorbs = e.currentTarget.checked)} /> 订单簿上有足够的买单接住这 100 个 ETH</label>
  {#if w.final === "backstop"}
    <label class="wf-slider">清算金库接手后，最终在这个价格平掉：<b>{f(unwind)}</b>
      <input type="range" min="1300" max="1420" step="1" value={unwind} oninput={(e) => (unwind = Number(e.currentTarget.value))} />
    </label>
  {/if}

  <ol class="wf-steps">
    {#each STEPS as s}
      <li class:on={w.final === s.key} class:passed={STEPS.findIndex((x) => x.key === w.final) > STEPS.findIndex((x) => x.key === s.key) && s.key !== "safe"}>
        <b>{s.t}</b><span>{s.d}</span>
      </li>
    {/each}
  </ol>

  <div class="wf-out" aria-live="polite">
    {#if w.final === "safe"}
      <p>还没到强平价。此刻平仓的话，你拿回 <b>{f(w.traderBack)}</b> 美元（亏 {f(w.traderLoss)}）。</p>
    {:else if w.final === "book"}
      <p>清算引擎把 100 个 ETH 当作市价卖单送进订单簿，按约 {f(gap)} 成交（真实情况下大仓位每次先平 20%）。你拿回剩余保证金 <b>{f(w.traderBack)}</b> 美元，亏 {f(w.traderLoss)}。HLP 不参与，盈亏 0。</p>
    {:else if w.final === "backstop"}
      <p>{gap > bsp ? `订单簿接不住，价格继续滑到后备线约 ${f(w.takeover!)}` : `价格直接跳到后备线以下（${f(gap)}）`}：清算金库按 {f(w.takeover!)} 接管仓位和剩下的保证金。<b>你拿回 0</b>，15,000 美元全部亏掉（维持保证金不退，留作清算金库的缓冲）。</p>
      <p>清算金库之后在 {f(unwind)} 平掉，盈亏 = 15,000 + 100 × ({f(unwind)} − 1,500) = <b class:pos={w.hlpPnl > 0} class:neg={w.hlpPnl < 0}>{signed(w.hlpPnl)}</b> 美元。{w.hlpPnl >= 0 ? "平均来看后备清算是赚钱的，这部分利润归 HLP 的存款人。" : "跌破破产价才平掉，HLP 亏钱：这是 HLP 存款人承担的风险。"}</p>
    {:else}
      <p>价格一下子越过了破产价，账户价值变成 <b class="neg">−{f(w.deficit)}</b> 美元，你的 15,000 美元保证金全部亏光。</p>
      <p>为了不留坏账，系统触发<b>自动减仓（ADL）</b>：对面盈利最多、杠杆最高的空头被强制按上一个标记价平仓，<b>少赚的部分填上这 {f(w.deficit)} 美元的窟窿</b>。没有持仓的人永远不分摊损失。</p>
    {/if}
  </div>
  <p class="wf-foot">简化：只看这一个逐仓仓位、价格“一下子”跳到某处；不计手续费与资金费。真实系统里清算按标记价逐块检查，后备清算与 ADL 的细节见正文。</p>
</div>

<style>
  .wf-pos { margin: 0 0 0.5em; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .wf-pos b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .wf-slider { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.83em; color: var(--sl-color-gray-2); margin: 0.3em 0; }
  .wf-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .wf-slider input { width: 100%; }
  .wf-check { display: flex; gap: 0.4em; align-items: center; font-size: 0.83em; color: var(--sl-color-gray-2); margin: 0.3em 0; }
  .wf-steps { list-style: none; padding: 0; margin: 0.6em 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5em, 1fr)); gap: 0.4em; }
  .wf-steps li { margin: 0; padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; font-size: 0.78em; background: var(--kb-surface); display: flex; flex-direction: column; gap: 0.15em; color: var(--sl-color-gray-3); }
  .wf-steps li b { color: var(--sl-color-gray-2); }
  .wf-steps li.passed { border-style: dashed; }
  .wf-steps li.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-gray-2); }
  .wf-steps li.on b { color: var(--sl-color-white); }
  .wf-out { padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); font-size: 0.85em; color: var(--sl-color-gray-2); }
  .wf-out p { margin: 0.2em 0; }
  .wf-out b { color: var(--sl-color-white); font-family: var(--sl-font-mono); }
  .wf-out b.pos { color: var(--kb-def); }
  .wf-out b.neg { color: var(--kb-warn); }
  .wf-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
