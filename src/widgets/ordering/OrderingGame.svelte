<script lang="ts">
  import { run, bestOrder, TXS, OWN_TXS, ARRIVAL, USER_TXS, ALICE_USDC, type TxId } from "./ordering";
  import { DEFAULT_POOL, quote } from "../sandwich/sandwich";
  // 没人插队时 Alice 成交后的池内价格（约 3060），用来把她少拿的 ETH 折成美元
  const POST_PRICE = (DEFAULT_POOL.usdc + ALICE_USDC) / (DEFAULT_POOL.eth - quote(DEFAULT_POOL, ALICE_USDC));

  let order = $state<TxId[]>([...ARRIVAL]);
  const res = $derived(run(order));
  const best = bestOrder();
  const fair = run(ARRIVAL).total;
  const aliceQuote = run(ARRIVAL).aliceOut;
  const outside = $derived(OWN_TXS.filter((id) => !order.includes(id)));

  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const o = [...order];
    [o[i], o[j]] = [o[j], o[i]];
    order = o;
  }
  const remove = (id: TxId) => (order = order.filter((x) => x !== id));
  const add = (id: TxId) => (order = [...order, id]);
  const byTip = () => (order = [...USER_TXS].sort((a, b) => TXS[b].tip - TXS[a].tip));

  const usd = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const rowOf = (id: TxId) => res.rows.find((r) => r.id === id)!;
</script>

<div class="og">
  <div class="og-btns" role="group" aria-label="快捷排序">
    <button type="button" class="small" onclick={() => (order = [...ARRIVAL])}>按到达顺序（老实人）</button>
    <button type="button" class="small" onclick={byTip}>按小费从高到低</button>
    <button type="button" class="small hot" onclick={() => (order = [...best.order])}>让电脑找最赚钱的顺序</button>
  </div>

  <ol class="og-list">
    {#each order as id, i (id)}
      {@const t = TXS[id]}
      {@const r = rowOf(id)}
      <li class:own={t.own} class:fail={!r.ok}>
        <div class="og-main">
          <div class="og-name"><span class="og-n">{i + 1}</span>{t.name}<span class="og-who">{t.who}</span></div>
          <div class="og-desc">{t.desc}</div>
          <div class="og-res">{r.ok ? "✓" : "✗"} {r.note}</div>
        </div>
        <div class="og-ops">
          <button type="button" aria-label={`把“${t.name}”上移`} onclick={() => move(i, -1)} disabled={i === 0}>↑</button>
          <button type="button" aria-label={`把“${t.name}”下移`} onclick={() => move(i, 1)} disabled={i === order.length - 1}>↓</button>
          {#if t.own}<button type="button" aria-label={`移出“${t.name}”`} onclick={() => remove(id)}>✕</button>{/if}
        </div>
      </li>
    {/each}
  </ol>

  {#if outside.length}
    <div class="og-add">
      <span>建块者可以自己插入的交易：</span>
      {#each outside as id}
        <button type="button" class="small" onclick={() => add(id)} title={TXS[id].desc}>＋ {TXS[id].name}</button>
      {/each}
    </div>
  {/if}

  <div class="og-sum" aria-live="polite">
    <div><span>用户小费</span><b>{usd(res.tips)}</b></div>
    <div><span>自己交易的盈亏</span><b>{usd(res.ownPnl)}</b></div>
    <div><span>自己交易的 gas</span><b>{usd(-res.gas)}</b></div>
    <div class="tot"><span>这个区块你赚</span><b>{usd(res.total)}</b></div>
  </div>
  <p class="og-cmp">
    老实排（到达顺序）只赚 {usd(fair)}；最赚钱的排法能赚 {usd(best.total)}，是它的约 {Math.round(best.total / fair)} 倍。
    {#if res.aliceOut > 0 && res.aliceOut < aliceQuote - 1e-9}<br /><span class="warn">Alice 被夹了：少拿 {(aliceQuote - res.aliceOut).toFixed(4)} ETH（按交易后池价约 3060 折算约 {usd((aliceQuote - res.aliceOut) * POST_PRICE)}），她自己并不知道。</span>{/if}
  </p>
</div>

<style>
  .og-btns, .og-add { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; }
  .og-btns button.small, .og-add button.small { font-size: 0.8em; }
  .og-btns .hot { border-color: var(--kb-chain); }
  .og-add { margin-top: 0.4em; font-size: 0.85em; color: var(--sl-color-gray-3); }
  .og-list { list-style: none; padding: 0; margin: 0.6em 0 0; }
  .og-list li { display: flex; gap: 0.5em; align-items: center; margin: 0.3em 0; padding: 0.4em 0.5em; border: 1px solid var(--sl-color-gray-5); border-left: 3px solid var(--kb-def); border-radius: 6px; background: var(--kb-surface); }
  .og-list li.own { border-left-color: var(--kb-chain); }
  .og-list li.fail { border-left-color: var(--kb-warn); }
  .og-main { flex: 1; min-width: 0; }
  .og-name { font-size: 0.9em; font-weight: 600; color: var(--sl-color-white); }
  .og-n { display: inline-block; min-width: 1.4em; font-family: var(--sl-font-mono); color: var(--sl-color-gray-3); }
  .og-who { margin-left: 0.5em; font-size: 0.75em; font-weight: 400; color: var(--sl-color-gray-3); }
  .og-desc { font-size: 0.78em; color: var(--sl-color-gray-3); }
  .og-res { font-size: 0.8em; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  li.fail .og-res { color: var(--kb-warn); }
  .og-ops { display: flex; flex-direction: column; gap: 0.2em; }
  .og-ops button { font-size: 0.8em; padding: 0.05em 0.5em; min-width: 2.2em; }
  .og-ops button:disabled { opacity: 0.35; cursor: default; }
  .og-sum { display: grid; grid-template-columns: repeat(auto-fit, minmax(7.5em, 1fr)); gap: 0.4em; margin-top: 0.7em; }
  .og-sum div { padding: 0.3em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; display: flex; flex-direction: column; }
  .og-sum div.tot { border-color: var(--kb-chain); }
  .og-sum span { font-size: 0.76em; color: var(--sl-color-gray-3); }
  .og-sum b { font-family: var(--sl-font-mono); font-size: 0.92em; color: var(--sl-color-white); }
  .og-cmp { font-size: 0.85em; color: var(--sl-color-gray-2); margin: 0.5em 0 0; }
  .og-cmp .warn { color: var(--kb-warn); }
</style>
