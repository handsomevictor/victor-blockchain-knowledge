<script lang="ts">
  import { presetBook, submit, bookDepth, feeFor, parsePrice, parseSize, runBlock, orderBlock, actionClass, fmtPrice, type Book, type Side, type Order, type Action, type SubmitResult } from "./orderbook";

  let tab = $state<"trade" | "block">("trade");

  // ---------- 自己下单 ----------
  let book = $state<Book>(presetBook());
  let side = $state<Side>("buy");
  let kind = $state<"GTC" | "IOC" | "ALO" | "market">("GTC");
  let priceText = $state("100.2");
  let sizeText = $state("8");
  let tier = $state<"base" | "vip" | "rebate">("base");
  let counter = $state(1);
  let last = $state<{ r: SubmitResult; order: Order } | null>(null);

  const TIERS = {
    base: { label: "基础档：吃单 0.045%，挂单 0.015%", takerBps: 4.5, makerBps: 1.5 },
    vip: { label: "高交易量档：吃单 0.024%，挂单 0%", takerBps: 2.4, makerBps: 0 },
    rebate: { label: "做市返佣档：吃单 0.024%，挂单 −0.003%", takerBps: 2.4, makerBps: -0.3 },
  } as const;

  const price = $derived(parsePrice(priceText));
  const size = $derived(parseSize(sizeText));
  const err = $derived(!size.ok ? size.error : kind !== "market" && !price.ok ? price.error : null);
  const depth = $derived(bookDepth(book));
  const asksTop = $derived([...depth.asks.slice(0, 6)].reverse());
  const bidsTop = $derived(depth.bids.slice(0, 6));
  const maxLvl = $derived(Math.max(1, ...depth.asks.slice(0, 6).map((l) => l.size), ...depth.bids.slice(0, 6).map((l) => l.size)));
  const spread = $derived(depth.asks.length && depth.bids.length ? depth.asks[0].price - depth.bids[0].price : null);

  function place() {
    if (err || !size.ok) return;
    const id = `你${counter}`;
    const order: Order =
      kind === "market"
        ? { id, owner: "你", side, type: "market", size: size.value }
        : { id, owner: "你", side, type: "limit", tif: kind, price: price.ok ? price.value : 0, size: size.value };
    const r = submit(book, order);
    last = { r, order };
    if (r.ok) {
      book = r.book;
      counter += 1;
    }
  }
  function resetBook() {
    book = presetBook();
    last = null;
    counter = 1;
  }
  const fee = $derived(last && last.r.ok ? feeFor(last.r.fills, TIERS[tier]) : null);
  const usd = (x: number) => (Math.abs(x) < 0.00005 ? "0" : x.toFixed(4));

  // ---------- 同一区块里的三个动作 ----------
  const scenario: Action[] = [
    { kind: "order", order: { id: "抢单者", owner: "抢单者", side: "buy", type: "limit", tif: "IOC", price: 1001, size: 3 } },
    { kind: "cancel", owner: "做市商甲", targetId: "A1" },
    { kind: "order", order: { id: "甲重挂", owner: "做市商甲", side: "sell", type: "limit", tif: "ALO", price: 1004, size: 3 } },
  ];
  let proposer = $state<Action[]>([...scenario]);
  let mode = $state<"proposer" | "rule">("proposer");
  const blk = $derived(runBlock(presetBook(), proposer, mode));
  const execOrder = $derived(orderBlock(proposer, mode));
  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= proposer.length) return;
    const a = [...proposer];
    [a[i], a[j]] = [a[j], a[i]];
    proposer = a;
  }
  const label = (a: Action) =>
    a.kind === "cancel"
      ? `${a.owner}：撤掉卖单 ${a.targetId}（100.1 × 3）`
      : a.order.type === "market"
        ? `${a.order.owner}：市价${a.order.side === "buy" ? "买" : "卖"} ${a.order.size}`
        : `${a.order.owner}：${a.order.tif} ${a.order.side === "buy" ? "买" : "卖"} ${a.order.size} @ ${fmtPrice(a.order.price)}`;
  const CLS = ["第 1 类：不下 GTC/IOC 单（如 ALO 挂单）", "第 2 类：撤单", "第 3 类：下 GTC/IOC 单（可能吃单）"];
  const sniperFills = $derived(blk.steps.find((s) => s.action.kind === "order" && s.action.order.id === "抢单者")?.fills ?? []);
  const gotA1 = $derived(sniperFills.some((f) => f.makerId === "A1"));
</script>

<div class="ob">
  <div class="ob-tabs" role="group" aria-label="模式">
    <button type="button" class:on={tab === "trade"} aria-pressed={tab === "trade"} onclick={() => (tab = "trade")}>自己下单</button>
    <button type="button" class:on={tab === "block"} aria-pressed={tab === "block"} onclick={() => (tab = "block")}>同一区块里的三个动作</button>
  </div>

  {#if tab === "trade"}
    <div class="ob-grid">
      <div class="ob-book" aria-label="订单簿">
        <div class="ob-h"><span>价格（美元）</span><span>数量</span></div>
        {#each asksTop as l (l.price)}
          <div class="ob-row ask"><span class="bar" style={`width:${(l.size / maxLvl) * 100}%`}></span><span>{fmtPrice(l.price)}</span><span>{l.size}{l.count > 1 ? `（${l.count} 张）` : ""}</span></div>
        {:else}
          <div class="ob-empty">卖方没有挂单</div>
        {/each}
        <div class="ob-mid">{spread === null ? "一侧为空" : `买卖价差 ${fmtPrice(spread)} 美元`}</div>
        {#each bidsTop as l (l.price)}
          <div class="ob-row bid"><span class="bar" style={`width:${(l.size / maxLvl) * 100}%`}></span><span>{fmtPrice(l.price)}</span><span>{l.size}{l.count > 1 ? `（${l.count} 张）` : ""}</span></div>
        {:else}
          <div class="ob-empty">买方没有挂单</div>
        {/each}
      </div>

      <div class="ob-form">
        <div class="ob-tabs" role="group" aria-label="方向">
          <button type="button" class:on={side === "buy"} aria-pressed={side === "buy"} onclick={() => (side = "buy")}>买入 / 做多</button>
          <button type="button" class:on={side === "sell"} aria-pressed={side === "sell"} onclick={() => (side = "sell")}>卖出 / 做空</button>
        </div>
        <label>订单类型
          <select value={kind} onchange={(e) => (kind = e.currentTarget.value as typeof kind)}>
            <option value="GTC">限价 GTC（剩余挂着）</option>
            <option value="IOC">限价 IOC（剩余取消）</option>
            <option value="ALO">只挂单 ALO（会成交就取消）</option>
            <option value="market">市价</option>
          </select>
        </label>
        {#if kind !== "market"}
          <label>限价（美元，最小变动 0.1）<input type="text" inputmode="decimal" value={priceText} oninput={(e) => (priceText = e.currentTarget.value)} aria-invalid={!price.ok} /></label>
        {/if}
        <label>数量（个币）<input type="text" inputmode="numeric" value={sizeText} oninput={(e) => (sizeText = e.currentTarget.value)} aria-invalid={!size.ok} /></label>
        <label>手续费档位（示意）
          <select value={tier} onchange={(e) => (tier = e.currentTarget.value as typeof tier)}>
            {#each Object.entries(TIERS) as [k, t]}<option value={k}>{t.label}</option>{/each}
          </select>
        </label>
        <div class="ob-btns">
          <button type="button" class="go" onclick={place} disabled={!!err}>提交订单</button>
          <button type="button" onclick={resetBook}>恢复初始盘口</button>
        </div>
      </div>
    </div>

    {#if err}
      <p class="kb-error" role="alert">{err}</p>
    {/if}

    {#if last}
      <div class="ob-out" aria-live="polite">
        {#if !last.r.ok}
          <p class="kb-error" role="alert">{last.r.error}</p>
        {:else}
          {@const r = last.r}
          <div class="ob-sum">
            <span>成交 <b>{r.filled}</b></span>
            <span>挂到簿上 <b>{r.rested}</b></span>
            <span>取消 <b>{r.cancelled}</b></span>
            {#if r.avgPrice !== null}<span>成交均价 <b>{(r.avgPrice / 10).toFixed(4)}</b></span>{/if}
            {#if r.slippage !== null}<span>滑点 <b>{(r.slippage * 100).toFixed(3)}%</b></span>{/if}
          </div>
          {#if r.note}<p class="ob-note">{r.note}</p>{/if}
          {#if r.fills.length}
            <table class="ob-fills">
              <thead><tr><th>对手挂单</th><th>价格</th><th>数量</th></tr></thead>
              <tbody>
                {#each r.fills as f}<tr><td>{f.makerId}（{f.makerOwner}）</td><td>{fmtPrice(f.price)}</td><td>{f.size}</td></tr>{/each}
              </tbody>
            </table>
            {#if fee}
              <p class="ob-note">
                成交额 {fee.notionalUsd.toFixed(2)} 美元。你是<b>吃单方</b>（taker），付 {usd(fee.takerUsd)} 美元；
                被你吃掉的挂单方（maker）{fee.makerUsd < 0 ? `反而收到返佣 ${usd(-fee.makerUsd)}` : `付 ${usd(fee.makerUsd)}`} 美元。
              </p>
            {/if}
          {/if}
          {#if r.rested}
            <p class="ob-note">剩下的 {r.rested} 个按 {fmtPrice(last.order.type === "limit" ? last.order.price : 0)} 挂在簿上：以后被别人吃掉时，你是挂单方（maker），按挂单费率收费。</p>
          {/if}
        {/if}
      </div>
    {/if}
    <p class="ob-foot">示意：一个币价约 100 美元的玩具市场，1 个币 = 1 张。滑点 = 成交均价相对下单前最优对手价偏离的比例。真实的 Hyperliquid 还有最小下单金额、价格有效位数等规则（15.3 节）。</p>
  {:else}
    <p class="ob-note">价格刚刚往上跳。<b>做市商甲</b>想撤掉 100.1 的旧卖单 A1，在 100.4 重新挂；<b>抢单者</b>也看到了，发一笔 IOC 买单想按 100.1 吃掉旧单。三个动作落进同一个区块。用箭头调整提议者收到的顺序，再切换执行方式。</p>
    <ol class="ob-prop">
      {#each proposer as a, i (a.kind === "cancel" ? "c" : a.order.id)}
        <li>
          <span class="cls c{actionClass(a)}">{actionClass(a) + 1}</span>
          <span class="txt">{label(a)}</span>
          <span class="mv">
            <button type="button" aria-label="上移" onclick={() => move(i, -1)} disabled={i === 0}>↑</button>
            <button type="button" aria-label="下移" onclick={() => move(i, 1)} disabled={i === proposer.length - 1}>↓</button>
          </span>
        </li>
      {/each}
    </ol>
    <div class="ob-tabs" role="group" aria-label="执行方式">
      <button type="button" class:on={mode === "proposer"} aria-pressed={mode === "proposer"} onclick={() => (mode = "proposer")}>假如完全按提议者顺序</button>
      <button type="button" class:on={mode === "rule"} aria-pressed={mode === "rule"} onclick={() => (mode = "rule")}>Hyperliquid 规则：按类别重排</button>
    </div>
    <ol class="ob-steps">
      {#each blk.steps as s, i}
        <li class:bad={!s.ok}>
          <b>{i + 1}.</b> {label(execOrder[i])}<br /><span class="res">→ {s.note}{#if s.fills && s.fills.length}（{s.fills.map((f) => `从 ${f.makerId} 买到 ${f.size} 个 @ ${fmtPrice(f.price)}`).join("；")}）{/if}</span>
        </li>
      {/each}
    </ol>
    <p class="ob-verdict" class:warn={gotA1}>
      {#if gotA1}
        抢单者吃到了做市商甲本想撤掉的旧报价 A1：价格已经涨了，甲按旧价卖出，亏在“报价没来得及撤”。
      {:else}
        撤单先执行，A1 已经不在簿上；抢单者只吃到做市商乙没撤的 100.1 卖单。{mode === "rule" ? "不管提议者怎么排，撤单都排在吃单前面。" : ""}
      {/if}
    </p>
    <p class="ob-foot">图例：圆圈里的数字是动作类别。规则模式下，先执行第 1 类，再第 2 类，最后第 3 类；同一类里保持提议者的顺序。盘口同“自己下单”的初始盘口。</p>
  {/if}
</div>

<style>
  .ob-tabs { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.5em; }
  .ob-tabs button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; }
  .ob-tabs button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .ob-grid { display: flex; flex-wrap: wrap; gap: 0.8em; align-items: flex-start; }
  .ob-book { flex: 1 1 14em; min-width: 0; max-width: 22em; font-family: var(--sl-font-mono); font-size: 0.8em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; padding: 0.4em; background: var(--kb-surface); }
  .ob-h, .ob-row { display: flex; justify-content: space-between; gap: 0.5em; padding: 0.08em 0.3em; position: relative; }
  .ob-h { color: var(--sl-color-gray-3); font-size: 0.9em; }
  .ob-row span { position: relative; z-index: 1; }
  .ob-row .bar { position: absolute; right: 0; top: 1px; bottom: 1px; z-index: 0; border-radius: 3px; }
  .ob-row.ask { color: var(--kb-warn); }
  .ob-row.ask .bar { background: color-mix(in srgb, var(--kb-warn) 18%, transparent); }
  .ob-row.bid { color: var(--kb-def); }
  .ob-row.bid .bar { background: color-mix(in srgb, var(--kb-def) 18%, transparent); }
  .ob-mid { text-align: center; color: var(--sl-color-gray-3); font-size: 0.9em; border-top: 1px dashed var(--sl-color-gray-5); border-bottom: 1px dashed var(--sl-color-gray-5); margin: 0.2em 0; padding: 0.1em 0; }
  .ob-empty { color: var(--sl-color-gray-3); text-align: center; padding: 0.2em; }
  .ob-form { flex: 1 1 13em; min-width: 0; display: flex; flex-direction: column; gap: 0.35em; }
  .ob-form label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ob-form input, .ob-form select { max-width: 100%; font-size: 1em; }
  .ob-form input { width: 9em; font-family: var(--sl-font-mono); }
  .ob-btns { display: flex; flex-wrap: wrap; gap: 0.4em; }
  .ob-btns button { font-size: 0.82em; padding: 0.25em 0.7em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-white); cursor: pointer; }
  .ob-btns button.go { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); }
  .ob-btns button:disabled { opacity: 0.5; cursor: not-allowed; }
  .ob-out { margin-top: 0.6em; padding: 0.5em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .ob-sum { display: flex; flex-wrap: wrap; gap: 0.2em 1em; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .ob-sum b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ob-fills { font-size: 0.8em; margin: 0.4em 0; width: auto; }
  .ob-fills td, .ob-fills th { padding: 0.1em 0.6em; font-family: var(--sl-font-mono); }
  .ob-note { margin: 0.35em 0 0; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .ob-note b { color: var(--sl-color-white); }
  .ob-foot { margin: 0.5em 0 0; font-size: 0.76em; color: var(--sl-color-gray-3); }
  .ob-prop, .ob-steps { margin: 0.5em 0; padding-left: 0; list-style: none; font-size: 0.82em; }
  .ob-prop li { display: flex; align-items: center; gap: 0.45em; padding: 0.25em 0.4em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; margin-bottom: 0.3em; background: var(--kb-surface); }
  .ob-prop .txt { flex: 1 1 auto; min-width: 0; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .ob-prop .mv { display: flex; gap: 0.2em; }
  .ob-prop .mv button { font-size: 0.9em; padding: 0 0.45em; border-radius: 4px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface-2); color: var(--sl-color-white); cursor: pointer; }
  .ob-prop .mv button:disabled { opacity: 0.35; cursor: default; }
  .cls { flex: none; width: 1.5em; height: 1.5em; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 0.85em; font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cls.c0 { background: color-mix(in srgb, var(--kb-def) 45%, transparent); }
  .cls.c1 { background: color-mix(in srgb, var(--kb-chain) 45%, transparent); }
  .cls.c2 { background: color-mix(in srgb, var(--kb-warn) 45%, transparent); }
  .ob-steps li { padding: 0.25em 0.4em; border-left: 3px solid var(--kb-def); margin-bottom: 0.3em; color: var(--sl-color-white); }
  .ob-steps li.bad { border-left-color: var(--sl-color-gray-4); }
  .ob-steps .res { color: var(--sl-color-gray-2); }
  .ob-verdict { margin: 0.4em 0 0; padding: 0.4em 0.6em; border-radius: 6px; font-size: 0.86em; color: var(--sl-color-white); border: 1px solid var(--kb-def); }
  .ob-verdict.warn { border-color: var(--kb-warn); }
</style>
