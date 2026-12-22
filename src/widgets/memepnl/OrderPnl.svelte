<script lang="ts">
  import { simulateOrder, resultNote, realizedNote, footNote, totals, bar, amount, signed, validateOrder, DEFAULT_ORDER, type SellOrder, type OrderParams } from "./memepnl";
  import { parseNum as parseRaw } from "../margin/margin";
  const parse = (t: string, max: number, name: string, eg: string) => {
    const r = parseRaw(t, 0, max, name);
    return r.ok ? r : { ok: false as const, error: r.error.replace(/例如 [\d.,]+/, `例如 ${eg}`) };
  };
  const ORD: { id: SellOrder; label: string }[] = [
    { id: "fifo", label: "先买的先卖（创建者第一个）" }, { id: "lifo", label: "后买的先卖（创建者最后）" }, { id: "random", label: "随机顺序" },
  ];
  let order = $state<SellOrder>(DEFAULT_ORDER.order);
  let devT = $state("5"), nT = $state("10"), eachT = $state("2"), holdT = $state("0"), run = $state(1);
  const ps = $derived([parse(devT, 1e6, "创建者首买", "5"), parse(nT, 1e6, "买家人数", "10"), parse(eachT, 1e6, "每人买入金额", "2"), parse(holdT, 1e6, "没卖的人数", "3")]);
  const bad = $derived(ps.find((x) => !x.ok));
  const params = $derived<OrderParams>({ dev: ps[0].ok ? ps[0].value : 0, n: ps[1].ok ? ps[1].value : 1, each: ps[2].ok ? ps[2].value : 1, hold: ps[3].ok ? ps[3].value : 0, order, run });
  const err = $derived(bad && !bad.ok ? bad.error : validateOrder(params));
  const r = $derived(err ? null : simulateOrder(params));
  const rn = $derived(r ? realizedNote(r) : null);
  const tot = $derived(r ? totals(r) : null);
</script>

<div class="op">
  <div class="op-row" role="group" aria-label="卖出顺序">
    {#each ORD as o}<button type="button" class:on={order === o.id} aria-pressed={order === o.id} onclick={() => (order = o.id)}>{o.label}</button>{/each}
    {#if order === "random"}<button type="button" onclick={() => (run += 1)}>换一种随机顺序（编号 {run}）</button>{/if}
  </div>
  <div class="op-ctl">
    <label>创建者首买（SOL）<input type="text" inputmode="decimal" bind:value={devT} aria-invalid={!ps[0].ok} /></label>
    <label>买家人数<input type="text" inputmode="numeric" bind:value={nT} aria-invalid={!ps[1].ok} /></label>
    <label>每人买入（SOL）<input type="text" inputmode="decimal" bind:value={eachT} aria-invalid={!ps[2].ok} /></label>
    <label>最后几人还没卖<input type="text" inputmode="numeric" bind:value={holdT} aria-invalid={!ps[3].ok} /></label>
  </div>
  {#if err || !r}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <p class="op-res" aria-live="polite">{resultNote(r)}{#if rn}<br />{rn}{/if}</p>
    <table>
      <thead><tr><th>谁</th><th class="num ord">卖出<br />顺序</th><th class="num">付出 → 到手</th><th>盈亏（SOL）</th></tr></thead>
      <tbody>
        {#each r.rows as x}
          {@const b = bar(r, x)}
          <tr class:dev={x.dev}>
            <td>{x.name}{#if x.held}<small>（未卖）</small>{/if}</td>
            <td class="num">{x.rank}</td>
            <td class="num">{amount(x.paid)} → {amount(x.got)}</td>
            <td><div class="pnl"><span class="track"><i class:pos={x.pnl > 0} style={`width:${b.width}%;${b.side}:50%`}></i></span><span class="v" class:neg={x.pnl < 0}>{signed(x.pnl)}</span></div></td>
          </tr>
        {/each}
      </tbody>
      <tfoot><tr><td colspan="2">合计 ＝ −手续费</td><td class="num">{tot?.text}</td><td class="tot">{tot?.pnl}</td></tr></tfoot>
    </table>
    <p class="op-foot">{footNote(r)}</p>
  {/if}
</div>

<style>
  .op-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.5em; }
  .op button { font-size: 0.8em; padding: 0.3em 0.7em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .op button.on { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); color: var(--sl-color-white); }
  .op-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; margin-bottom: 0.5em; }
  .op-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.78em; color: var(--sl-color-gray-2); }
  .op-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .op-res { margin: 0.3em 0 0.5em; padding: 0.4em 0.65em; border-left: 3px solid var(--kb-chain); font-size: 0.86em; color: var(--sl-color-white); }
  .op table { width: 100%; border-collapse: collapse; font-size: 0.8em; display: table; margin: 0; }
  .op th, .op td { padding: 0.22em 0.35em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: left; color: var(--sl-color-gray-1); }
  .op th { color: var(--sl-color-gray-3); font-weight: 600; }
  .op .num { text-align: right; font-family: var(--sl-font-mono); white-space: nowrap; }
  .op th.num { font-family: inherit; white-space: normal; }
  .op th.ord { white-space: nowrap; }
  .op th:last-child { width: 36%; }
  .op td small { color: var(--sl-color-gray-3); }
  .op tbody td:first-child { white-space: nowrap; }
  .op td small { display: block; }
  .op tr.dev td:first-child { color: var(--kb-chain); font-weight: 600; }
  .track { position: relative; flex: 1 1 auto; min-width: 1.6em; height: 0.7em; background: linear-gradient(to right, transparent calc(50% - 0.5px), var(--sl-color-gray-4) 0, var(--sl-color-gray-4) calc(50% + 0.5px), transparent 0); }
  .track i { position: absolute; top: 0; bottom: 0; background: var(--kb-warn); border-radius: 2px; }
  .track i.pos { background: var(--kb-def); }
  .pnl { display: flex; align-items: center; gap: 0.3em; }
  .v { flex: none; min-width: 3.6em; white-space: nowrap; text-align: right; font-family: var(--sl-font-mono); color: var(--kb-def); }
  .v.neg { color: var(--kb-warn); }
  .op tfoot td { font-weight: 600; color: var(--sl-color-white); border-bottom: none; }
  .op .tot { text-align: right; font-family: var(--sl-font-mono); }
  .op-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
