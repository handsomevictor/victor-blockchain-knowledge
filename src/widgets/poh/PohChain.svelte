<script lang="ts">
  import { newChain, advance, record, verify, tamper, rewriteFrom, short, TICK_HASHES, MAX_HASHES, type Chain, type Entry } from "./poh";

  let chain = $state<Chain>(newChain());
  let entries = $state<Entry[]>([]); // 验证者收到的条目（可能被篡改）
  let eventText = $state("Alice 转给 Bob 1 SOL");
  let coresText = $state("4");
  let msg = $state<string | null>(null);
  let tampered = $state<number | null>(null);
  let rewriteCost = $state<number | null>(null);

  const cores = $derived(Number(coresText));
  const coresErr = $derived(coresText.trim() === "" || !Number.isInteger(cores) || cores < 1 || cores > 16 ? "核心数要是 1 到 16 之间的整数。" : null);
  const v = $derived(!coresErr && entries.length ? verify(chain.start, entries, cores) : null);
  const total = $derived(entries.reduce((s, e) => s + e.numHashes, 0));
  const busiest = $derived(v ? Math.max(...v.work) : 0);
  const shown = $derived(entries.map((e, i) => ({ e, i })).slice(-12).reverse());
  const events = $derived(entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === "event"));

  function sync(c: Chain) {
    chain = c;
    entries = c.entries;
    tampered = null;
    rewriteCost = null;
  }
  function run(n: number) {
    const r = advance(chain, n);
    if (!r.ok) { msg = r.error; return; }
    msg = null;
    sync(r.chain);
  }
  function insert() {
    const r = record(chain, eventText);
    if (!r.ok) { msg = r.error; return; }
    msg = null;
    sync(r.chain);
  }
  function doTamper() {
    if (!events.length) { msg = "先插入至少一个事件，才有东西可改。"; return; }
    const target = events[0];
    entries = tamper(chain.entries, target.i, `${target.e.event}（被改过）`);
    tampered = target.i;
    rewriteCost = null;
    msg = null;
  }
  function doRewrite() {
    if (tampered === null) return;
    const r = rewriteFrom(chain.start, entries, tampered);
    entries = r.entries;
    rewriteCost = r.hashes;
  }
  function reset() {
    sync(newChain());
    msg = null;
  }
  const fmt = (n: number) => n.toLocaleString("en-US");
</script>

<div class="poh">
  <div class="poh-top">
    <div class="poh-counter" aria-live="polite">
      <span>计数器（已算哈希次数）</span>
      <b>{fmt(chain.count)}</b>
      <code>当前哈希 {short(chain.last, 16)}…</code>
    </div>
    <div class="poh-row">
      <button type="button" onclick={() => run(1)}>算 1 步</button>
      <button type="button" onclick={() => run(100)}>算 100 步</button>
      <button type="button" onclick={() => run(1000)}>算 1000 步</button>
      <button type="button" class="small" onclick={reset}>重来</button>
    </div>
  </div>

  <div class="poh-ev">
    <label>事件内容（例如一笔交易）<input type="text" value={eventText} oninput={(e) => { eventText = e.currentTarget.value; msg = null; }} maxlength="220" /></label>
    <button type="button" class="acc" onclick={insert}>插进链里</button>
  </div>
  {#if msg}<p class="kb-error" role="alert">{msg}</p>{/if}

  <div class="poh-list" aria-label="最近的条目">
    <div class="poh-lh">最近的条目（新的在上；每空转 {TICK_HASHES} 步记一个 tick）</div>
    {#if !shown.length}
      <p class="poh-empty">还没有条目：先点“算 100 步”，或插入一个事件。</p>
    {/if}
    {#each shown as { e, i } (i)}
      <div class="poh-entry" class:ev={e.kind === "event"} class:bad={v?.bad.includes(i)}>
        <span class="n">#{fmt(e.endCount)}</span>
        <span class="k">{e.kind === "event" ? "事件" : "tick"}</span>
        <span class="d">{e.kind === "event" ? e.event : `空转 ${e.numHashes} 步`}</span>
        <code>{short(e.hash)}…</code>
      </div>
    {/each}
    {#if chain.pending}<div class="poh-pending">之后又空转了 {chain.pending} 步（还没记成条目）</div>{/if}
  </div>

  <div class="poh-verify">
    <div class="poh-vh">
      <span>验证者：把这些条目切给</span>
      <input type="text" inputmode="numeric" value={coresText} oninput={(e) => { coresText = e.currentTarget.value; msg = null; }} aria-label="验证用的核心数" aria-invalid={!!coresErr} />
      <span>个核心同时重算</span>
    </div>
    {#if coresErr}
      <p class="kb-error" role="alert">{coresErr}</p>
    {:else if v}
      <div class="poh-bars">
        {#each v.parts as p, k}
          {@const badHere = v.bad.filter((b) => b >= p.from && b <= p.to)}
          <div class="poh-bar">
            <span class="lab">核 {k + 1}</span>
            <span class="track"><span class="fill" class:bad={badHere.length > 0} style={`width:${total ? (p.hashes / total) * 100 : 0}%`}></span></span>
            <span class="val">{fmt(p.hashes)} 步{badHere.length ? " ✗" : " ✓"}</span>
          </div>
        {/each}
      </div>
      <p class="poh-res" class:bad={!v.ok}>
        {#if v.ok}
          全部对得上 ✓　产生这段链必须一步接一步算 <b>{fmt(total)}</b> 步；验证时最忙的核只算 <b>{fmt(busiest)}</b> 步。
        {:else}
          第 {v.bad.map((b) => `#${fmt(entries[b].endCount)}`).join("、")} 号条目对不上 ✗：用记录里的上一个哈希重算，得不到记录里的这个哈希。
        {/if}
      </p>
    {:else}
      <p class="poh-empty">有了条目才能验证。</p>
    {/if}
    <div class="poh-row">
      <button type="button" class="warn" onclick={doTamper} disabled={!events.length}>篡改第一个事件</button>
      <button type="button" onclick={doRewrite} disabled={tampered === null}>作弊者从被改处开始全部重算</button>
    </div>
    {#if rewriteCost !== null}
      <p class="poh-res">作弊者重算了 <b>{fmt(rewriteCost)}</b> 步，链又“对得上”了。但这些哈希只能一步接一步算：真实网络里，诚实的领导者在同样的时间里早已往前走了同样多步，作弊者永远追不上“现在”。</p>
    {/if}
    <p class="poh-note">演示上限 {fmt(MAX_HASHES)} 步；哈希用真实的 SHA-256，在你的浏览器里计算。演示的是 2026-10 之前的做法（每隔固定步数记一个 tick）；Alpenglow 之后每个块只在末尾留一个象征性的 tick（只算 1 次哈希），验证者也不再校验 tick。</p>
  </div>
</div>

<style>
  .poh-top { display: flex; flex-wrap: wrap; gap: 0.5em 1em; align-items: center; justify-content: space-between; }
  .poh-counter { display: flex; flex-direction: column; gap: 0.1em; min-width: 0; }
  .poh-counter span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .poh-counter b { font-family: var(--sl-font-mono); font-size: 1.3em; color: var(--kb-chain); }
  .poh-counter code { font-size: 0.75em; overflow-wrap: anywhere; }
  .poh-row { display: flex; flex-wrap: wrap; gap: 0.35em 0.5em; align-items: center; margin: 0.4em 0; }
  .poh-row button { font-size: 0.85em; }
  .poh-row button.small { font-size: 0.8em; }
  .poh-row button.warn { border-color: var(--kb-warn); }
  .poh-row button:disabled { opacity: 0.45; cursor: default; }
  .poh-ev { display: flex; flex-wrap: wrap; gap: 0.4em 0.6em; align-items: flex-end; margin: 0.5em 0; }
  .poh-ev label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); flex: 1 1 12em; min-width: 0; }
  .poh-ev input { width: 100%; box-sizing: border-box; }
  .poh-ev .acc { border-color: var(--kb-chain); }
  .poh-list { border: 1px solid var(--sl-color-gray-5); border-radius: 8px; padding: 0.4em 0.5em; background: var(--kb-surface); }
  .poh-lh { font-size: 0.75em; color: var(--sl-color-gray-3); margin-bottom: 0.3em; }
  .poh-entry { display: grid; grid-template-columns: 4.2em 2.6em 1fr auto; gap: 0.4em; align-items: center; font-size: 0.8em; padding: 0.15em 0; border-top: 1px solid var(--sl-color-gray-6, var(--sl-color-gray-5)); }
  .poh-entry .n { font-family: var(--sl-font-mono); color: var(--sl-color-gray-3); }
  .poh-entry .k { color: var(--sl-color-gray-3); }
  .poh-entry .d { min-width: 0; overflow-wrap: anywhere; color: var(--sl-color-gray-2); }
  .poh-entry.ev .k, .poh-entry.ev .d { color: var(--kb-chain); }
  .poh-entry.bad { background: color-mix(in srgb, var(--kb-warn) 15%, transparent); }
  .poh-entry code { font-size: 0.92em; }
  .poh-pending, .poh-empty { font-size: 0.78em; color: var(--sl-color-gray-3); margin: 0.3em 0 0; }
  .poh-verify { margin-top: 0.7em; padding: 0.55em 0.7em; border: 1px dashed var(--sl-color-gray-4); border-radius: 8px; }
  .poh-vh { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .poh-vh input { width: 3.5em; font-family: var(--sl-font-mono); }
  .poh-bars { display: flex; flex-direction: column; gap: 0.25em; margin: 0.5em 0; }
  .poh-bar { display: grid; grid-template-columns: 2.8em 1fr 6.5em; gap: 0.4em; align-items: center; font-size: 0.78em; }
  .poh-bar .lab { color: var(--sl-color-gray-3); }
  .poh-bar .track { height: 0.7em; background: var(--kb-surface-2); border-radius: 4px; overflow: hidden; }
  .poh-bar .fill { display: block; height: 100%; background: var(--kb-def); }
  .poh-bar .fill.bad { background: var(--kb-warn); }
  .poh-bar .val { font-family: var(--sl-font-mono); color: var(--sl-color-gray-2); text-align: right; }
  .poh-res { margin: 0.4em 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .poh-res.bad { color: var(--kb-warn); }
  .poh-res b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .poh-note { margin: 0.3em 0 0; font-size: 0.75em; color: var(--sl-color-gray-3); }
</style>
