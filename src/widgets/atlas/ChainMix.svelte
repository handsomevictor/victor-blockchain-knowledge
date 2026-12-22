<script lang="ts">
  import { ATLAS } from "../../data/atlas";
  import { CHAINS, catZh } from "../../data/atlas-refs";
  import snap from "../../data/atlas-snapshot.json";
  import { fmtUsd, mixRows, mixText, type Mix } from "./logic";

  type M = Mix & { tops: { name: string; cat: string; tvl: number; id?: string }[] };
  const mixes = snap.mixes as unknown as Record<string, M>;
  const ids = Object.keys(CHAINS).filter((c) => CHAINS[c].inMix);
  let id = $state("ethereum");
  const m = $derived(mixes[id]);
  const rows = $derived(mixRows(m, 6));
  const label = $derived(CHAINS[id].label);
  const top = $derived(m.tops[0]?.tvl ?? 1);
  const known = new Map(ATLAS.map((p) => [p.id, p.name]));
</script>

<div class="cm">
  <div class="cm-b" role="group" aria-label="选一条链">
    {#each ids as c}<button type="button" aria-pressed={id === c} onclick={() => (id = c)}>{CHAINS[c].label}</button>{/each}
  </div>
  <div aria-live="polite">
    <p class="cm-t">{mixText(label, m)}链上还有约 {fmtUsd(m.stables)}美元的稳定币（不算进 TVL）。</p>
    <div class="cm-g">
      <div>
        <h4>按类别</h4>
        {#each rows as r}
          <div class="r"><span class="k">{catZh(r.cat)}</span><span class="b"><i style={`width:${(r.share * 100).toFixed(2)}%`}></i></span><span class="v">{fmtUsd(r.tvl)}</span><span class="s">{(r.share * 100).toFixed(1)}%</span></div>
        {/each}
      </div>
      <div>
        <h4>头部协议</h4>
        {#each m.tops as t}
          <div class="r"><span class="k" class:in={t.id}>{t.id ? known.get(t.id) ?? t.name : t.name}<small>{catZh(t.cat)}</small></span><span class="b"><i class="p" style={`width:${((t.tvl / top) * 100).toFixed(2)}%`}></i></span><span class="v">{fmtUsd(t.tvl)}</span></div>
        {/each}
      </div>
    </div>
  </div>
  <p class="cm-f">{snap.date} 快照。左边的百分比以“直接相加”为分母；右边的条长以这条链第一名为 100%。橙色名字是图鉴里收录的协议。协议的 TVL 把它在这条链上的各部分相加，所以可能和图鉴里只算主要部分的数字不同。</p>
</div>

<style>
  .cm-b { display: flex; flex-wrap: wrap; gap: 0.35em; }
  .cm-b button { font-size: 0.82em; }
  .cm-t { margin: 0.8em 0 0.6em; padding: 0.4em 0.65em; border-left: 3px solid var(--kb-chain); font-size: 0.88em; color: var(--sl-color-white); }
  .cm-g { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6em 1.8em; }
  .cm h4 { margin: 0 0 0.3em; font-size: 0.86em; font-weight: 600; color: var(--sl-color-gray-3); }
  .r { display: grid; grid-template-columns: 7.2em minmax(0, 1fr) 4.9em 3.2em; align-items: center; gap: 0.5em; font-size: 0.8em; padding: 0.16em 0; color: var(--sl-color-gray-1); }
  .cm-g > div:last-child .r { grid-template-columns: 9.4em minmax(0, 1fr) 4.9em; }
  .k { overflow-wrap: anywhere; line-height: 1.35; }
  .k.in { color: var(--kb-chain); }
  .k small { display: block; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .b { height: 0.7em; background: var(--kb-surface-2); border-radius: 2px; }
  .b i { display: block; height: 100%; min-width: 1px; background: var(--kb-def); border-radius: 2px; }
  .b i.p { background: var(--kb-chain); }
  .v, .s { text-align: right; font-variant-numeric: tabular-nums; }
  .s { color: var(--sl-color-gray-3); }
  .cm-f { margin: 0.7em 0 0; font-size: 0.77em; color: var(--sl-color-gray-3); }
  @media (max-width: 44rem) { .cm-g { grid-template-columns: 1fr; } }
</style>
