<script lang="ts">
  import { CARDS, CHOICES, grade, summary, type Choice } from "./popupquiz";
  let i = $state(0), picks = $state<Record<string, Choice>>({});
  const c = $derived(CARDS[i]);
  const g = $derived(picks[c.id] ? grade(c, picks[c.id]) : null);
  const s = $derived(summary(picks));
  const keys = Object.keys(CHOICES) as Choice[];
  const mark = (id: string) => { const card = CARDS.find((x) => x.id === id)!; if (!picks[id]) return ""; const r = grade(card, picks[id]); return r.ok ? "ok" : r.risky ? "bad" : "mid"; };
  const word: Record<string, string> = { "": "未做", ok: "对", bad: "危险", mid: "偏谨慎" };
  function again() { picks = {}; i = 0; }
</script>

<div class="pq">
  <div class="nav" role="group" aria-label="选题">
    {#each CARDS as card, k}<button type="button" class={mark(card.id)} aria-current={k === i ? "step" : undefined} aria-label={`第 ${k + 1} 题，${word[mark(card.id)]}`} onclick={() => (i = k)}>{k + 1}</button>{/each}
  </div>
  <p class="pg"><b>第 {i + 1} 题。</b>{c.page}</p>
  <div class="pop">
    <div class="bar">钱包弹窗（虚构）</div>
    <dl>
      {#each c.rows as [k, v]}<div class:hit={g && k === c.clue}><dt>{k}</dt><dd>{v}</dd></div>{/each}
    </dl>
    <div class="btns">
      {#each keys as k}<button type="button" class={k} disabled={!!g} aria-pressed={picks[c.id] === k} onclick={() => (picks[c.id] = k)}>{CHOICES[k]}</button>{/each}
    </div>
  </div>
  <div aria-live="polite">
    {#if g}
      <div class={`ans ${mark(c.id)}`}><b>{g.head}</b><p>关键一行：“{c.clue}”。{c.why}</p></div>
    {/if}
  </div>
  <div class="ft">
    <button type="button" disabled={i === 0} onclick={() => (i -= 1)}>上一题</button>
    <button type="button" disabled={i === CARDS.length - 1} onclick={() => (i += 1)}>下一题</button>
    <button type="button" disabled={!s.answered} onclick={again}>重新来</button>
  </div>
  <p class="sum" class:end={s.done} aria-live="polite">{s.text}</p>
</div>

<style>
  .pq p { margin: 0; }
  .nav { display: flex; flex-wrap: wrap; gap: 0.3em; margin-bottom: 0.7em; }
  .nav button { min-width: 2.1em; padding: 0.2em 0.3em; font-size: 0.82em; border: 1px solid var(--sl-color-gray-4); border-radius: 5px; background: var(--kb-surface); color: var(--sl-color-gray-1); cursor: pointer; }
  .nav button[aria-current] { outline: 2px solid var(--kb-chain); outline-offset: 1px; color: var(--sl-color-white); }
  .nav .ok { border-color: var(--kb-def); color: var(--kb-def); }
  .nav .bad { border-color: var(--kb-warn); color: var(--kb-warn); }
  .nav .mid { border-color: var(--kb-chain); color: var(--kb-chain); }
  .pg { font-size: 0.92em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .pg b { color: var(--sl-color-white); }
  .pop { max-width: 30em; margin: 0.8em auto; border: 1px solid var(--sl-color-gray-4); border-radius: 10px; background: var(--kb-surface); overflow: hidden; }
  .bar { padding: 0.35em 0.9em; font-size: 0.78em; color: var(--sl-color-gray-3); background: var(--kb-surface-2); }
  .pop dl { margin: 0; padding: 0.4em 0.9em; font-size: 0.88em; line-height: 1.6; }
  .pop dl div { display: grid; grid-template-columns: 6.6em minmax(0, 1fr); gap: 0.6em; padding: 0.3em 0.35em; margin: 0; border-bottom: 1px solid var(--sl-color-gray-5); }
  .pop dl div:last-child { border-bottom: 0; }
  .pop dl .hit { background: var(--kb-def-bg); outline: 1px solid var(--kb-def); border-radius: 4px; }
  .pop dt { color: var(--sl-color-gray-3); margin: 0; }
  .pop dd { margin: 0; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5em; padding: 0.6em 0.9em 0.8em; }
  .pq .btns button, .pq .ft button { padding: 0.45em 0.4em; font-size: 0.88em; border: 1px solid var(--sl-color-gray-4); border-radius: 6px; background: var(--sl-color-black); color: var(--sl-color-white); cursor: pointer; }
  .pq button:disabled { cursor: default; color: var(--sl-color-gray-3); }
  .pq .btns button[aria-pressed="true"] { border-color: var(--kb-chain); color: var(--sl-color-white); box-shadow: inset 0 0 0 1px var(--kb-chain); }
  .ans { padding: 0.5em 0.75em; border-left: 3px solid var(--kb-def); background: var(--kb-surface); font-size: 0.9em; line-height: 1.75; color: var(--sl-color-gray-1); }
  .ans.bad { border-color: var(--kb-warn); }
  .ans.mid { border-color: var(--kb-chain); }
  .ans b { display: block; color: var(--sl-color-white); }
  .ft { display: flex; gap: 0.5em; margin: 0.8em 0 0.5em; }
  .sum { font-size: 0.86em; line-height: 1.7; color: var(--sl-color-gray-2); }
  .pq .sum.end { padding: 0.5em 0.75em; border: 1px solid var(--kb-chain); border-radius: 6px; color: var(--sl-color-white); }
</style>
