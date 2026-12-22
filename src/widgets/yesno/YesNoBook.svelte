<script lang="ts">
  import { newMarket, submit, settle, depth, audit, available, explainFill, toBookSide, SCENARIOS, UNIT, ACTION_LABEL, type Action, type Market } from "./yesno";
  import { parseNum as parseRaw } from "../margin/margin";

  const S = SCENARIOS.start;
  const copy = (x: Market): Market => JSON.parse(JSON.stringify(x));
  function fresh(rate: number): Market {
    const x = newMarket(S.accounts, rate);
    for (const o of S.orders) submit(x, o);
    return x;
  }
  let rate = $state(0);
  let m = $state.raw<Market>(fresh(0));
  let action = $state<Action>("buyYes");
  let price = $state("0.62");
  let qty = $state("100");
  let log = $state<string[]>([]);
  let err = $state("");
  const total0 = $derived(Object.values(S.accounts).reduce((s, a) => s + a.cash + a.yes, 0));

  const TRY: { id: keyof typeof S.tries; label: string }[] = [
    { id: "mix", label: "买“是”0.62 × 100" },
    { id: "transfer", label: "只转手" },
    { id: "mint", label: "铸造一对" },
    { id: "merge", label: "合并一对" },
  ];
  function reset() { m = fresh(rate); log = []; err = ""; }
  function load(id: keyof typeof S.tries) {
    reset();
    const t = S.tries[id];
    action = t.action; price = (t.cents / 100).toFixed(2); qty = String(t.qty);
  }
  function setRate(r: number) { rate = r; const x = copy(m); x.feeRate = r; m = x; }

  const parse = (t: string, min: number, max: number, name: string, eg: string) => {
    const r = parseRaw(t, min, max, name);
    return r.ok ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };
  function place() {
    err = "";
    const p = parse(price, 0.01, 0.99, "价格", "0.62");
    if (!p.ok) { err = p.error; return; }
    const q = parse(qty, 1, 100_000, "数量", "100");
    if (!q.ok) { err = q.error; return; }
    const raw = p.value * 100, cents = Math.abs(raw - Math.round(raw)) < 1e-9 ? Math.round(raw) : raw;
    const x = copy(m);
    const r = submit(x, { who: "你", action, cents, qty: q.value });
    if (!r.ok) { err = r.error; return; }
    const b = toBookSide(action, cents);
    const lines = r.fills.map(explainFill);
    if (r.fee > 0) lines.push(`你是吃单方，付手续费 ${(r.fee / UNIT).toFixed(4)} 美元；挂单方不付。`);
    if (r.resting) lines.push(`${r.fills.length ? "剩下" : "没有能成交的对手单，"} ${r.resting} 份挂在簿上，等于“${b.side === "bid" ? "买" : "卖"}‘是’ @ ${(b.yesCents / 100).toFixed(2)}”。`);
    if (r.cancelled) lines.push(`碰到了你自己的挂单，剩下 ${r.cancelled} 份撤销（不和自己成交）。`);
    log = lines;
    m = x;
  }
  function end(c: number) {
    const x = copy(m), before = x.vault;
    const you = x.accounts["你"], got = you.yes * c / 100 + you.no * (100 - c) / 100;
    settle(x, c);
    m = x; err = "";
    log = [`结算价：“是” ${(c / 100).toFixed(2)}、“否” ${((100 - c) / 100).toFixed(2)}。金库的 ${(before / UNIT).toFixed(2)} 美元全部付给持有人，你赎回 ${got.toFixed(2)} 美元；没成交的挂单撤销。`];
  }

  const d = $derived(depth(m));
  const a = $derived(audit(m));
  const free = $derived(available(m, "你"));
  const usd2 = (u: number) => (u / UNIT).toFixed(2);
  const c2 = (c: number) => (c / 100).toFixed(2);
  const sum = $derived((a.cashTotal + m.vault + m.fees) / UNIT);
</script>

<div class="yn">
  <div class="yn-row" role="group" aria-label="示范单">
    <span class="yn-lab">先选一张示范单</span>
    {#each TRY as t}<button type="button" onclick={() => load(t.id)}>{t.label}</button>{/each}
    <button type="button" onclick={reset}>重置</button>
  </div>
  <div class="yn-ctl">
    <label>动作
      <select bind:value={action}>
        {#each Object.entries(ACTION_LABEL) as [k, v]}<option value={k}>{v}</option>{/each}
      </select>
    </label>
    <label>每份价格<input type="text" inputmode="decimal" bind:value={price} /></label>
    <label>份数<input type="text" inputmode="numeric" bind:value={qty} /></label>
    <label>吃单费率
      <select value={rate} onchange={(e) => setRate(Number(e.currentTarget.value))}>
        <option value={0}>0</option><option value={0.01}>0.01</option><option value={0.05}>0.05</option>
      </select>
    </label>
    <button type="button" class="go" onclick={place} disabled={m.settled !== null}>下单</button>
  </div>
  {#if err}<p class="kb-error" role="alert">{err}</p>{/if}

  <div class="yn-log" aria-live="polite">
    {#if log.length}{#each log as l}<p>{l}</p>{/each}{:else}<p class="dim">选一张示范单，按“下单”，看每一份是转手、铸造还是合并。</p>{/if}
  </div>

  <div class="yn-grid">
    <div class="yn-book">
      <table>
        <thead><tr><th>“是”价</th><th class="num">份数</th><th>原来的单子</th></tr></thead>
        <tbody>
          {#each [...d.asks].reverse() as o}
            <tr class="ask"><td>{c2(o.yesCents)}</td><td class="num">{o.left}</td><td>{o.who}：{ACTION_LABEL[o.action]} {c2(o.cents)}</td></tr>
          {/each}
          <tr class="mid"><td colspan="3">
            {#if d.bestAsk !== null && d.bestBid !== null}↑ 卖盘　价差 {c2(d.bestAsk - d.bestBid)}，中间价 {((d.bestAsk + d.bestBid) / 200).toFixed(3)}　↓ 买盘{:else if m.settled !== null}已结算，订单簿清空{:else}有一边是空的{/if}
          </td></tr>
          {#each d.bids as o}
            <tr class="bid"><td>{c2(o.yesCents)}</td><td class="num">{o.left}</td><td>{o.who}：{ACTION_LABEL[o.action]} {c2(o.cents)}</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div class="yn-side">
      <div class="yn-vault"><span>抵押品金库</span><b>{usd2(m.vault)} 美元</b><small>＝ {a.yesTotal} 对未平仓份额 × 1</small></div>
      <table>
        <thead><tr><th>账户</th><th class="num">现金</th><th class="num">是</th><th class="num">否</th></tr></thead>
        <tbody>
          {#each Object.entries(m.accounts) as [k, v]}
            <tr class:me={k === "你"}><td>{k}</td><td class="num">{usd2(v.cash)}</td><td class="num">{v.yes}</td><td class="num">{v.no}</td></tr>
          {/each}
        </tbody>
      </table>
      <p class="yn-check">你可动用的现金 {usd2(free.cash)} 美元。对账：现金 {usd2(a.cashTotal)} ＋ 金库 {usd2(m.vault)} ＋ 手续费 {(m.fees / UNIT).toFixed(4)} ＝ {sum.toFixed(2)}（起始 {total0.toFixed(2)}，不多不少）。</p>
      <div class="yn-row">
        <span class="yn-lab">事件有结果了：</span>
        <button type="button" onclick={() => end(100)} disabled={m.settled !== null}>“是”赢</button>
        <button type="button" onclick={() => end(0)} disabled={m.settled !== null}>“否”赢</button>
        <button type="button" onclick={() => end(50)} disabled={m.settled !== null}>判 50/50</button>
      </div>
    </div>
  </div>
  <p class="yn-foot">人物、价格都是虚构的。规则是真的：两种份额共用一本簿，价格优先、同价先挂先成交，按挂单价成交；手续费 ＝ 份数 × 费率 × p × (1 − p)，只收吃单方。真实平台的最小单位和撮合细节更多。仅为机制演示，不是下注建议。</p>
</div>

<style>
  .yn-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-bottom: 0.45em; }
  .yn-lab { font-size: 0.8em; color: var(--sl-color-gray-2); }
  .yn button { font-size: 0.8em; padding: 0.25em 0.65em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .yn button:disabled { opacity: 0.45; cursor: not-allowed; }
  .yn button.go { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-white); align-self: flex-end; padding: 0.4em 1.1em; }
  .yn-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-bottom: 0.4em; }
  .yn-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .yn-ctl input { width: 5.5em; font-family: var(--sl-font-mono); }
  .yn-log { padding: 0.4em 0.65em; border-left: 3px solid var(--kb-chain); background: var(--kb-surface-2); border-radius: 0 6px 6px 0; margin: 0.3em 0 0.6em; }
  .yn-log p { margin: 0.15em 0; font-size: 0.84em; color: var(--sl-color-white); }
  .yn-log .dim { color: var(--sl-color-gray-2); }
  .yn-grid { display: flex; flex-wrap: wrap; gap: 0.7em; align-items: flex-start; }
  .yn-book, .yn-side { flex: 1 1 17em; min-width: 0; }
  .yn table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0; }
  .yn th, .yn td { padding: 0.22em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-2); }
  .yn th { color: var(--sl-color-gray-3); font-weight: 600; }
  .yn .num { text-align: right; font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ask td:first-child { color: var(--kb-warn); font-family: var(--sl-font-mono); }
  .bid td:first-child { color: var(--kb-def); font-family: var(--sl-font-mono); }
  .mid td { text-align: center; background: var(--kb-surface-2); font-size: 0.95em; }
  .me td { color: var(--sl-color-white); font-weight: 600; }
  .yn-vault { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2em 0.7em; padding: 0.4em 0.6em; margin-bottom: 0.4em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); font-size: 0.85em; color: var(--sl-color-gray-2); }
  .yn-vault b { color: var(--kb-chain); font-family: var(--sl-font-mono); font-size: 1.15em; }
  .yn-check { margin: 0.4em 0; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .yn-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
