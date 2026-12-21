<script lang="ts">
  import { onMount } from "svelte";
  import { bytesToHex } from "@noble/hashes/utils.js";
  import { secp256k1 } from "@noble/curves/secp256k1.js";
  import { newSecret, signAll, verifyAll, flipBit, mutateOneChar, hashMsg, bytesToBig, ownRecover, ethAddress, type Signed } from "./realsig";

  // 真实的 secp256k1。私钥只在你的浏览器里运行时随机生成，不显示、不保存、不上传。
  let { mode = "tamper" }: { mode?: "tamper" | "recover" } = $props();
  const DEFAULT = "Alice 付给 Bob 0.1 BTC";

  let sk: Uint8Array | null = null; // 不放进响应式状态，也不显示
  let signed: Signed | null = $state(null);
  let text = $state(DEFAULT);
  let received = $state(DEFAULT);
  let flipEcdsa = $state(false);
  let flipSchnorr = $state(false);
  let err = $state("");
  let keyNo = $state(0);

  function newKey() {
    try {
      err = "";
      sk = newSecret((b) => crypto.getRandomValues(b));
      keyNo += 1;
      sign();
    } catch (e) {
      err = "生成密钥出错：" + (e instanceof Error ? e.message : String(e));
    }
  }
  function sign() {
    if (!sk) return;
    try {
      err = "";
      signed = signAll(sk, text);
      received = text;
      flipEcdsa = false;
      flipSchnorr = false;
    } catch (e) {
      err = "签名出错：" + (e instanceof Error ? e.message : String(e));
    }
  }
  onMount(newKey);

  const res = $derived.by(() => {
    if (!signed) return null;
    const s = { ...signed, compact: flipEcdsa ? flipBit(signed.compact, 200) : signed.compact, schnorr: flipSchnorr ? flipBit(signed.schnorr, 400) : signed.schnorr };
    return verifyAll(s, received);
  });

  // 以太坊思路：从 (r, s, 恢复位) 和收到的消息还原公钥，再算地址
  const rec = $derived.by(() => {
    if (!signed || mode !== "recover") return null;
    try {
      const sig = secp256k1.Signature.fromBytes(signed.recovered, "recovered");
      const h = hashMsg(received);
      const own = ownRecover(sig.r, sig.s, sig.recovery!, bytesToBig(h));
      const lib = sig.recoverPublicKey(h).toAffine();
      const ownAddr = own ? ethAddress(own) : null;
      const libAddr = ethAddress({ x: lib.x, y: lib.y });
      return { r: sig.r, s: sig.s, v: sig.recovery!, ownAddr, libAddr, trueAddr: ethAddress(signed.pub) };
    } catch {
      return { error: true as const };
    }
  });

  const hex = (b: Uint8Array) => bytesToHex(b);
  const spaced = (h: string) => h.replace(/(.{8})(?=.)/g, "$1 ");
  const changed = $derived(!!signed && received !== signed.text);
  const empty = $derived(text.length === 0);
</script>

<div class="rs">
  <p class="rs-warn" role="note">⚠ 仅供学习，切勿存入真实资产。这里用的是真实的 secp256k1 曲线；私钥由你的浏览器临时随机生成，网页不显示、不保存、不上传，刷新即丢弃。</p>

  <div class="rs-row">
    <button type="button" onclick={newKey}>换一把新钥匙</button>
    <span class="rs-k">当前是第 {keyNo} 把（私钥藏在浏览器内存里，不显示）</span>
  </div>
  {#if err}<p class="kb-error" role="alert">{err}</p>{/if}

  <label class="rs-in">
    <span>① 要签名的消息</span>
    <input type="text" bind:value={text} aria-label="要签名的消息" maxlength="200" />
  </label>
  <div class="rs-row">
    <button type="button" onclick={sign} disabled={!sk}>用私钥签名</button>
    {#if signed && text !== signed.text}<span class="rs-k">消息已改，点“用私钥签名”重新签。</span>{/if}
  </div>
  {#if empty}<p class="rs-k">提示：空消息也能签名（签的是空字符串的哈希），不过试试写一句话更直观。</p>{/if}

  {#if signed}
    <dl class="rs-kv">
      <dt>签的其实是消息的哈希：SHA-256(消息)，32 字节</dt>
      <dd>{spaced(hex(signed.hash))}</dd>
      {#if mode === "tamper"}
        <dt>公钥（压缩写法，33 字节，公开）</dt>
        <dd>{spaced(hex(signed.pubCompressed))}</dd>
        <dt>ECDSA 签名 (r, s)：紧凑写法 <b>64 字节</b>；比特币交易里用 DER 编码，这一个是 <b>{signed.der.length} 字节</b>，再加 1 字节签名类型 = {signed.der.length + 1} 字节</dt>
        <dd>r = {spaced(hex(signed.compact.slice(0, 32)))}<br />s = {spaced(hex(signed.compact.slice(32)))}</dd>
        <dt>Schnorr 签名（BIP-340）：<b>64 字节</b>（R 的 x 坐标 32 字节 + s 32 字节）</dt>
        <dd>{spaced(hex(signed.schnorr))}</dd>
      {:else if rec && !("error" in rec)}
        <dt>签名者的以太坊地址（由公钥算出）</dt>
        <dd>{rec.trueAddr}</dd>
        <dt>ECDSA 签名 (r, s) 和恢复位 v（共 65 字节）</dt>
        <dd>r = {spaced(rec.r.toString(16).padStart(64, "0"))}<br />s = {spaced(rec.s.toString(16).padStart(64, "0"))}<br />v = {rec.v}（老式交易写作 {27 + rec.v}）</dd>
      {/if}
    </dl>

    <label class="rs-in">
      <span>② 验证方收到的消息（可以改）</span>
      <input type="text" bind:value={received} aria-label="收到的消息" maxlength="200" />
    </label>
    <div class="rs-row">
      <button type="button" onclick={() => (received = mutateOneChar(signed!.text, Math.random))}>随机改一个字</button>
      <button type="button" onclick={() => (received = signed!.text)} disabled={!changed}>恢复原文</button>
      {#if mode === "tamper"}
        <button type="button" aria-pressed={flipEcdsa} onclick={() => (flipEcdsa = !flipEcdsa)}>篡改 ECDSA 签名的 1 个比特</button>
        <button type="button" aria-pressed={flipSchnorr} onclick={() => (flipSchnorr = !flipSchnorr)}>篡改 Schnorr 签名的 1 个比特</button>
      {/if}
    </div>

    {#if mode === "tamper" && res}
      <ul class="rs-checks" aria-live="polite">
        <li class:ok={res.hashSame} class:bad={!res.hashSame}>{res.hashSame ? "✓ 收到的消息哈希和签名时一样" : "✗ 收到的消息哈希变了：" + spaced(hex(hashMsg(received)).slice(0, 35)) + " …"}</li>
        <li class:ok={res.ecdsa} class:bad={!res.ecdsa}>{res.ecdsa ? "✓" : "✗"} ECDSA 验证{res.ecdsa ? "通过" : "失败"}<span class="rs-k">（本书按 6.3 节公式自写的验证：{res.ecdsaOwn ? "通过" : "失败"}）</span></li>
        <li class:ok={res.schnorr} class:bad={!res.schnorr}>{res.schnorr ? "✓" : "✗"} Schnorr 验证{res.schnorr ? "通过" : "失败"}<span class="rs-k">（本书按 BIP-340 自写的验证：{res.schnorrOwn ? "通过" : "失败"}）</span></li>
      </ul>
    {/if}

    {#if mode === "recover" && rec}
      {#if "error" in rec}
        <p class="kb-error" role="alert">这个签名还原不出公钥。</p>
      {:else}
        <ul class="rs-checks" aria-live="polite">
          <li>从 (r, s, v) 和收到的消息还原出的地址：<br /><span class="rs-mono">{rec.libAddr}</span></li>
          <li class:ok={rec.libAddr === rec.trueAddr} class:bad={rec.libAddr !== rec.trueAddr}>
            {rec.libAddr === rec.trueAddr ? "✓ 和签名者的地址一样：交易里不用放公钥，节点自己就能算出“是谁发的”。" : "✗ 还原出了另一个陌生地址。注意：这里没有报错，而是“变成了别人”。这个地址通常没有余额，交易会因此被拒。"}
          </li>
          <li class="rs-k">本书按 6.6 节公式自写的还原：{rec.ownAddr === rec.libAddr ? "与 @noble/curves 库结果一致 ✓" : "与库结果不一致 ✗"}</li>
        </ul>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .rs-warn { margin: 0 0 0.8em; padding: 0.55em 0.8em; border-radius: 6px; border: 1px solid var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white); font-size: 0.9em; font-weight: 600; }
  .rs-row { display: flex; flex-wrap: wrap; gap: 0.45em; align-items: center; margin-top: 0.5em; }
  .rs-row button { font-size: 0.85em; }
  .rs-row button:disabled { opacity: 0.45; cursor: default; }
  .rs-k { color: var(--sl-color-gray-3); font-size: 0.84em; }
  .rs-in { display: flex; flex-direction: column; gap: 0.25em; margin-top: 0.8em; font-size: 0.9em; color: var(--sl-color-gray-2); }
  .rs-in input { width: 100%; box-sizing: border-box; }
  .rs-kv { margin: 0.8em 0 0; font-size: 0.84em; }
  .rs-kv dt { color: var(--sl-color-gray-3); margin-top: 0.55em; }
  .rs-kv dt b { color: var(--kb-chain); }
  .rs-kv dd { margin: 0.1em 0 0; font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .rs-checks { margin: 0.8em 0 0; padding-left: 0; list-style: none; font-size: 0.88em; color: var(--sl-color-gray-1); }
  .rs-checks li { margin: 0.35em 0; padding: 0.35em 0.6em; border-left: 3px solid var(--sl-color-gray-5); overflow-wrap: anywhere; }
  .rs-checks li.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); color: var(--sl-color-white); }
  .rs-checks li.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white); }
  .rs-checks .rs-k { margin-left: 0.3em; }
  .rs-mono { font-family: var(--sl-font-mono); word-break: break-all; }
</style>
