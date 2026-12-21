<script lang="ts">
  import { secp256k1 } from "@noble/curves/secp256k1.js";
  import { SECP, randomScalar, publicPoint, hex64 } from "./secp";
  import { mod } from "../ecfield/ecfield";

  // 私钥只在你的浏览器里、运行时随机生成；不保存、不上传。
  let k: bigint | null = $state(null);
  let ours: { point: { x: bigint; y: bigint }; doublings: number; additions: number } | null = $state(null);
  let ref: { x: bigint; y: bigint } | null = $state(null);
  let oursMs = $state(0), refMs = $state(0);
  let err = $state("");

  function generate() {
    try {
      err = "";
      const kk = randomScalar(SECP.n, (b) => crypto.getRandomValues(b));
      let t0 = performance.now();
      const o = publicPoint(kk);
      oursMs = performance.now() - t0;
      t0 = performance.now();
      const r = secp256k1.Point.BASE.multiply(kk).toAffine();
      refMs = performance.now() - t0;
      k = kk; ours = o; ref = { x: r.x, y: r.y };
    } catch (e) {
      err = "计算出错：" + (e instanceof Error ? e.message : String(e));
    }
  }
  $effect(() => { generate(); });

  const same = $derived(!!ours && !!ref && ours.point.x === ref.x && ours.point.y === ref.y);
  const on = $derived(!!ref && mod(ref.y * ref.y - ref.x ** 3n - 7n, SECP.c.p) === 0n);
  const bits = $derived(k ? k.toString(2) : "");
  const ones = $derived(bits.split("").filter((c) => c === "1").length);
  const ms = (t: number) => (t < 1 ? "不到 1 毫秒" : `${t.toFixed(1)} 毫秒`);
  const spaced = (h: string) => h.replace(/(.{8})(?=.)/g, "$1 ");
</script>

<div class="sd">
  <p class="sd-warn" role="note">⚠ 仅供学习，切勿存入真实资产。这里的私钥由你的浏览器临时随机生成，网页不保存、不上传；但网页显示过的私钥不应再当真钱包使用。</p>

  <button type="button" onclick={generate}>再随机生成一个私钥</button>
  {#if err}<p class="kb-error">{err}</p>{/if}

  {#if k && ours && ref}
    <dl class="sd-kv">
      <dt>私钥 k（1 到 n − 1 之间的随机整数，十六进制）</dt>
      <dd>{spaced(hex64(k))}</dd>
      <dt>公钥 K = kG 的 x 坐标</dt>
      <dd>{spaced(hex64(ref.x))}</dd>
      <dt>公钥 K = kG 的 y 坐标</dt>
      <dd>{spaced(hex64(ref.y))}</dd>
    </dl>
    <ul class="sd-checks" aria-live="polite">
      <li>k 的二进制有 {bits.length} 位，其中 {ones} 个 1 ⇒ 倍加法做了 <b>{ours.doublings} 次加倍 + {ours.additions} 次加点 = {ours.doublings + ours.additions} 步</b>（一个一个加要约 10<sup>77</sup> 步）。</li>
      <li class:ok={on}>{on ? "✓" : "✗"} 公钥在曲线上：y² ≡ x³ + 7（mod p）</li>
      <li class:ok={same}>{same ? "✓" : "✗"} 本书自写的倍加法（{ms(oursMs)}）与经过审计的 @noble/curves 库（{ms(refMs)}）算出同一个点</li>
    </ul>
  {/if}
</div>

<style>
  .sd-warn { margin: 0 0 0.8em; padding: 0.55em 0.8em; border-radius: 6px; border: 1px solid var(--kb-warn); background: var(--kb-warn-bg); color: var(--sl-color-white); font-size: 0.9em; font-weight: 600; }
  .sd-kv { margin: 0.8em 0 0; font-size: 0.86em; }
  .sd-kv dt { color: var(--sl-color-gray-3); margin-top: 0.5em; }
  .sd-kv dd { margin: 0.1em 0 0; font-family: var(--sl-font-mono); color: var(--sl-color-white); overflow-wrap: anywhere; word-break: break-all; }
  .sd-checks { margin: 0.8em 0 0; padding-left: 1.2em; font-size: 0.86em; color: var(--sl-color-gray-1); }
  .sd-checks li { margin: 0.25em 0; }
  .sd-checks li.ok { color: var(--sl-color-white); }
  .sd-checks b { color: var(--kb-chain); }
</style>
