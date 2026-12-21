<script lang="ts">
  import { PRESETS, parseCount, parsePct, attackProb, stuckProb, minEntities, tradeoff, humanProb, ratioText } from "./multisig";

  let preset = $state("ronin");
  let nText = $state("9");
  let mText = $state("5");
  let kText = $state("5");
  let pText = $state("1");
  let qText = $state("5");

  function choose(id: string) {
    preset = id;
    const p = PRESETS.find((x) => x.id === id);
    if (p) { nText = String(p.n); mText = String(p.m); kText = String(p.k); }
  }

  const n = $derived(parseCount(nText, 1, 100, "签名者数（n）"));
  const m = $derived(parseCount(mText, 1, 100, "门槛（m）"));
  const k = $derived(parseCount(kText, 1, 100, "同一运营者控制的钥匙数（k）"));
  const p = $derived(parsePct(pText, "每把钥匙被攻破的概率"));
  const q = $derived(parsePct(qText, "每把钥匙离线的概率"));
  const err = $derived(
    !n.ok ? n.error : !m.ok ? m.error : !k.ok ? k.error : !p.ok ? p.error : !q.ok ? q.error
    : m.value > n.value ? `门槛 m（${m.value}）不能大于签名者数 n（${n.value}）。`
    : k.value > n.value ? `一个运营者最多控制全部 ${n.value} 把钥匙，k 不能更大。`
    : null,
  );
  const ok = $derived(err === null && n.ok && m.ok && k.ok && p.ok && q.ok);
  const cur = $derived(ok && n.ok && m.ok && k.ok && p.ok && q.ok ? {
    n: n.value, m: m.value, k: k.value, p: p.value, q: q.value,
    attack: attackProb({ n: n.value, m: m.value, k: k.value, p: p.value }),
    indep: attackProb({ n: n.value, m: m.value, k: 1, p: p.value }),
    stuck: stuckProb({ n: n.value, m: m.value, k: k.value, q: q.value }),
    ents: minEntities(n.value, m.value, k.value),
  } : null);
  const rows = $derived(cur ? tradeoff(cur.n, cur.p, cur.q, cur.k) : []);
  const note = $derived(PRESETS.find((x) => x.id === preset)?.note ?? "");

  // 折线图：横轴门槛 m，纵轴概率（对数刻度 10⁻¹² 到 1）
  const W = 340, H = 170, L = 40, R = 10, T = 10, B = 30;
  const LOGMIN = -12;
  const xs = (mm: number, nn: number) => L + (nn === 1 ? 0.5 : (mm - 1) / (nn - 1)) * (W - L - R);
  const ys = (v: number) => {
    const lg = v <= 0 ? LOGMIN : Math.max(LOGMIN, Math.log10(v));
    return T + (lg / LOGMIN) * (H - T - B);
  };
  const line = (key: "attack" | "stuck") =>
    rows.map((r, i) => `${i ? "L" : "M"}${xs(r.m, rows.length).toFixed(1)},${ys(r[key]).toFixed(1)}`).join(" ");
  const ticksX = $derived(rows.length <= 12 ? rows.map((r) => r.m) : [1, Math.round(rows.length / 3), Math.round((2 * rows.length) / 3), rows.length]);
</script>

<div class="ms">
  <div class="ms-row" role="group" aria-label="预设">
    {#each PRESETS as pr}
      <button type="button" aria-pressed={preset === pr.id} onclick={() => choose(pr.id)}>{pr.name}</button>
    {/each}
  </div>
  {#if note}<p class="ms-note">{note}</p>{/if}

  <div class="ms-ctl">
    <label>签名者数 n<input type="text" inputmode="numeric" value={nText} oninput={(e) => { nText = e.currentTarget.value; preset = ""; }} aria-invalid={!n.ok} /></label>
    <label>门槛 m（凑够几个能放款）<input type="text" inputmode="numeric" value={mText} oninput={(e) => { mText = e.currentTarget.value; preset = ""; }} aria-invalid={!m.ok} /></label>
    <label>同一运营者控制几把（1 = 各自独立）<input type="text" inputmode="numeric" value={kText} oninput={(e) => { kText = e.currentTarget.value; preset = ""; }} aria-invalid={!k.ok} /></label>
    <label>每把被攻破的概率 p（%）<input type="text" inputmode="decimal" value={pText} oninput={(e) => (pText = e.currentTarget.value)} aria-invalid={!p.ok} /></label>
    <label>每把离线的概率 q（%）<input type="text" inputmode="decimal" value={qText} oninput={(e) => (qText = e.currentTarget.value)} aria-invalid={!q.ok} /></label>
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if cur}
    <div class="ms-stats" aria-live="polite">
      <div class="bad"><span>攻击者凑够 {cur.m} 把的概率</span><b>{humanProb(cur.attack)}</b></div>
      <div class="stk"><span>离线 ≥ {cur.n - cur.m + 1} 把、桥被卡住的概率</span><b>{humanProb(cur.stuck)}</b></div>
      <div><span>攻击者最少要攻破几个独立的一方</span><b>{cur.ents}</b></div>
    </div>
    {#if cur.k > 1 && cur.attack > 0}
      <p class="ms-warn">如果假设每把钥匙各自独立（k = 1），攻击概率只有 {humanProb(cur.indep)}；一家控制 {cur.k} 把后变成 {humanProb(cur.attack)}，是独立假设的{ratioText(cur.attack, cur.indep)}。</p>
    {/if}
    <figure class="ms-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="门槛与两种风险的关系">
        {#each [0, -3, -6, -9, -12] as e}
          <line x1={L} x2={W - R} y1={ys(10 ** e)} y2={ys(10 ** e)} class="grid" />
          <text x={L - 4} y={ys(10 ** e) + 3} class="tick" text-anchor="end">{e === 0 ? "1" : `1e${e}`}</text>
        {/each}
        {#each ticksX as t}
          <text x={xs(t, rows.length)} y={H - 16} class="tick" text-anchor="middle">{t}</text>
        {/each}
        <text x={W - R} y={H - 3} class="tick" text-anchor="end">门槛 m</text>
        <line x1={xs(cur.m, rows.length)} x2={xs(cur.m, rows.length)} y1={T} y2={H - B} class="now" />
        <path d={line("attack")} class="la" />
        <path d={line("stuck")} class="ls" />
        <circle cx={xs(cur.m, rows.length)} cy={ys(cur.attack)} r="3.5" class="da" />
        <circle cx={xs(cur.m, rows.length)} cy={ys(cur.stuck)} r="3.5" class="ds" />
      </svg>
      <figcaption><span class="key a"></span>被攻破　<span class="key s"></span>被卡住　（纵轴对数刻度，低于 10⁻¹² 画在底线上；竖线是当前门槛）。门槛越高越难被攻破，但越容易卡住：两条线此消彼长。</figcaption>
    </figure>
  {/if}
</div>

<style>
  .ms-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.4em; }
  .ms-row button { font-size: 0.8em; }
  .ms-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ms-note { font-size: 0.84em; color: var(--sl-color-gray-2); margin: 0.2em 0 0.5em; }
  .ms-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; }
  .ms-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .ms-ctl input { width: 6.5em; font-family: var(--sl-font-mono); }
  .ms-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(9em, 1fr)); gap: 0.4em; margin-top: 0.7em; }
  .ms-stats div { padding: 0.35em 0.5em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); display: flex; flex-direction: column; }
  .ms-stats span { font-size: 0.75em; color: var(--sl-color-gray-3); }
  .ms-stats b { font-family: var(--sl-font-mono); font-size: 0.95em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .ms-stats .bad b { color: var(--kb-warn); }
  .ms-stats .stk b { color: var(--kb-def); }
  .ms-warn { margin: 0.6em 0 0; padding: 0.4em 0.6em; border-left: 3px solid var(--kb-warn); background: var(--kb-surface); font-size: 0.84em; color: var(--sl-color-gray-1); border-radius: 4px; }
  .ms-fig { margin: 0.6em 0 0; }
  .ms-fig svg { width: 100%; max-width: 520px; height: auto; display: block; margin: 0 auto; }
  .ms-fig figcaption { margin-top: 0.3em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .now { stroke: var(--sl-color-gray-4); stroke-dasharray: 3 3; }
  .la { fill: none; stroke: var(--kb-warn); stroke-width: 2; }
  .ls { fill: none; stroke: var(--kb-def); stroke-width: 2; }
  .da { fill: var(--kb-warn); }
  .ds { fill: var(--kb-def); }
  .key { display: inline-block; width: 1.4em; height: 0.25em; vertical-align: middle; margin-right: 0.2em; }
  .key.a { background: var(--kb-warn); }
  .key.s { background: var(--kb-def); }
</style>
