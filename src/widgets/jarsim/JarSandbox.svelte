<script lang="ts">
  import {
    initial, deposit, withdraw, attack, forceSend, demo, invariants, parseEth, parseDepth, errorText, fmt, layer, WHO, NAME, UNIT,
    type Mode, type Who, type State, type Trace, type TxResult,
  } from "./jarsim";

  const MODES: { id: Mode; label: string; desc: string }[] = [
    { id: "safe", label: "正文版本：先记账，后转账", desc: "检查 → 记账 → 转账。转账时，账已经改好了。" },
    { id: "buggy", label: "有漏洞：先转账，后记账", desc: "检查 → 转账 → 记账。转账的那一刻，账上还写着旧数字。" },
    { id: "locked", label: "顺序错，但加了锁", desc: "检查 → 转账 → 记账，外面套一把重入锁：上一次没结束，不许再进来。" },
  ];

  let mode = $state<Mode>("safe");
  let s = $state.raw<State>(initial("safe"));
  let who = $state<Who>("alice");
  let amtText = $state("2");
  let atkText = $state("1");
  let depthText = $state("10");
  let trace = $state.raw<Trace[]>([]);
  let msg = $state<{ ok: boolean; text: string } | null>(null);

  const amt = $derived(parseEth(amtText));
  const atk = $derived(parseEth(atkText));
  const depth = $derived(parseDepth(depthText));
  const inv = $derived(invariants(s));
  const max = $derived([s.eth, inv.sum, s.total, UNIT].reduce((a, b) => (a > b ? a : b)));
  const pct = (v: bigint) => Number((v * 1000n) / max) / 10;

  function apply(r: TxResult, okText: string) {
    s = r.state;
    trace = r.trace;
    msg = r.ok ? { ok: true, text: okText } : { ok: false, text: r.error?.name === "Wallet" ? errorText(r.error) + "。" : `交易失败，全部撤销：${errorText(r.error!)}。` };
  }
  function restart(m: Mode, withDemo: boolean) {
    mode = m;
    s = withDemo ? demo(m) : initial(m);
    trace = [];
    msg = withDemo ? { ok: true, text: "已摆好：Alice 存了 5 ETH，Bob 存了 4 ETH，攻击者的合约存了 1 ETH。" } : null;
  }
  function doDeposit() { if (amt.ok) apply(deposit(s, who, amt.value), `成功：${NAME[who]} 存入 ${fmt(amt.value)}。`); }
  function doWithdraw() { if (amt.ok) apply(withdraw(s, who, amt.value), `成功：${NAME[who]} 取回 ${fmt(amt.value)}。`); }
  function doAttack() {
    if (!atk.ok || !depth.ok) return;
    const r = attack(s, atk.value, depth.value);
    apply(r, r.summary);
    msg = { ok: r.ok && r.stolen <= 0n, text: r.summary };
  }
</script>

<div class="js">
  <div class="js-row" role="group" aria-label="合约版本">
    {#each MODES as m}
      <button type="button" class:warn={m.id === "buggy"} aria-pressed={mode === m.id} onclick={() => restart(m.id, s.events.length > 0)}>{m.label}</button>
    {/each}
  </div>
  <p class="js-desc">{MODES.find((m) => m.id === mode)?.desc}（换版本会重新开始。）</p>

  <div class="js-grp">
    <label>谁<select bind:value={who}>{#each WHO as w}<option value={w}>{NAME[w]}</option>{/each}</select></label>
    <label>金额（ETH）<input type="text" inputmode="decimal" bind:value={amtText} aria-invalid={!amt.ok} /></label>
    <button type="button" onclick={doDeposit} disabled={!amt.ok}>存入</button>
    <button type="button" onclick={doWithdraw} disabled={!amt.ok}>取回</button>
    <button type="button" onclick={() => apply(forceSend(s, UNIT / 2n), "陌生人强行塞进 0.5 ETH：合约多了钱，账上没有主人。")}>陌生人强塞 0.5</button>
  </div>
  {#if !amt.ok}<p class="kb-error" role="alert">{amt.error}</p>{/if}

  <div class="js-grp atk">
    <button type="button" onclick={() => restart(mode, true)}>摆好演示：5 / 4 / 1</button>
    <label>每次取（ETH）<input type="text" inputmode="decimal" bind:value={atkText} aria-invalid={!atk.ok} /></label>
    <label>最多套几层<input type="text" inputmode="numeric" class="sm" bind:value={depthText} aria-invalid={!depth.ok} /></label>
    <button type="button" class="warn" onclick={doAttack} disabled={!atk.ok || !depth.ok}>攻击者重入取回</button>
  </div>
  {#if !atk.ok}<p class="kb-error" role="alert">{atk.error}</p>{/if}
  {#if !depth.ok}<p class="kb-error" role="alert">{depth.error}</p>{/if}

  {#if msg}<p class="js-msg" class:bad={!msg.ok} aria-live="polite">{msg.text}</p>{/if}

  <div class="js-cols">
    <div>
      <div class="js-h">状态变量（合约的存储）</div>
      <table>
        <tbody>
          {#each WHO as w}<tr><th scope="row">balanceOf[{NAME[w]}]</th><td>{fmt(s.bal[w])}</td></tr>{/each}
          <tr class="tot"><th scope="row">total</th><td>{fmt(s.total)}</td></tr>
        </tbody>
      </table>
      <p class="js-w">各自钱包：{WHO.map((w) => `${NAME[w]} ${fmt(s.wallets[w])}`).join("；")}</p>
    </div>
    <div>
      <div class="js-h">不变量检查</div>
      <div class="bar"><span>各人余额之和</span><i style={`width:${pct(inv.sum)}%`}></i><b>{fmt(inv.sum)}</b></div>
      <div class="bar"><span>total</span><i style={`width:${pct(s.total)}%`}></i><b>{fmt(s.total)}</b></div>
      <div class="bar eth"><span>合约里真正的 ETH</span><i style={`width:${pct(s.eth)}%`}></i><b>{fmt(s.eth)}</b></div>
      <p class="inv" class:bad={!inv.books}>{inv.books ? "✓ 账对得上：各人之和 = total" : "✕ 账对不上：各人之和 ≠ total"}</p>
      <p class="inv" class:bad={!inv.solvent}>
        {#if !inv.solvent}✕ 不够付：还差 {fmt(-inv.surplus)}{:else if inv.surplus > 0n}✓ 够付，还多出 {fmt(inv.surplus)}（没有主人）{:else}✓ 够付：合约里的 ETH ≥ 各人之和{/if}
      </p>
    </div>
  </div>

  {#if trace.length}
    <div class="js-h">刚才这笔交易的执行过程（缩进 = 又被调用了一层）</div>
    <ol class="js-tr">
      {#each trace as t}<li class={t.kind} style={`--d:${Math.min(t.depth, 6)}`}>{#if t.depth > 0}<small>{layer(t)}</small>{/if}{t.text}</li>{/each}
    </ol>
  {/if}

  <div class="js-h">事件日志（最新在上）</div>
  {#if s.events.length === 0}<p class="js-w">还没有。先存一笔，或点“摆好演示”。</p>{/if}
  <ul class="js-ev">
    {#each [...s.events].reverse().slice(0, 6) as e}<li><code>{e.name}</code> {NAME[e.who]}，{fmt(e.amount)}</li>{/each}
  </ul>
  {#if s.events.length > 6}<p class="js-w">还有更早的 {s.events.length - 6} 条。</p>{/if}
</div>

<style>
  .js-row, .js-grp { display: flex; flex-wrap: wrap; gap: 0.4em 0.6em; align-items: flex-end; }
  .js-row button, .js-grp button { font-size: 0.84em; }
  .js-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .js-row button.warn[aria-pressed="true"] { border-color: var(--kb-warn); color: var(--kb-warn); }
  .js-desc { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.35em 0 0.7em; }
  .js-grp { margin-top: 0.5em; }
  .js-grp.atk { padding-top: 0.55em; border-top: 1px dashed var(--sl-color-gray-5); }
  .js-grp label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .js-grp input { width: 6em; font-family: var(--sl-font-mono); }
  .js-grp input.sm { width: 4em; }
  .js-grp button.warn:not(:disabled) { border-color: var(--kb-warn); color: var(--kb-warn); }
  .js-msg { margin: 0.7em 0; padding: 0.45em 0.7em; border-left: 3px solid var(--kb-def); background: var(--kb-def-bg); border-radius: 5px; font-size: 0.88em; color: var(--sl-color-white); }
  .js-msg.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .js-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(17em, 100%), 1fr)); gap: 0.4em 1.2em; }
  .js-h { font-size: 0.8em; color: var(--sl-color-gray-3); margin: 0.7em 0 0.25em; }
  table { width: 100%; display: table; border-collapse: collapse; font-size: 0.84em; margin: 0; }
  th, td { padding: 0.22em 0.5em; border: 1px solid var(--sl-color-gray-5); }
  th { text-align: left; font-weight: 500; color: var(--sl-color-gray-2); }
  td { text-align: right; font-family: var(--sl-font-mono); color: var(--sl-color-white); white-space: nowrap; }
  tr.tot th, tr.tot td { border-top: 2px solid var(--sl-color-gray-4); }
  .js-w { font-size: 0.78em; color: var(--sl-color-gray-3); margin: 0.35em 0 0; }
  .bar { display: grid; grid-template-columns: 1fr auto; gap: 0 0.5em; font-size: 0.8em; margin-bottom: 0.35em; }
  .bar span { color: var(--sl-color-gray-2); }
  .bar b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .bar i { grid-column: 1 / -1; grid-row: 2; height: 0.5em; min-width: 1px; border-radius: 3px; background: var(--kb-def); transition: width 0.25s; }
  .bar.eth i { background: var(--kb-chain); }
  .inv { font-size: 0.86em; margin: 0.25em 0; color: var(--kb-def); }
  .inv.bad { color: var(--kb-warn); font-weight: 600; }
  .js-tr { list-style: none; margin: 0; padding: 0; font-size: 0.8em; max-height: 17em; overflow-y: auto; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; }
  .js-tr li { margin: 0; padding: 0.2em 0.5em 0.2em calc(0.5em + var(--d) * 0.8em); color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .js-tr li.call { color: var(--sl-color-white); font-weight: 600; }
  .js-tr li.pay { color: var(--kb-chain); }
  .js-tr li.fail { color: var(--kb-warn); }
  .js-tr small { margin-right: 0.5em; font-weight: 400; color: var(--sl-color-gray-3); }
  .js-ev { list-style: none; margin: 0; padding: 0; font-size: 0.82em; }
  .js-ev li { margin: 0.15em 0; padding-left: 0.5em; border-left: 2px solid var(--kb-def); color: var(--sl-color-gray-1); }
  @media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
</style>
