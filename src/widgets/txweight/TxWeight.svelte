<script lang="ts">
  import { TYPES, txSize, feeFor, blockFits, checkCounts, checkFeeRate, type AddrType } from "./txweight";

  const fmt = (n: number) => n.toLocaleString("en-US");
  const KINDS: AddrType[] = ["p2pkh", "p2wpkh", "p2tr"];

  let inText = $state("1");
  let outText = $state("2");
  let rateText = $state("2");
  let detail = $state<AddrType>("p2wpkh");

  const num = (t: string) => (t.trim() === "" ? Number.NaN : Number(t));
  const nIn = $derived(num(inText));
  const nOut = $derived(num(outText));
  const rate = $derived(num(rateText));
  const err = $derived(checkCounts(nIn, nOut) ?? checkFeeRate(rate));

  const sizes = $derived(err ? null : KINDS.map((k) => ({ k, s: txSize(k, nIn, nOut) })));
  // 横条的刻度：按“如果见证不打折”时最大的 weight 来定
  const scale = $derived(sizes ? Math.max(...sizes.map(({ s }) => s.raw * 4)) : 1);
  const pct = (wu: number) => `${((wu / scale) * 100).toFixed(2)}%`;
  const det = $derived(err ? null : txSize(detail, nIn, nOut));
</script>

<div class="tw">
  <div class="tw-ctl">
    <label>输入个数<input type="number" min="1" max="100" step="1" value={inText} oninput={(e) => (inText = e.currentTarget.value)} /></label>
    <label>输出个数<input type="number" min="1" max="100" step="1" value={outText} oninput={(e) => (outText = e.currentTarget.value)} /></label>
    <label>费率（聪/vB）<input type="number" min="0.1" step="0.1" value={rateText} oninput={(e) => (rateText = e.currentTarget.value)} /></label>
  </div>
  <p class="tw-note">三种交易的输入、输出都用同一种地址。ECDSA 签名按 72 字节估（实际通常 71–72，偶尔更短），Schnorr 签名固定 64 字节。</p>

  {#if err}
    <p class="kb-error" role="status">{err}</p>
  {:else if sizes}
    <div class="tw-bars">
      {#each sizes as { k, s }}
        <div class="tw-item">
          <div class="tw-head">
            <span class="name">{TYPES[k].label}<span class="addr">{TYPES[k].addr}</span></span>
            <span class="v"><b>{fmt(s.vsize)}</b> vB · {fmt(feeFor(s.vsize, rate))} 聪</span>
          </div>
          <div class="tw-track" role="img" aria-label={`${TYPES[k].label}：非见证 ${s.nonWitness} 字节，见证 ${s.witness} 字节，weight ${s.weight}`}>
            <div class="ghost" style:width={pct(s.raw * 4)}></div>
            <div class="seg nw" style:width={pct(s.nonWitness * 4)}></div>
            <div class="seg w" style:left={pct(s.nonWitness * 4)} style:width={pct(s.witness)}></div>
          </div>
          <div class="tw-sub">
            原始 {fmt(s.raw)} 字节（非见证 {fmt(s.nonWitness)} + 见证 {fmt(s.witness)}）→ weight {fmt(s.nonWitness)}×4 + {fmt(s.witness)} = {fmt(s.weight)} WU；一个区块约装 {fmt(blockFits(s))} 笔
          </div>
        </div>
      {/each}
    </div>
    <p class="tw-legend">
      <span class="sw nw"></span>非见证字节（每字节算 4 WU）　<span class="sw w"></span>见证字节（每字节只算 1 WU）　<span class="sw ghost"></span>如果见证也按 4 WU 算
    </p>

    <div class="tw-det">
      <div class="tw-row" role="group" aria-label="查看明细">
        <span>逐项明细：</span>
        {#each KINDS as k}<button type="button" aria-pressed={detail === k} onclick={() => (detail = k)}>{TYPES[k].addr}</button>{/each}
      </div>
      {#if det}
        <table>
          <thead><tr><th>部分</th><th>非见证</th><th>见证</th></tr></thead>
          <tbody>
            {#each det.rows as r}<tr><td>{r.label}</td><td>{r.nonWitness}</td><td>{r.witness}</td></tr>{/each}
            <tr class="tot"><td>合计（字节）</td><td>{det.nonWitness}</td><td>{det.witness}</td></tr>
          </tbody>
        </table>
        <p class="tw-sub">vB = ⌈weight ÷ 4⌉ = ⌈{fmt(det.weight)} ÷ 4⌉ = {fmt(det.vsize)}。</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .tw-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.8em; align-items: flex-end; }
  .tw-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .tw-ctl input { width: 6em; font-family: var(--sl-font-mono); }
  .tw-note { margin: 0.5em 0 0.8em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .tw-bars { display: flex; flex-direction: column; gap: 0.9em; }
  .tw-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2em 0.8em; font-size: 0.9em; color: var(--sl-color-white); }
  .tw-head .addr { margin-left: 0.4em; font-family: var(--sl-font-mono); color: var(--sl-color-gray-3); font-size: 0.9em; }
  .tw-head .v b { color: var(--kb-chain); font-family: var(--sl-font-mono); }
  .tw-track { position: relative; height: 1.3em; margin: 0.3em 0; border-radius: 4px; background: var(--kb-surface); overflow: hidden; }
  .tw-track .ghost { position: absolute; top: 0; bottom: 0; left: 0; border: 1.5px dashed var(--sl-color-gray-4); border-radius: 4px; box-sizing: border-box; }
  .tw-track .seg { position: absolute; top: 0; bottom: 0; }
  .tw-track .seg.nw { left: 0; background: var(--kb-def); }
  .tw-track .seg.w { background: var(--kb-chain); }
  .tw-sub { font-size: 0.78em; color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
  .tw-legend { margin: 0.8em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .sw { display: inline-block; width: 0.9em; height: 0.7em; vertical-align: middle; margin-right: 0.3em; border-radius: 2px; }
  .sw.nw { background: var(--kb-def); }
  .sw.w { background: var(--kb-chain); }
  .sw.ghost { border: 1.5px dashed var(--sl-color-gray-4); box-sizing: border-box; }
  .tw-det { margin-top: 1em; }
  .tw-row { display: flex; flex-wrap: wrap; gap: 0.4em; align-items: center; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .tw-row button { font-family: var(--sl-font-mono); font-size: 0.95em; }
  table { width: 100%; margin: 0.5em 0 0.3em; font-size: 0.82em; border-collapse: collapse; display: table; }
  th, td { padding: 0.2em 0.4em; text-align: left; border-bottom: 1px solid var(--sl-color-gray-5); background: none; }
  td:nth-child(n + 2), th:nth-child(n + 2) { text-align: right; font-family: var(--sl-font-mono); }
  tr.tot td { color: var(--sl-color-white); font-weight: 600; }
</style>
