<script lang="ts">
  import { solanaFee, feeV1, microPerCu, parseIntField, hotQueue, formatSol, usd, MAX_TX_CU, ACCOUNT_CU_CAP, BLOCK_CU_LIMIT } from "./solfee";

  let mode = $state<"v0" | "v1">("v0");
  let sigText = $state("1");
  let limitText = $state("200,000");
  let usedText = $state("120,000");
  let priceText = $state("10,000");
  let totalText = $state("2,000");
  let solText = $state("150");

  const sig = $derived(parseIntField(sigText, 1, 12, "签名数"));
  const limit = $derived(parseIntField(limitText, 1, MAX_TX_CU, "CU 上限"));
  const used = $derived(parseIntField(usedText, 0, MAX_TX_CU, "实际用量"));
  const price = $derived(parseIntField(priceText, 0, 100_000_000, "CU 价格"));
  const total = $derived(parseIntField(totalText, 0, 1_000_000_000, "优先费总额"));
  const solP = $derived(parseIntField(solText, 1, 100_000, "SOL 价格"));

  const err = $derived(
    !sig.ok ? sig.error
    : !limit.ok ? limit.error
    : !used.ok ? used.error
    : mode === "v0" && !price.ok ? price.error
    : mode === "v1" && !total.ok ? total.error
    : !solP.ok ? solP.error
    : null,
  );
  const usedOver = $derived(limit.ok && used.ok && used.value > limit.value);

  const fee = $derived.by(() => {
    if (err || !sig.ok || !limit.ok) return null;
    if (mode === "v0" && price.ok) return solanaFee({ signatures: sig.value, cuLimit: limit.value, cuPrice: price.value });
    if (mode === "v1" && total.ok) return feeV1({ signatures: sig.value, priorityLamports: total.value });
    return null;
  });
  const bid = $derived(fee && limit.ok ? microPerCu(fee.priority, limit.value) : 0);
  const sp = $derived(solP.ok ? solP.value : 150);
  const L = (n: bigint) => Number(n).toLocaleString("en-US");

  // 本地费用市场
  let hot = $state(true);
  let compText = $state("300");
  let maxBidText = $state("50,000");
  const comp = $derived(parseIntField(compText, 0, 5000, "竞争交易数"));
  const maxBid = $derived(parseIntField(maxBidText, 0, 100_000_000, "别人的最高出价"));
  const qErr = $derived(!comp.ok ? comp.error : !maxBid.ok ? maxBid.error : null);
  const q = $derived(
    fee && limit.ok && comp.ok && maxBid.ok
      ? hotQueue({ competitors: comp.value, maxPrice: maxBid.value, myPrice: bid, cuPerTx: limit.value, accountCap: ACCOUNT_CU_CAP })
      : null,
  );
  const blockSec = (b: number) => ((b - 1) * 0.2).toFixed(1);
</script>

<div class="sf">
  <div class="sf-tabs" role="group" aria-label="交易格式">
    <button type="button" class:on={mode === "v0"} aria-pressed={mode === "v0"} onclick={() => (mode = "v0")}>旧格式（legacy / v0）：写 CU 价格</button>
    <button type="button" class:on={mode === "v1"} aria-pressed={mode === "v1"} onclick={() => (mode = "v1")}>v1 格式：直接写优先费总额</button>
  </div>
  <div class="sf-ctl">
    <label>签名数（1–12）<input type="text" inputmode="numeric" value={sigText} oninput={(e) => (sigText = e.currentTarget.value)} aria-invalid={!sig.ok} /></label>
    <label>CU 上限（申请）<input type="text" inputmode="numeric" value={limitText} oninput={(e) => (limitText = e.currentTarget.value)} aria-invalid={!limit.ok} /></label>
    <label>实际用掉的 CU<input type="text" inputmode="numeric" value={usedText} oninput={(e) => (usedText = e.currentTarget.value)} aria-invalid={!used.ok || usedOver} /></label>
    {#if mode === "v0"}
      <label>CU 价格（micro-lamports）<input type="text" inputmode="numeric" value={priceText} oninput={(e) => (priceText = e.currentTarget.value)} aria-invalid={!price.ok} /></label>
    {:else}
      <label>优先费总额（lamports）<input type="text" inputmode="numeric" value={totalText} oninput={(e) => (totalText = e.currentTarget.value)} aria-invalid={!total.ok} /></label>
    {/if}
    <label>SOL 价格（美元，假设）<input type="text" inputmode="numeric" value={solText} oninput={(e) => (solText = e.currentTarget.value)} aria-invalid={!solP.ok} /></label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if usedOver}
    <p class="kb-error" role="alert">实际用量超过了 CU 上限：这笔交易会在用到上限时被中止，失败，但基础费和优先费照扣。把 CU 上限调高一点再试。</p>
  {/if}

  {#if fee && !err}
    <div class="sf-out" aria-live="polite">
      <div class="sf-line"><span>基础费 = 5,000 × {sig.ok ? sig.value : 0} 个签名</span><b>{L(fee.base)} lamports</b></div>
      <div class="sf-line"><span>
        {#if mode === "v0"}优先费 = {price.ok ? price.value.toLocaleString("en-US") : 0} × {limit.ok ? limit.value.toLocaleString("en-US") : 0} ÷ 10⁶（向上取整）{:else}优先费（交易里直接写的总额）{/if}
      </span><b>{L(fee.priority)} lamports</b></div>
      <div class="sf-line total"><span>合计</span><b>{L(fee.total)} lamports = {formatSol(fee.total)} SOL ≈ {usd(fee.total, sp)}</b></div>
      <div class="sf-split">
        <div class="burn" style={`flex:${Math.max(Number(fee.burned), 1)}`}>销毁 {L(fee.burned)}</div>
        <div class="lead" style={`flex:${Math.max(Number(fee.toLeader), 1)}`}>给领导者 {L(fee.toLeader)}</div>
      </div>
      <p class="sf-note">
        折算出价：每个 CU 约 <b>{bid.toLocaleString("en-US")}</b> micro-lamports（领导者按“每 CU 给多少钱”排队，见下）。
        {#if used.ok && limit.ok && used.value < limit.value && fee.priority > 0n}
          你申请了 {limit.value.toLocaleString("en-US")} CU，只用了 {used.value.toLocaleString("en-US")}：优先费照申请的上限收，多申请的部分白付；申请得越多，也越难被塞进拥挤的区块。
        {/if}
      </p>
    </div>

    <div class="sf-market">
      <div class="sf-mh">本地费用市场：你的交易要写哪个账户？</div>
      <div class="sf-tabs" role="group" aria-label="账户热度">
        <button type="button" class:on={!hot} aria-pressed={!hot} onclick={() => (hot = false)}>冷门账户（例如给朋友转账）</button>
        <button type="button" class:on={hot} aria-pressed={hot} onclick={() => (hot = true)}>热门池子（例如刚开盘的 meme 币）</button>
      </div>
      {#if !hot}
        <p class="sf-res">没人跟你抢这个账户。只要整个区块（每块 {BLOCK_CU_LIMIT / 1e4} 万 CU）没被塞满，出价 0 也能进下一个块。热门池子那边再怎么抢，都不会抬高你的价格。</p>
      {:else}
        <div class="sf-ctl">
          <label>同时抢这个池子的交易数<input type="text" inputmode="numeric" value={compText} oninput={(e) => (compText = e.currentTarget.value)} aria-invalid={!comp.ok} /></label>
          <label>别人的最高出价（每 CU，micro-lamports）<input type="text" inputmode="numeric" value={maxBidText} oninput={(e) => (maxBidText = e.currentTarget.value)} aria-invalid={!maxBid.ok} /></label>
        </div>
        {#if qErr}
          <p class="kb-error" role="alert">{qErr}</p>
        {:else if q}
          <p class="sf-res">
            一个可写账户每块最多 {ACCOUNT_CU_CAP / 1e4} 万 CU，按你的 CU 上限，每块最多装 <b>{q.perBlock}</b> 笔写这个池子的交易。
            出价不低于你的有 <b>{q.rank}</b> 笔（假设别人的出价在 0 到最高价之间均匀分布）。
            {#if q.block === 1}你能进<b>下一个块</b>。{:else}你大约排在第 <b>{q.block}</b> 个块（约 {blockSec(q.block)} 秒后）；而交易约 30 秒（150 个块）后过期，新的竞争者还会不断进来，现实中很可能等不到就被丢掉。{/if}
          </p>
        {/if}
      {/if}
      <p class="sf-note">简化模型：只看“同一个账户每块的 CU 上限”这一条约束；真实的调度器还会考虑整块上限、交易到达时间和各家客户端的实现细节。</p>
    </div>
  {/if}
</div>

<style>
  .sf-tabs { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.5em; }
  .sf-tabs button { font-size: 0.8em; padding: 0.2em 0.6em; border-radius: 6px; border: 1px solid var(--sl-color-gray-4); background: var(--kb-surface); color: var(--sl-color-gray-2); cursor: pointer; text-align: left; }
  .sf-tabs button.on { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: 0 0 0 1px var(--kb-chain); }
  .sf-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.4em; }
  .sf-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .sf-ctl input { width: 9em; font-family: var(--sl-font-mono); }
  .sf-out { margin-top: 0.4em; padding: 0.5em 0.65em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .sf-line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2em 0.8em; font-size: 0.84em; color: var(--sl-color-gray-2); padding: 0.15em 0; }
  .sf-line b { font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .sf-line.total { border-top: 1px solid var(--sl-color-gray-5); margin-top: 0.2em; padding-top: 0.3em; }
  .sf-line.total b { color: var(--kb-chain); }
  .sf-split { display: flex; gap: 2px; margin: 0.45em 0 0.2em; font-size: 0.72em; min-width: 0; }
  .sf-split div { padding: 0.2em 0.35em; border-radius: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 4.5em; color: var(--sl-color-white); }
  .sf-split .burn { background: color-mix(in srgb, var(--kb-warn) 35%, transparent); }
  .sf-split .lead { background: color-mix(in srgb, var(--kb-def) 35%, transparent); }
  .sf-note { margin: 0.4em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .sf-note b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .sf-market { margin-top: 0.8em; padding: 0.55em 0.7em; border: 1px dashed var(--sl-color-gray-4); border-radius: 8px; }
  .sf-mh { font-size: 0.84em; color: var(--sl-color-white); margin-bottom: 0.4em; }
  .sf-res { margin: 0.4em 0 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .sf-res b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
</style>
