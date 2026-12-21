<script lang="ts">
  import { STEPS, SCENARIOS, PRESET_INPUTS, journey, parseNum, type ScenarioId, type Status } from "./swapjourney";

  let sc = $state<ScenarioId>("normal");
  let aText = $state("100");
  let sText = $state("0.5");
  let mText = $state("0.2");
  let step = $state(0);

  function pick(id: ScenarioId) {
    sc = id;
    const p = PRESET_INPUTS[id];
    aText = String(p.amount); sText = String(p.slippage); mText = String(p.move);
    step = 0;
  }

  const a = $derived(parseNum(aText, 1, 1_000_000_000, "兑换金额"));
  const s = $derived(parseNum(sText, 0, 50, "滑点容忍度"));
  const m = $derived(parseNum(mText, -50, 50, "报价后的价格变动"));
  const err = $derived(!a.ok ? a.error : !s.ok ? s.error : !m.ok ? m.error : null);
  const res = $derived(a.ok && s.ok && m.ok ? journey(sc, { amount: a.value, slippage: s.value, move: m.value }) : null);
  // 只在“走到了”的环节之间单步；被跳过的环节不用一格格点
  const lastIdx = $derived(res ? res.steps.reduce((k, x, i) => (x.status !== "skip" ? i : k), 0) : 0);
  const cur = $derived(Math.min(step, lastIdx));
  const done = $derived(cur >= lastIdx);
  const info = $derived(STEPS[cur]);
  const r = $derived(res ? res.steps[cur] : null);
  const desc = $derived(SCENARIOS.find((x) => x.id === sc)?.desc ?? "");

  const label: Record<Status, string> = { ok: "通过", fail: "断在这里", delay: "被拖延", warn: "异常", skip: "没走到" };
  const sym: Record<Status, string> = { ok: "✓", fail: "✕", delay: "…", warn: "!", skip: "–" };
</script>

<div class="sj">
  <div class="sj-row" role="group" aria-label="场景">
    {#each SCENARIOS as x}
      <button type="button" class:warn={x.id !== "normal"} aria-pressed={sc === x.id} onclick={() => pick(x.id)}>{x.label}</button>
    {/each}
  </div>
  <p class="sj-desc">{desc}</p>
  <div class="sj-ctl">
    <label>兑换金额（USDC）<input type="text" inputmode="decimal" value={aText} oninput={(e) => { aText = e.currentTarget.value; step = 0; }} aria-invalid={!a.ok} /></label>
    <label>滑点容忍度（%）<input type="text" inputmode="decimal" value={sText} oninput={(e) => { sText = e.currentTarget.value; step = 0; }} aria-invalid={!s.ok} /></label>
    <label>签名后价格对你不利地变了（%）<input type="text" inputmode="decimal" value={mText} oninput={(e) => { mText = e.currentTarget.value; step = 0; }} aria-invalid={!m.ok} /></label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res && r}
    <div class="sj-nav">
      <button type="button" onclick={() => (step = Math.max(0, cur - 1))} disabled={cur === 0}>上一步</button>
      <span class="sj-count">第 {cur + 1} / {lastIdx + 1} 步</span>
      <button type="button" class="go" onclick={() => (step = Math.min(lastIdx, cur + 1))} disabled={done}>下一步</button>
      <button type="button" onclick={() => (step = lastIdx)} disabled={done}>走到底</button>
      <button type="button" onclick={() => (step = 0)}>重来</button>
    </div>

    <ol class="sj-list">
      {#each res.steps as x, i}
        {@const st = STEPS[i]}
        <li class={`st-${i <= cur ? x.status : "todo"}`} class:cur={i === cur}>
          <button type="button" onclick={() => (step = Math.min(i, lastIdx))} disabled={i > lastIdx} aria-current={i === cur ? "step" : undefined}>
            <span class="no">{i <= cur ? sym[x.status] : i + 1}</span>
            <span class="nm">{st.name}<small>{st.short}</small></span>
            {#if st.onchain}<span class="tag">链上</span>{/if}
          </button>
        </li>
      {/each}
    </ol>

    <div class={`sj-card st-${r.status}`} aria-live="polite">
      <div class="sj-h"><b>{info.name}</b><span class="badge">{label[r.status]}</span></div>
      <p class="sj-note">{r.note}</p>
      {#if info.id === "contracts" && res.calls.length > 0}
        <ol class="sj-calls" aria-label="合约调用栈">
          {#each res.calls as c}
            <li class={`st-${c.status}`}><span class="cn">{sym[c.status]} {c.name}</span><span class="cd">{c.note}</span></li>
          {/each}
        </ol>
      {/if}
      <dl class="sj-dl">
        <dt>谁在运营</dt><dd>{info.who}</dd>
        <dt>能不能卡住你</dt><dd>{info.censor}</dd>
        <dt>出错时的样子</dt><dd>{info.fails}</dd>
      </dl>
    </div>

    {#if done}
      <div class="sj-end" class:bad={!res.outcome.swapped}>
        <div class="sj-stats">
          <div><span>上链了吗</span><b>{res.outcome.onchain ? "上链" : "没有"}</b></div>
          <div><span>换成了吗</span><b>{res.outcome.swapped ? "成功" : "没有"}</b></div>
          <div><span>扣手续费吗</span><b>{res.outcome.gasPaid ? "扣" : "不扣"}</b></div>
        </div>
        <p class="sj-sum">{res.outcome.summary}</p>
        {#if res.outcome.bypass.length}
          <p class="sj-by">你能怎么办：</p>
          <ul>
            {#each res.outcome.bypass as b}<li>{b}</li>{/each}
          </ul>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .sj-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.35em; }
  .sj-row button { font-size: 0.82em; }
  .sj-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .sj-row button.warn[aria-pressed="true"] { border-color: var(--kb-warn); color: var(--kb-warn); }
  .sj-desc { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.1em 0 0.5em; }
  .sj-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .sj-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .sj-ctl input { width: 7.5em; font-family: var(--sl-font-mono); }
  .sj-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em; margin: 0.7em 0 0.5em; }
  .sj-nav button { font-size: 0.84em; }
  .sj-nav button.go:not(:disabled) { border-color: var(--kb-chain); color: var(--kb-chain); }
  .sj-count { font-size: 0.82em; color: var(--sl-color-gray-3); font-family: var(--sl-font-mono); }

  .sj-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr)); gap: 0.3em; }
  .sj-list li { margin: 0; }
  .sj-list button { width: 100%; display: flex; align-items: center; gap: 0.4em; text-align: left; font-size: 0.8em; padding: 0.3em 0.45em; background: var(--kb-surface); border: 1px solid var(--sl-color-gray-5); border-radius: 6px; color: var(--sl-color-gray-2); }
  .sj-list .no { flex: none; width: 1.6em; height: 1.6em; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-family: var(--sl-font-mono); font-size: 0.85em; border: 1px solid var(--sl-color-gray-4); }
  .sj-list .nm { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; color: var(--sl-color-white); }
  .sj-list .nm small { color: var(--sl-color-gray-3); font-size: 0.85em; }
  .sj-list .tag { margin-left: auto; flex: none; font-size: 0.75em; padding: 0 0.35em; border-radius: 4px; border: 1px solid var(--kb-def); color: var(--kb-def); }
  .sj-list li.cur button { border-color: var(--kb-chain); box-shadow: 0 0 0 1px var(--kb-chain); }
  .sj-list li.st-todo button { opacity: 0.75; }
  .sj-list li.st-skip button { opacity: 0.4; }
  .st-ok .no { border-color: var(--kb-def); color: var(--kb-def); }
  .st-fail .no { border-color: var(--kb-warn); color: var(--kb-warn); }
  .st-delay .no, .st-warn .no { border-color: var(--kb-chain); color: var(--kb-chain); }

  .sj-card { margin-top: 0.55em; padding: 0.5em 0.65em; border: 1px solid var(--sl-color-gray-5); border-left: 3px solid var(--kb-def); border-radius: 6px; background: var(--kb-surface); }
  .sj-card.st-fail { border-left-color: var(--kb-warn); }
  .sj-card.st-delay, .sj-card.st-warn { border-left-color: var(--kb-chain); }
  .sj-h { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.3em; }
  .sj-h b { color: var(--sl-color-white); }
  .badge { font-size: 0.75em; padding: 0.05em 0.45em; border-radius: 4px; border: 1px solid currentColor; color: var(--kb-def); }
  .st-fail .badge { color: var(--kb-warn); }
  .st-delay .badge, .st-warn .badge { color: var(--kb-chain); }
  .sj-note { margin: 0.3em 0 0.2em; font-size: 0.88em; color: var(--sl-color-gray-1); }
  .sj-calls { margin: 0.35em 0; padding-left: 1.2em; font-size: 0.8em; }
  .sj-calls li { margin: 0.2em 0; }
  .sj-calls .cn { font-weight: 600; color: var(--sl-color-white); margin-right: 0.4em; }
  .sj-calls li.st-fail .cn { color: var(--kb-warn); }
  .sj-calls li.st-skip { opacity: 0.55; }
  .sj-calls .cd { color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .sj-dl { display: grid; grid-template-columns: auto 1fr; gap: 0.15em 0.6em; margin: 0.4em 0 0; font-size: 0.8em; }
  .sj-dl dt { color: var(--sl-color-gray-3); white-space: nowrap; }
  .sj-dl dd { margin: 0; color: var(--sl-color-gray-1); }

  .sj-end { margin-top: 0.6em; padding: 0.5em 0.65em; border: 1px solid var(--kb-def); border-radius: 6px; }
  .sj-end.bad { border-color: var(--kb-warn); }
  .sj-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.35em; }
  .sj-stats div { padding: 0.25em 0.45em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; display: flex; flex-direction: column; }
  .sj-stats span { font-size: 0.72em; color: var(--sl-color-gray-3); }
  .sj-stats b { color: var(--sl-color-white); font-size: 0.9em; }
  .sj-sum { margin: 0.45em 0 0.2em; font-size: 0.88em; color: var(--sl-color-gray-1); }
  .sj-by { margin: 0.3em 0 0.1em; font-size: 0.84em; color: var(--sl-color-white); font-weight: 600; }
  .sj-end ul { margin: 0; padding-left: 1.1em; font-size: 0.84em; color: var(--sl-color-gray-1); }
  .sj-end li { margin: 0.15em 0; }
  @media (max-width: 420px) { .sj-dl { grid-template-columns: 1fr; } .sj-dl dd { margin-bottom: 0.25em; } }
</style>
