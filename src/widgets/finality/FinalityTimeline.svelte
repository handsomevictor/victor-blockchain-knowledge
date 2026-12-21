<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import {
    newSim, stepEpoch, run, setOnline, weights, proposers, isOnline, inLeak, finalityDelay,
    offlineAvg, recoveryEb, epochsToText, MAX_EPOCHS, EPOCHS_PER_DAY, type Sim,
  } from "./finality";

  let pctText = $state("100");
  const pct = $derived(pctText.trim() === "" ? Number.NaN : Number(pctText));
  const err = $derived(
    !Number.isFinite(pct) ? "请输入 0 到 100 之间的整数（在线验证者的百分比）。"
    : pct < 0 || pct > 100 ? "在线比例要在 0% 到 100% 之间。"
    : !Number.isInteger(pct) ? "本模拟把验证者分成 100 份，请输入整数百分比。"
    : null,
  );

  let sim = $state<Sim>(newSim(100));
  let slot = $state(0); // 当前 epoch 里已经走完的 slot 数（0–32）
  let msg = $state<string | null>(null);

  function setPct(t: string) {
    pctText = t;
    const n = Number(t);
    if (t.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100) sim = setOnline(sim, n);
  }

  const props = $derived(proposers(sim, sim.epoch));
  const w = $derived(weights(sim));
  const share = $derived(w.total > 0 ? w.on / w.total : 0);
  const voted = $derived(share * (slot / 32));
  const leak = $derived(inLeak(sim));
  const offAvg = $derived(offlineAvg(sim));
  const need = $derived(recoveryEb(sim.onlineCount));
  const shown = $derived(sim.history.slice(-10));
  const atCap = $derived(sim.epoch >= MAX_EPOCHS);

  function nextSlot() {
    if (atCap) return;
    msg = null;
    if (slot < 32) slot += 1;
    if (slot === 32) { sim = stepEpoch(sim); slot = 0; }
  }
  function finishEpoch() {
    if (atCap) return;
    msg = null;
    sim = stepEpoch(sim);
    slot = 0;
  }
  function fastForward(days: number) {
    if (atCap) { msg = `已到演示上限（${MAX_EPOCHS.toLocaleString("en-US")} 个 epoch），请点“重来”。`; return; }
    stopPlay();
    const n = days * EPOCHS_PER_DAY;
    const before = sim.epoch;
    sim = run(sim, n);
    slot = 0;
    msg = sim.epoch - before < n ? `已到演示上限（${MAX_EPOCHS.toLocaleString("en-US")} 个 epoch），请点“重来”。` : null;
  }
  function reset() {
    stopPlay();
    sim = newSim(err ? 100 : pct);
    slot = 0;
    msg = null;
  }

  // 自动播放：每 0.25 秒走一个 slot；系统设置“减少动态效果”时不提供自动播放
  let timer: ReturnType<typeof setInterval> | null = null;
  let playing = $state(false);
  let reduced = $state(true);
  onMount(() => { reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; });
  function stopPlay() { if (timer) clearInterval(timer); timer = null; playing = false; }
  function togglePlay() {
    if (playing) return stopPlay();
    playing = true;
    timer = setInterval(() => { if (atCap) stopPlay(); else nextSlot(); }, 250);
  }
  onDestroy(stopPlay);

  const cpLabel = { finalized: "最终确认", justified: "已 justified", missed: "没凑够 2/3" } as const;
</script>

<div class="ft">
  <label class="ft-ctl">
    <span>在线并按时投票的验证者：<b>{err ? "?" : `${pct}%`}</b>（其余离线）</span>
    <span class="ft-row">
      <input type="range" min="0" max="100" step="1" value={err ? 100 : pct} oninput={(e) => setPct(e.currentTarget.value)} aria-label="在线比例（滑块）" />
      <input type="number" min="0" max="100" step="1" value={pctText} oninput={(e) => setPct(e.currentTarget.value)} aria-label="在线比例（百分比）" />
      <span class="ft-unit">%</span>
    </span>
  </label>
  <div class="ft-presets" role="group" aria-label="预设">
    <button type="button" onclick={() => setPct("100")}>全部在线</button>
    <button type="button" onclick={() => setPct("75")}>25% 离线</button>
    <button type="button" onclick={() => setPct("60")}>40% 离线</button>
    <button type="button" onclick={() => setPct("50")}>一半离线</button>
  </div>
  {#if err}<p class="kb-error" role="alert">{err}</p>{/if}

  <div class="ft-btns" role="group" aria-label="操作">
    <button type="button" class="main" onclick={nextSlot} disabled={atCap}>下一个 slot</button>
    <button type="button" onclick={finishEpoch} disabled={atCap}>走完这个 epoch</button>
    {#if !reduced}<button type="button" onclick={togglePlay} disabled={atCap}>{playing ? "暂停" : "自动播放"}</button>{/if}
    <button type="button" onclick={() => fastForward(1)} disabled={atCap}>快进 1 天</button>
    <button type="button" onclick={() => fastForward(10)} disabled={atCap}>快进 10 天</button>
    <button type="button" onclick={reset}>重来</button>
  </div>
  {#if atCap}<p class="kb-error" role="alert">已到演示上限（{MAX_EPOCHS.toLocaleString("en-US")} 个 epoch，约 {Math.round(MAX_EPOCHS / EPOCHS_PER_DAY)} 天），请点“重来”。</p>{:else if msg}<p class="kb-error" role="alert">{msg}</p>{/if}

  <section class="ft-epoch">
    <h4>第 {sim.epoch.toLocaleString("en-US")} 个 epoch 的 32 个 slot（已走 {slot} 个）</h4>
    <div class="ft-slots">
      {#each props as p, k}
        {@const done = k < slot}
        {@const ok = isOnline(sim, p)}
        <div class="cell" class:done class:blk={done && ok} class:miss={done && !ok} title={`slot ${k}：提议者是第 ${p + 1} 份${ok ? "（在线）" : "（离线）"}`}>
          {#if done}{ok ? "▣" : "×"}{/if}
        </div>
      {/each}
    </div>
    <div class="ft-vote">
      <span class="lbl">本 epoch 已投票</span>
      <span class="track">
        <span class="fill" class:good={share * 3 >= 2} style={`width:${voted * 100}%`}></span>
        <span class="line" style="left:66.667%"><span>2/3</span></span>
      </span>
      <span class="num">{(voted * 100).toFixed(0)}%</span>
    </div>
    <p class="ft-hint">每个 slot 由一个抽中的验证者出块（▣ 出了块，× 提议者离线、空着）；每个验证者每个 epoch 在某个 slot 投一次票。到 epoch 结束，投票给本 epoch 检查点的有效余额若达到 2/3，检查点就 justified。</p>
  </section>

  <section class="ft-chain">
    <h4>最近的检查点</h4>
    <div class="ft-cps">
      {#each shown as h (h.epoch)}
        <div class={`cp ${h.cp}`} title={`epoch ${h.epoch}：${cpLabel[h.cp]}，在线有效余额占 ${(h.onShare * 100).toFixed(1)}%`}>
          <span class="e">E{h.epoch}</span><span class="s">{h.cp === "finalized" ? "最终" : h.cp === "justified" ? "J" : "✗"}</span>
        </div>
      {/each}
      <div class="cp cur"><span class="e">E{sim.epoch}</span><span class="s">进行中</span></div>
    </div>
    <p class="ft-legend"><span class="sw fin"></span>最终确认　<span class="sw jus"></span>justified（等下一个）　<span class="sw mis"></span>没凑够 2/3</p>
  </section>

  <div class="ft-stats" aria-live="polite">
    <div><span>在线者占有效余额</span><b class:bad={share * 3 < 2}>{(share * 100).toFixed(1)}%</b></div>
    <div><span>最近最终确认</span><b>{sim.lastFinalized < 0 ? "还没有" : `E${sim.lastFinalized.toLocaleString("en-US")}`}</b></div>
    <div><span>距上次最终确认</span><b>{sim.lastFinalized < 0 ? epochsToText(sim.epoch) : epochsToText(Math.max(0, finalityDelay(sim)))}</b></div>
    <div><span>离线者平均余额</span><b>{offAvg === null ? "无人离线" : `${offAvg.toFixed(3)} ETH`}</b></div>
  </div>
  <p class={`ft-status ${leak ? "bad" : share * 3 >= 2 ? "ok" : "mid"}`} role="status">
    {#if sim.onlineCount === 0}
      全部离线：没有人出块，也没有人投票，链完全停下。不活跃泄漏只能等有人回来。
    {:else if leak}
      <b>不活跃泄漏进行中</b>（超过 4 个 epoch 没有最终确认）：离线者每个 epoch 被扣的比例越来越大（大约随时间平方增长），投票的人拿不到投票奖励。
      离线者的有效余额要降到 <b>{need} ETH</b> 以下，在线者才重新占到 2/3。点“快进”看要多久。
    {:else if share * 3 < 2}
      在线者不到 2/3：链照常出块（只是有的 slot 空着），但检查点凑不够 2/3，最终确认停了。再过几个 epoch 就会进入不活跃泄漏。
    {:else if sim.recoveredAt !== null && sim.leakStarted !== null}
      最终确认已经恢复：泄漏从 E{sim.leakStarted.toLocaleString("en-US")} 开始，持续约 {epochsToText(sim.recoveredAt - sim.leakStarted)}。离线者的余额被扣到在线者重新占 2/3 为止。
    {:else}
      在线者至少 2/3：每个 epoch 的检查点都被 justified，上一个随之最终确认。离线者只损失漏投的小额罚金。
    {/if}
  </p>
  <p class="ft-foot">简化模型：全网分成 100 份，每份初始 32 ETH；常数取自共识规范（不活跃分数 +4 / −1 / −16，罚金 = 有效余额 × 分数 ÷ 2²⁶）。不模拟余额降到 16 ETH 时的强制退出（真实网络里要排退出队列，排队期间照样被扣）。</p>
</div>

<style>
  .ft-ctl { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .ft-ctl b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .ft-row { display: flex; gap: 0.5em; align-items: center; }
  .ft-row input[type="range"] { flex: 1 1 auto; min-width: 0; accent-color: var(--kb-chain); }
  .ft-row input[type="number"] { width: 4.5em; font-family: var(--sl-font-mono); }
  .ft-unit { color: var(--sl-color-gray-3); }
  .ft-presets, .ft-btns { display: flex; flex-wrap: wrap; gap: 0.4em; margin: 0.5em 0 0; }
  .ft-presets button, .ft-btns button { font-size: 0.82em; }
  .ft-btns .main { border-color: var(--kb-chain); }
  .ft-btns button:disabled { opacity: 0.45; cursor: default; }
  .ft-epoch, .ft-chain { margin-top: 0.9em; }
  h4 { margin: 0 0 0.4em; font-size: 0.88em; color: var(--sl-color-white); }
  .ft-slots { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 3px; max-width: 520px; }
  .cell { aspect-ratio: 1; border: 1px solid var(--sl-color-gray-5); border-radius: 3px; font-size: 0.7em; display: flex; align-items: center; justify-content: center; color: var(--sl-color-gray-3); }
  .cell.blk { background: color-mix(in srgb, var(--kb-def) 30%, transparent); border-color: var(--kb-def); color: var(--kb-def); }
  .cell.miss { border: 1px dashed var(--kb-warn); color: var(--kb-warn); }
  .ft-vote { display: grid; grid-template-columns: auto 1fr 3em; gap: 0.5em; align-items: center; margin-top: 0.9em; font-size: 0.82em; color: var(--sl-color-gray-2); max-width: 520px; }
  .ft-vote .track { position: relative; height: 0.9em; background: var(--kb-surface-2); border-radius: 3px; }
  .ft-vote .fill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--kb-warn); border-radius: 3px; transition: width 0.2s; }
  .ft-vote .fill.good { background: var(--kb-def); }
  .ft-vote .line { position: absolute; top: -0.3em; bottom: -0.3em; border-left: 1.5px solid var(--sl-color-white); }
  .ft-vote .line span { position: absolute; top: -1.2em; left: 0; transform: translateX(-50%); font-size: 0.8em; font-family: var(--sl-font-mono); }
  .ft-vote .num { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .ft-hint, .ft-legend, .ft-foot { margin: 0.5em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .ft-cps { display: grid; grid-template-columns: repeat(auto-fill, minmax(3.4em, 1fr)); gap: 4px; }
  .cp { border-radius: 4px; padding: 0.2em 0.1em; text-align: center; font-size: 0.72em; border: 1px solid var(--sl-color-gray-5); display: flex; flex-direction: column; line-height: 1.3; }
  .cp .e { font-family: var(--sl-font-mono); color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
  .cp.finalized { background: color-mix(in srgb, var(--kb-def) 30%, transparent); border-color: var(--kb-def); }
  .cp.justified { background: color-mix(in srgb, var(--kb-chain) 25%, transparent); border-color: var(--kb-chain); }
  .cp.missed { border: 1px dashed var(--kb-warn); }
  .cp.missed .s { color: var(--kb-warn); }
  .cp.cur { border-style: dotted; }
  .sw { display: inline-block; width: 1em; height: 0.7em; border-radius: 2px; margin-right: 0.25em; vertical-align: -0.05em; border: 1px solid; }
  .sw.fin { background: color-mix(in srgb, var(--kb-def) 30%, transparent); border-color: var(--kb-def); }
  .sw.jus { background: color-mix(in srgb, var(--kb-chain) 25%, transparent); border-color: var(--kb-chain); }
  .sw.mis { border: 1px dashed var(--kb-warn); }
  .ft-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.4em; margin-top: 0.9em; }
  .ft-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .ft-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .ft-stats b { font-family: var(--sl-font-mono); font-size: 0.85em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .ft-stats b.bad { color: var(--kb-warn); }
  .ft-status { margin: 0.7em 0 0; padding: 0.45em 0.7em; border-radius: 5px; font-size: 0.86em; color: var(--sl-color-gray-2); border-left: 3px solid; }
  .ft-status.ok { border-color: var(--kb-def); background: color-mix(in srgb, var(--kb-def) 8%, transparent); }
  .ft-status.mid { border-color: var(--kb-chain); background: color-mix(in srgb, var(--kb-chain) 8%, transparent); }
  .ft-status.bad { border-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .ft-status b { color: var(--sl-color-white); }
  @media (prefers-reduced-motion: reduce) { .ft-vote .fill { transition: none; } }
</style>
