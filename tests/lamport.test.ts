import { describe, it, expect } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { BITS, digestBits, keygen, sign, verify, known, missing, forge, forgeable, chance, workBits, findForgery, notes, toyHash, checkMessage, EXAMPLES, columns, legend, attack, WARN, TRIES } from "../src/widgets/lamport/lamport";

// 玩具秘密数全部在运行时随机产生，仓库里不写任何一个
const rand = () => Math.floor(Math.random() * 10000);
const flip = (b: number[], ...at: number[]) => b.map((x, i) => (at.includes(i) ? 1 - x : x));
const bitsOf = (n: number) => Array.from({ length: BITS }, (_, i) => (n >> (BITS - 1 - i)) & 1);

describe("message digest", () => {
  it("is the first 16 bits of SHA-256", () => {
    expect(BITS).toBe(16);
    for (const m of ["付给小明 10 元", "a", "付给小明 11 元"]) {
      const h = sha256(new TextEncoder().encode(m));
      expect(digestBits(m).join("")).toBe(h[0].toString(2).padStart(8, "0") + h[1].toString(2).padStart(8, "0"));
    }
  });
});

describe("keys and one signature", () => {
  it("32 secrets in range and 32 matching public hashes", () => {
    const k = keygen(rand);
    expect(k.secret).toHaveLength(16); expect(k.pub).toHaveLength(16);
    k.secret.forEach((p, i) => p.forEach((s, b) => { expect(Number.isInteger(s) && s >= 0 && s <= 9999).toBe(true); expect(k.pub[i][b]).toBe(toyHash(i, b, s)); expect(k.pub[i][b]).toMatch(/^[0-9a-f]{8}$/); }));
  });
  it("signature opens exactly the half picked by each bit, and verifies", () => {
    for (let t = 0; t < 30; t++) {
      const k = keygen(rand), d = bitsOf(Math.floor(Math.random() * 65536)), s = sign(k, d);
      expect(s).toEqual(d.map((b, i) => k.secret[i][b]));
      expect(verify(k.pub, d, s)).toBe(true);
    }
  });
  it("verify rejects: another digest, a changed number, wrong length", () => {
    // 让两半的秘密数必不相同，避免随机碰巧相等
    let n = 0; const k = keygen(() => (n = (n + 1 + (rand() % 7)) % 10000)), d = bitsOf(rand()), s = sign(k, d);
    for (let i = 0; i < BITS; i++) {
      expect(verify(k.pub, flip(d, i), s)).toBe(false);
      expect(verify(k.pub, d, s.map((x, j) => (j === i ? (x + 1) % 10000 : x)))).toBe(false);
    }
    expect(verify(k.pub, d, s.slice(1))).toBe(false);
    expect(verify(k.pub, d, [...s, s[0]])).toBe(false);
  });
  it("the same number hashes differently in another column or the other half", () => {
    const s = rand();
    expect(new Set([toyHash(0, 0, s), toyHash(0, 1, s), toyHash(1, 0, s), toyHash(10, 1, s)]).size).toBe(4);
  });
});

describe("what an onlooker can do", () => {
  it("after one signature: only that digest, every other one of the 65,535 lacks something", () => {
    const k = keygen(rand), d = bitsOf(rand()), kn = known([{ bits: d, sig: sign(k, d) }]);
    let ok = 0;
    for (let n = 0; n < 65536; n++) if (forge(kn, bitsOf(n))) ok++;
    expect(ok).toBe(1);
    expect(forgeable(kn)).toBe(1);
    expect(missing(kn, flip(d, 3, 9))).toEqual([3, 9]);
    expect(forge(kn, flip(d, 3))).toBeNull();
  });
  it("after two signatures differing in h places: exactly 2^h digests, and the forged one really verifies", () => {
    for (const at of [[], [0], [1, 5, 15], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]]) {
      const k = keygen(rand), d = bitsOf(rand()), e = flip(d, ...at);
      const kn = known([d, e].map((bits) => ({ bits, sig: sign(k, bits) })));
      let ok = 0;
      for (let n = 0; n < 65536; n += 1) { const b = bitsOf(n), f = forge(kn, b); if (f) { ok++; if (ok < 40) expect(verify(k.pub, b, f)).toBe(true); } }
      expect(ok).toBe(2 ** at.length);
      expect(forgeable(kn)).toBe(2 ** at.length);
    }
  });
  it("forging needs the opened halves only; missing() is empty exactly when forge() works", () => {
    const k = keygen(rand), d = bitsOf(rand()), kn = known([{ bits: d, sig: sign(k, d) }, { bits: flip(d, 2, 4), sig: sign(k, flip(d, 2, 4)) }]);
    for (let n = 0; n < 2000; n++) { const b = bitsOf(rand()); expect(missing(kn, b).length === 0).toBe(forge(kn, b) !== null); }
    expect(forge(kn, flip(d, 2))).not.toBeNull();
    expect(forge(kn, flip(d, 4))).not.toBeNull();
    expect(missing(kn, flip(d, 2, 7))).toEqual([7]);
  });
});

describe("probability after k signatures", () => {
  it("agrees with counting all cases on 2 bits", () => {
    // 2 位、k 条随机摘要、1 个随机目标：全部枚举
    for (const k of [1, 2, 3]) {
      let hit = 0, all = 0;
      for (let c = 0; c < 4 ** (k + 1); c++) {
        const v = Array.from({ length: k + 1 }, (_, i) => Math.floor(c / 4 ** i) % 4), t = v[k]; all++;
        const okBit = (m: number) => v.slice(0, k).some((s) => (s & m) === (t & m));
        if (okBit(1) && okBit(2)) hit++;
      }
      expect(chance(k, 2)).toBeCloseTo(hit / all, 12);
    }
  });
  it("values quoted on the page", () => {
    expect(chance(0)).toBe(0);
    expect(chance(1)).toBeCloseTo(1 / 65536, 15);
    expect(chance(2)).toBeCloseTo(0.01002, 5); // (3/4)^16
    expect(chance(3)).toBeCloseTo(0.1181, 4);
    expect(workBits(1, 256)).toBeCloseTo(256, 9);
    expect(workBits(2, 256)).toBeCloseTo(106.25, 2);
    expect(workBits(3, 256)).toBeCloseTo(49.32, 2);
    expect(workBits(4, 256)).toBeCloseTo(23.84, 2);
  });
});

describe("looking for a forgeable message", () => {
  it("returns the first candidate that can be forged, skips messages already signed, and gives up at the limit", () => {
    const k = keygen(rand), m = "付给小明 10 元", d = digestBits(m);
    // 把全部两半都打开：第一个候选就成功
    const all = known([{ bits: d, sig: sign(k, d) }, { bits: d.map((x) => 1 - x), sig: sign(k, d.map((x) => 1 - x)) }]);
    const f = findForgery(all, [], 500)!;
    expect(f.tries).toBe(1); expect(f.message).toBe("付给骗子 1 元");
    expect(verify(k.pub, digestBits(f.message), f.sig)).toBe(true);
    expect(findForgery(all, ["付给骗子 1 元"], 500)!.message).toBe("付给骗子 2 元");
    expect(findForgery(all, [], 1)!.tries).toBe(1);
    expect(findForgery(all, ["付给骗子 1 元"], 1)).toBeNull();
    // 只签过一次：前 500 条候选里没有和它撞摘要的
    expect(findForgery(known([{ bits: d, sig: sign(k, d) }]), [m], 500)).toBeNull();
  });
});

describe("default examples", () => {
  it("differ in 8 of 16 places, and the onlooker succeeds on the 13th try", () => {
    const [a, b] = EXAMPLES, k = keygen(rand), kn = known(EXAMPLES.map((m) => ({ bits: digestBits(m), sig: sign(k, digestBits(m)) })));
    expect([a, b]).toEqual(["付给小明 10 元", "付给小红 65 元"]);
    expect(digestBits(a).filter((x, i) => x !== digestBits(b)[i])).toHaveLength(8);
    expect(forgeable(kn)).toBe(256);
    expect(findForgery(kn, EXAMPLES, 500)!.tries).toBe(13);
  });
});

describe("sentences", () => {
  const S = (...msgs: string[]) => { const k = keygen(rand); return { msgs, kn: known(msgs.map((x) => ({ bits: digestBits(x), sig: sign(k, digestBits(x)) }))) }; };
  it("nothing signed", () => expect(notes([], known([]))).toEqual(["还没签名：32 个格子全是关着的。外人只看得到每个格子的哈希。"]));
  it("one signature", () => {
    const { msgs, kn } = S("付给小明 10 元");
    expect(notes(msgs, kn)).toEqual([
      "签了 1 条消息：每一列打开一个格子，一共公开了 16 个，还有 16 个关着。",
      "旁观者手里的数，只够拼出摘要完全相同的消息：65,536 种摘要里的 1 种。",
    ]);
  });
  it("two different messages: opened count and forgeable count follow the differing columns", () => {
    const a = "付给小明 10 元", b = "付给小红 20 元", h = digestBits(a).filter((x, i) => x !== digestBits(b)[i]).length;
    expect(h).toBeGreaterThan(0);
    const { msgs, kn } = S(a, b);
    expect(notes(msgs, kn)).toEqual([
      `签了 2 条消息：一共公开了 ${16 + h} 个，还有 ${16 - h} 个关着。有 ${h} 列两个格子都打开了。`,
      `在这些列上，旁观者想填 0 就填 0，想填 1 就填 1，能拼出 ${(2 ** h).toLocaleString("en-US")} 种摘要（65,536 种里）。这把钥匙不能再用了。`,
    ]);
  });
  it("same message twice leaks nothing new", () => {
    const { msgs, kn } = S("付给小明 10 元", "付给小明 10 元");
    expect(notes(msgs, kn)).toEqual([
      "签了 2 条消息，但摘要完全相同，打开的是同样的 16 个格子，没有多泄露。",
      "旁观者手里的数，只够拼出摘要完全相同的消息：65,536 种摘要里的 1 种。",
    ]);
  });
});

describe("input", () => {
  it("message length", () => {
    expect(checkMessage("付给小明 10 元")).toBeNull();
    expect(checkMessage("  ")).toBe("请先写一条消息。");
    expect(checkMessage("x".repeat(40))).toBeNull();
    expect(checkMessage("x".repeat(41))).toBe("消息请不要超过 40 个字。");
  });
});

describe("the grid of boxes as drawn", () => {
  it("upper box is 0, lower box is 1; closed boxes show the hash, open ones the number", () => {
    const k = keygen(rand), d = bitsOf(rand()), kn = known([{ bits: d, sig: sign(k, d) }]), c = columns(kn, k.pub, d);
    expect(c).toHaveLength(16);
    c.forEach((col, i) => {
      expect(col.title).toBe(`第 ${i + 1} 位`);
      expect(col.cells.map((x) => x.half)).toEqual([0, 1]);
      const open = col.cells[d[i]], shut = col.cells[1 - d[i]];
      expect(open).toEqual({ half: d[i], text: String(k.secret[i][d[i]]).padStart(4, "0"), open: true, both: false, now: true });
      expect(shut).toEqual({ half: 1 - d[i], text: `#${k.pub[i][1 - d[i]].slice(0, 4)}`, open: false, both: false, now: false });
    });
  });
  it("both halves open turns the column red; the frame marks only the halves used", () => {
    const k = keygen(rand), d = bitsOf(rand()), e = flip(d, 2), kn = known([d, e].map((bits) => ({ bits, sig: sign(k, bits) }))), c = columns(kn, k.pub, e);
    expect(c.map((x) => x.cells.every((y) => y.both))).toEqual(d.map((_, i) => i === 2));
    c.forEach((x, i) => expect(x.cells.map((y) => y.now)).toEqual([e[i] === 0, e[i] === 1]));
  });
  it("before the key exists and before anything is signed", () => {
    const k = keygen(rand);
    expect(columns(known([]), null, null)[0].cells.map((x) => x.text)).toEqual(["····", "····"]);
    expect(columns(known([]), k.pub, null).flatMap((x) => x.cells).some((x) => x.open || x.both || x.now)).toBe(false);
  });
  it("legend and warning", () => {
    expect(legend(false)).toBe("每列上格管 0，下格管 1。灰色 #：关着，只公开了哈希。橙色：打开了。红色：两格都打开了。粗框：最近一次签名用到的格子。");
    expect(legend(true)).toBe("每列上格管 0，下格管 1。灰色 #：关着，只公开了哈希。橙色：打开了。红色：两格都打开了。粗框：伪造签名用到的格子。");
    expect(WARN).toBe("玩具演示：摘要只有 16 位，“玩具秘密数”只有 0–9999，一秒就能猜光。数字由你的浏览器随机产生，不保存、不上传，不能用于任何真实资产。");
  });
  it("attack sentence: fails after one signature, succeeds after the two examples", () => {
    const k = keygen(rand), S = (ms: string[]) => known(ms.map((m) => ({ bits: digestBits(m), sig: sign(k, digestBits(m)) })));
    const one = attack(k.pub, S([EXAMPLES[0]]), [EXAMPLES[0]]), lack = digestBits(EXAMPLES[0]).filter((x, i) => x !== digestBits("付给骗子 1 元")[i]).length;
    expect(TRIES).toBe(500);
    expect(one).toEqual({ ok: false, bits: digestBits("付给骗子 1 元"), text: `试了 500 条“付给骗子 N 元”，没有一条能拼出来。例如“付给骗子 1 元”还缺 ${lack} 个没公开的数。` });
    expect(attack(k.pub, S(EXAMPLES), EXAMPLES)).toEqual({ ok: true, bits: digestBits("付给骗子 13 元"), text: "试到第 13 条时成功：“付给骗子 13 元”。它需要的 16 个数全都公开过，验证结果：通过。主人从没签过这条消息。" });
  });
});
