<script lang="ts">
  import { MODES, SCENARIOS, DEFAULTS, simulate, parseAmount, fmt, type Mode, type ScenarioId } from "./bridgesim";

  let mode = $state<Mode>("lockmint");
  let sc = $state<ScenarioId>("normal");
  let uText = $state("100");
  let eText = $state("1000");
  let fText = $state("500");
  let step = $state(0);

  const u = $derived(parseAmount(uText, 1, 1_000_000, "跨链金额"));
  const e = $derived(parseAmount(eText, 1, 10_000_000, "已有规模"));
  const f = $derived(parseAmount(fText, 1, 10_000_000, "伪造金额"));
  const needF = $derived(sc === "forge");
  const err = $derived(!u.ok ? u.error : !e.ok ? e.error : needF && !f.ok ? f.error : null);
  const res = $derived(
    u.ok && e.ok && (!needF || f.ok)
      ? simulate(mode, sc, { ...DEFAULTS, amount: u.value, existing: e.value, poolB: e.value, forged: f.ok ? f.value : DEFAULTS.forged })
      : null,
  );
  const n = $derived(res ? res.steps.length : 1);
  const cur = $derived(res ? res.steps[Math.min(step, n - 1)] : null);
  const last = $derived(res !== null && step >= n - 1);

  function pickMode(m: Mode) { mode = m; sc = "normal"; step = 0; }
  function pickSc(s: ScenarioId) { sc = s; step = 0; }

  const eLabel: Record<Mode, string> = {
    lockmint: "桥里已锁的量（= B 链已有包装币）",
    burnmint: "两条链上其他人各持有",
    pool: "A 池、B 池各自的深度",
    intent: "求解者在 B 链的库存",
  };
  const maxBal = $derived(cur ? Math.max(1, ...Object.values(cur.a), ...Object.values(cur.b), cur.pending) : 1);
  // 文本全是组件内写死的句子和数字：加粗 **…**，并给 4 位以上的整数加千分位
  const bold = (s: string) =>
    s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(?<![.\d,])\d{4,}(?![\d,])/g, (m) => Number(m).toLocaleString("en-US"));
  const who = (name: string) => (name === "你" ? "you" : name === "攻击者" ? "atk" : "");
</script>

<div class="bs">
  <div class="bs-row" role="group" aria-label="跨链方式">
    {#each MODES as m}
      <button type="button" aria-pressed={mode === m.id} onclick={() => pickMode(m.id)}>{m.label}<small>{m.short}</small></button>
    {/each}
  </div>
  <div class="bs-row" role="group" aria-label="场景">
    {#each SCENARIOS[mode] as s}
      <button type="button" class="sc" class:warn={s.id !== "normal"} aria-pressed={sc === s.id} onclick={() => pickSc(s.id)}>{s.label}</button>
    {/each}
  </div>
  <div class="bs-ctl">
    <label>跨链金额<input type="text" inputmode="decimal" value={uText} oninput={(ev) => { uText = ev.currentTarget.value; step = 0; }} aria-invalid={!u.ok} /></label>
    <label>{eLabel[mode]}<input type="text" inputmode="decimal" value={eText} oninput={(ev) => { eText = ev.currentTarget.value; step = 0; }} aria-invalid={!e.ok} /></label>
    {#if needF}
      <label>攻击者伪造的金额<input type="text" inputmode="decimal" value={fText} oninput={(ev) => { fText = ev.currentTarget.value; step = 0; }} aria-invalid={!f.ok} /></label>
    {/if}
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res && cur}
    <div class="bs-nav">
      <button type="button" onclick={() => (step = Math.max(0, step - 1))} disabled={step === 0}>上一步</button>
      <span class="bs-count">第 {Math.min(step, n - 1) + 1} / {n} 步</span>
      <button type="button" class="go" onclick={() => (step = Math.min(n - 1, step + 1))} disabled={last}>下一步</button>
      <button type="button" onclick={() => (step = 0)}>重来</button>
    </div>
    <div class="bs-step" class:alert={cur.alert} aria-live="polite">
      <b>{cur.title}</b>　{@html bold(cur.desc)}
    </div>

    <div class="bs-chains">
      <div class="bs-chain">
        <div class="bs-ch-h">A 链（源链）<small>{res.tokenA}</small></div>
        {#each Object.entries(cur.a) as [name, v]}
          <div class="bs-bal">
            <span class="nm {who(name)}">{name}</span><span class="v">{fmt(v)}</span>
            <span class="bar"><i class={who(name)} style={`width:${(v / maxBal) * 100}%`}></i></span>
          </div>
        {/each}
      </div>
      <div class="bs-chain">
        <div class="bs-ch-h">B 链（目标链）<small>{res.tokenB}</small></div>
        {#each Object.entries(cur.b) as [name, v]}
          <div class="bs-bal">
            <span class="nm {who(name)}">{name}</span><span class="v">{fmt(v)}</span>
            <span class="bar"><i class={who(name)} style={`width:${(v / maxBal) * 100}%`}></i></span>
          </div>
        {/each}
      </div>
    </div>
    {#if cur.msg || cur.pending > 0}
      <p class="bs-msg" class:alert={cur.alert}>
        {#if cur.msg}<span>✉ 消息：{@html bold(cur.msg)}</span>{/if}
        {#if cur.pending > 0}<span>在路上（已付出、未到账）：<b>{fmt(cur.pending)}</b></span>{/if}
      </p>
    {/if}
    <div class="bs-stats">
      <div><span>两链真实资产合计</span><b>{fmt(cur.total)}</b></div>
      <div class:bad={cur.unbacked > 1e-9}><span>没有真资产支撑的凭证</span><b>{fmt(Math.max(0, cur.unbacked))}</b></div>
    </div>

    {#if last}
      <div class="bs-end">
        <p class="bs-verdict">{@html bold(res.verdict)}</p>
        <ul class="bs-loss">
          {#each res.losses as l}
            <li><b>{l.who}</b>：{l.amount > 1e-9 ? `损失 ${fmt(l.amount)}` : l.amount < -1e-9 ? `拿走 ${fmt(-l.amount)}` : "不亏"}。<span>{l.note}</span></li>
          {/each}
        </ul>
      </div>
    {/if}
  {/if}
</div>

<style>
  .bs-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.45em; }
  .bs-row button { font-size: 0.82em; display: inline-flex; flex-direction: column; align-items: center; line-height: 1.25; }
  .bs-row button small { font-size: 0.78em; color: var(--sl-color-gray-3); }
  .bs-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .bs-row button.sc.warn[aria-pressed="true"] { border-color: var(--kb-warn); color: var(--kb-warn); }
  .bs-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .bs-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .bs-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .bs-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em; margin: 0.7em 0 0.4em; }
  .bs-nav button { font-size: 0.84em; }
  .bs-nav button.go:not(:disabled) { border-color: var(--kb-chain); color: var(--kb-chain); }
  .bs-count { font-size: 0.82em; color: var(--sl-color-gray-3); font-family: var(--sl-font-mono); }
  .bs-step { padding: 0.45em 0.6em; border-left: 3px solid var(--kb-def); background: var(--kb-surface); border-radius: 4px; font-size: 0.88em; color: var(--sl-color-gray-1); min-height: 3.2em; }
  .bs-step.alert { border-left-color: var(--kb-warn); }
  .bs-step :global(b) { color: var(--sl-color-white); }
  .bs-chains { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5em; margin-top: 0.55em; }
  .bs-chain { border: 1px solid var(--sl-color-gray-5); border-radius: 6px; padding: 0.4em 0.5em; background: var(--kb-surface); min-width: 0; }
  .bs-ch-h { font-size: 0.8em; font-weight: 600; color: var(--sl-color-white); margin-bottom: 0.25em; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 0.4em; }
  .bs-ch-h small { font-weight: 400; color: var(--sl-color-gray-3); }
  .bs-bal { display: grid; grid-template-columns: 1fr auto; gap: 0 0.3em; font-size: 0.78em; margin: 0.22em 0; }
  .bs-bal .nm { color: var(--sl-color-gray-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bs-bal .nm.you { color: var(--kb-def); font-weight: 600; }
  .bs-bal .nm.atk { color: var(--kb-warn); font-weight: 600; }
  .bs-bal .v { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bs-bal .bar { grid-column: 1 / -1; height: 5px; background: var(--sl-color-gray-6, var(--kb-surface-2)); border-radius: 3px; overflow: hidden; }
  .bs-bal .bar i { display: block; height: 100%; background: var(--kb-chain); transition: width 0.3s; }
  .bs-bal .bar i.you { background: var(--kb-def); }
  .bs-bal .bar i.atk { background: var(--kb-warn); }
  @media (prefers-reduced-motion: reduce) { .bs-bal .bar i { transition: none; } }
  .bs-msg { display: flex; flex-wrap: wrap; gap: 0.2em 1em; margin: 0.5em 0 0; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .bs-msg.alert span:first-child { color: var(--kb-warn); }
  .bs-msg b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bs-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4em; margin-top: 0.5em; }
  .bs-stats div { padding: 0.3em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; display: flex; flex-direction: column; }
  .bs-stats span { font-size: 0.74em; color: var(--sl-color-gray-3); }
  .bs-stats b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bs-stats .bad { border-color: var(--kb-warn); }
  .bs-stats .bad b { color: var(--kb-warn); }
  .bs-end { margin-top: 0.6em; padding: 0.5em 0.6em; border: 1px solid var(--kb-chain); border-radius: 6px; }
  .bs-verdict { margin: 0 0 0.3em; font-size: 0.88em; color: var(--sl-color-gray-1); }
  .bs-verdict :global(b) { color: var(--kb-chain); }
  .bs-loss { margin: 0; padding-left: 1.1em; font-size: 0.84em; color: var(--sl-color-gray-1); }
  .bs-loss li { margin: 0.15em 0; }
  .bs-loss span { color: var(--sl-color-gray-3); }
</style>
