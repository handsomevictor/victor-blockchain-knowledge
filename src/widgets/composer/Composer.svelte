<script lang="ts">
  import { DEFAULTS, KINDS, PRESETS, runTx, totals, parseAmount, parseParam, type StepKind, type Holder } from "./composer";

  type Row = { kind: StepKind; text: string };
  const toRows = (id: string): Row[] =>
    PRESETS.find((p) => p.id === id)!.steps.map((s) => ({ kind: s.kind, text: s.amount === "max" ? "全部" : String(s.amount) }));

  let preset = $state("loop");
  let rows = $state<Row[]>(toRows("loop"));
  let sText = $state("1");
  let fText = $state("0");
  let frame = $state(0);

  function choose(id: string) {
    preset = id;
    rows = toRows(id);
    const p = PRESETS.find((x) => x.id === id)!;
    sText = String(p.params?.slippage ?? DEFAULTS.slippage);
    fText = String(p.params?.front ?? DEFAULTS.front);
    frame = 0;
  }
  function edited() { preset = ""; frame = 0; }
  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const r = [...rows];
    [r[i], r[j]] = [r[j], r[i]];
    rows = r; edited();
  }
  function remove(i: number) { rows = rows.filter((_, k) => k !== i); edited(); }
  function add() { if (rows.length < 8) { rows = [...rows, { kind: "swapEU", text: "0.1" }]; edited(); } }

  const s = $derived(parseParam(sText, 0, 50, "滑点容忍度"));
  const f = $derived(parseParam(fText, 0, 1_000_000_000, "抢在你前面的买单"));
  const parsed = $derived(rows.map((r) => (r.kind === "repayFlash" ? { ok: true as const, value: "max" as const } : parseAmount(r.text))));
  const err = $derived.by(() => {
    if (!s.ok) return s.error;
    if (!f.ok) return f.error;
    const k = parsed.findIndex((p) => !p.ok);
    if (k >= 0) { const p = parsed[k]; return `第 ${k + 1} 步：${p.ok ? "" : p.error}`; }
    return null;
  });
  const res = $derived.by(() => {
    if (err || !s.ok || !f.ok) return null;
    const steps = rows.map((r, i) => { const p = parsed[i]; return { kind: r.kind, amount: p.ok ? p.value : 0 }; });
    return runTx(steps, { ...DEFAULTS, slippage: s.value, front: f.value });
  });
  const nF = $derived(res ? res.frames.length : 1);
  const cur = $derived(res ? res.frames[Math.min(frame, nF - 1)] : null);
  const desc = $derived(PRESETS.find((x) => x.id === preset)?.desc ?? "你改过步骤：这是你自己拼的交易。");

  const HOLDERS: { id: Holder; name: string }[] = [
    { id: "you", name: "你" }, { id: "flash", name: "闪电贷池" }, { id: "pool", name: "DEX 池" }, { id: "lend", name: "借贷协议" },
  ];
  const fmt = (v: number) => (Math.abs(v) < 5e-10 ? "0" : v.toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) >= 1000 ? 2 : 4 }));
  // 和上一帧比，哪些格子变了
  const prev = $derived(res && frame > 0 ? res.frames[Math.min(frame, nF - 1) - 1] : null);
  const changed = (h: Holder, t: "USDC" | "ETH") =>
    !!(cur && prev && Math.abs(cur.state.bal[h][t] - prev.state.bal[h][t]) > 1e-9);
</script>

<div class="cp">
  <div class="cp-row" role="group" aria-label="预设">
    {#each PRESETS as p}
      <button type="button" class:warn={p.id !== "loop"} aria-pressed={preset === p.id} onclick={() => choose(p.id)}>{p.label}</button>
    {/each}
  </div>
  <p class="cp-desc">{desc}</p>

  <ol class="cp-steps" aria-label="交易里的步骤">
    {#each rows as r, i}
      <li>
        <span class="n">{i + 1}</span>
        <select value={r.kind} onchange={(e) => { rows[i].kind = e.currentTarget.value as StepKind; edited(); }} aria-label={`第 ${i + 1} 步做什么`}>
          {#each KINDS as k}<option value={k.id}>{k.label}</option>{/each}
        </select>
        {#if r.kind !== "repayFlash"}
          <input type="text" value={r.text} aria-label={`第 ${i + 1} 步金额`} aria-invalid={!parsed[i]?.ok}
            oninput={(e) => { rows[i].text = e.currentTarget.value; edited(); }} />
          <span class="u">{KINDS.find((k) => k.id === r.kind)?.unit}</span>
        {:else}
          <span class="u all">全额</span>
        {/if}
        <span class="ops">
          <button type="button" onclick={() => move(i, -1)} disabled={i === 0} aria-label="上移">↑</button>
          <button type="button" onclick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="下移">↓</button>
          <button type="button" onclick={() => remove(i)} aria-label="删除">✕</button>
        </span>
      </li>
    {/each}
  </ol>
  <div class="cp-ctl">
    <button type="button" onclick={add} disabled={rows.length >= 8}>＋ 添加一步</button>
    <label>滑点容忍度（%）<input type="text" inputmode="decimal" value={sText} oninput={(e) => { sText = e.currentTarget.value; edited(); }} aria-invalid={!s.ok} /></label>
    <label>抢在你前面的 ETH 买单（USDC）<input type="text" inputmode="decimal" value={fText} oninput={(e) => { fText = e.currentTarget.value; edited(); }} aria-invalid={!f.ok} /></label>
  </div>
  <p class="cp-hint">金额可以写“全部”。预言机价 1 ETH = 2,000 USDC，借贷协议最多借抵押价值的 80%；DEX 池 200 万 USDC + 1,000 ETH，手续费 0.3%。全部数字虚构。</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res && cur}
    <div class="cp-nav">
      <button type="button" onclick={() => (frame = Math.max(0, frame - 1))} disabled={frame === 0}>上一步</button>
      <span class="cp-count">{Math.min(frame, nF - 1) + 1} / {nF}</span>
      <button type="button" class="go" onclick={() => (frame = Math.min(nF - 1, frame + 1))} disabled={frame >= nF - 1}>执行下一步</button>
      <button type="button" onclick={() => (frame = nF - 1)} disabled={frame >= nF - 1}>看结果</button>
      <button type="button" onclick={() => (frame = 0)}>重来</button>
    </div>
    <div class={`cp-card s-${cur.status}`} aria-live="polite">
      <b>{cur.label}</b>　{cur.note}
    </div>
    <table class="cp-tab">
      <thead><tr><th>谁</th><th>USDC</th><th>ETH</th></tr></thead>
      <tbody>
        {#each HOLDERS as h}
          <tr class:you={h.id === "you"}>
            <td>{h.name}</td>
            <td class:chg={changed(h.id, "USDC")}>{fmt(cur.state.bal[h.id].USDC)}</td>
            <td class:chg={changed(h.id, "ETH")}>{fmt(cur.state.bal[h.id].ETH)}</td>
          </tr>
        {/each}
        <tr class="tot"><td>合计</td><td>{fmt(totals(cur.state).USDC)}</td><td>{fmt(totals(cur.state).ETH)}</td></tr>
      </tbody>
    </table>
    <p class="cp-pos">
      你在借贷协议：抵押 <b>{fmt(cur.state.collateral)}</b> ETH，负债 <b>{fmt(cur.state.debt)}</b> USDC；欠闪电贷 <b class:bad={cur.state.flashDebt > 1e-9}>{fmt(cur.state.flashDebt)}</b> USDC。
    </p>
    {#if cur.status === "rollback" || cur.status === "commit"}
      <p class="cp-end" class:bad={cur.status === "rollback"}>
        {#if cur.status === "rollback"}
          回滚后每一格都和“交易开始前”一模一样：失败原因是 <b>{res.reason}</b>
        {:else if cur.state.collateral > 0}
          成功：你用 {DEFAULTS.youETH} ETH 本金，在借贷协议里押着约 {fmt(cur.state.collateral)} ETH、欠 {fmt(cur.state.debt)} USDC，ETH 的涨跌对你的影响约是原来的 {fmt(cur.state.collateral / DEFAULTS.youETH)} 倍。“合计”一行从头到尾没变：代币只是换了主人。
        {:else}
          成功：所有改动一次性生效。“合计”一行从头到尾没变：代币只是换了主人。
        {/if}
      </p>
    {/if}
  {/if}
</div>

<style>
  .cp-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.35em; }
  .cp-row button { font-size: 0.82em; }
  .cp-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .cp-row button.warn[aria-pressed="true"] { border-color: var(--kb-warn); color: var(--kb-warn); }
  .cp-desc { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.1em 0 0.5em; }
  .cp-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.3em; }
  .cp-steps li { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 0.3em; padding: 0.3em 0.4em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); }
  .cp-steps .n { font-family: var(--sl-font-mono); font-size: 0.8em; color: var(--kb-chain); width: 1.2em; text-align: center; }
  .cp-steps select { font-size: 0.82em; max-width: 100%; flex: 1 1 12em; min-width: 0; }
  .cp-steps input { width: 6em; font-family: var(--sl-font-mono); font-size: 0.85em; }
  .cp-steps .u { font-size: 0.78em; color: var(--sl-color-gray-3); min-width: 2.6em; }
  .cp-steps .ops { margin-left: auto; display: inline-flex; gap: 0.2em; }
  .cp-steps .ops button { font-size: 0.78em; padding: 0.1em 0.45em; }
  .cp-ctl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.5em 0.9em; margin-top: 0.45em; }
  .cp-ctl > button { font-size: 0.84em; }
  .cp-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .cp-ctl input { width: 7.5em; font-family: var(--sl-font-mono); }
  .cp-hint { font-size: 0.78em; color: var(--sl-color-gray-3); margin: 0.4em 0 0; }
  .cp-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em; margin: 0.6em 0 0.4em; }
  .cp-nav button { font-size: 0.84em; }
  .cp-nav button.go:not(:disabled) { border-color: var(--kb-chain); color: var(--kb-chain); }
  .cp-count { font-size: 0.82em; color: var(--sl-color-gray-3); font-family: var(--sl-font-mono); }
  .cp-card { padding: 0.45em 0.6em; border-left: 3px solid var(--sl-color-gray-4); background: var(--kb-surface); border-radius: 4px; font-size: 0.86em; color: var(--sl-color-gray-1); min-height: 2.8em; overflow-wrap: anywhere; }
  .cp-card b { color: var(--sl-color-white); }
  .cp-card.s-ok { border-left-color: var(--kb-def); }
  .cp-card.s-fail, .cp-card.s-rollback { border-left-color: var(--kb-warn); }
  .cp-card.s-commit { border-left-color: var(--kb-chain); }
  .cp-tab { width: 100%; border-collapse: collapse; margin-top: 0.5em; font-size: 0.82em; display: table; }
  .cp-tab th, .cp-tab td { padding: 0.25em 0.45em; border-bottom: 1px solid var(--sl-color-gray-5); text-align: right; }
  .cp-tab th:first-child, .cp-tab td:first-child { text-align: left; }
  .cp-tab td { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cp-tab td:first-child { font-family: inherit; color: var(--sl-color-gray-2); }
  .cp-tab tr.you td:first-child { color: var(--kb-def); font-weight: 600; }
  .cp-tab td.chg { color: var(--kb-chain); font-weight: 600; }
  .cp-tab tr.tot td { border-bottom: none; color: var(--sl-color-gray-2); }
  .cp-pos { font-size: 0.82em; color: var(--sl-color-gray-2); margin: 0.4em 0 0; }
  .cp-pos b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .cp-pos b.bad { color: var(--kb-warn); }
  .cp-end { margin: 0.5em 0 0; padding: 0.45em 0.6em; border: 1px solid var(--kb-chain); border-radius: 6px; font-size: 0.86em; color: var(--sl-color-gray-1); }
  .cp-end.bad { border-color: var(--kb-warn); }
  .cp-end b { color: var(--kb-warn); }
</style>
