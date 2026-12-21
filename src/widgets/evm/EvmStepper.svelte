<script lang="ts">
  import { PROGRAMS, runTx, validateGasLimit, bytecodeHex, instrSize, fmtWord, OPCODES, WORD, INTRINSIC_GAS, type Instr } from "./evm";

  let pid = $state("counter0");
  let gasText = $state(String(PROGRAMS[0].defaultGas));
  let i = $state(0);

  const prog = $derived(PROGRAMS.find((p) => p.id === pid)!);
  const parsed = $derived(validateGasLimit(gasText));
  const tx = $derived(parsed.ok ? runTx(prog, parsed.value) : null);
  const steps = $derived(tx ? tx.steps : []);
  const st = $derived(steps.length ? steps[Math.min(i, steps.length - 1)] : null);
  const last = $derived(i >= steps.length - 1);
  const done = $derived(st ? ["stopped", "reverted", "oog", "error"].includes(st.status) : false);
  const gasUsedSoFar = $derived(st && parsed.ok ? parsed.value - st.gasLeft : 0);

  // 每条指令的起始 PC
  const pcs = $derived.by(() => {
    const out: number[] = [];
    let pc = 0;
    for (const c of prog.code) { out.push(pc); pc += instrSize(c); }
    return out;
  });
  const hex2 = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  const insHex = (c: Instr) => hex2(OPCODES[c.op]) + (c.op === "PUSH1" ? " " + hex2(c.arg ?? 0) : "");
  const insText = (c: Instr) => (c.op === "PUSH1" ? `PUSH1 ${c.arg}` : c.op);

  function pick(id: string) {
    pid = id;
    gasText = String(PROGRAMS.find((p) => p.id === id)!.defaultGas);
    i = 0;
  }
  function setGas(v: string) { gasText = v; i = 0; }
  const fmt = (n: number) => n.toLocaleString("en-US");

  // 内存按 32 字节一行显示（十六进制）
  const memRows = $derived.by(() => {
    if (!st) return [];
    const rows: string[] = [];
    for (let r = 0; r < st.memory.length; r += WORD) rows.push(st.memory.slice(r, r + WORD).map(hex2).join(""));
    return rows;
  });
  const storageRows = $derived(st ? [...st.storage.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)) : []);
  const origOf = (k: bigint) => prog.storage.find((e) => e[0] === k)?.[1] ?? 0n;
  const statusText: Record<string, string> = { ready: "准备", running: "执行中", stopped: "成功", reverted: "已回滚（REVERT）", oog: "gas 耗尽，已回滚", error: "出错" };
</script>

<div class="ev">
  <div class="ev-row" role="group" aria-label="选择程序">
    {#each PROGRAMS as p}
      <button type="button" class="small" aria-pressed={pid === p.id} onclick={() => pick(p.id)}>{p.title}</button>
    {/each}
  </div>
  <p class="ev-desc">{prog.desc}</p>
  <p class="ev-code">字节码：<code>0x{bytecodeHex(prog.code)}</code>（{bytecodeHex(prog.code).length / 2} 字节）</p>

  <div class="ev-row ev-gas">
    <label>交易的 gas limit
      <input type="text" inputmode="numeric" value={gasText} oninput={(e) => setGas(e.currentTarget.value)} aria-invalid={!parsed.ok} />
    </label>
    <button type="button" class="small" onclick={() => setGas("50000")}>50,000（够用）</button>
    <button type="button" class="small" onclick={() => setGas("30000")}>30,000（偏紧）</button>
  </div>

  {#if !parsed.ok}
    <p class="kb-error" role="alert">{parsed.error}</p>
  {:else if st && tx}
    <div class="ev-main">
      <div class="ev-prog" aria-label="程序">
        <div class="ev-name">程序（PC = 指令在字节码里的位置）</div>
        <ol class="ev-ops">
          {#each prog.code as c, k}
            <li class:cur={st.idx === k} class:done={st.idx > k} class:fail={st.idx === k && (st.status === "oog" || st.status === "error")}>
              <span class="pc">{pcs[k]}</span><span class="hx">{insHex(c)}</span><span class="mn">{insText(c)}</span>
            </li>
          {/each}
        </ol>
      </div>

      <div class="ev-side">
        <div class="ev-box">
          <div class="ev-name">栈（上面是栈顶）</div>
          {#if st.stack.length === 0}<div class="ev-empty">（空）</div>{/if}
          {#each [...st.stack].reverse() as v, k}
            <div class="cell">{fmtWord(v)}{#if k === 0}<span class="top">栈顶</span>{/if}</div>
          {/each}
        </div>
        <div class="ev-box">
          <div class="ev-name">内存（临时，交易结束就丢）</div>
          {#if memRows.length === 0}<div class="ev-empty">（空）</div>{/if}
          {#each memRows as r}<div class="mem">{r}</div>{/each}
        </div>
        <div class="ev-box">
          <div class="ev-name">存储（永久，写在链上）</div>
          {#if storageRows.length === 0}<div class="ev-empty">（全是 0）</div>{/if}
          {#each storageRows as [k, v]}
            <div class="cell" class:changed={v !== origOf(k)}>槽 {k}：{fmtWord(v)}{#if v !== origOf(k)}<span class="top">原来 {fmtWord(origOf(k))}</span>{/if}</div>
          {/each}
        </div>
      </div>
    </div>

    <div class="ev-meter" aria-label="gas 用量">
      <div class="bar"><span class="fill" class:bad={st.status === "oog"} style={`width:${Math.min(100, (gasUsedSoFar / parsed.value) * 100)}%`}></span></div>
      <div class="ev-nums">
        <span>已用 <b>{fmt(gasUsedSoFar)}</b> / {fmt(parsed.value)}（含基础费 {fmt(INTRINSIC_GAS)}）</span>
        <span>剩余 <b>{fmt(st.gasLeft)}</b></span>
        <span>这一步 <b>{fmt(st.cost)}</b></span>
      </div>
    </div>

    <p class="ev-msg" class:ok={st.status === "stopped"} class:bad={st.status === "oog" || st.status === "reverted" || st.status === "error"} aria-live="polite">
      <span class="tag">{statusText[st.status]}</span>{st.msg}
      {#if done}
        <br />整笔交易扣 gas：<b>{fmt(tx.totalGas)}</b>{st.status === "oog" ? "（= gas limit，全部扣光）" : `（退回 ${fmt(parsed.value - tx.totalGas)}）`}。
      {/if}
    </p>

    <div class="ev-row ev-nav">
      <button type="button" onclick={() => (i = 0)} disabled={i === 0}>⟲ 从头</button>
      <button type="button" onclick={() => (i = Math.max(0, i - 1))} disabled={i === 0}>← 上一步</button>
      <button type="button" class="next" onclick={() => (i = Math.min(steps.length - 1, i + 1))} disabled={last}>下一步 →</button>
      <button type="button" onclick={() => (i = steps.length - 1)} disabled={last}>执行到底</button>
      <span class="ev-count">第 {Math.min(i, steps.length - 1)} / {steps.length - 1} 步</span>
    </div>
  {/if}
</div>

<style>
  .ev-row { display: flex; flex-wrap: wrap; gap: 0.4em; margin-bottom: 0.5em; align-items: center; }
  .ev-row button.small { font-size: 0.82em; }
  .ev-desc { margin: 0.1em 0 0.3em; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .ev-code { margin: 0 0 0.6em; font-size: 0.82em; color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
  .ev-gas label { display: flex; align-items: center; gap: 0.4em; font-size: 0.85em; color: var(--sl-color-gray-2); }
  .ev-gas input { width: 7.5em; font-family: var(--sl-font-mono); }
  .ev-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 0.9em; margin-top: 0.4em; }
  @media (max-width: 40rem) { .ev-main { grid-template-columns: minmax(0, 1fr); } }
  .ev-name { font-size: 0.78em; color: var(--sl-color-gray-3); margin-bottom: 0.25em; }
  .ev-ops { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.2em; }
  .ev-ops li { margin: 0; display: grid; grid-template-columns: 2em 3.6em 1fr; gap: 0.4em; padding: 0.15em 0.45em; border-radius: 5px; border: 1px solid var(--sl-color-gray-5); font-family: var(--sl-font-mono); font-size: 0.82em; color: var(--sl-color-white); background: var(--kb-surface); }
  .ev-ops li.done { opacity: 0.45; }
  .ev-ops li.cur { border-color: var(--kb-chain); box-shadow: 0 0 0 1.5px var(--kb-chain); }
  .ev-ops li.fail { border-color: var(--kb-warn); box-shadow: 0 0 0 1.5px var(--kb-warn); }
  .pc { color: var(--sl-color-gray-3); }
  .hx { color: var(--kb-def); }
  .ev-side { display: flex; flex-direction: column; gap: 0.5em; }
  .ev-box { padding: 0.45em 0.6em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); display: flex; flex-direction: column; gap: 0.25em; }
  .ev-empty { color: var(--sl-color-gray-3); font-size: 0.82em; }
  .cell { padding: 0.2em 0.5em; border-radius: 5px; border: 1.5px solid var(--sl-color-gray-4); font-family: var(--sl-font-mono); font-size: 0.82em; color: var(--sl-color-white); background: var(--sl-color-black); overflow-wrap: anywhere; }
  .cell.changed { border-color: var(--kb-chain); }
  .cell .top { float: right; font-family: var(--sl-font); font-size: 0.78em; color: var(--sl-color-gray-3); margin-left: 0.5em; }
  .mem { font-family: var(--sl-font-mono); font-size: 0.72em; color: var(--sl-color-gray-2); overflow-wrap: anywhere; word-break: break-all; }
  .ev-meter { margin-top: 0.8em; }
  .bar { height: 0.6em; border-radius: 4px; background: var(--kb-surface-2); overflow: hidden; border: 1px solid var(--sl-color-gray-5); }
  .fill { display: block; height: 100%; background: var(--kb-chain); transition: width 0.25s; }
  .fill.bad { background: var(--kb-warn); }
  @media (prefers-reduced-motion: reduce) { .fill { transition: none; } }
  .ev-nums { display: flex; flex-wrap: wrap; gap: 0.2em 1em; margin-top: 0.3em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .ev-nums b { font-family: var(--sl-font-mono); color: var(--sl-color-white); }
  .ev-msg { margin: 0.7em 0 0.6em; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.88em; color: var(--sl-color-white); min-height: 3.2em; }
  .ev-msg .tag { display: inline-block; margin-right: 0.5em; font-size: 0.85em; color: var(--sl-color-gray-3); }
  .ev-msg.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .ev-msg.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .ev-msg b { font-family: var(--sl-font-mono); }
  .ev-nav button:disabled { opacity: 0.45; cursor: default; }
  .ev-nav .next { border-color: var(--kb-chain); }
  .ev-count { font-size: 0.82em; color: var(--sl-color-gray-3); }
</style>
