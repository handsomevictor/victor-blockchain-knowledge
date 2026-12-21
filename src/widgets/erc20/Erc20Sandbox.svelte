<script lang="ts">
  import { initial, apply, parseAmount, fmtAmount, MAX_UINT, ACTORS, NAME, type Action, type State, type Actor } from "./erc20";

  let s = $state<State>(initial());
  let amtText = $state("300");
  let msg = $state<{ ok: boolean; text: string } | null>(null);

  const amt = $derived(parseAmount(amtText));

  function run(a: Action, okText: string) {
    const r = apply(s, a);
    if (r.ok) { s = r.state; msg = { ok: true, text: okText }; }
    else msg = { ok: false, text: r.error };
  }
  function withAmount(f: (v: bigint) => void) {
    if (!amt.ok) { msg = { ok: false, text: amt.error }; return; }
    f(amt.value);
  }
  const reset = () => { s = initial(); msg = null; };

  const allowRows = $derived(
    ACTORS.flatMap((o) => ACTORS.map((sp) => ({ o, sp, v: s.allowances[o][sp] }))).filter((r) => r.v > 0n || (r.o === "Alice" && (r.sp === "DEX" || r.sp === "Scam"))),
  );
  const tone = (a: Actor) => (a === "Scam" ? "warn" : a === "DEX" ? "def" : "");
</script>

<div class="ec">
  <div class="ec-row">
    <label>数量（整数，或写“无限”）<input type="text" value={amtText} oninput={(e) => (amtText = e.currentTarget.value)} aria-invalid={!amt.ok} /></label>
    {#if !amt.ok}<span class="kb-error" role="alert">{amt.error}</span>{/if}
  </div>

  <div class="ec-acts">
    <div class="ec-grp">
      <div class="ec-name">正常用 DEX</div>
      <button type="button" onclick={() => withAmount((v) => run({ kind: "approve", owner: "Alice", spender: "DEX", amount: v }, `Alice 调用 approve(DEX 合约, ${fmtAmount(v)})：只是记下“DEX 最多可以动我 ${fmtAmount(v)} 枚”，币还在 Alice 手里。`))}>① Alice 授权 DEX（填的数量）</button>
      <button type="button" onclick={() => withAmount((v) => run({ kind: "transferFrom", spender: "DEX", from: "Alice", to: "DEX", amount: v }, `Alice 在 DEX 上卖出：DEX 合约调用 transferFrom(Alice → DEX, ${fmtAmount(v)})，同一笔交易里再把换来的另一种币付给 Alice（这里不画）。`))}>② Alice 在 DEX 卖出（填的数量）</button>
      <button type="button" onclick={() => withAmount((v) => run({ kind: "transfer", from: "Alice", to: "Bob", amount: v }, `Alice 调用 transfer(Bob, ${fmtAmount(v)})：自己转账不需要授权。`))}>Alice 直接转给 Bob（填的数量）</button>
    </div>
    <div class="ec-grp">
      <div class="ec-name">钓鱼</div>
      <button type="button" class="warn" onclick={() => run({ kind: "approve", owner: "Alice", spender: "Scam", amount: MAX_UINT }, "Alice 在一个“领空投”网站点了“确认”，钱包弹窗其实是 approve(骗子合约, 无限)。余额没变，所以她什么也没察觉。")}>③ Alice 点了“领空投”（无限授权骗子合约）</button>
      <button type="button" class="warn" onclick={() => s.balances.Alice === 0n ? (msg = { ok: false, text: "Alice 已经一枚都没有了，没什么可拉的。" }) : run({ kind: "transferFrom", spender: "Scam", from: "Alice", to: "Scam", amount: s.balances.Alice }, `骗子合约调用 transferFrom(Alice → 骗子, ${fmtAmount(s.balances.Alice)})：这一步不需要 Alice 签名，有授权就够了。`)}>④ 骗子合约拉走 Alice 全部余额</button>
    </div>
    <div class="ec-grp">
      <div class="ec-name">撤销</div>
      <button type="button" onclick={() => run({ kind: "approve", owner: "Alice", spender: "Scam", amount: 0n }, "Alice 调用 approve(骗子合约, 0)：额度归零，骗子合约再也拉不动了。（已经被拉走的币回不来。）")}>撤销对骗子合约的授权</button>
      <button type="button" onclick={() => run({ kind: "approve", owner: "Alice", spender: "DEX", amount: 0n }, "Alice 调用 approve(DEX 合约, 0)：用完就撤，最安全。")}>撤销对 DEX 的授权</button>
      <button type="button" class="small" onclick={reset}>⟲ 全部重来</button>
    </div>
  </div>

  {#if msg}
    <p class="ec-msg" class:ok={msg.ok} class:bad={!msg.ok} aria-live="polite">{msg.text}</p>
  {/if}

  <div class="ec-tables">
    <table>
      <caption>balances（余额）</caption>
      <tbody>
        {#each ACTORS as a}
          <tr class={tone(a)}><th scope="row">{NAME[a]}</th><td>{fmtAmount(s.balances[a])}</td></tr>
        {/each}
      </tbody>
    </table>
    <table>
      <caption>allowances（授权额度）</caption>
      <tbody>
        {#each allowRows as r}
          <tr class={tone(r.sp)}><th scope="row">{NAME[r.o]} → {NAME[r.sp]}</th><td class:inf={r.v === MAX_UINT}>{fmtAmount(r.v)}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <div class="ec-log">
    <div class="ec-name">事件日志（合约发出的 event，区块浏览器和钱包靠它显示记录；最新在上）</div>
    {#if s.events.length === 0}<div class="ec-empty">（还没有）</div>{/if}
    {#each [...s.events].reverse().slice(0, 8) as e}
      <div class="ev" class:approval={e.name === "Approval"}><code>{e.name}</code>（{NAME[e.from]} → {NAME[e.to]}，{fmtAmount(e.amount)}）<span>{e.note}</span></div>
    {/each}
  </div>
</div>

<style>
  .ec-row { display: flex; flex-wrap: wrap; gap: 0.4em 0.8em; align-items: flex-end; margin-bottom: 0.5em; }
  .ec-row label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ec-row input { width: 10em; font-family: var(--sl-font-mono); }
  .ec-acts { display: grid; grid-template-columns: repeat(auto-fit, minmax(14em, 1fr)); gap: 0.6em; }
  .ec-grp { display: flex; flex-direction: column; gap: 0.3em; }
  .ec-grp button { text-align: left; font-size: 0.84em; }
  .ec-grp button.warn { border-color: var(--kb-warn); }
  .ec-grp button.small { font-size: 0.8em; align-self: flex-start; }
  .ec-name { font-size: 0.78em; color: var(--sl-color-gray-3); margin-bottom: 0.1em; }
  .ec-msg { margin: 0.7em 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.88em; color: var(--sl-color-white); }
  .ec-msg.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .ec-msg.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .ec-tables { display: grid; grid-template-columns: repeat(auto-fit, minmax(13em, 1fr)); gap: 0.7em; margin-top: 0.6em; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85em; margin: 0; display: table; }
  caption { text-align: left; font-size: 0.85em; color: var(--sl-color-gray-3); padding-bottom: 0.2em; }
  th, td { padding: 0.25em 0.5em; border: 1px solid var(--sl-color-gray-5); }
  th { text-align: left; font-weight: 500; color: var(--sl-color-gray-2); }
  td { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); overflow-wrap: anywhere; }
  tr.warn th { color: var(--kb-warn); }
  tr.def th { color: var(--kb-def); }
  td.inf { color: var(--kb-warn); }
  .ec-log { margin-top: 0.8em; display: flex; flex-direction: column; gap: 0.2em; }
  .ec-empty { color: var(--sl-color-gray-3); font-size: 0.82em; }
  .ev { font-size: 0.8em; color: var(--sl-color-gray-2); padding: 0.15em 0.4em; border-left: 2px solid var(--kb-def); overflow-wrap: anywhere; }
  .ev.approval { border-left-color: var(--kb-chain); }
  .ev span { margin-left: 0.5em; color: var(--sl-color-gray-3); }
</style>
