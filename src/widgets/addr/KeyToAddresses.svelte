<script lang="ts">
  import { bytesToHex } from "@noble/hashes/utils.js";
  import { sha256 } from "@noble/hashes/sha2.js";
  import { createBase58check, bech32, bech32m } from "@scure/base";
  import { SECP, randomScalar, hex64 } from "../secp/secp";
  import { publicKeys, deriveAddresses, type AllAddresses, type AddrInfo } from "./addr";

  // 私钥只在你的浏览器里、运行时随机生成；不保存、不上传。
  type Card = { key: keyof AllAddresses; tag: string; name: string; from: "u" | "c" | "x"; chain: string; spend: string };
  const CARDS: Card[] = [
    { key: "p2pkhUncompressed", tag: "1…", name: "P2PKH（未压缩公钥）", from: "u", chain: "未压缩公钥 → HASH160 → Base58Check", spend: "比特币最早的写法，现在几乎没人用" },
    { key: "p2pkhCompressed", tag: "1…", name: "P2PKH（压缩公钥）", from: "c", chain: "压缩公钥 → HASH160 → Base58Check", spend: "传统地址（Legacy）" },
    { key: "p2shP2wpkh", tag: "3…", name: "P2SH-P2WPKH（嵌套 SegWit）", from: "c", chain: "压缩公钥 → HASH160 → 包进脚本 → HASH160 → Base58Check", spend: "SegWit 的过渡写法" },
    { key: "p2wpkh", tag: "bc1q…", name: "P2WPKH（原生 SegWit）", from: "c", chain: "压缩公钥 → HASH160 → Bech32", spend: "目前最常用的比特币地址" },
    { key: "p2tr", tag: "bc1p…", name: "P2TR（Taproot）", from: "x", chain: "x 坐标 → 加上调整值 → Bech32m", spend: "2021 年起可用" },
    { key: "eth", tag: "0x…", name: "以太坊（所有 EVM 链通用）", from: "u", chain: "未压缩公钥 → Keccak-256 → 后 20 字节 → EIP-55", spend: "Ethereum、Base、Arbitrum……同一个地址" },
  ];
  const FROM = { u: "未压缩公钥", c: "压缩公钥", x: "x 坐标（Taproot）" } as const;

  let k: bigint | null = $state(null);
  let pubs: { uncompressed: Uint8Array; compressed: Uint8Array } | null = $state(null);
  let addrs: AllAddresses | null = $state(null);
  let crossOk = $state(false);
  let err = $state("");
  let hi: Card["from"] | null = $state(null);

  const b58c = createBase58check(sha256);
  function crossCheck(a: AllAddresses, c: Uint8Array): boolean {
    // 与 @scure/base 交叉核对编码（不同的实现应得到同一个字符串）
    const h = a.p2wpkh.steps[1].value;
    const hb = Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));
    const w = bech32.encode("bc", [0, ...bech32.toWords(hb)]);
    const xb = Uint8Array.from(a.p2tr.steps[2].value.match(/../g)!.map((x) => parseInt(x, 16)));
    const t = bech32m.encode("bc", [1, ...bech32m.toWords(xb)]);
    const p = b58c.encode(Uint8Array.from([0, ...hb]));
    return w === a.p2wpkh.address && t === a.p2tr.address && p === a.p2pkhCompressed.address && c.length === 33;
  }

  function generate() {
    try {
      err = "";
      const kk = randomScalar(SECP.n, (b) => crypto.getRandomValues(b));
      const p = publicKeys(kk);
      const a = deriveAddresses(kk);
      k = kk; pubs = p; addrs = a; crossOk = crossCheck(a, p.compressed);
    } catch (e) {
      err = "计算出错：" + (e instanceof Error ? e.message : String(e));
    }
  }
  $effect(() => { generate(); });

  const yOdd = $derived(pubs ? (pubs.uncompressed[64] & 1) === 1 : false);
  const uHex = $derived(pubs ? bytesToHex(pubs.uncompressed) : "");
  const sp = (h: string) => h.replace(/(.{8})(?=.)/g, "$1 ");
  const info = (key: keyof AllAddresses): AddrInfo => addrs![key];
</script>

<div class="ka">
  <p class="ka-warn" role="note">⚠ 仅供学习，切勿存入真实资产。私钥由你的浏览器临时随机生成，网页不保存、不上传；但显示在网页上的私钥不应再当真钱包使用。</p>

  <button type="button" onclick={generate}>换一把私钥</button>
  {#if err}<p class="kb-error">{err}</p>{/if}

  {#if k && pubs && addrs}
    <div class="ka-sec">
      <div class="ka-h"><span class="ka-dot k"></span>私钥 k（1 到 n − 1 的随机整数，十六进制）</div>
      <div class="ka-v">{sp(hex64(k))}</div>
    </div>
    <div class="ka-arrow">× G（倍加法，单向）</div>

    <div class="ka-sec" class:dim={hi !== null && hi !== "u"}>
      <div class="ka-h"><span class="ka-dot u"></span>未压缩公钥（65 字节）＝ 04 ‖ x ‖ y</div>
      <div class="ka-v"><span class="pre">04</span> <span class="xx">{sp(uHex.slice(2, 66))}</span> <span class="yy">{sp(uHex.slice(66))}</span></div>
    </div>
    <div class="ka-sec" class:dim={hi !== null && hi !== "c" && hi !== "x"}>
      <div class="ka-h"><span class="ka-dot c"></span>压缩公钥（33 字节）＝ {yOdd ? "03" : "02"} ‖ x　<span class="ka-note">y 是{yOdd ? "奇数 → 03" : "偶数 → 02"}；y 本身可由 x 算回</span></div>
      <div class="ka-v"><span class="pre">{yOdd ? "03" : "02"}</span> <span class="xx">{sp(uHex.slice(2, 66))}</span></div>
    </div>
    <p class="ka-legend"><span class="sw xx"></span>x 坐标　<span class="sw yy"></span>y 坐标　两种写法是<b>同一个点</b>，只是字节不同，所以哈希出来的地址也不同。</p>

    <div class="ka-arrow">哈希 / 编码（单向）</div>
    <ul class="ka-cards">
      {#each CARDS as c (c.key)}
        <li class={`ka-card f-${c.from}`} onmouseenter={() => (hi = c.from)} onmouseleave={() => (hi = null)}>
          <details ontoggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) hi = c.from; }}>
            <summary>
              <span class="ka-tag">{c.tag}</span> <span class="ka-name">{c.name}</span>
              <span class="ka-addr">{info(c.key).address}</span>
              <span class="ka-chain">来自<b>{FROM[c.from]}</b>：{c.chain}　·　{c.spend}</span>
            </summary>
            <ol class="ka-steps">
              {#each info(c.key).steps as s}
                <li><span class="op">{s.op}</span><span class="val">{s.value}</span></li>
              {/each}
            </ol>
          </details>
        </li>
      {/each}
    </ul>
    <ul class="ka-checks" aria-live="polite">
      <li class:ok={addrs.p2pkhUncompressed.address !== addrs.p2pkhCompressed.address}>同一个私钥、同一个点，却得到了 6 个互不相同的地址：前 5 个都在比特币上，最后 1 个在以太坊及各条 EVM 链上。</li>
      <li class:ok={crossOk}>{crossOk ? "✓" : "✗"} 本书自写的 Base58Check / Bech32 / Bech32m 编码与经过审计的 @scure/base 库结果一致</li>
    </ul>
    <p class="ka-tip">点任意一张卡片，展开每一步的中间值；鼠标指向卡片时，上面用到的那种公钥会保持高亮。</p>
  {/if}
</div>

<style>
  .ka-warn { margin: 0 0 0.8em; padding: 0.55em 0.8em; border-radius: 6px; border: 1px solid var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white); font-size: 0.9em; font-weight: 600; }
  .ka-sec { margin-top: 0.7em; padding: 0.45em 0.7em; border: 1px solid var(--sl-color-gray-5); border-radius: 6px; background: var(--kb-surface); transition: opacity 0.15s; min-width: 0; }
  .ka-sec.dim { opacity: 0.4; }
  .ka-h { font-size: 0.84em; color: var(--sl-color-gray-2); }
  .ka-note { color: var(--sl-color-gray-3); }
  .ka-v { margin-top: 0.2em; font-family: var(--sl-font-mono); font-size: 0.82em; color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .ka-v .pre { color: var(--kb-chain); font-weight: 700; }
  .ka-v .xx { color: var(--kb-def); }
  .ka-v .yy { color: var(--sl-color-gray-2); text-decoration: underline dotted; text-underline-offset: 3px; }
  .ka-dot { display: inline-block; width: 0.7em; height: 0.7em; border-radius: 50%; margin-right: 0.35em; vertical-align: 0; }
  .ka-dot.k { background: var(--kb-warn); }
  .ka-dot.u { background: var(--sl-color-gray-3); }
  .ka-dot.c { background: var(--kb-def); }
  .ka-arrow { margin: 0.35em 0 0 1.2em; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .ka-arrow::before { content: "↓ "; color: var(--kb-chain); font-weight: 700; }
  .ka-legend { margin: 0.4em 0 0; font-size: 0.8em; color: var(--sl-color-gray-3); }
  .ka-legend b { color: var(--sl-color-gray-1); }
  .sw { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; vertical-align: -0.05em; margin-right: 0.2em; }
  .sw.xx { background: var(--kb-def); }
  .sw.yy { background: var(--sl-color-gray-3); }
  .ka-cards { list-style: none; margin: 0.5em 0 0; padding: 0; display: grid; gap: 0.5em; }
  .ka-card { margin: 0; border: 1px solid var(--sl-color-gray-5); border-left: 4px solid var(--sl-color-gray-3); border-radius: 6px; background: var(--kb-surface); min-width: 0; }
  .ka-card.f-c { border-left-color: var(--kb-def); }
  .ka-card.f-x { border-left-color: var(--kb-chain); }
  .ka-card summary { cursor: pointer; padding: 0.45em 0.7em; list-style: none; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.15em 0.5em; }
  .ka-card summary::-webkit-details-marker { display: none; }
  .ka-card summary:focus-visible { outline: 2px solid var(--kb-chain); outline-offset: 2px; }
  .ka-tag { font-family: var(--sl-font-mono); font-weight: 700; color: var(--kb-chain); }
  .ka-name { font-size: 0.88em; color: var(--sl-color-white); font-weight: 600; }
  .ka-addr { flex-basis: 100%; font-family: var(--sl-font-mono); font-size: 0.84em; color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .ka-chain { flex-basis: 100%; font-size: 0.78em; color: var(--sl-color-gray-3); }
  .ka-chain b { color: var(--sl-color-gray-2); font-weight: 600; }
  .ka-card details[open] summary { border-bottom: 1px dashed var(--sl-color-gray-5); }
  .ka-steps { margin: 0.4em 0 0.5em; padding: 0 0.7em 0 2em; font-size: 0.8em; color: var(--sl-color-gray-2); }
  .ka-steps li { margin: 0.3em 0; }
  .ka-steps .op { display: block; }
  .ka-steps .val { display: block; font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .ka-checks { margin: 0.8em 0 0; padding-left: 1.2em; font-size: 0.86em; color: var(--sl-color-gray-1); }
  .ka-checks li { margin: 0.25em 0; }
  .ka-checks li.ok { color: var(--sl-color-white); }
  .ka-tip { margin: 0.4em 0 0; font-size: 0.8em; color: var(--sl-color-gray-3); }
  @media (prefers-reduced-motion: reduce) { .ka-sec { transition: none; } }
</style>
