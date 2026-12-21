<script lang="ts">
  import { runAll, PRESETS, randomScenario, validateCores, txLabel, POOL, MAX_CORES, type Scenario, type Model } from "./parallel";

  let presetId = $state(PRESETS[1].id);
  let seed = $state(0); // 0 = 用预设；>0 = 随机场景的编号
  let coresText = $state("4");

  const scenario = $derived<Scenario>(seed > 0 ? randomScenario(seed) : PRESETS.find((p) => p.id === presetId)!.scenario);
  const hint = $derived(seed > 0 ? `随机生成的一组交易（编号 ${seed}）：余额是随机的，有些转账会因为余额不足而失败，失败也算执行过一次。` : PRESETS.find((p) => p.id === presetId)!.hint);
  const cores = $derived(coresText.trim() === "" ? Number.NaN : Number(coresText));
  const err = $derived(validateCores(cores));
  const res = $derived(err ? null : runAll(scenario, cores));
  const sameAll = $derived(
    res ? (["declared", "optimistic", "object"] as Model[]).every((m) => JSON.stringify(sortObj(res[m].final)) === JSON.stringify(sortObj(res.serial.final))) : false,
  );
  const byId = $derived(new Map(scenario.txs.map((t) => [t.id, t])));
  const people = $derived(Object.keys(scenario.balances));

  function sortObj(o: Record<string, number>) {
    return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  }

  const MODELS: { id: Model; name: string; who: string }[] = [
    { id: "serial", name: "串行", who: "以太坊等传统 EVM" },
    { id: "declared", name: "声明式并行", who: "Solana：事先声明账户" },
    { id: "optimistic", name: "乐观并行", who: "Aptos Block-STM、Monad：先做再查" },
    { id: "object", name: "对象模型", who: "Sui：收钱不锁收款人" },
  ];

  function pick(id: string) {
    presetId = id;
    seed = 0;
  }
  function shuffle() {
    seed = 1 + Math.floor(Math.random() * 99999);
  }
</script>

<div class="pm">
  <div class="pm-presets" role="group" aria-label="选择一组交易">
    {#each PRESETS as p}
      <button type="button" aria-pressed={seed === 0 && presetId === p.id} onclick={() => pick(p.id)}>{p.name}</button>
    {/each}
    <button type="button" aria-pressed={seed > 0} onclick={shuffle}>随机一组</button>
  </div>
  <p class="pm-hint">{hint}</p>

  <details class="pm-txs">
    <summary>这组交易（{scenario.txs.length} 笔）与初始余额</summary>
    <ol>
      {#each scenario.txs as t}
        <li><b>{t.id}</b> {txLabel(t)}{t.kind === "deposit" ? "（碰共享对象）" : ""}</li>
      {/each}
    </ol>
    <p class="pm-bal">初始余额：{#each people as p, i}{i ? "，" : ""}{p} {scenario.balances[p]}{/each}</p>
  </details>

  <label class="pm-cores">
    <span>CPU 核心数（1–{MAX_CORES}）</span>
    <input type="text" inputmode="numeric" value={coresText} oninput={(e) => (coresText = e.currentTarget.value)} aria-invalid={!!err} />
  </label>

  {#if err || !res}
    <p class="kb-error" role="alert">{err}</p>
  {:else}
    <div class="pm-models">
      {#each MODELS as m}
        {@const r = res[m.id]}
        <section class="pm-model">
          <h4>{m.name}<span>{m.who}</span></h4>
          <div class="pm-stats">
            <span>耗时 <b>{r.steps}</b> 步</span>
            <span>执行 <b>{scenario.txs.length + r.reexecutions}</b> 次{#if r.reexecutions}，其中<b class="redo">重做 {r.reexecutions}</b> 次{/if}</span>
            {#if m.id === "object"}
              <span>要等共识排序 <b>{r.consensusTxs}</b> 笔，其余 <b>{scenario.txs.length - (r.consensusTxs ?? 0)}</b> 笔只碰自己的对象</span>
            {/if}
          </div>
          <div class="pm-steps">
            {#each r.timeline as step, i}
              <div class="pm-step">
                <span class="pm-sn">{i + 1}</span>
                {#each step as it}
                  {@const t = byId.get(it.id)}
                  <span class="pm-tx" class:redo={it.redo} class:shared={t?.kind === "deposit"} title={t ? txLabel(t) : it.id}>{it.id}{it.redo ? "↻" : ""}</span>
                {/each}
              </div>
            {/each}
          </div>
        </section>
      {/each}
    </div>

    <div class="pm-final" class:ok={sameAll} role="status">
      {#if sameAll}
        ✓ 四种方式的最终余额完全相同：
      {:else}
        ✗ 最终余额不一致（这不应该发生）：
      {/if}
      {#each Object.entries(sortObj(res.serial.final)) as [k, v], i}{i ? "，" : ""}{k} {v}{/each}
    </div>
    <p class="pm-legend">
      每行是一个时间步，同一行里的交易同时执行。<span class="pm-tx redo">↻</span> = 第一次执行时读到的值过期了，作废重做；
      <span class="pm-tx shared">红框</span> = 碰到共享的{POOL}。每笔执行都算 1 步，不计调度和检查本身的开销。
    </p>
  {/if}
</div>

<style>
  .pm-presets { display: flex; flex-wrap: wrap; gap: 0.35em; }
  .pm-presets button { font-size: 0.82em; }
  .pm-hint { margin: 0.5em 0; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .pm-txs { font-size: 0.82em; color: var(--sl-color-gray-2); margin: 0.3em 0 0.6em; }
  .pm-txs summary { cursor: pointer; color: var(--sl-color-white); }
  .pm-txs ol { margin: 0.3em 0 0; padding-left: 1.6em; columns: 2 11em; }
  .pm-txs li b { font-family: var(--sl-font-mono); }
  .pm-bal { margin: 0.3em 0 0; overflow-wrap: anywhere; }
  .pm-cores { display: inline-flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .pm-cores input { width: 6em; font-family: var(--sl-font-mono); }
  .pm-models { display: grid; grid-template-columns: repeat(auto-fit, minmax(15em, 1fr)); gap: 0.6em; margin-top: 0.7em; }
  .pm-model { border: 1px solid var(--sl-color-gray-5); border-radius: 8px; padding: 0.5em 0.6em; background: var(--kb-surface); min-width: 0; }
  .pm-model h4 { margin: 0 0 0.3em; font-size: 0.92em; color: var(--sl-color-white); }
  .pm-model h4 span { display: block; font-weight: 400; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .pm-stats { display: flex; flex-direction: column; gap: 0.1em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .pm-stats b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .pm-stats b.redo { color: var(--kb-warn); }
  .pm-steps { margin-top: 0.4em; display: flex; flex-direction: column; gap: 0.2em; max-height: 16em; overflow-y: auto; }
  .pm-step { display: flex; flex-wrap: wrap; gap: 0.2em; align-items: center; }
  .pm-sn { font-family: var(--sl-font-mono); font-size: 0.72em; color: var(--sl-color-gray-3); width: 1.6em; text-align: right; margin-right: 0.2em; }
  .pm-tx { font-family: var(--sl-font-mono); font-size: 0.74em; padding: 0.05em 0.35em; border-radius: 4px; border: 1px solid var(--kb-def); background: color-mix(in srgb, var(--kb-def) 10%, transparent); color: var(--sl-color-white); }
  .pm-tx.shared { border-color: var(--kb-warn); }
  .pm-tx.redo { background: var(--kb-warn-bg); border-style: dashed; border-color: var(--kb-warn); }
  .pm-final { margin-top: 0.7em; padding: 0.45em 0.7em; border-radius: 6px; font-size: 0.84em; border-left: 3px solid var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white); overflow-wrap: anywhere; }
  .pm-final.ok { border-color: var(--kb-def); background: color-mix(in srgb, var(--kb-def) 8%, transparent); }
  .pm-legend { margin: 0.5em 0 0; font-size: 0.78em; color: var(--sl-color-gray-3); line-height: 1.8; }
</style>
