<script lang="ts">
  import { TOY, pub, ecdsaSign, recoverFromReuse, parseScalar, parseInt0 } from "./toysig";
  import type { Pt } from "../ecfield/ecfield";

  // nonce 重用攻击，只在 F₉₇ 玩具曲线上演示（群的大小 79）。
  const n = TOY.n;
  const fmt = (P: Pt) => (P ? `(${P.x}, ${P.y})` : "O");

  let dIn = $state("11");
  let k1In = $state("7");
  let k2In = $state("7");
  let z1In = $state("30");
  let z2In = $state("50");
  let shown = $state(0); // 攻击者已经走到第几步（0–4）

  const dP = $derived(parseScalar(dIn, n, "私钥 d："));
  const k1P = $derived(parseScalar(k1In, n, "第 1 次的 k："));
  const k2P = $derived(parseScalar(k2In, n, "第 2 次的 k："));
  const z1P = $derived(parseInt0(z1In, n, "消息 1 的哈希 z₁："));
  const z2P = $derived(parseInt0(z2In, n, "消息 2 的哈希 z₂："));
  const errs = $derived([dP, k1P, k2P, z1P, z2P].filter((x) => !x.ok).map((x) => (x.ok ? "" : x.msg)));

  const s1 = $derived(dP.ok && k1P.ok && z1P.ok ? ecdsaSign(dP.value, k1P.value, z1P.value) : null);
  const s2 = $derived(dP.ok && k2P.ok && z2P.ok ? ecdsaSign(dP.value, k2P.value, z2P.value) : null);
  const P = $derived(dP.ok ? pub(dP.value) : null);
  // 两个 k 的关系：相同 / 互为相反数（R 的 x 坐标相同）/ 无关
  const kRel = $derived(k1P.ok && k2P.ok ? (k1P.value === k2P.value ? "same" : (k1P.value + k2P.value) % n === 0n ? "neg" : "diff") : null);
  const sameR = $derived(!!s1?.ok && !!s2?.ok && s1.r === s2.r);
  const atk = $derived(s1?.ok && s2?.ok && sameR ? recoverFromReuse(s1.r, s1.z, s1.s, s2.z, s2.s) : null);
  const check = $derived(atk?.ok ? pub(atk.d) : null);
  const cracked = $derived(!!atk?.ok && !!check && !!P && check.x === P.x && check.y === P.y);

  // 任何输入一变，攻击从头开始
  $effect(() => { void dIn; void k1In; void k2In; void z1In; void z2In; shown = 0; });

  function newKey() { dIn = String(1 + Math.floor(Math.random() * 78)); }
  function newK() { const k = String(1 + Math.floor(Math.random() * 78)); k1In = k; k2In = k; }
</script>

<div class="nr">
  <p class="nr-note">只在玩具曲线（𝔽₉₇，群的大小 79）上演示。左边的东西只有签名者知道；右边是任何人都能在链上看到的。</p>

  <div class="nr-cols">
    <section class="nr-card secret" aria-label="签名者的秘密">
      <h4>🔒 只有签名者知道</h4>
      <div class="nr-in">
        <label><span>私钥 d</span><input type="text" inputmode="numeric" bind:value={dIn} aria-label="私钥 d" /></label>
        <button type="button" onclick={newKey}>随机换私钥</button>
      </div>
      <div class="nr-in">
        <label><span>第 1 次的 k</span><input type="text" inputmode="numeric" bind:value={k1In} aria-label="第 1 次签名的随机数 k" /></label>
        <label><span>第 2 次的 k</span><input type="text" inputmode="numeric" bind:value={k2In} aria-label="第 2 次签名的随机数 k" /></label>
        <button type="button" onclick={newK}>随机换 k（两次相同）</button>
      </div>
      {#if kRel}<p class="nr-k">{kRel === "same" ? "⚠ 两次用了同一个 k：这正是 PS3 和 2013 年安卓钱包犯的错。" : kRel === "neg" ? "⚠ 两个 k 不同，但恰好互为相反数（第 2 次 = 79 − 第 1 次）：两个 R 的 x 坐标相同，r 也相同。真实曲线上这种巧合的概率约 2⁻²⁵⁶。" : "两次用了不同的 k：这才是正确做法。"}</p>{/if}
    </section>

    <section class="nr-card" aria-label="公开信息">
      <h4>🌐 链上公开</h4>
      <div class="nr-in">
        <label><span>消息 1 的哈希 z₁</span><input type="text" inputmode="numeric" bind:value={z1In} aria-label="消息 1 的哈希" /></label>
        <label><span>消息 2 的哈希 z₂</span><input type="text" inputmode="numeric" bind:value={z2In} aria-label="消息 2 的哈希" /></label>
      </div>
      {#if P}<p class="nr-mono">公钥 P = {fmt(P)}</p>{/if}
      {#if s1?.ok}<p class="nr-mono">签名 1：(r, s₁) = (<b class:hit={sameR}>{s1.r}</b>, {s1.s})</p>{/if}
      {#if s2?.ok}<p class="nr-mono">签名 2：(r, s₂) = (<b class:hit={sameR}>{s2.r}</b>, {s2.s})</p>{/if}
      {#if s1 && !s1.ok}<p class="kb-error" role="alert">签名 1：{s1.reason}</p>{/if}
      {#if s2 && !s2.ok}<p class="kb-error" role="alert">签名 2：{s2.reason}</p>{/if}
    </section>
  </div>

  {#each errs as e}<p class="kb-error" role="alert">{e}</p>{/each}

  {#if s1?.ok && s2?.ok}
    <section class="nr-attack" aria-label="攻击者的计算" aria-live="polite">
      <h4>🕵 攻击者（只看右边）</h4>
      {#if !sameR}
        <p>两个签名的 r 不同（{s1.r} ≠ {s2.r}），说明两次用了不同的 k。两个方程里有三个未知数（k₁、k₂、d），解不出来。<b>攻击失败。</b></p>
      {:else if atk && !atk.ok}
        <p>两个签名的 r 相同，k 确实重复了。但是：{atk.reason}。</p>
      {:else if atk?.ok}
        <p>两个签名的 r 一样都是 <b>{s1.r}</b> ⇒ 很可能用了同一个 k（先假设如此）。于是有两个方程、两个未知数（k 和 d）：</p>
        <p class="nr-mono nr-eq">s₁·k ≡ z₁ + r·d，s₂·k ≡ z₂ + r·d （mod 79）</p>
        <ol class="nr-steps">
          {#if shown >= 1}
            <li>两式相减，d 消掉了：(s₁ − s₂)·k ≡ z₁ − z₂<br />
              z₁ − z₂ ≡ {s1.z} − {s2.z} ≡ <b>{atk.dz}</b>，s₁ − s₂ ≡ {s1.s} − {s2.s} ≡ <b>{atk.ds}</b></li>
          {/if}
          {#if shown >= 2}
            <li>除以 (s₁ − s₂)，也就是乘它的模逆元：{atk.ds}⁻¹ ≡ {atk.dsInv}<br />
              k ≡ {atk.dz} × {atk.dsInv} mod 79 = <b>{atk.k}</b></li>
          {/if}
          {#if shown >= 3}
            <li>代回第一个方程：d ≡ (s₁·k − z₁) · r⁻¹，其中 r⁻¹ = {s1.r}⁻¹ ≡ {atk.rInv}<br />
              d ≡ ({s1.s} × {atk.k} − {s1.z}) × {atk.rInv} mod 79 = <b>{atk.d}</b></li>
          {/if}
          {#if shown >= 4}
            <li class:ok={cracked}>核对：{atk.d}G = {fmt(check)} {cracked ? "= 公钥 P ✓" : "≠ P"}</li>
          {/if}
        </ol>
        {#if shown < 4}
          <div class="nr-btns">
            <button type="button" onclick={() => (shown += 1)}>下一步</button>
            <button type="button" onclick={() => (shown = 4)}>全部显示</button>
          </div>
        {:else}
          <p class="nr-res" class:bad={cracked}>{cracked ? `私钥被算出来了：d = ${atk.d}。攻击者现在可以用它签任何交易，把钱全部转走。` : "算出的数和公钥对不上：“同一个 k”的假设不成立。两次的 k 其实不同，只是第 2 次的 k 恰好等于 79 − 第 1 次的 k，两个 R 互为相反点、x 坐标一样，所以 r 也一样。真实的攻击者会把 s₂ 换成 79 − s₂ 再算一次，照样能解出私钥。"}</p>
          <button type="button" onclick={() => (shown = 0)}>重来</button>
        {/if}
      {/if}
    </section>
  {/if}
</div>

<style>
  .nr-note { margin: 0 0 0.7em; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .nr-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.9em; }
  @media (max-width: 50rem) { .nr-cols { grid-template-columns: minmax(0, 1fr); } }
  .nr-card, .nr-attack { min-width: 0; padding: 0.6em 0.8em 0.8em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .nr-card.secret { border-style: dashed; }
  .nr-attack { margin-top: 0.9em; border-color: var(--kb-chain); }
  h4 { margin: 0 0 0.4em; font-size: 0.95em; color: var(--sl-color-white); }
  .nr-in { display: flex; flex-wrap: wrap; gap: 0.5em; align-items: flex-end; margin-top: 0.45em; }
  .nr-in label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .nr-in input { width: 5.5em; font-family: var(--sl-font-mono); }
  .nr-in button, .nr-btns button { font-size: 0.82em; }
  .nr-k { margin: 0.5em 0 0; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .nr-mono { margin: 0.35em 0 0; font-family: var(--sl-font-mono); font-size: 0.88em; color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .nr-mono b.hit { color: var(--kb-warn); text-decoration: underline; text-underline-offset: 3px; }
  .nr-eq { color: var(--sl-color-white); }
  .nr-attack p { font-size: 0.9em; margin: 0.4em 0 0; color: var(--sl-color-gray-1); }
  .nr-attack p b { color: var(--kb-chain); }
  .nr-steps { margin: 0.6em 0 0; padding-left: 1.3em; font-size: 0.86em; font-family: var(--sl-font-mono); color: var(--sl-color-gray-1); overflow-wrap: anywhere; }
  .nr-steps li { margin: 0.35em 0; }
  .nr-steps b { color: var(--kb-chain); }
  .nr-steps li.ok { color: var(--sl-color-white); }
  .nr-btns { display: flex; gap: 0.5em; margin-top: 0.6em; }
  .nr-res { padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); }
  .nr-res.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white) !important; }
  .nr-attack > button { margin-top: 0.6em; font-size: 0.82em; }
</style>
