<script lang="ts">
  import data from "../../data/btc-cycles.json";
  import { findRounds, gaps, dayToDate, verdict, restartLine, openLine, scan, scanLine, clampDrop, START, DROP_MIN, DROP_MAX, type Point, type Restart } from "./cycleruler";

  const P = data.points as Point[];
  const W = 520, H = 250, L = 44, R = 12, T = 26, B = 26;
  const TONE = { neat: "整齐", messy: "不整齐", few: "太少" };

  let drop = $state(60), up = $state<"2" | "3" | "ath">("3"), from = $state<"neat" | "all">("neat");
  const restart = $derived<Restart>(up === "ath" ? "ath" : up === "2" ? 2 : 3);
  const start = $derived(START[from]);
  const rounds = $derived(findRounds(P, drop / 100, restart, start));
  const g = $derived(gaps(rounds));
  const v = $derived(verdict(rounds));
  const sc = $derived(scan(P, restart, start));

  const pts = $derived(P.filter((p) => p[0] >= start));
  const x0 = $derived(pts[0][0]), x1 = P[P.length - 1][0];
  const ticks = $derived(from === "neat" ? [100, 1000, 10000, 100000] : [0.1, 1, 10, 100, 1000, 10000, 100000]);
  const x = (d: number) => L + ((d - x0) / (x1 - x0)) * (W - L - R);
  const y = (p: number) => { const a = Math.log(ticks[0] * (from === "neat" ? 1 : 0.6)), b = Math.log(200000); return H - B - ((Math.log(p) - a) / (b - a)) * (H - T - B); };
  const path = $derived(pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(""));
  const yearTicks = $derived((from === "neat" ? [2015, 2018, 2021, 2024, 2026] : [2012, 2015, 2018, 2021, 2024]).map((yr) => ({ yr, d: Math.round((Date.UTC(yr, 0, 1) - Date.UTC(2010, 6, 18)) / 86400000) })));
  const usd = (p: number) => (p < 100 ? p.toFixed(2) : Math.round(p).toLocaleString("en-US"));
  const axis = (p: number) => (p >= 10000 ? `${p / 10000} 万` : p.toLocaleString("en-US"));
  const set = (n: number) => { drop = clampDrop(n); };
</script>

<div class="cr">
  <div class="cr-ctl">
    <label class="r" for="cr-drop"><span>跌多少才算一轮：<b>{drop}%</b></span>
      <input id="cr-drop" type="range" min={DROP_MIN} max={DROP_MAX} step="1" value={drop} oninput={(e) => set(Number(e.currentTarget.value))} /></label>
    <div class="bt">{#each [50, 60, 64, 70] as p}<button type="button" aria-pressed={drop === p} onclick={() => set(p)}>{p}%</button>{/each}</div>
    <label>什么时候算新一轮<select bind:value={up}><option value="3">从低点涨到 3 倍</option><option value="2">从低点涨到 2 倍</option><option value="ath">重新创出历史新高</option></select></label>
    <label>从哪一年数起<select bind:value={from}><option value="neat">2013-12 的高点</option><option value="all">2010 年（有价格起）</option></select></label>
  </div>

  <p class={`cr-v ${v.tone}`} aria-live="polite">{v.text}</p>

  <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`比特币日收盘价走势（对数刻度），标出按当前规则识别的 ${rounds.length} 个高点`}>
    {#each ticks as t}<line x1={L} x2={W - R} y1={y(t)} y2={y(t)} class="gr" /><text x={L - 6} y={y(t) + 4} class="ax e">{axis(t)}</text>{/each}
    {#each yearTicks as t}<text x={x(t.d)} y={H - 6} class="ax m">{t.yr}</text>{/each}
    {#each rounds as r}<rect x={x(r.topDay)} y={T - 8} width={Math.max(1, x(r.lowDay) - x(r.topDay))} height={H - B - T + 8} class="fall" />{/each}
    <path d={path} class="pr" />
    {#each rounds as r}<circle cx={x(r.topDay)} cy={y(r.topPrice)} r="5" class="top" /><circle cx={x(r.lowDay)} cy={y(r.lowPrice)} r="3.5" class={r.open ? "low open" : "low"} />{/each}
  </svg>
  <p class="cr-k"><span class="k top"></span>高点　<span class="k low"></span>低点　<span class="k open"></span>还没定局的低点　<span class="k fall"></span>下跌段。纵轴是美元，每一大格差 10 倍。</p>

  {#if rounds.length}
    <table>
      <thead><tr><th>高点</th><th>价格</th><th>之后最低</th><th>跌幅</th><th>离上个高点</th></tr></thead>
      <tbody>{#each rounds as r, i}<tr><td>{dayToDate(r.topDay)}</td><td>{usd(r.topPrice)}</td><td>{usd(r.lowPrice)}{r.open ? "＊" : ""}</td><td>{((1 - r.lowPrice / r.topPrice) * 100).toFixed(1)}%</td><td>{i ? `${g[i - 1].toLocaleString("en-US")} 天` : "—"}</td></tr>{/each}</tbody>
    </table>
    {#if openLine(rounds, data.asOf)}<p class="cr-s">＊{openLine(rounds, data.asOf)}</p>{/if}
  {/if}

  <div class="cr-strip">
    <p class="cr-h">把所有门槛都试一遍（点一格就跳过去）</p>
    <div class="cells">{#each sc as c}<button type="button" class={`c ${c.tone}`} class:on={c.drop === drop} title={`${c.drop}%：${TONE[c.tone]}`} aria-label={`门槛 ${c.drop}%，${TONE[c.tone]}`} tabindex="-1" onclick={() => set(c.drop)}></button>{/each}</div>
    <p class="cr-sc"><span>{DROP_MIN}%</span><span>{DROP_MAX}%</span></p>
    <p class="cr-k"><span class="k neat"></span>整齐　<span class="k messy"></span>不整齐　<span class="k few"></span>间隔不到 3 个</p>
    <p class="cr-s">{scanLine(sc)}</p>
  </div>
  <p class="cr-s">{restartLine(drop / 100, restart)}“整齐”指间隔至少有 3 个，而且最长的不超过最短的 1.1 倍。价格是日收盘价：{data.source}截至 {data.asOf}。这里只数过去，不预测以后。</p>
</div>

<style>
  .cr p { margin: 0; }
  .cr-ctl { display: flex; flex-wrap: wrap; gap: 0.6em 1em; align-items: end; margin-bottom: 0.7em; }
  .cr-ctl label { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .cr-ctl .r { flex: 1 1 15em; }
  .cr-ctl .r b { color: var(--kb-chain); font-size: 1.15em; font-variant-numeric: tabular-nums; }
  .cr-ctl .r input { width: 100%; }
  .bt { display: flex; gap: 0.4em; }
  .bt button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--kb-chain); }
  .cr-v { padding: 0.5em 0.7em; border-left: 3px solid var(--sl-color-gray-4); background: var(--kb-surface); font-size: 0.92em; line-height: 1.7; color: var(--sl-color-white); }
  .cr-v.neat { border-color: var(--kb-def); }
  .cr-v.messy { border-color: var(--kb-warn); }
  .cr svg { display: block; width: 100%; max-width: 640px; height: auto; margin: 0.7em 0 0.2em; }
  .gr { stroke: var(--sl-color-gray-5); stroke-width: 1; }
  .ax { fill: var(--sl-color-gray-3); font-size: 13px; }
  .ax.e { text-anchor: end; }
  .ax.m { text-anchor: middle; }
  .pr { fill: none; stroke: var(--sl-color-gray-1); stroke-width: 1.6; }
  .fall { fill: var(--kb-warn); opacity: 0.13; }
  .top { fill: var(--kb-chain); }
  .low { fill: var(--kb-warn); }
  .low.open { fill: var(--sl-color-black); stroke: var(--kb-warn); stroke-width: 2; }
  .cr-k { font-size: 0.78em; color: var(--sl-color-gray-3); line-height: 1.8; }
  .k { display: inline-block; width: 0.75em; height: 0.75em; margin-right: 0.3em; border-radius: 50%; vertical-align: -0.05em; }
  .k.top { background: var(--kb-chain); }
  .k.low { background: var(--kb-warn); }
  .k.open { border: 2px solid var(--kb-warn); }
  .k.fall { border-radius: 2px; background: var(--kb-warn); opacity: 0.25; }
  .k.neat, .k.messy, .k.few { border-radius: 2px; }
  .cr table { width: 100%; margin: 0.8em 0 0.3em; border-collapse: collapse; font-size: 0.82em; font-variant-numeric: tabular-nums; }
  .cr th, .cr td { padding: 0.3em 0.35em; text-align: right; border-bottom: 1px solid var(--sl-color-gray-5); }
  .cr th { font-weight: 400; color: var(--sl-color-gray-3); }
  .cr th:first-child, .cr td:first-child { text-align: left; padding-left: 0; }
  .cr-strip { margin-top: 1em; }
  .cr-h { font-size: 0.86em; color: var(--sl-color-gray-1); }
  .cells { display: flex; gap: 1px; margin-top: 0.35em; }
  .cells .c { flex: 1 1 0; min-width: 0; height: 26px; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 1px; cursor: pointer; }
  .cells .c.neat, .k.neat { background: var(--kb-def); }
  .cells .c.messy, .k.messy { background: var(--kb-warn); }
  .cells .c.few, .k.few { background: var(--sl-color-gray-4); }
  .cells .c.messy { opacity: 0.7; }
  .cells .c.on { outline: 2px solid var(--sl-color-white); outline-offset: 1px; opacity: 1; z-index: 1; }
  .cr-sc { display: flex; justify-content: space-between; font-size: 0.75em; color: var(--sl-color-gray-3); }
  .cr .cr-s { margin-top: 0.4em; font-size: 0.8em; line-height: 1.7; color: var(--sl-color-gray-2); }
  @media (max-width: 40rem) { .cr table { font-size: 0.74em; } .cr th, .cr td { padding: 0.3em 0.15em; } }
</style>
