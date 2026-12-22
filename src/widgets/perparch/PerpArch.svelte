<script lang="ts">
  import { compareAll, settle, vammRoundTrip, DEFAULT_ARCH, type Venue } from "./perparch";
  import { parseNum } from "../margin/margin";

  const C = DEFAULT_ARCH;
  const VENUES: Venue[] = ["book", "pool", "vamm"];
  let qtyText = $state("1,000");
  let move = $state(10); // 之后价格变化，%

  const pq = $derived(parseNum(qtyText, 0.01, 100_000, "开仓数量"));
  const qty = $derived(pq.ok ? pq.value : 0);
  const all = $derived(pq.ok ? compareAll(C.index, qty, C) : null);
  const p1 = $derived(C.index * (1 + move / 100));
  const rt = $derived(pq.ok && qty < C.vamm.baseQty * 0.9 ? vammRoundTrip(C.index, qty, p1, C) : null);

  const META: Record<Venue, { name: string; src: string; cp: string; feeTo: string }> = {
    book: { name: "订单簿", src: "簿上挂单的价格", cp: "挂卖单的做市商", feeTo: "协议（部分可能返给做市商）" },
    pool: { name: "预言机定价池", src: "预言机价（外部交易所）", cp: "LP 池", feeTo: "LP 池与协议分成" },
    vamm: { name: "vAMM", src: "虚拟 x·y = k 池", cp: "之后反向交易的其他人（金库）", feeTo: "协议 / 保险基金" },
  };
  const usd = (x: number, d = 0) => (x < 0 ? "−" : x > 0 ? "+" : "") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const plain = (x: number, d = 2) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x: number, d = 2) => (x < 0 ? "−" : "+") + Math.abs(x * 100).toFixed(d) + "%";
</script>

<div class="pa">
  <div class="pa-ctl">
    <label>开多数量（ETH）<input type="text" inputmode="decimal" value={qtyText} oninput={(e) => (qtyText = e.currentTarget.value)} aria-invalid={!pq.ok} /></label>
    <div class="pa-btns" role="group" aria-label="常用数量">
      {#each [100, 1_000, 5_000, 20_000] as v}
        <button type="button" class:on={pq.ok && qty === v} aria-pressed={pq.ok && qty === v} onclick={() => (qtyText = v.toLocaleString("en-US"))}>{v.toLocaleString("en-US")}</button>
      {/each}
    </div>
  </div>
  <label class="pa-slider">之后 ETH 价格变化：<b>{move > 0 ? "+" : ""}{move}%（到 {plain(p1, 0)} 美元）</b>
    <input type="range" min="-20" max="20" step="1" value={move} oninput={(e) => (move = Number(e.currentTarget.value))} />
  </label>
  <p class="pa-note">指数价（外部现货）1,500 美元；三种架构都收 0.05% 的交易手续费。</p>

  {#if !pq.ok}
    <p class="kb-error" role="alert">{pq.error.replace(/例如 [\d.,]+/, "例如 1000")}</p>
  {:else if all}
    <div class="pa-cards">
      {#each VENUES as v}
        {@const f = all[v]}
        <section class="pa-card" aria-label={META[v].name}>
          <h4>{META[v].name}</h4>
          <div class="pa-line"><span>价格来自</span><b class="t">{META[v].src}</b></div>
          <div class="pa-line"><span>对手方</span><b class="t">{META[v].cp}</b></div>
          {#if "error" in f}
            <p class="kb-error" role="alert">{f.error}</p>
          {:else}
            {@const s = settle(f, p1, C.fee)}
            <div class="pa-line"><span>平均成交价</span><b>{plain(f.avg)}（{pct(f.slippage, 3)}）</b></div>
            <div class="pa-line"><span>手续费{v === "pool" ? " + 价格冲击费" : ""}</span><b>{plain(s.fees, 0)}{v === "pool" ? `（冲击费 ${plain(f.impactFee, 0)}）` : ""}</b></div>
            <div class="pa-line"><span>成交后这个市场的价格</span><b>{plain(f.priceAfter)}</b></div>
            <div class="pa-line hl"><span>交易者盈亏</span><b class:neg={s.trader < 0}>{usd(s.trader)}</b></div>
            <div class="pa-line hl"><span>{v === "pool" ? "LP 池对赌盈亏" : "对手方盈亏"}</span><b class:neg={s.counterparty < 0}>{usd(s.counterparty)}</b></div>
            <div class="pa-line"><span>手续费归</span><b class="t">{META[v].feeTo}</b></div>
            {#if v === "pool"}
              <div class="pa-line"><span>LP 池合计（含全部费用）</span><b class:neg={s.counterparty + s.fees < 0}>{usd(s.counterparty + s.fees)}</b></div>
            {/if}
            <div class="pa-line sum"><span>三方相加</span><b>{plain(Math.abs(s.trader + s.counterparty + s.fees) < 1e-6 ? 0 : s.trader + s.counterparty + s.fees, 0)}</b></div>
            {#if v === "book"}
              <p class="pa-sub">吃掉了 {f.levelsUsed} 档卖单。做市商通常会马上在别处对冲、补单，所以真正承担价格风险的往往不是他们。</p>
            {:else if v === "pool"}
              <p class="pa-sub">成交价就是预言机价，池子价格不动；大单的代价改成“价格冲击费”（这里按仓位的平方收），还受 OI 上限约束。</p>
            {:else if rt}
              <p class="pa-sub">你把 vAMM 价格推高了 {pct(f.priceAfter / C.index - 1)}，要靠资金费和套利者拉回。若套利者把它推到 {plain(p1, 0)} 后你平仓，卖回去的均价只有 {plain(rt.exitAvg)}（平仓也有滑点），实际盈亏 {usd(rt.traderPnl)}；这笔钱正好是套利者之后平仓时亏的（{usd(rt.arbPnl)}）。</p>
            {/if}
          {/if}
        </section>
      {/each}
    </div>
  {/if}
  <p class="pa-foot">全部参数虚构：订单簿每 0.02% 一档、每档 10 万美元；预言机池冲击费 =（名义价值）² ÷ 30 亿美元、多头 OI 上限 2,000 万美元；vAMM 虚拟池 20 万 ETH + 3 亿美元。盈亏按之后的价格计、不计平仓成本（vAMM 卡片另算了一次真实平仓）。</p>
</div>

<style>
  .pa-ctl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.5em 0.9em; margin-bottom: 0.4em; }
  .pa-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .pa-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .pa-btns { display: flex; flex-wrap: wrap; gap: 0.35em; }
  .pa-btns button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; font-family: var(--sl-font-mono); }
  .pa-btns button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .pa-slider { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.83em; color: var(--sl-color-gray-2); margin: 0.3em 0 0.3em; }
  .pa-slider b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .pa-slider input { width: 100%; }
  .pa-note { margin: 0 0 0.5em; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .pa-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(13.5em, 1fr)); gap: 0.6em; }
  .pa-card { min-width: 0; padding: 0.45em 0.6em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .pa-card h4 { margin: 0 0 0.3em; font-size: 0.92em; color: var(--kb-chain); }
  .pa-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.05em 0.6em; font-size: 0.8em; color: var(--sl-color-gray-2); padding: 0.1em 0; }
  .pa-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); text-align: right; }
  .pa-line b.t { font-family: inherit; font-weight: 600; }
  .pa-line.hl b { color: var(--kb-def); }
  .pa-line b.neg { color: var(--kb-warn); }
  .pa-line.sum { border-top: 1px dashed var(--sl-color-gray-5); margin-top: 0.2em; padding-top: 0.25em; }
  .pa-sub { margin: 0.35em 0 0; font-size: 0.76em; color: var(--sl-color-gray-2); }
  .pa-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
</style>
