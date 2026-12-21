<script lang="ts">
  import { makeAddresses, allocate, points, parseRuleNumber, type Curve, type ClusterMode } from "./airdrop";

  const ADDRS = makeAddresses();
  const POOL = 1_000_000;
  const nReal = ADDRS.filter((a) => !a.sybil).length;
  const nSyb = ADDRS.length - nReal;

  let txText = $state("0");
  let volText = $state("0");
  let moText = $state("0");
  let capText = $state("100");
  let curve = $state<Curve>("equal");
  let cmode = $state<ClusterMode>("none");
  let sel = $state<number | null>(null);
  let scenario = $state("uni");

  const SCEN: { id: string; label: string; set: () => void }[] = [
    { id: "uni", label: "人人一样（UNI 式）", set: () => set("0", "0", "0", "100", "equal", "none") },
    { id: "lin", label: "按积分线性", set: () => set("0", "0", "0", "100", "linear", "none") },
    { id: "thr", label: "加门槛", set: () => set("5", "100", "3", "100", "equal", "none") },
    { id: "best", label: "平方根 + 合并簇 + 金额门槛", set: () => set("0", "500", "0", "100", "sqrt", "merge") },
  ];
  function set(tx: string, vol: string, mo: string, cap: string, c: Curve, m: ClusterMode) {
    txText = tx; volText = vol; moText = mo; capText = cap; curve = c; cmode = m;
  }
  function pick(id: string) { scenario = id; SCEN.find((s) => s.id === id)!.set(); }

  const tx = $derived(parseRuleNumber(txText, "最少交易次数", 0, 1000));
  const vol = $derived(parseRuleNumber(volText, "最少交易金额", 0, 1e6));
  const mo = $derived(parseRuleNumber(moText, "最少活跃月数", 0, 24));
  const cap = $derived(parseRuleNumber(capText, "单个领取者上限", 0.1, 100));
  const err = $derived(!tx.ok ? tx.error : !vol.ok ? vol.error : !mo.ok ? mo.error : !cap.ok ? cap.error : null);
  const res = $derived(
    err ? null : allocate(ADDRS, {
      minTx: tx.ok ? tx.value : 0, minVolume: vol.ok ? vol.value : 0, minMonths: mo.ok ? mo.value : 0,
      curve, capPct: cap.ok ? cap.value : 100, clusterMode: cmode,
    }, POOL),
  );
  const realGot = $derived(res ? ADDRS.filter((a) => !a.sybil && (res.perAddress.get(a.id) ?? 0) > 0).length : 0);
  const sybGot = $derived(res ? ADDRS.filter((a) => a.sybil && (res.perAddress.get(a.id) ?? 0) > 0).length : 0);
  const maxAddr = $derived(res ? Math.max(1e-12, ...res.perAddress.values()) : 1);
  const selA = $derived(sel === null ? null : ADDRS.find((a) => a.id === sel) ?? null);

  const fmt = (x: number, d = 0) => x.toLocaleString("en-US", { maximumFractionDigits: d });
  const pct = (x: number) => `${((x / POOL) * 100).toFixed(1)}%`;
  const CURVES: [Curve, string][] = [["equal", "平均"], ["linear", "线性"], ["sqrt", "平方根"], ["log", "对数"]];
  const MODES: [ClusterMode, string][] = [["none", "不处理"], ["merge", "合并成一个"], ["drop", "整簇剔除"]];
</script>

<div class="ad">
  <div class="ad-row" role="group" aria-label="几套现成规则">
    {#each SCEN as s}
      <button type="button" aria-pressed={scenario === s.id} onclick={() => pick(s.id)}>{s.label}</button>
    {/each}
  </div>
  <div class="ad-ctl">
    <label>最少交易次数<input type="text" inputmode="numeric" value={txText} oninput={(e) => { txText = e.currentTarget.value; scenario = ""; }} aria-invalid={!tx.ok} /></label>
    <label>最少交易金额（美元）<input type="text" inputmode="decimal" value={volText} oninput={(e) => { volText = e.currentTarget.value; scenario = ""; }} aria-invalid={!vol.ok} /></label>
    <label>最少活跃月数<input type="text" inputmode="numeric" value={moText} oninput={(e) => { moText = e.currentTarget.value; scenario = ""; }} aria-invalid={!mo.ok} /></label>
    <label>单个领取者上限（% 奖池）<input type="text" inputmode="decimal" value={capText} oninput={(e) => { capText = e.currentTarget.value; scenario = ""; }} aria-invalid={!cap.ok} /></label>
  </div>
  <div class="ad-line">
    <span class="ad-lab">积分怎样换成代币</span>
    <span class="ad-row" role="group" aria-label="分配曲线">
      {#each CURVES as [c, lab]}<button type="button" aria-pressed={curve === c} onclick={() => { curve = c; scenario = ""; }}>{lab}</button>{/each}
    </span>
  </div>
  <div class="ad-line">
    <span class="ad-lab">识别出的地址簇</span>
    <span class="ad-row" role="group" aria-label="地址簇处理">
      {#each MODES as [c, lab]}<button type="button" aria-pressed={cmode === c} onclick={() => { cmode = c; scenario = ""; }}>{lab}</button>{/each}
    </span>
  </div>
  <p class="ad-note">积分 = 交易次数 + 10 × 活跃月数 + 交易金额 ÷ 100。奖池 {fmt(POOL)} 枚，{ADDRS.length} 个虚构地址：{nReal} 个真实用户，{nSyb} 个女巫地址（4 个农场各 10 个）。</p>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if res}
    <div class="ad-bar" role="img" aria-label={`真实用户 ${pct(res.toReal)}，女巫 ${pct(res.toSybil)}，退回 ${pct(res.returned)}`}>
      <i class="re" style={`width:${(res.toReal / POOL) * 100}%`}></i>
      <i class="sy" style={`width:${(res.toSybil / POOL) * 100}%`}></i>
      <i class="rt" style={`width:${(res.returned / POOL) * 100}%`}></i>
    </div>
    <ul class="ad-legend">
      <li><span class="k re"></span>真实用户 {pct(res.toReal)}</li>
      <li><span class="k sy"></span>女巫 {pct(res.toSybil)}</li>
      {#if res.returned > 0.5}<li><span class="k rt"></span>没分出去、退回国库 {pct(res.returned)}</li>{/if}
    </ul>
    <table class="ad-res">
      <tbody>
        <tr><th>领到空投的真实用户</th><td>{realGot} / {nReal}</td></tr>
        <tr><th>领到空投的女巫地址</th><td>{sybGot} / {nSyb}</td></tr>
        <tr><th>领取者（簇合并后算一个）</th><td>{res.recipients}</td></tr>
        <tr><th>最大的一份</th><td>{fmt(res.maxRecipient)} 枚（{pct(res.maxRecipient)}）</td></tr>
        <tr><th>基尼系数（领取者之间）</th><td><b>{res.gini.toFixed(3)}</b></td></tr>
      </tbody>
    </table>
    <div class="ad-dots" role="group" aria-label="每个地址分到多少：点一个看详情">
      {#each ADDRS as a}
        {@const v = res.perAddress.get(a.id) ?? 0}
        <button type="button" class={`dot ${a.sybil ? "s" : "r"}${sel === a.id ? " on" : ""}`}
          style={`--f:${v > 0 ? 0.18 + 0.82 * Math.sqrt(v / maxAddr) : 0}`}
          aria-label={`地址 #${a.id}`} onclick={() => (sel = sel === a.id ? null : a.id)}></button>
      {/each}
    </div>
    <p class="ad-note">每格一个地址，颜色越深分得越多；红色虚线框是女巫（只有模拟器知道真相，项目方看不到）。点一格看详情。</p>
    {#if selA}
      <p class="ad-sel">
        地址 #{selA.id}：交易 {selA.tx} 次、金额 {fmt(selA.volume)} 美元、活跃 {selA.months} 个月，积分 {fmt(points(selA), 1)}；
        {selA.cluster ? `被识别为地址簇 ${selA.cluster}` : "没有被识别成簇"}；真相：{selA.sybil ? "女巫" : "真实用户"}。
        分到 <b>{fmt(res.perAddress.get(selA.id) ?? 0, 1)}</b> 枚。
      </p>
    {/if}
  {/if}
</div>

<style>
  .ad-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.4em; }
  .ad-row button { font-size: 0.82em; }
  .ad-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ad-ctl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4em 0.9em; margin-bottom: 0.4em; }
  .ad-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ad-ctl input { width: 100%; max-width: 9em; font-family: var(--sl-font-mono); }
  .ad-line { display: flex; flex-direction: column; gap: 0.15em; }
  .ad-lab { font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ad-note { font-size: 0.8em; color: var(--sl-color-gray-3); margin: 0.2em 0 0.4em; }
  .ad-bar { display: flex; height: 16px; margin-top: 0.4em; border-radius: 4px; overflow: hidden; background: var(--kb-surface-2); }
  .ad-bar i { display: block; height: 100%; transition: width 0.3s; }
  @media (prefers-reduced-motion: reduce) { .ad-bar i { transition: none; } }
  .re { background: var(--kb-def); }
  .sy { background: var(--kb-warn); }
  .rt { background: var(--sl-color-gray-4); }
  .ad-legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.2em 0.9em; padding: 0; margin: 0.35em 0 0; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ad-legend li { margin: 0; }
  .k { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; margin-right: 0.3em; vertical-align: -0.05em; }
  .ad-res { width: 100%; border-collapse: collapse; font-size: 0.84em; margin-top: 0.4em; display: table; }
  .ad-res th, .ad-res td { padding: 0.25em 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; }
  .ad-res th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; }
  .ad-res td { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); white-space: nowrap; }
  .ad-res b, .ad-sel b { color: var(--kb-chain); }
  .ad-dots { display: grid; grid-template-columns: repeat(10, 1fr); gap: 3px; max-width: 300px; margin: 0.7em auto 0.2em; }
  .dot { aspect-ratio: 1; padding: 0; min-width: 0; border-radius: 3px; border: 1.5px solid var(--sl-color-gray-5);
    background: color-mix(in srgb, var(--kb-chain) calc(var(--f) * 100%), var(--kb-surface-2)); cursor: pointer; }
  .dot.s { border: 1.5px dashed var(--kb-warn); }
  .dot.on { outline: 2px solid var(--sl-color-white); outline-offset: 1px; }
  .ad-sel { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.3em 0 0; }
</style>
