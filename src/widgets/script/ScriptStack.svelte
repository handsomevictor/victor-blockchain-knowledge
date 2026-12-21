<script lang="ts">
  import { SCENARIOS, trace, itemLabel, opLabel, type Phase, type Item } from "./script";

  let { group: initialGroup = "p2pkh" }: { group?: "p2pkh" | "p2sh" | "opreturn" } = $props();

  const GROUPS = [
    { id: "p2pkh", label: "P2PKH（1… 地址）" },
    { id: "p2sh", label: "P2SH 2-of-3 多签" },
    { id: "opreturn", label: "OP_RETURN" },
  ] as const;

  let group = $state<string>(initialGroup);
  let sid = $state(SCENARIOS.find((s) => s.group === initialGroup)!.id);
  let i = $state(0);

  const sc = $derived(SCENARIOS.find((s) => s.id === sid)!);
  const tr = $derived(trace(sc));
  const st = $derived(tr[Math.min(i, tr.length - 1)]);
  const last = $derived(i >= tr.length - 1);

  function pickGroup(g: string) {
    group = g;
    sid = SCENARIOS.find((s) => s.group === g)!.id;
    i = 0;
  }
  function pick(id: string) { sid = id; i = 0; }

  const rows = $derived.by(() => {
    const r: { phase: Phase; name: string; ops: typeof sc.unlock }[] = [
      { phase: "unlock", name: "解锁脚本（花钱的人给出）", ops: sc.unlock },
      { phase: "lock", name: "锁定脚本（写在这笔钱上的锁）", ops: sc.lock },
    ];
    if (sc.redeem) r.push({ phase: "redeem", name: "redeemScript 展开后（第二关）", ops: sc.redeem });
    return r;
  });
  const ORDER: Record<Phase, number> = { unlock: 0, lock: 1, redeem: 2 };
  function opState(phase: Phase, idx: number): "done" | "cur" | "todo" {
    const c = st.cur;
    if (c && c.phase === phase && c.idx === idx) return "cur";
    if (!c) return "todo";
    if (ORDER[phase] < ORDER[c.phase] || (phase === c.phase && idx < c.idx)) return "done";
    return "todo";
  }
  const tone = (it: Item) => it.kind === "bool" ? (it.v ? "t" : "f") : it.kind === "sig" ? "sig" : it.kind === "pub" ? "pub" : it.kind === "hash" ? "hash" : "";
</script>

<div class="ss">
  <div class="ss-row" role="group" aria-label="脚本类型">
    {#each GROUPS as g}
      <button type="button" aria-pressed={group === g.id} onclick={() => pickGroup(g.id)}>{g.label}</button>
    {/each}
  </div>
  <div class="ss-row" role="group" aria-label="场景">
    {#each SCENARIOS.filter((s) => s.group === group) as s}
      <button type="button" class="small" aria-pressed={sid === s.id} onclick={() => pick(s.id)}>{s.title}</button>
    {/each}
  </div>
  <p class="ss-desc">{sc.desc}</p>

  <div class="ss-main">
    <div class="ss-scripts">
      {#each rows as r}
        <div class="ss-script" class:dim={r.phase === "redeem" && st.phase !== "redeem"}>
          <div class="ss-name">{r.name}</div>
          <div class="ss-ops">
            {#each r.ops as o, k}
              <span class="op {opState(r.phase, k)}" class:push={o.name === "PUSH"}>{opLabel(o)}</span>
            {/each}
          </div>
        </div>
      {/each}
    </div>

    <div class="ss-stack" aria-label="栈">
      <div class="ss-name">栈（上面是栈顶）</div>
      {#if st.stack.length === 0}<div class="ss-empty">（空）</div>{/if}
      {#each [...st.stack].reverse() as it, k}
        <div class="cell {tone(it)}">{itemLabel(it)}{#if k === 0}<span class="top">栈顶</span>{/if}</div>
      {/each}
    </div>
  </div>

  <p class="ss-msg" class:ok={st.status === "ok"} class:bad={st.status === "fail"} aria-live="polite">{st.msg}</p>

  <div class="ss-row ss-nav">
    <button type="button" onclick={() => (i = 0)} disabled={i === 0}>⟲ 从头</button>
    <button type="button" onclick={() => (i = Math.max(0, i - 1))} disabled={i === 0}>← 上一步</button>
    <button type="button" class="next" onclick={() => (i = Math.min(tr.length - 1, i + 1))} disabled={last}>下一步 →</button>
    <button type="button" onclick={() => (i = tr.length - 1)} disabled={last}>执行到底</button>
    <span class="ss-count">第 {Math.min(i, tr.length - 1)} / {tr.length - 1} 步</span>
  </div>
</div>

<style>
  .ss-row { display: flex; flex-wrap: wrap; gap: 0.4em; margin-bottom: 0.5em; align-items: center; }
  .ss-row button.small { font-size: 0.82em; }
  .ss-desc { margin: 0.1em 0 0.7em; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .ss-main { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 0.9em; }
  @media (max-width: 40rem) { .ss-main { grid-template-columns: minmax(0, 1fr); } }
  .ss-script { margin-bottom: 0.7em; }
  .ss-script.dim { opacity: 0.55; }
  .ss-name { font-size: 0.78em; color: var(--sl-color-gray-3); margin-bottom: 0.25em; }
  .ss-ops { display: flex; flex-wrap: wrap; gap: 0.3em; }
  .op { padding: 0.15em 0.45em; border-radius: 5px; border: 1px solid var(--sl-color-gray-5); font-family: var(--sl-font-mono); font-size: 0.8em; color: var(--sl-color-white); background: var(--kb-surface); overflow-wrap: anywhere; }
  .op.push { color: var(--sl-color-gray-1); }
  .op.done { opacity: 0.45; }
  .op.cur { border-color: var(--kb-chain); box-shadow: 0 0 0 1.5px var(--kb-chain); }
  .ss-stack { display: flex; flex-direction: column; gap: 0.3em; padding: 0.5em 0.6em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); min-height: 7em; }
  .ss-empty { color: var(--sl-color-gray-3); font-size: 0.85em; }
  .cell { position: relative; padding: 0.25em 0.5em; border-radius: 5px; border: 1.5px solid var(--sl-color-gray-4); font-family: var(--sl-font-mono); font-size: 0.85em; color: var(--sl-color-white); background: var(--sl-color-black); overflow-wrap: anywhere; }
  .cell .top { float: right; font-family: var(--sl-font); font-size: 0.75em; color: var(--sl-color-gray-3); margin-left: 0.5em; }
  .cell.sig { border-color: var(--kb-chain); }
  .cell.pub { border-color: var(--kb-def); }
  .cell.hash { border-style: dashed; }
  .cell.t { border-color: var(--kb-def); background: var(--kb-def-bg); }
  .cell.f { border-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .ss-msg { margin: 0.8em 0 0.6em; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.88em; color: var(--sl-color-white); min-height: 3.2em; }
  .ss-msg.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .ss-msg.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .ss-nav button:disabled { opacity: 0.45; cursor: default; }
  .ss-nav .next { border-color: var(--kb-chain); }
  .ss-count { font-size: 0.82em; color: var(--sl-color-gray-3); }
</style>
