<script lang="ts">
  import { breakdown, breakEvenUptime, compound, validate } from "./valreward";

  const STAKED = 44_600_000; // 截至 2026-12 全网总质押（validatorqueue.com）

  let amountText = $state("32");
  let cred = $state<"01" | "02">("02");
  let uptimeText = $state("99");
  let elText = $state("0.12");
  let yearsText = $state("10");

  const v = $derived(validate(amountText, uptimeText, elText, yearsText));
  const calc = $derived.by(() => {
    if (!v.ok) return null;
    const n = cred === "01" ? Math.floor(v.amount / 32) : 1;
    const eb = cred === "01" ? 32 : Math.min(2048, Math.floor(v.amount));
    const one = breakdown({ eb, uptime: v.uptime, stakedEth: STAKED, elApr: v.elApr });
    const m = (x: number) => x * n;
    const b = { attest: m(one.attest), propose: m(one.propose), sync: m(one.sync), penalty: m(one.penalty), cl: m(one.cl), el: m(one.el), total: m(one.total) };
    const clRate = one.cl / eb;
    const c = compound({ amount: v.amount, years: v.years, rate: clRate });
    return { n, eb, b, idle: cred === "01" ? v.amount - n * 32 : v.amount - eb, clRate, c };
  });
  const f = (x: number, d = 4) => (x < 0 ? "−" : "") + Math.abs(x).toFixed(d);
  const pct = (x: number) => (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(2) + "%";
</script>

<div class="vr">
  <div class="vr-ctl">
    <label>质押数量（ETH）<input type="text" inputmode="decimal" value={amountText} oninput={(e) => (amountText = e.currentTarget.value)} aria-invalid={!v.ok} /></label>
    <label>在线率（%）<input type="text" inputmode="decimal" value={uptimeText} oninput={(e) => (uptimeText = e.currentTarget.value)} aria-invalid={!v.ok} /></label>
    <label>执行层年化（%）<input type="text" inputmode="decimal" value={elText} oninput={(e) => (elText = e.currentTarget.value)} aria-invalid={!v.ok} /></label>
    <label>持有年数<input type="text" inputmode="decimal" value={yearsText} oninput={(e) => (yearsText = e.currentTarget.value)} aria-invalid={!v.ok} /></label>
  </div>
  <fieldset class="vr-cred">
    <legend>提款凭证类型</legend>
    <label><input type="radio" name="vr-cred" value="01" checked={cred === "01"} onchange={() => (cred = "01")} /> 0x01：每个验证者封顶 32，多的自动提走</label>
    <label><input type="radio" name="vr-cred" value="02" checked={cred === "02"} onchange={() => (cred = "02")} /> 0x02：一个验证者最多 2048，奖励留在里面复利</label>
  </fieldset>
  <div class="vr-presets" role="group" aria-label="预设">
    <button type="button" onclick={() => { amountText = "32"; uptimeText = "99"; }}>32 ETH、99% 在线</button>
    <button type="button" onclick={() => { amountText = "2048"; uptimeText = "99"; }}>2048 ETH</button>
    <button type="button" onclick={() => { amountText = "32"; uptimeText = "90"; }}>经常掉线（90%）</button>
    <button type="button" onclick={() => { amountText = "32"; uptimeText = "35"; }}>只在线 35%</button>
  </div>

  {#if !v.ok}
    <p class="kb-error" role="alert">{v.error}</p>
  {:else if calc}
    {#if cred === "01" && calc.idle > 0}
      <p class="vr-note">0x01 下，{v.amount} ETH 只能跑 {calc.n} 个 32 ETH 的验证者，剩下 {calc.idle.toFixed(2)} ETH 闲着（不计收益）。</p>
    {:else if cred === "02" && calc.idle > 0}
      <p class="vr-note">有效余额按整 ETH 计：{v.amount} ETH 的有效余额是 {calc.eb}，零头 {calc.idle.toFixed(2)} ETH 暂不计收益。</p>
    {/if}
    <table class="vr-table">
      <caption>第一年期望收益（ETH）</caption>
      <tbody>
        <tr><th>投票（source + target + head，54/64）</th><td>{f(calc.b.attest)}</td></tr>
        <tr><th>出块（8/64，按抽中概率的期望）</th><td>{f(calc.b.propose)}</td></tr>
        <tr><th>同步委员会（2/64，期望）</th><td>{f(calc.b.sync)}</td></tr>
        <tr class="neg"><th>漏签扣款（source + target + 同步，42/64）</th><td>−{f(calc.b.penalty)}</td></tr>
        <tr class="sum"><th>共识层合计</th><td>{f(calc.b.cl)}</td></tr>
        <tr><th>执行层：小费 + MEV（打到执行层地址）</th><td>{f(calc.b.el)}</td></tr>
        <tr class="sum"><th>合计（年化 {pct(calc.b.total / v.amount)}）</th><td>{f(calc.b.total)}</td></tr>
      </tbody>
    </table>
    {#if v.uptime < breakEvenUptime()}
      <p class="kb-error" role="alert">在线率低于约 {(breakEvenUptime() * 100).toFixed(1)}%：共识层的扣款超过奖励，验证者在亏钱。</p>
    {/if}
    <div class="vr-comp">
      <div><span>{v.years} 年后，0x01（奖励提走、不复利）</span><b>{f(calc.c.swept, 3)} ETH</b></div>
      <div><span>{v.years} 年后，0x02（奖励留在里面复利）</span><b>{f(calc.c.compounding, 3)} ETH</b></div>
      <div><span>相差</span><b>{f(calc.c.compounding - calc.c.swept, 3)} ETH</b></div>
    </div>
    <p class="vr-foot">
      只算共识层（执行层收入进的是执行层地址，不自动复利）。0x02 的有效余额要比当前高出 1.25 ETH 才上调 1 ETH，所以复利是“一级一级”涨的；
      0x01 若{v.amount >= 64 ? "跑多个验证者" : "只有 32 ETH"}，奖励按单利累加。全网总质押固定按约 4,460 万 ETH，其余验证者全部按时。
    </p>
  {/if}
</div>

<style>
  .vr-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .vr-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .vr-ctl input { width: 6.5em; font-family: var(--sl-font-mono); }
  .vr-cred { margin: 0.6em 0 0; padding: 0.3em 0.6em 0.4em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; font-size: 0.84em; color: var(--sl-color-gray-2); display: flex; flex-direction: column; gap: 0.2em; }
  .vr-cred legend { font-size: 0.92em; color: var(--sl-color-gray-3); padding: 0 0.3em; }
  .vr-cred label { display: flex; gap: 0.4em; align-items: baseline; }
  .vr-presets { display: flex; flex-wrap: wrap; gap: 0.4em; margin: 0.5em 0; }
  .vr-presets button { font-size: 0.82em; }
  .vr-note { margin: 0.4em 0; font-size: 0.82em; color: var(--sl-color-gray-3); }
  .vr-table { width: 100%; border-collapse: collapse; font-size: 0.84em; margin-top: 0.4em; display: table; }
  .vr-table caption { text-align: left; font-size: 0.92em; color: var(--sl-color-gray-2); padding-bottom: 0.3em; }
  .vr-table th { text-align: left; font-weight: 400; color: var(--sl-color-gray-2); padding: 0.25em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); }
  .vr-table td { text-align: right; font-family: var(--sl-font-mono); color: var(--sl-color-white); padding: 0.25em 0.4em; border-bottom: 1px solid var(--sl-color-gray-5); white-space: nowrap; }
  .vr-table tr.neg td { color: var(--kb-warn); }
  .vr-table tr.sum th, .vr-table tr.sum td { font-weight: 600; color: var(--sl-color-white); }
  .vr-comp { display: grid; grid-template-columns: repeat(auto-fit, minmax(9em, 1fr)); gap: 0.4em; margin-top: 0.8em; }
  .vr-comp div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .vr-comp span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .vr-comp b { font-family: var(--sl-font-mono); font-size: 0.88em; color: var(--sl-color-white); }
  .vr-foot { margin: 0.5em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); }
</style>
