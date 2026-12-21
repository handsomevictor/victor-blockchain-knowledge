<script lang="ts">
  import { TOY, toyHash, pub, ecdsaSign, ecdsaVerify, schnorrSign, schnorrVerify, parseScalar, parseInt0 } from "./toysig";
  import type { Pt } from "../ecfield/ecfield";

  // 玩具签名实验室：F₉₇ 上的 y² = x³ + 7，G = (1, 28)，群的大小 n = 79。
  let { mode = "ecdsa" }: { mode?: "ecdsa" | "schnorr" } = $props();
  const n = TOY.n;
  const N1 = Number(n) - 1;
  const fmt = (P: Pt) => (P ? `(${P.x}, ${P.y})` : "O（无穷远点）");

  // ── 签名方（默认值就是正文 6.2、6.3 节的例子） ──
  const D0 = 11n, K0 = mode === "ecdsa" ? 7n : 5n, Z0 = 30n, MSG0 = "Alice 付给 Bob 3 枚币";
  let dIn = $state(String(D0));
  let kIn = $state(String(K0));
  let zIn = $state(String(Z0)); // ECDSA：消息哈希 z（0–78）
  let phrase = $state(MSG0);
  let msg = $state(MSG0); // Schnorr：消息原文

  const dP = $derived(parseScalar(dIn, n, "私钥 d："));
  const kP = $derived(parseScalar(kIn, n, "随机数 k："));
  const zP = $derived(parseInt0(zIn, n, "消息哈希 z："));
  const inputErr = $derived([dP, kP, ...(mode === "ecdsa" ? [zP] : [])].filter((x) => !x.ok).map((x) => (x.ok ? "" : x.msg)));

  const es = $derived(mode === "ecdsa" && dP.ok && kP.ok && zP.ok ? ecdsaSign(dP.value, kP.value, zP.value) : null);
  const ss = $derived(mode === "schnorr" && dP.ok && kP.ok ? schnorrSign(dP.value, kP.value, msg) : null);
  const P = $derived(dP.ok ? pub(dP.value) : null);

  // ── 验证方收到的东西（可以改） ──
  // 初始值直接取默认签名（不等 $effect），避免首次渲染时出现空输入和错误提示
  const init = (() => {
    if (mode === "ecdsa") { const t = ecdsaSign(D0, K0, Z0); return t.ok ? { z: String(t.z), r: String(t.r), s: String(t.s), m: "" } : null; }
    const t = schnorrSign(D0, K0, MSG0);
    return t.ok ? { z: "", r: "", s: String(t.s), m: MSG0 } : null;
  })();
  let rzIn = $state(init?.z ?? ""), rrIn = $state(init?.r ?? ""), rsIn = $state(init?.s ?? ""), rmsg = $state(init?.m ?? "");
  function sync() {
    if (es?.ok) { rzIn = String(es.z); rrIn = String(es.r); rsIn = String(es.s); }
    if (ss?.ok) { rmsg = msg; rsIn = String(ss.s); }
  }
  // 签名一变，验证方收到的内容跟着同步（之后读者可以再改）
  $effect(() => { void es; void ss; sync(); });

  const vz = $derived(parseInt0(rzIn, n, "收到的 z："));
  const vr = $derived(parseScalar(rrIn, n, "收到的 r："));
  const vs = $derived(parseScalar(rsIn, n, "收到的 s："));
  const verErr = $derived(
    (mode === "ecdsa" ? [vz, vr, vs] : [vs]).filter((x) => !x.ok).map((x) => (x.ok ? "" : x.msg)),
  );
  const ev = $derived(mode === "ecdsa" && es?.ok && vz.ok && vr.ok && vs.ok ? ecdsaVerify(es.P, vz.value, vr.value, vs.value) : null);
  const sv = $derived(mode === "schnorr" && ss?.ok && P && vs.ok ? schnorrVerify(P, rmsg, ss.R, vs.value) : null);

  const tampered = $derived(
    mode === "ecdsa"
      ? !!es?.ok && (rzIn.trim() !== String(es.z) || rrIn.trim() !== String(es.r) || rsIn.trim() !== String(es.s))
      : !!ss?.ok && (rmsg !== msg || rsIn.trim() !== String(ss.s)),
  );
  const changedE = $derived(mode === "schnorr" && ss?.ok && sv ? sv.e !== ss.e : false);

  function useHash() { zIn = String(toyHash(phrase)); }
  function randK() { kIn = String(1 + Math.floor(Math.random() * N1)); }
</script>

<div class="sl">
  <p class="sl-note">玩具曲线：𝔽₉₇ 上的 y² = x³ + 7，基点 G = (1, 28)，群的大小 n = 79。所有数都很小，可以手算核对；真实曲线上的数有 77 位十进制。</p>

  <div class="sl-cols">
    <section class="sl-card" aria-label="签名方">
      <h4>① 签名方（知道私钥）</h4>
      <div class="sl-in">
        <label><span>私钥 d</span><input type="text" inputmode="numeric" bind:value={dIn} aria-label="私钥 d" /></label>
        <label><span>随机数 k</span><input type="text" inputmode="numeric" bind:value={kIn} aria-label="随机数 k" /></label>
        <button type="button" onclick={randK}>随机换一个 k</button>
      </div>
      {#if mode === "ecdsa"}
        <div class="sl-in">
          <label><span>消息哈希 z（0–78）</span><input type="text" inputmode="numeric" bind:value={zIn} aria-label="消息哈希 z" /></label>
        </div>
        <div class="sl-in sl-phrase">
          <label><span>或者输入一句话</span><input type="text" bind:value={phrase} aria-label="消息原文" /></label>
          <button type="button" onclick={useHash}>z = SHA-256(这句话) mod 79</button>
        </div>
      {:else}
        <div class="sl-in sl-phrase">
          <label><span>消息</span><input type="text" bind:value={msg} aria-label="消息原文" /></label>
        </div>
      {/if}

      {#each inputErr as e}<p class="kb-error" role="alert">{e}</p>{/each}

      {#if es && !es.ok}<p class="kb-error" role="alert">{es.reason}</p>{/if}
      {#if ss && !ss.ok}<p class="kb-error" role="alert">{ss.reason}</p>{/if}

      {#if es?.ok}
        <ol class="sl-steps">
          <li>公钥 P = dG = {es.d}G = <b>{fmt(es.P)}</b>（公开）</li>
          <li>R = kG = {es.k}G = {fmt(es.R)}</li>
          <li>r = R 的 x 坐标 mod 79 = {es.R.x} mod 79 = <b>{es.r}</b></li>
          <li>k⁻¹ = {es.kInv}（核对：{es.k} × {es.kInv} = {es.k * es.kInv} ≡ 1）</li>
          <li>s = k⁻¹ · (z + r·d) = {es.kInv} × ({es.z} + {es.r} × {es.d}) mod 79 = <b>{es.s}</b></li>
        </ol>
        <p class="sl-out">签名 (r, s) = <b>({es.r}, {es.s})</b></p>
      {/if}
      {#if ss?.ok && P}
        <ol class="sl-steps">
          <li>公钥 P = dG = <b>{fmt(P)}</b>（公开）</li>
          <li>承诺 R = kG = <b>{fmt(ss.R)}</b></li>
          <li>挑战 e = H(R ‖ P ‖ 消息) mod 79 = <b>{ss.e}</b><br /><span class="sl-k">（玩具版把 “{ss.R.x},{ss.R.y}|{P.x},{P.y}|消息” 做 SHA-256 再 mod 79）</span></li>
          <li>回应 s = k + e·d = {kP.ok ? kP.value : ""} + {ss.e} × {dP.ok ? dP.value : ""} mod 79 = <b>{ss.s}</b></li>
        </ol>
        <p class="sl-out">签名 (R, s) = <b>({fmt(ss.R)}, {ss.s})</b></p>
      {/if}
    </section>

    <section class="sl-card" aria-label="验证方">
      <h4>② 验证方（只知道公钥 P）</h4>
      {#if mode === "ecdsa"}
        <div class="sl-in">
          <label><span>收到的 z</span><input type="text" inputmode="numeric" bind:value={rzIn} aria-label="收到的 z" /></label>
          <label><span>收到的 r</span><input type="text" inputmode="numeric" bind:value={rrIn} aria-label="收到的 r" /></label>
          <label><span>收到的 s</span><input type="text" inputmode="numeric" bind:value={rsIn} aria-label="收到的 s" /></label>
        </div>
      {:else}
        <div class="sl-in sl-phrase">
          <label><span>收到的消息</span><input type="text" bind:value={rmsg} aria-label="收到的消息" /></label>
        </div>
        <div class="sl-in">
          <label><span>收到的 s</span><input type="text" inputmode="numeric" bind:value={rsIn} aria-label="收到的 s" /></label>
        </div>
      {/if}
      <div class="sl-in"><button type="button" onclick={sync} disabled={!tampered}>恢复成原签名</button></div>
      <p class="sl-k">试着改动任何一个数字或一个字，看验证在哪一步对不上。</p>

      {#each verErr as e}<p class="kb-error" role="alert">{e}</p>{/each}

      {#if ev}
        {#if ev.failStep === "range"}
          <p class="sl-res bad" aria-live="polite">✗ 第 1 步就失败：r 和 s 都必须在 1 到 78 之间。</p>
        {:else}
          <ol class="sl-steps">
            <li>w = s⁻¹ mod 79 = {ev.w}</li>
            <li>u₁ = z·w mod 79 = {ev.u1}，u₂ = r·w mod 79 = {ev.u2}</li>
            <li>X = u₁G + u₂P = {fmt(ev.A!)} + {fmt(ev.B!)} = <b>{fmt(ev.X!)}</b></li>
            <li class:bad={!ev.ok} class:good={ev.ok}>X 的 x 坐标 mod 79 = <b>{ev.xr ?? "（X 是 O，没有坐标）"}</b>，r = <b>{vr.ok ? vr.value : ""}</b> {ev.ok ? "✓ 相等" : "✗ 不相等"}</li>
          </ol>
          <p class="sl-res" class:ok={ev.ok} class:bad={!ev.ok} aria-live="polite">
            {#if ev.ok && !tampered}✓ 签名有效：验证方没用到 d，却确认了“只有知道 d 的人才签得出来”。
            {:else if ev.ok}⚠ 改动后仍然通过：玩具群只有 79 个元素，偶尔会碰巧撞上（真实曲线上这种概率约 2⁻²⁵⁶）；或者你恰好改成了 (r, 79 − s)，6.6 节会讲这种“可塑性”。
            {:else}✗ 签名无效：最后一步 X 的 x 坐标和 r 对不上。签名、消息、公钥三者中至少有一个被改过。{/if}
          </p>
        {/if}
      {/if}
      {#if sv}
        <ol class="sl-steps">
          <li class:bad={changedE}>重算挑战 e = H(R ‖ P ‖ 收到的消息) mod 79 = <b>{sv.e}</b>{changedE ? "（和签名时的 e 不同了）" : ""}</li>
          <li>左边 sG = <b>{fmt(sv.left)}</b></li>
          <li>右边 R + eP = <b>{fmt(sv.right)}</b></li>
          <li class:bad={!sv.ok} class:good={sv.ok}>{sv.ok ? "✓ 两边相等" : "✗ 两边不相等"}</li>
        </ol>
        <p class="sl-res" class:ok={sv.ok} class:bad={!sv.ok} aria-live="polite">
          {#if sv.ok && !tampered}✓ 签名有效。
          {:else if sv.ok}⚠ 改动后仍然通过：玩具哈希只有 79 种取值，新消息的 e 碰巧和原来一样（概率约 1/79；真实的 256 位哈希不会这样）。
          {:else}✗ 签名无效：{changedE ? "消息一改，哈希出来的挑战 e 就变了，原来的 s 对不上新的 e。" : "s 被改过，sG 不再等于 R + eP。"}{/if}
        </p>
      {/if}
    </section>
  </div>
</div>

<style>
  .sl-note { margin: 0 0 0.7em; font-size: 0.86em; color: var(--sl-color-gray-3); }
  .sl-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.9em; }
  @media (max-width: 50rem) { .sl-cols { grid-template-columns: minmax(0, 1fr); } }
  .sl-card { min-width: 0; padding: 0.6em 0.8em 0.8em; border: 1px solid var(--sl-color-gray-5); border-radius: 8px; background: var(--kb-surface); }
  .sl-card h4 { margin: 0 0 0.4em; font-size: 0.95em; color: var(--sl-color-white); }
  .sl-in { display: flex; flex-wrap: wrap; gap: 0.5em; align-items: flex-end; margin-top: 0.45em; }
  .sl-in label { display: flex; flex-direction: column; gap: 0.15em; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .sl-in input { width: 5.5em; font-family: var(--sl-font-mono); }
  .sl-phrase label { flex: 1 1 12em; min-width: 0; }
  .sl-phrase input { width: 100%; box-sizing: border-box; font-family: inherit; }
  .sl-in button { font-size: 0.82em; }
  .sl-in button:disabled { opacity: 0.45; cursor: default; }
  .sl-steps { margin: 0.7em 0 0; padding-left: 1.3em; font-size: 0.86em; color: var(--sl-color-gray-1); font-family: var(--sl-font-mono); overflow-wrap: anywhere; }
  .sl-steps li { margin: 0.2em 0; }
  .sl-steps b { color: var(--kb-chain); }
  .sl-steps li.bad { color: var(--kb-warn); }
  .sl-steps li.bad b { color: var(--kb-warn); }
  .sl-steps li.good { color: var(--sl-color-white); }
  .sl-k { font-size: 0.82em; color: var(--sl-color-gray-3); font-family: inherit; margin: 0.4em 0 0; }
  .sl-out { margin: 0.5em 0 0; font-size: 0.92em; color: var(--sl-color-white); }
  .sl-out b { color: var(--kb-chain); font-family: var(--sl-font-mono); }
  .sl-res { margin: 0.7em 0 0; padding: 0.45em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.88em; color: var(--sl-color-white); }
  .sl-res.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .sl-res.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
</style>
