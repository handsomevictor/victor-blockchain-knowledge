<script lang="ts">
  import { STAGES, SCENARIOS, outcome, exitWindow, stageVerdict, parseDays, type StageId, type ScenarioId } from "./exitwindow";

  let stage = $state<StageId>(1);
  let scen = $state<ScenarioId>("upgrade");
  const o = $derived(outcome(stage, scen));
  const LEVEL = { safe: "钱是安全的", delay: "钱取得出来，但要多等", risk: "钱可能被拿走或冻住" } as const;

  let dText = $state("14");
  let fText = $state("12");
  let wText = $state("7");
  const d = $derived(parseDays(dText, 0, 400, "升级延迟"));
  const f = $derived(parseDays(fText, 0, 2000, "强制包含最长等待"));
  const w = $derived(parseDays(wText, 0, 60, "提款等待"));
  const err = $derived(!d.ok ? d.error : !f.ok ? f.error : !w.ok ? w.error : null);
  const val = (p: typeof d) => (p.ok ? p.value : 0);
  const win = $derived(exitWindow({ upgradeDelayDays: val(d), forceHours: val(f), withdrawDays: val(w) }));
  const verdict = $derived(stageVerdict(win));
  const need = $derived(val(f) / 24 + val(w));

  function preset(D: string, F: string, W: string) { dText = D; fText = F; wText = W; }

  const W = 340, L = 66, R = 12;
  const maxDays = $derived(Math.max(1, val(d), need) * 1.08);
  const sx = (days: number) => L + (days / maxDays) * (W - L - R);
  const fmt = (x: number) => Number(x.toFixed(2)).toString();
</script>

<div class="ew">
  <p class="ew-sub">① 不同阶段下，出了事会怎样</p>
  <div class="ew-row" role="group" aria-label="选择阶段">
    {#each STAGES as s}
      <button type="button" class="small" class:on={stage === s.id} aria-pressed={stage === s.id} onclick={() => (stage = s.id)}>{s.name}</button>
    {/each}
  </div>
  <div class="ew-row" role="group" aria-label="选择情形">
    {#each SCENARIOS as s}
      <button type="button" class="small" class:on={scen === s.id} aria-pressed={scen === s.id} onclick={() => (scen = s.id)}>{s.label}</button>
    {/each}
  </div>
  <div class="ew-out {o.level}" aria-live="polite">
    <b>{LEVEL[o.level]}</b>
    <span>{o.text}</span>
  </div>
  <p class="ew-trust"><b>{STAGES[stage].name} 你要信任谁：</b>{STAGES[stage].trust}</p>

  <p class="ew-sub">② 退出窗口：升级生效前，你来不来得及走</p>
  <div class="ew-ctl">
    <label>升级延迟（天）<input type="text" inputmode="decimal" value={dText} oninput={(e) => (dText = e.currentTarget.value)} aria-invalid={!d.ok} /></label>
    <label>强制包含最长等待（小时）<input type="text" inputmode="decimal" value={fText} oninput={(e) => (fText = e.currentTarget.value)} aria-invalid={!f.ok} /></label>
    <label>提款等待（天）<input type="text" inputmode="decimal" value={wText} oninput={(e) => (wText = e.currentTarget.value)} aria-invalid={!w.ok} /></label>
  </div>
  <div class="ew-row" role="group" aria-label="预设">
    <button type="button" class="small" onclick={() => preset("0", "24", "7")}>多签即时升级</button>
    <button type="button" class="small" onclick={() => preset("14", "12", "7")}>乐观型，升级等 14 天</button>
    <button type="button" class="small" onclick={() => preset("38", "12", "7")}>乐观型，升级等 38 天</button>
    <button type="button" class="small" onclick={() => preset("8", "24", "1")}>ZK 型，升级等 8 天</button>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <figure class="ew-fig">
      <svg viewBox={`0 0 ${W} 96`} role="img" aria-label="升级延迟与退出所需时间的对比">
        <text x={L - 6} y={24} class="lab" text-anchor="end">升级排队</text>
        <rect x={L} y={14} width={Math.max(1, sx(val(d)) - L)} height={14} class="bar up" />
        <text x={L - 6} y={52} class="lab" text-anchor="end">你退出要用</text>
        <rect x={L} y={42} width={Math.max(0, sx(val(f) / 24) - L)} height={14} class="bar force" />
        <rect x={sx(val(f) / 24)} y={42} width={Math.max(0, sx(need) - sx(val(f) / 24))} height={14} class="bar wd" />
        <line x1={sx(val(d))} x2={sx(val(d))} y1={8} y2={64} class="go" />
        <text x={Math.min(sx(val(d)), W - R - 2)} y={76} class="tick" text-anchor={sx(val(d)) > W - 60 ? "end" : "middle"}>第 {fmt(val(d))} 天升级生效</text>
        <text x={L} y={92} class="tick">第 0 天：升级公布，你开始退出</text>
      </svg>
      <figcaption>浅红：等排序器无视你、改走 L1 强制包含的最长时间；蓝：提款等待（挑战期或等证明）。蓝条的终点在竖线左边，你就走得掉。</figcaption>
    </figure>
    <p class="ew-res">退出窗口 = {fmt(val(d))} − ({fmt(val(f))} ÷ 24 + {fmt(val(w))}) = <b>{fmt(win)}</b> 天。</p>
    <p class="ew-verdict {verdict.level}" aria-live="polite">{verdict.text}</p>
  {/if}
</div>

<style>
  .ew-sub { font-weight: 600; font-size: 0.9em; color: var(--sl-color-white); margin: 0.6em 0 0.3em; }
  .ew-sub:first-child { margin-top: 0; }
  .ew-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin: 0.35em 0; }
  .ew-row button.small { font-size: 0.8em; }
  .ew-row button.on { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ew-out { display: flex; flex-direction: column; gap: 0.2em; padding: 0.45em 0.65em; border: 1px solid var(--sl-color-gray-5); border-left-width: 4px; border-radius: 6px; background: var(--kb-surface); font-size: 0.86em; color: var(--sl-color-gray-2); }
  .ew-out b { color: var(--sl-color-white); }
  .ew-out.safe { border-left-color: var(--kb-def); }
  .ew-out.delay { border-left-color: var(--kb-chain); }
  .ew-out.risk { border-left-color: var(--kb-warn); }
  .ew-out.risk b { color: var(--kb-warn); }
  .ew-trust { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.4em 0; }
  .ew-trust b { color: var(--sl-color-white); }
  .ew-ctl { display: grid; grid-template-columns: repeat(auto-fill, minmax(10em, 1fr)); gap: 0.5em 0.8em; }
  .ew-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); min-width: 0; }
  .ew-ctl input { width: 100%; max-width: 8em; font-family: var(--sl-font-mono); }
  .ew-fig { margin: 0.5em 0 0; }
  .ew-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .ew-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .lab { font-size: 9px; fill: var(--sl-color-gray-2); }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .bar.up { fill: var(--sl-color-gray-4); }
  .bar.force { fill: var(--kb-warn); opacity: 0.55; }
  .bar.wd { fill: var(--kb-def); }
  .go { stroke: var(--kb-chain); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .ew-res { font-size: 0.88em; color: var(--sl-color-gray-2); margin: 0.4em 0 0.2em; }
  .ew-res b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ew-verdict { font-size: 0.86em; margin: 0.2em 0; padding: 0.3em 0.55em; border-left: 3px solid var(--sl-color-gray-4); }
  .ew-verdict.none { border-left-color: var(--kb-warn); color: var(--kb-warn); }
  .ew-verdict.short { border-left-color: var(--kb-chain); color: var(--sl-color-gray-1); }
  .ew-verdict.stage1, .ew-verdict.stage2 { border-left-color: var(--kb-def); color: var(--sl-color-gray-1); }
</style>
