<script lang="ts">
  import { bytesToHex } from "@noble/hashes/utils.js";
  import { wordlist } from "@scure/bip39/wordlists/english.js";
  import { HDKey } from "@scure/bip32";
  import {
    entropyToWords, wordsToBits, validLastWordCount, mnemonicToSeed, masterFromSeed,
    deriveChild, derivePath, neuter, serializeXpub, parsePath, HARDENED, SCHEMES, schemeAddress,
    type ExtKey, type SchemeId,
  } from "./hd";

  // 助记词只在你的浏览器里、运行时随机生成；不保存、不上传。本组件故意不提供“输入助记词”的框。
  let nWords: 12 | 24 = $state(12);
  let words: string[] = $state([]);
  let seed: Uint8Array | null = $state(null);
  let master: ExtKey | null = $state(null);
  let scheme: SchemeId = $state("bip84");
  let shown = $state(5);
  let watch = $state(false);
  let hardTry = $state("");
  let err = $state("");
  let refOk = $state(false);

  function generate(n: 12 | 24 = nWords) {
    try {
      err = ""; hardTry = "";
      nWords = n;
      const e = crypto.getRandomValues(new Uint8Array(n === 12 ? 16 : 32));
      const w = entropyToWords(e, wordlist);
      const s = mnemonicToSeed(w.join(" "));
      words = w; seed = s; master = masterFromSeed(s);
    } catch (e) {
      err = "计算出错：" + (e instanceof Error ? e.message : String(e));
    }
  }
  $effect(() => { generate(12); });

  const sch = $derived(SCHEMES.find((s) => s.id === scheme)!);
  const bitsInfo = $derived(words.length ? wordsToBits(words, wordlist) : null);
  const lastBits = $derived(bitsInfo ? bitsInfo.indices.at(-1)!.toString(2).padStart(11, "0") : "");
  const cs = $derived(nWords === 12 ? 4 : 8);
  const lastValid = $derived(words.length ? validLastWordCount(words.slice(0, -1), wordlist) : 0);

  // 账户层（最后一个硬化层）和收款分支
  const account = $derived(master ? derivePath(master, sch.account) : null);
  const receive = $derived(account ? deriveChild(account, 0) : null);
  const leaves = $derived.by(() => {
    if (!receive) return [];
    return Array.from({ length: shown }, (_, i) => {
      const c = deriveChild(receive, i);
      return { i, address: schemeAddress(scheme, c.pub) };
    });
  });
  // 只读钱包：只拿账户 xpub（公钥 + 链码），不碰私钥
  const xpubStr = $derived(account ? serializeXpub(account) : "");
  const watchLeaves = $derived.by(() => {
    if (!account || !watch) return [];
    const r = deriveChild(neuter(account), 0);
    return Array.from({ length: shown }, (_, i) => schemeAddress(scheme, deriveChild(r, i).pub));
  });
  const watchSame = $derived(watch && watchLeaves.length === leaves.length && watchLeaves.every((a, i) => a === leaves[i].address));

  $effect(() => {
    // 与 @scure/bip32 交叉核对账户 xpub 和第一个收款公钥
    if (!seed || !account || !receive) return;
    try {
      const ref = HDKey.fromMasterSeed(seed).derive(sch.account);
      const first = deriveChild(receive, 0);
      refOk = ref.publicExtendedKey === xpubStr && bytesToHex(ref.deriveChild(0).deriveChild(0).publicKey!) === bytesToHex(first.pub);
    } catch { refOk = false; }
  });

  function tryHardened() {
    if (!account) return;
    try {
      deriveChild(neuter(account), HARDENED);
      hardTry = "（意外）居然算出来了";
    } catch (e) {
      hardTry = e instanceof Error ? e.message : String(e);
    }
  }
  const levels = $derived(parsePath(sch.account));
  const lvlLabel = (i: number) => [sch.purpose, sch.coin, "0'：第 1 个账户"][i];
  const fmt = (v: number) => (v >= HARDENED ? `${v - HARDENED}'` : String(v));
</script>

<div class="hd">
  <p class="hd-warn" role="note">⚠ 仅供学习，切勿存入真实资产。助记词由你的浏览器临时随机生成，网页不保存、不上传。本组件故意不提供输入框：<b>任何网页让你输入自己的助记词，都应当视为诈骗。</b></p>

  <div class="hd-row">
    <button type="button" aria-pressed={nWords === 12} onclick={() => generate(12)}>12 个词</button>
    <button type="button" aria-pressed={nWords === 24} onclick={() => generate(24)}>24 个词</button>
    <button type="button" onclick={() => generate()}>换一组助记词</button>
  </div>
  {#if err}<p class="kb-error">{err}</p>{/if}

  {#if words.length && seed && master && account && receive && bitsInfo}
    <div class="hd-step"><span class="n">①</span> 助记词（{nWords} 个词，来自 2048 个词的公开词表）</div>
    <ol class="hd-words">
      {#each words as w, i}<li class:last={i === words.length - 1}><span>{i + 1}</span>{w}</li>{/each}
    </ol>
    <p class="hd-k">
      {nWords === 12 ? 128 : 256} 位随机数 + {cs} 位校验 = {nWords * 11} 位 = {nWords} 个词 × 11 位。
      最后一个词的 11 位：<code class="hd-bits"><span class="e">{lastBits.slice(0, 11 - cs)}</span><span class="c">{lastBits.slice(11 - cs)}</span></code>（<span class="e-t">{11 - cs} 位随机数</span> + <span class="c-t">{cs} 位校验</span>）。
      前 {nWords - 1} 个词不变时，2048 个词里只有 <b>{lastValid}</b> 个能当最后一个词。
    </p>

    <div class="hd-step"><span class="n">②</span> 种子 = PBKDF2-HMAC-SHA512(助记词, "mnemonic", 2048 轮)，64 字节</div>
    <p class="hd-mono">{bytesToHex(seed).slice(0, 32)}…<span class="hd-k">（只显示前 16 字节）</span></p>

    <div class="hd-step"><span class="n">③</span> 按路径派生：选一种方案</div>
    <div class="hd-row" role="group" aria-label="派生方案">
      {#each SCHEMES as s}<button type="button" aria-pressed={scheme === s.id} onclick={() => { scheme = s.id; hardTry = ""; }}>{s.name}</button>{/each}
    </div>

    <div class="hd-tree" aria-label={`派生树 ${sch.account}/0/i`}>
      <div class="t-node" style="--d:0"><b>m</b>　主密钥 = HMAC-SHA512("Bitcoin seed", 种子)</div>
      {#each levels as v, i}
        <div class="t-node" style={`--d:${i + 1}`}><b>{fmt(v)}</b>　{lvlLabel(i)}　<span class="tag h">硬化</span>{#if i === 2}　<span class="tag x">xpub 在这一层</span>{/if}</div>
      {/each}
      <div class="t-node" style="--d:4"><b>0</b>　收款分支（1 是找零分支）　<span class="tag">普通</span></div>
      {#each leaves as l}
        <div class="t-leaf" style="--d:5">
          <span class="p">{sch.account}/0/{l.i}</span>
          <span class="a">{l.address}</span>
          {#if watch}<span class="w" class:ok={watchLeaves[l.i] === l.address}>{watchLeaves[l.i] === l.address ? "✓ xpub 也算出了它" : "✗ 不一致"}</span>{/if}
        </div>
      {/each}
    </div>
    <div class="hd-row">
      <button type="button" onclick={() => (shown = Math.min(20, shown + 5))} disabled={shown >= 20}>再显示 5 个</button>
      <button type="button" onclick={() => (shown = 5)} disabled={shown <= 5}>收起</button>
      <span class="hd-k">（演示最多 20 个；真实上限是每层 2³¹ 个普通序号）</span>
    </div>

    <div class="hd-step"><span class="n">④</span> 只读钱包：只拿账户层的扩展公钥（xpub）</div>
    <div class="hd-row">
      <button type="button" aria-pressed={watch} onclick={() => (watch = !watch)}>{watch ? "关闭只读演示" : "只用 xpub 推地址"}</button>
      <button type="button" onclick={tryHardened}>试着用 xpub 派生硬化子钥</button>
    </div>
    {#if watch}
      <p class="hd-k">xpub = 账户公钥 + 链码，不含任何私钥：</p>
      <p class="hd-mono">{xpubStr}</p>
      <p class="hd-res" class:ok={watchSame}>{watchSame ? `✓ 只用 xpub 就推出了上面全部 ${shown} 个收款地址（普通派生只需要父公钥）。但它签不了名，花不了钱。` : "✗ 结果不一致"}</p>
    {/if}
    {#if hardTry}<p class="hd-res bad" aria-live="polite">✗ {hardTry}</p>{/if}

    <p class="hd-check" class:ok={refOk}>{refOk ? "✓" : "✗"} 本书自写的派生与经过审计的 @scure/bip32 库结果一致（账户 xpub 与第一个收款公钥）</p>
  {/if}
</div>

<style>
  .hd-warn { margin: 0 0 0.8em; padding: 0.55em 0.8em; border-radius: 6px; border: 1px solid var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white); font-size: 0.9em; font-weight: 600; }
  .hd-warn b { color: var(--kb-warn); }
  .hd-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45em; margin-top: 0.5em; }
  .hd-row button:disabled { opacity: 0.45; cursor: default; }
  .hd-step { margin-top: 1em; font-size: 0.88em; font-weight: 600; color: var(--sl-color-white); }
  .hd-step .n { color: var(--kb-chain); }
  .hd-k { color: var(--sl-color-gray-3); font-size: 0.86em; }
  .hd-k b { color: var(--kb-chain); }
  .hd-words { list-style: none; margin: 0.45em 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(7.2em, 1fr)); gap: 0.3em; }
  .hd-words li { margin: 0; padding: 0.2em 0.45em; border: 1px solid var(--sl-color-gray-5); border-radius: 4px; background: var(--kb-surface); font-family: var(--sl-font-mono); font-size: 0.84em; color: var(--sl-color-white); }
  .hd-words li span { display: inline-block; min-width: 1.6em; color: var(--sl-color-gray-3); font-size: 0.85em; }
  .hd-words li.last { border-color: var(--kb-chain); }
  .hd-bits { font-family: var(--sl-font-mono); background: none; padding: 0; }
  .hd-bits .e, .e-t { color: var(--kb-def); }
  .hd-bits .c, .c-t { color: var(--kb-chain); font-weight: 700; }
  .hd-mono { margin: 0.3em 0 0; font-family: var(--sl-font-mono); font-size: 0.8em; color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .hd-tree { margin-top: 0.6em; padding: 0.5em 0.6em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); font-size: 0.84em; min-width: 0; }
  .t-node, .t-leaf { position: relative; margin-left: calc(var(--d) * 0.85em); padding: 0.18em 0 0.18em 0.75em; border-left: 2px solid var(--sl-color-gray-5); color: var(--sl-color-gray-2); }
  .t-node b { font-family: var(--sl-font-mono); color: var(--kb-chain); }
  .t-leaf { border-left-color: var(--kb-def); }
  .t-leaf .p { display: block; font-family: var(--sl-font-mono); font-size: 0.86em; color: var(--sl-color-gray-3); }
  .t-leaf .a { display: block; font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .t-leaf .w { display: block; font-size: 0.86em; color: var(--kb-warn); }
  .t-leaf .w.ok { color: var(--kb-def); }
  .tag { display: inline-block; padding: 0 0.35em; border: 1px solid var(--sl-color-gray-4); border-radius: 3px; font-size: 0.82em; color: var(--sl-color-gray-2); }
  .tag.h { border-color: var(--kb-chain); color: var(--kb-chain); }
  .tag.x { border-color: var(--kb-def); color: var(--kb-def); }
  .hd-res { margin: 0.5em 0 0; padding: 0.4em 0.7em; border-radius: 5px; border-left: 3px solid var(--sl-color-gray-4); font-size: 0.86em; color: var(--sl-color-white); overflow-wrap: anywhere; }
  .hd-res.ok { border-left-color: var(--kb-def); background: var(--kb-def-bg); }
  .hd-res.bad { border-left-color: var(--kb-warn); background: var(--kb-warn-bg); }
  .hd-check { margin: 0.9em 0 0; font-size: 0.84em; color: var(--sl-color-gray-2); }
  .hd-check.ok { color: var(--sl-color-white); }
</style>
