<script lang="ts">
  import { UPGRADES, TAGS, byTag, type TagId } from "./upgrades";

  let tag = $state<TagId | "all">("all");
  let open = $state<string | null>("London");

  const list = $derived(byTag(tag));
  const label = (id: TagId) => TAGS.find((t) => t.id === id)!.label;
  const year = (d: string | null) => (d ? d.slice(0, 4) : "待定");
  const toggle = (name: string) => (open = open === name ? null : name);
</script>

<div class="ut">
  <div class="ut-row" role="group" aria-label="按主题筛选">
    <button type="button" class="small" aria-pressed={tag === "all"} onclick={() => (tag = "all")}>全部</button>
    {#each TAGS as t}
      <button type="button" class="small" aria-pressed={tag === t.id} onclick={() => (tag = t.id)}>{t.label}</button>
    {/each}
  </div>

  <ol class="ut-list">
    {#each list as u (u.name)}
      <li class:planned={u.status === "planned"} class:open={open === u.name}>
        <button type="button" class="ut-head" aria-expanded={open === u.name} onclick={() => toggle(u.name)}>
          <span class="ut-date">{u.date ?? "未激活"}</span>
          <span class="ut-title">{u.name}</span>
          <span class="ut-tags">{#each u.tags as t}<span class="chip">{label(t)}</span>{/each}</span>
        </button>
        {#if open === u.name}
          <div class="ut-body">
            <div class="ut-k">改了什么</div>
            <ul>{#each u.what as w}<li>{w}</li>{/each}</ul>
            <div class="ut-k">为什么</div>
            <p>{u.why}</p>
            {#if u.note}<p class="ut-note">{u.note}</p>{/if}
            {#if u.eips.length}<p class="ut-eips">主要提案：{u.eips.join("、")}</p>{/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  <p class="ut-foot">共 {list.length} 项（{year(list[0]?.date ?? null)} 起）。点击任一行展开。日期为主网激活日（UTC）；“未激活”的计划截至 2026-12。</p>
</div>

<style>
  .ut-row { display: flex; flex-wrap: wrap; gap: 0.35em; margin-bottom: 0.6em; }
  .ut-row button.small { font-size: 0.8em; }
  .ut-list { list-style: none; margin: 0; padding: 0 0 0 0.9em; border-left: 2px solid var(--sl-color-gray-5); display: flex; flex-direction: column; gap: 0.35em; }
  .ut-list > li { position: relative; margin: 0; }
  .ut-list > li::before { content: ""; position: absolute; left: calc(-0.9em - 6px); top: 0.75em; width: 10px; height: 10px; border-radius: 50%; background: var(--kb-chain); border: 2px solid var(--sl-color-black); }
  .ut-list > li.planned::before { background: var(--sl-color-black); border: 2px dashed var(--kb-chain); }
  .ut-head { width: 100%; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2em 0.7em; text-align: left; padding: 0.35em 0.55em; border-radius: 6px; border: 1px solid var(--sl-color-gray-5); background: var(--kb-surface); color: var(--sl-color-white); cursor: pointer; font: inherit; }
  li.open .ut-head { border-color: var(--kb-chain); }
  li.planned .ut-head { border-style: dashed; }
  .ut-date { font-family: var(--sl-font-mono); font-size: 0.8em; color: var(--sl-color-gray-3); min-width: 6.2em; }
  .ut-title { font-weight: 600; font-size: 0.92em; }
  .ut-tags { display: flex; flex-wrap: wrap; gap: 0.25em; margin-left: auto; }
  .chip { font-size: 0.7em; padding: 0.05em 0.45em; border-radius: 999px; border: 1px solid var(--sl-color-gray-4); color: var(--sl-color-gray-2); }
  .ut-body { padding: 0.4em 0.7em 0.2em; font-size: 0.88em; color: var(--sl-color-gray-2); }
  .ut-body ul { margin: 0.1em 0 0.4em; padding-left: 1.2em; }
  .ut-body li { margin: 0.15em 0; }
  .ut-body p { margin: 0.1em 0 0.4em; }
  .ut-k { font-size: 0.8em; color: var(--kb-chain); margin-top: 0.3em; }
  .ut-note { border-left: 2px solid var(--kb-def); padding-left: 0.5em; }
  .ut-eips { font-size: 0.85em; color: var(--sl-color-gray-3); overflow-wrap: anywhere; }
  .ut-foot { margin: 0.6em 0 0; font-size: 0.8em; color: var(--sl-color-gray-3); }
</style>
