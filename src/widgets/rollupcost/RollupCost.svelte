<script lang="ts">
  import { batchCost, perTxCurve, parseAmount, blobFloorWei, fmtWei, fmtUsd, USABLE_PER_BLOB, MAX_BLOBS_PER_TX } from "./rollupcost";

  // 默认值：本书抽样（2026-11-30 至 12-21）的 base fee 与 blob base fee 中位数
  let nText = $state("1000");
  let bText = $state("200");
  let cText = $state("50");
  let feeText = $state("0.126");
  let blobText = $state("0.0072");
  let ethText = $state("1500");

  const n = $derived(parseAmount(nText, 1, 200_000, "一批的交易笔数", true));
  const b = $derived(parseAmount(bText, 1, 10_000, "每笔平均字节数", true));
  const c = $derived(parseAmount(cText, 1, 100, "压缩后剩下的比例"));
  const fee = $derived(parseAmount(feeText, 0.000000001, 100_000, "L1 base fee", false, "1 wei（0.000000001 gwei）"));
  const blob = $derived(parseAmount(blobText, 0.000000001, 100_000, "blob base fee", false, "1 wei（0.000000001 gwei），这是协议规定的最低价"));
  const eth = $derived(parseAmount(ethText, 1, 1_000_000, "ETH 价格"));
  const all = $derived([n, b, c, fee, blob, eth]);
  const err = $derived((all.find((p) => !p.ok) as { ok: false; error: string } | undefined)?.error ?? null);
  const v = (p: (typeof all)[number]) => (p.ok ? p.value : 0);

  const inputs = $derived({ n: v(n), bytesPerTx: v(b), compressPct: v(c), baseFeeWei: v(fee) * 1e9, blobFeeWei: v(blob) * 1e9 });
  const r = $derived(err ? null : batchCost(inputs));
  const floorGwei = $derived(err ? 0 : blobFloorWei(inputs.baseFeeWei) / 1e9);
  const usd = (wei: number) => fmtUsd(wei, v(eth));

  function preset(kind: "typical" | "floor" | "busy") {
    if (kind === "typical") { feeText = "0.126"; blobText = "0.0072"; }
    else if (kind === "busy") { feeText = "30"; blobText = "15"; }
    else if (fee.ok) blobText = String(Number((fee.value / 16).toPrecision(4)));
  }

  // 图：每笔分摊成本（美元）vs 批次大小，双对数坐标
  const W = 340, H = 190, L = 54, R = 10, T = 12, B = 30;
  const NMIN = 1, NMAX = 200_000;
  const curve = $derived(err ? [] : perTxCurve({ bytesPerTx: inputs.bytesPerTx, compressPct: inputs.compressPct, baseFeeWei: inputs.baseFeeWei, blobFeeWei: inputs.blobFeeWei }, NMIN, NMAX, 90));
  const toUsd = (wei: number) => (wei / 1e18) * v(eth);
  const ys = $derived(curve.flatMap((p) => [toUsd(p.calldata), toUsd(p.blob)]).filter((x) => x > 0));
  const yLo = $derived(ys.length ? Math.floor(Math.log10(Math.min(...ys))) : -6);
  const yHi = $derived(ys.length ? Math.ceil(Math.log10(Math.max(...ys))) : 0);
  const span = $derived(Math.max(1, yHi - yLo));
  const xs = (nn: number) => L + ((Math.log10(nn) - Math.log10(NMIN)) / (Math.log10(NMAX) - Math.log10(NMIN))) * (W - L - R);
  const yv = (u: number) => T + (H - T - B) * (1 - (Math.log10(Math.max(u, 1e-30)) - yLo) / span);
  const line = (key: "calldata" | "blob") => curve.map((p) => `${xs(p.n).toFixed(1)},${yv(toUsd(p[key])).toFixed(1)}`).join(" ");
  const yTicks = $derived(Array.from({ length: span + 1 }, (_, i) => yLo + i).filter((e, i, a) => span <= 6 || (e - yLo) % 2 === 0 || i === a.length - 1));
  const tickLabel = (e: number) => (e >= 0 ? `$${(10 ** e).toLocaleString("en-US")}` : `$${(10 ** e).toFixed(-e)}`);
</script>

<div class="rc">
  <div class="rc-ctl">
    <label>一批多少笔交易<input type="text" inputmode="numeric" value={nText} oninput={(e) => (nText = e.currentTarget.value)} aria-invalid={!n.ok} /></label>
    <label>每笔平均字节数<input type="text" inputmode="numeric" value={bText} oninput={(e) => (bText = e.currentTarget.value)} aria-invalid={!b.ok} /></label>
    <label>压缩后剩下（%）<input type="text" inputmode="decimal" value={cText} oninput={(e) => (cText = e.currentTarget.value)} aria-invalid={!c.ok} /></label>
    <label>L1 base fee（gwei）<input type="text" inputmode="decimal" value={feeText} oninput={(e) => (feeText = e.currentTarget.value)} aria-invalid={!fee.ok} /></label>
    <label>blob base fee（gwei）<input type="text" inputmode="decimal" value={blobText} oninput={(e) => (blobText = e.currentTarget.value)} aria-invalid={!blob.ok} /></label>
    <label>ETH 价格（美元，假设）<input type="text" inputmode="decimal" value={ethText} oninput={(e) => (ethText = e.currentTarget.value)} aria-invalid={!eth.ok} /></label>
  </div>
  <div class="rc-row" role="group" aria-label="费用预设">
    <button type="button" class="small" onclick={() => preset("typical")}>2026-12 中位数</button>
    <button type="button" class="small" onclick={() => preset("floor")}>blob 设为保留价</button>
    <button type="button" class="small" onclick={() => preset("busy")}>主网拥堵时</button>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if r}
    <p class="rc-bytes">压缩后这一批共 <b>{r.bytes.toLocaleString("en-US")}</b> 字节（{v(n).toLocaleString("en-US")} 笔 × {v(b)} 字节 × {v(c)}%）。</p>
    {#if r.belowFloor}
      <p class="rc-warn">提示：你填的 blob base fee 还不到 EIP-7918 保留价（约 base fee ÷ 16 = {Number(floorGwei.toPrecision(3))} gwei）的一半。这是一个“软托底”：低于它时协议会把 blob 价格往上推，所以主网上 blob base fee 通常在它附近或更高。计算照常进行。</p>
    {/if}
    <div class="rc-cards" aria-live="polite">
      <div class="rc-card cd">
        <span class="rc-h">走调用数据（calldata）</span>
        <span class="rc-k">gas：{r.calldata.gas.toLocaleString("en-US")}（每字节 40，另加每笔 21,000）{r.calldata.txs > 1 ? `，单笔交易装不下，拆成 ${r.calldata.txs} 笔` : ""}</span>
        <span class="rc-k">整批：{fmtWei(r.calldata.wei)} ≈ {usd(r.calldata.wei)}</span>
        <b>每笔分摊 {usd(r.calldata.perTxWei)}</b>
      </div>
      <div class="rc-card bl">
        <span class="rc-h">走 blob</span>
        <span class="rc-k">{r.blob.blobs} 个 blob（装满 {(r.blob.fill * 100).toFixed(1)}%，不满也按整个收费）{r.blob.txs > 1 ? `，每笔交易最多 ${MAX_BLOBS_PER_TX} 个，拆成 ${r.blob.txs} 笔` : ""}</span>
        <span class="rc-k">整批：{fmtWei(r.blob.wei)} ≈ {usd(r.blob.wei)}</span>
        <b>每笔分摊 {usd(r.blob.perTxWei)}</b>
      </div>
    </div>
    {#if r.ratio >= 1}
      <p class="rc-ratio">在这组价格下，blob 比调用数据便宜约 <b>{r.ratio >= 100 ? Math.round(r.ratio).toLocaleString("en-US") : r.ratio.toFixed(1)}</b> 倍。</p>
    {:else}
      <p class="rc-ratio">在这组价格下，blob 反而比调用数据贵约 <b>{(1 / r.ratio).toFixed(1)}</b> 倍：{r.blob.fill < 0.5 ? `数据太少，一个 blob 只装了 ${(r.blob.fill * 100).toFixed(1)}%，却要付整个 blob 的钱；这种小批次走调用数据更划算。` : "blob base fee 相对 base fee 太高（blob 市场比执行层还挤），这时走调用数据更划算。"}</p>
    {/if}

    <figure class="rc-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每笔交易分摊的 L1 数据成本随批次大小的变化">
        {#each yTicks as e}
          <line x1={L} x2={W - R} y1={yv(10 ** e)} y2={yv(10 ** e)} class="grid" />
          <text x={L - 4} y={yv(10 ** e) + 3} class="tick" text-anchor="end">{tickLabel(e)}</text>
        {/each}
        {#each [1, 10, 100, 1000, 10000, 100000] as t}
          <text x={xs(t)} y={H - 16} class="tick" text-anchor="middle">{t >= 1000 ? `${t / 1000}k` : t}</text>
        {/each}
        <text x={(L + W - R) / 2} y={H - 3} class="tick" text-anchor="middle">一批的交易笔数（对数刻度）</text>
        <polyline points={line("calldata")} class="ln cd" />
        <polyline points={line("blob")} class="ln bl" />
        <circle cx={xs(v(n))} cy={yv(toUsd(r.calldata.perTxWei))} r="3.5" class="dot cd" />
        <circle cx={xs(v(n))} cy={yv(toUsd(r.blob.perTxWei))} r="3.5" class="dot bl" />
      </svg>
      <figcaption><span class="sw cd"></span>调用数据　<span class="sw bl"></span>blob。纵轴是每笔交易分摊的 L1 数据成本（美元，对数刻度），圆点是当前设置。批次越大，固定开销分得越薄；blob 线的小锯齿是“又多用了一个 blob”。每个 blob 可用约 {USABLE_PER_BLOB.toLocaleString("en-US")} 字节。</figcaption>
    </figure>
  {/if}
</div>

<style>
  .rc-ctl { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr)); gap: 0.5em 0.8em; }
  .rc-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); min-width: 0; }
  .rc-ctl input { width: 100%; max-width: 10em; font-family: var(--sl-font-mono); }
  .rc-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin: 0.55em 0; }
  .rc-row button.small { font-size: 0.8em; }
  .rc-bytes, .rc-ratio { font-size: 0.86em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .rc-bytes b, .rc-ratio b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .rc-warn { font-size: 0.84em; color: var(--sl-color-gray-2); border-left: 3px solid var(--kb-chain); padding: 0.2em 0.5em; margin: 0.4em 0; }
  .rc-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(13em, 1fr)); gap: 0.5em; }
  .rc-card { display: flex; flex-direction: column; gap: 0.2em; padding: 0.45em 0.6em; border: 1px solid var(--sl-color-gray-5); border-left-width: 4px; border-radius: 6px; background: var(--kb-surface); min-width: 0; }
  .rc-card.cd { border-left-color: var(--kb-warn); }
  .rc-card.bl { border-left-color: var(--kb-def); }
  .rc-h { font-size: 0.85em; font-weight: 600; color: var(--sl-color-white); }
  .rc-k { font-size: 0.78em; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .rc-card b { font-family: var(--sl-font-mono); font-size: 0.92em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .rc-fig { margin: 0.6em 0 0; }
  .rc-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .rc-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .ln { fill: none; stroke-width: 2; }
  .ln.cd { stroke: var(--kb-warn); }
  .ln.bl { stroke: var(--kb-def); }
  .dot { stroke: var(--sl-color-white); stroke-width: 1; }
  .dot.cd { fill: var(--kb-warn); }
  .dot.bl { fill: var(--kb-def); }
  .sw { display: inline-block; width: 0.9em; height: 0.25em; vertical-align: middle; margin-right: 0.2em; }
  .sw.cd { background: var(--kb-warn); }
  .sw.bl { background: var(--kb-def); }
</style>
