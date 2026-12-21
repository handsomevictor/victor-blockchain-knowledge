<script lang="ts">
  import { PRESETS, simulate, parseBucket, validateShares, parseRate, parsePositive, formatBig, type Bucket } from "./unlock";

  type Field = "share" | "tge" | "cliff" | "lump" | "linear";
  type Row = { id: string; name: string } & Record<Field, string>;
  const toRows = (bs: Bucket[]): Row[] =>
    bs.map((b) => ({ id: b.id, name: b.name, share: String(b.share), tge: String(b.tge), cliff: String(b.cliff), lump: String(b.lump), linear: String(b.linear) }));

  let preset = $state("typical");
  let rows = $state<Row[]>(toRows(PRESETS[0].buckets));
  let totalText = $state(String(PRESETS[0].total));
  let priceText = $state(String(PRESETS[0].price));
  let inflText = $state("0");
  let burnText = $state("0");
  let horizon = $state(60);
  let month = $state(12);

  function choose(id: string) {
    const p = PRESETS.find((x) => x.id === id)!;
    preset = id;
    rows = toRows(p.buckets);
    totalText = String(p.total);
    priceText = String(p.price);
    inflText = String(p.inflation);
    burnText = String(p.burn);
    horizon = p.months;
    month = Math.min(month, p.months);
  }
  function edit(i: number, f: Field, v: string) {
    const c = rows.map((r) => ({ ...r }));
    c[i][f] = v;
    rows = c;
    preset = "";
  }

  const parsed = $derived(rows.map((r) => parseBucket(r, r.name)));
  const total = $derived(parsePositive(totalText, "初始总量", 1e15));
  const price = $derived(parsePositive(priceText, "假设价格", 1e9));
  const infl = $derived(parseRate(inflText, "年增发率", 50));
  const burn = $derived(parseRate(burnText, "年销毁率", 50));
  const err = $derived.by(() => {
    for (const p of parsed) if (!p.ok) return p.error;
    if (!total.ok) return total.error;
    if (!price.ok) return price.error;
    if (!infl.ok) return infl.error;
    if (!burn.ok) return burn.error;
    return validateShares(parsed.map((p) => (p.ok ? p.value.share : 0)));
  });
  const buckets = $derived<Bucket[]>(err ? [] : parsed.map((p, i) => ({ id: rows[i].id, name: rows[i].name, ...(p as { ok: true; value: Omit<Bucket, "id" | "name"> }).value })));
  const sim = $derived(err ? null : simulate({ total: total.ok ? total.value : 1, buckets, inflation: infl.ok ? infl.value : 0, burn: burn.ok ? burn.value : 0, months: horizon }));
  const T0 = $derived(total.ok ? total.value : 1);
  const m = $derived(Math.min(month, horizon));
  const cur = $derived(sim ? sim.rows[m] : null);
  const prev = $derived(sim && m > 0 ? sim.rows[m - 1] : null);
  const next12 = $derived(sim ? sim.rows.slice(m + 1, m + 13).reduce((s, r) => s + r.newUnlock, 0) : 0);
  const note = $derived(PRESETS.find((x) => x.id === preset)?.note ?? "");

  // —— 图
  const W = 340, H = 170, L = 36, R = 8, T = 8, B = 22;
  const pw = W - L - R, ph = H - T - B;
  const yTop = $derived(sim ? Math.max(100, Math.ceil(Math.max(...sim.rows.map((r) => r.totalSupply)) / T0 * 4) * 25) : 100);
  const xOf = (t: number) => L + (t / horizon) * pw;
  const yOf = (pct: number) => T + ph - (pct / yTop) * ph;
  const layers = $derived.by(() => {
    if (!sim) return [];
    const n = buckets.length;
    const out: { d: string; cls: string }[] = [];
    const cum = sim.rows.map(() => 0);
    const band = (vals: number[], cls: string) => {
      const lo = cum.map((c) => c);
      const hi = cum.map((c, t) => c + vals[t]);
      const top = hi.map((v, t) => `${xOf(t).toFixed(1)},${yOf((v / T0) * 100).toFixed(1)}`);
      const bot = lo.map((v, t) => `${xOf(t).toFixed(1)},${yOf((v / T0) * 100).toFixed(1)}`).reverse();
      out.push({ d: `M${top.join("L")}L${bot.join("L")}Z`, cls });
      hi.forEach((v, t) => (cum[t] = v));
    };
    for (let i = 0; i < n; i++) band(sim.rows.map((r) => r.byBucket[i]), `c${i % 6}`);
    if (sim.rows.some((r) => r.minted > 0)) band(sim.rows.map((r) => r.minted), "cm");
    return out;
  });
  const hasBurn = $derived(!!sim && sim.rows.some((r) => r.burned > 0));
  const circLine = $derived(sim ? sim.rows.map((r, t) => `${xOf(t).toFixed(1)},${yOf((r.circulating / T0) * 100).toFixed(1)}`).join(" ") : "");
  const supLine = $derived(sim ? sim.rows.map((r, t) => `${xOf(t).toFixed(1)},${yOf((r.totalSupply / T0) * 100).toFixed(1)}`).join(" ") : "");
  const BH = 78, BT = 16, BB = 18, bph = BH - BT - BB;
  const barMax = $derived(sim ? Math.max(1e-12, ...sim.rows.slice(1).map((r) => r.newUnlock)) : 1);
  const xTicks = $derived(Array.from({ length: Math.floor(horizon / 12) + 1 }, (_, k) => k * 12));

  const fmt = (x: number, d = 0) => x.toLocaleString("en-US", { maximumFractionDigits: d });
  const big = formatBig;
  const usd = (x: number) => `${big(x)} 美元`;
</script>

<div class="ul">
  <div class="ul-row" role="group" aria-label="预设">
    {#each PRESETS as x}
      <button type="button" aria-pressed={preset === x.id} onclick={() => choose(x.id)}>{x.label}</button>
    {/each}
  </div>
  {#if note}<p class="ul-note">{note}</p>{/if}

  <div class="ul-grid" role="group" aria-label="各类分配与释放规则">
    <span class="ul-hd">占比 %</span><span class="ul-hd">TGE 放 %</span><span class="ul-hd">悬崖 月</span><span class="ul-hd">悬崖放 %</span><span class="ul-hd">线性 月</span>
    {#each rows as r, i}
      <span class="ul-name"><i class={`k c${i % 6}`}></i>{r.name}</span>
      {#each ["share", "tge", "cliff", "lump", "linear"] as f}
        <input type="text" inputmode="decimal" value={r[f as Field]} oninput={(e) => edit(i, f as Field, e.currentTarget.value)}
          aria-label={`${r.name}：${{ share: "占比", tge: "TGE 解锁", cliff: "悬崖月数", lump: "悬崖到期一次放出", linear: "线性月数" }[f as Field]}`}
          aria-invalid={!parsed[i].ok} />
      {/each}
    {/each}
  </div>
  <div class="ul-ctl">
    <label>初始总量（枚）<input type="text" inputmode="decimal" value={totalText} oninput={(e) => { totalText = e.currentTarget.value; preset = ""; }} aria-invalid={!total.ok} /></label>
    <label>假设价格（美元）<input type="text" inputmode="decimal" value={priceText} oninput={(e) => { priceText = e.currentTarget.value; }} aria-invalid={!price.ok} /></label>
    <label>年增发 %<input type="text" inputmode="decimal" value={inflText} oninput={(e) => { inflText = e.currentTarget.value; preset = ""; }} aria-invalid={!infl.ok} /></label>
    <label>年销毁 %（占流通）<input type="text" inputmode="decimal" value={burnText} oninput={(e) => { burnText = e.currentTarget.value; preset = ""; }} aria-invalid={!burn.ok} /></label>
  </div>
  <div class="ul-row" role="group" aria-label="看多长时间">
    {#each [36, 60, 96, 120] as h}
      <button type="button" aria-pressed={horizon === h} onclick={() => { horizon = h; month = Math.min(month, h); }}>{h / 12} 年</button>
    {/each}
  </div>

  {#if err}
    <p class="kb-error" role="alert">{err}</p>
  {:else if sim && cur}
    <svg viewBox={`0 0 ${W} ${H}`} class="ul-svg" role="img" aria-label="流通量随时间的堆叠面积图">
      {#each [0, yTop / 2, yTop] as g}
        <line x1={L} x2={W - R} y1={yOf(g)} y2={yOf(g)} class="grid" />
        <text x={L - 3} y={yOf(g) + 3} class="tick" text-anchor="end">{g}%</text>
      {/each}
      {#each layers as ly}<path d={ly.d} class={`ar ${ly.cls}`} />{/each}
      <polyline points={supLine} class="lsup" />
      {#if hasBurn}<polyline points={circLine} class="lcirc" />{/if}
      <line x1={xOf(m)} x2={xOf(m)} y1={T} y2={T + ph} class="now" />
      <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="axis" />
      {#each xTicks as t}<text x={xOf(t)} y={H - 8} class="tick" text-anchor="middle">{t / 12} 年</text>{/each}
    </svg>
    <svg viewBox={`0 0 ${W} ${BH}`} class="ul-svg" role="img" aria-label="每个月新解锁的数量">
      {#each sim.rows as r, t}
        {#if t > 0 && r.newUnlock > 1e-9}
          {@const h = (r.newUnlock / barMax) * bph}
          <rect x={xOf(t) - pw / horizon / 2} y={BT + bph - h} width={Math.max(0.8, pw / horizon - 0.6)} height={h} class={t === m ? "bar cur" : "bar"} />
        {/if}
      {/each}
      <line x1={L} x2={W - R} y1={BT + bph} y2={BT + bph} class="axis" />
      <text x={L - 3} y={BT + 3} class="tick" text-anchor="end">{((barMax / T0) * 100).toFixed(barMax / T0 < 0.01 ? 2 : 1)}%</text>
      <text x={L} y={9} class="tick">每月新解锁（占初始总量）</text>
      {#each xTicks as t}<text x={xOf(t)} y={BH - 5} class="tick" text-anchor="middle">{t / 12} 年</text>{/each}
    </svg>
    <ul class="ul-legend">
      {#each buckets as b, i}<li><i class={`k c${i % 6}`}></i>{b.name}</li>{/each}
      {#if layers.length > buckets.length}<li><i class="k cm"></i>新增发</li>{/if}
      <li><i class="k ksup"></i>总供应</li>
      {#if hasBurn}<li><i class="k kcirc"></i>扣除销毁后的流通量</li>{/if}
    </ul>

    <label class="ul-slide">
      <span>看第 <b>{m}</b> 个月（{m === 0 ? "上线当月" : `上线后 ${(m / 12).toFixed(1)} 年`}）</span>
      <input type="range" min="0" max={horizon} step="1" value={m} oninput={(e) => (month = Number(e.currentTarget.value))} aria-label="选择月份" />
    </label>
    <table class="ul-res">
      <tbody>
        <tr><th>流通量</th><td><b>{big(cur.circulating)}</b> 枚</td></tr>
        <tr><th>总供应</th><td>{big(cur.totalSupply)} 枚</td></tr>
        <tr><th>流通 ÷ 总供应</th><td><b>{((cur.circulating / cur.totalSupply) * 100).toFixed(1)}%</b></td></tr>
        <tr><th>本月新解锁</th><td>{big(cur.newUnlock)} 枚{prev && prev.circulating > 0 ? `（相当于上月流通的 ${((cur.newUnlock / prev.circulating) * 100).toFixed(1)}%）` : ""}</td></tr>
        <tr><th>之后 12 个月还会解锁</th><td>{big(next12)} 枚{m + 12 > horizon ? "（超出图的范围部分未计）" : ""}</td></tr>
        <tr><th>流通市值</th><td>{price.ok ? usd(cur.circulating * price.value) : "—"}</td></tr>
        <tr><th>完全稀释估值 FDV</th><td>{price.ok ? usd(cur.totalSupply * price.value) : "—"}</td></tr>
      </tbody>
    </table>
    <p class="ul-note">市值 = 价格 × 流通量；FDV = 价格 × 总供应（有增发时总供应会变大）。同一个价格下，流通占比越低，市值和 FDV 差得越远。</p>
  {/if}
</div>

<style>
  .ul-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.4em; }
  .ul-row button { font-size: 0.82em; }
  .ul-row button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .ul-note { font-size: 0.82em; color: var(--sl-color-gray-3); margin: 0.2em 0 0.5em; }
  .ul-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.2em 0.35em; margin: 0.3em 0 0.5em; }
  .ul-hd { font-size: 0.72em; color: var(--sl-color-gray-3); }
  .ul-name { grid-column: 1 / -1; font-size: 0.82em; color: var(--sl-color-white); margin-top: 0.25em; }
  .ul-grid input { width: 100%; min-width: 0; font-family: var(--sl-font-mono); font-size: 0.85em; padding: 0.15em 0.3em; }
  .ul-ctl { display: flex; flex-wrap: wrap; gap: 0.5em 0.9em; margin-bottom: 0.4em; }
  .ul-ctl label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.8em; color: var(--sl-color-gray-2); max-width: 100%; }
  .ul-ctl input { width: 8em; font-family: var(--sl-font-mono); }
  .ul-svg { width: 100%; max-width: 560px; height: auto; display: block; margin: 0.4em auto 0; }
  .grid { stroke: var(--sl-color-gray-5); stroke-width: 0.6; }
  .axis { stroke: var(--sl-color-gray-3); stroke-width: 1; }
  .tick { font-size: 8.5px; fill: var(--sl-color-gray-3); }
  .now { stroke: var(--sl-color-white); stroke-width: 1; stroke-dasharray: 3 2; }
  .ar { stroke: none; opacity: 0.85; }
  .c0, .k.c0 { fill: var(--kb-warn); background: var(--kb-warn); }
  .c1, .k.c1 { fill: color-mix(in srgb, var(--kb-warn) 50%, var(--sl-color-gray-4)); background: color-mix(in srgb, var(--kb-warn) 50%, var(--sl-color-gray-4)); }
  .c2, .k.c2 { fill: var(--sl-color-gray-3); background: var(--sl-color-gray-3); }
  .c3, .k.c3 { fill: var(--kb-def); background: var(--kb-def); }
  .c4, .k.c4 { fill: var(--kb-chain); background: var(--kb-chain); }
  .c5, .k.c5 { fill: color-mix(in srgb, var(--kb-def) 45%, var(--sl-color-gray-5)); background: color-mix(in srgb, var(--kb-def) 45%, var(--sl-color-gray-5)); }
  .cm, .k.cm { fill: color-mix(in srgb, var(--kb-chain) 40%, var(--sl-color-gray-5)); background: color-mix(in srgb, var(--kb-chain) 40%, var(--sl-color-gray-5)); }
  .lsup { fill: none; stroke: var(--sl-color-white); stroke-width: 1.2; stroke-dasharray: 4 3; }
  .lcirc { fill: none; stroke: var(--sl-color-white); stroke-width: 1.8; }
  .bar { fill: var(--sl-color-gray-3); }
  .bar.cur { fill: var(--kb-chain); }
  .ul-legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.2em 0.9em; padding: 0; margin: 0.35em 0 0; font-size: 0.76em; color: var(--sl-color-gray-2); }
  .ul-legend li { margin: 0; }
  .k { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; margin-right: 0.3em; vertical-align: -0.05em; }
  .ksup { background: none; border-top: 2px dashed var(--sl-color-white); height: 0; vertical-align: 0.25em; }
  .kcirc { background: var(--sl-color-white); height: 2px; vertical-align: 0.25em; }
  .ul-slide { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.85em; color: var(--sl-color-gray-2); margin-top: 0.6em; }
  .ul-slide input { width: 100%; accent-color: var(--kb-chain); }
  .ul-slide b { color: var(--kb-chain); }
  .ul-res { width: 100%; border-collapse: collapse; font-size: 0.84em; margin-top: 0.3em; display: table; }
  .ul-res th, .ul-res td { padding: 0.25em 0.3em; border: none; border-top: 1px solid var(--sl-color-gray-5); background: none; vertical-align: top; }
  .ul-res th { font-weight: 400; color: var(--sl-color-gray-2); text-align: left; white-space: nowrap; }
  .ul-res td { font-family: var(--sl-font-mono); text-align: right; color: var(--sl-color-white); }
  .ul-res b { color: var(--kb-chain); }
</style>
