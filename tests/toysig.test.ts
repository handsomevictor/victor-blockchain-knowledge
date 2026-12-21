import { describe, it, expect } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  TOY, toyHash, pub, ecdsaSign, ecdsaVerify, schnorrChallenge, schnorrSign, schnorrVerify,
  idRespond, idCheck, idForge, recoverFromReuse, schnorrRecoverFromReuse, parseScalar, parseInt0,
} from "../src/widgets/toysig/toysig";
import { add, neg, type Pt } from "../src/widgets/ecfield/ecfield";

// 只用 F₉₇ 玩具曲线（群的大小 79）。这里的数字都是玩具参数，可以写死。
const { c, G, n } = TOY;

// 独立的暴力表：从 O 出发一个一个加 G，得到 0G, 1G, …, 78G（不用倍加法）。
const TABLE: Pt[] = [null];
for (let i = 1; i < 79; i++) TABLE.push(add(c, TABLE[i - 1], G));
const at = (k: bigint) => TABLE[Number(((k % n) + n) % n)];
const same = (A: Pt, B: Pt) => (A === null ? B === null : B !== null && A.x === B.x && A.y === B.y);
const dlogBrute = (P: Pt) => BigInt(TABLE.findIndex((Q) => same(Q, P)));
const modn = (a: bigint) => ((a % n) + n) % n;
const invBrute = (a: bigint) => { for (let x = 1n; x < n; x++) if (modn(a * x) === 1n) return x; throw new Error("no inverse"); };

describe("toy group", () => {
  it("is F₉₇, y² = x³ + 7, G = (1, 28), group size 79 (prime)", () => {
    expect(c).toEqual({ p: 97n, a: 0n, b: 7n });
    expect(G).toEqual({ x: 1n, y: 28n });
    expect(n).toBe(79n);
    for (let d = 2n; d * d <= n; d++) expect(n % d).not.toBe(0n);
    expect(TABLE.slice(1).every((P) => P !== null)).toBe(true);
    expect(add(c, TABLE[78], G)).toBeNull(); // 79G = O
  });
  it("pub(d) agrees with the brute-force table for every d", () => {
    for (let d = 1n; d < n; d++) expect(same(pub(d), at(d))).toBe(true);
  });
});

describe("toyHash", () => {
  it("is SHA-256 read as a big-endian integer, reduced mod 79", () => {
    const msg = "Alice 付给 Bob 3 枚币";
    const h = sha256(new TextEncoder().encode(msg));
    let v = 0n;
    for (const b of h) v = (v << 8n) | BigInt(b);
    expect(toyHash(msg)).toBe(v % 79n);
  });
});

describe("toy ECDSA — the worked example in 6.3 (d = 11, k = 7, z = 30)", () => {
  it("signs to (r, s) = (12, 57) with every intermediate value", () => {
    const t = ecdsaSign(11n, 7n, 30n);
    expect(t.ok).toBe(true);
    if (!t.ok) return;
    expect(t.P).toEqual({ x: 65n, y: 5n });
    expect(t.R).toEqual({ x: 12n, y: 38n });
    expect(t.r).toBe(12n);
    expect(t.kInv).toBe(34n);
    expect(t.s).toBe(57n);
  });
  it("verifies with w = 61, u1 = 13, u2 = 21, X = (12, 38)", () => {
    const v = ecdsaVerify({ x: 65n, y: 5n }, 30n, 12n, 57n);
    expect(v.ok).toBe(true);
    expect(v.w).toBe(61n);
    expect(v.u1).toBe(13n);
    expect(v.u2).toBe(21n);
    expect(v.A).toEqual({ x: 13n, y: 19n }); // 13G
    expect(v.B).toEqual(at(73n)); // 21P = 231G = 73G
    expect(v.X).toEqual({ x: 12n, y: 38n });
  });
  it("a changed message (z = 31) fails at the final comparison", () => {
    const v = ecdsaVerify({ x: 65n, y: 5n }, 31n, 12n, 57n);
    expect(v.ok).toBe(false);
    expect(v.failStep).toBe("match");
  });
});

describe("toy ECDSA vs brute force", () => {
  it("sign then verify succeeds for every d, k and a spread of z (or sign refuses with a reason)", () => {
    let signed = 0, refused = 0;
    for (let d = 1n; d < n; d += 3n) for (let k = 1n; k < n; k++) for (const z of [0n, 5n, 42n, 78n]) {
      const t = ecdsaSign(d, k, z);
      if (!t.ok) { refused++; expect(t.reason.length).toBeGreaterThan(0); continue; }
      signed++;
      // 独立核对：r = x(kG) mod n, s·k ≡ z + r·d
      expect(t.r).toBe(modn(at(k)!.x));
      expect(modn(t.s * k)).toBe(modn(z + t.r * d));
      expect(ecdsaVerify(at(d), z, t.r, t.s).ok).toBe(true);
    }
    expect(signed).toBeGreaterThan(refused * 10);
  });
  it("for one (P, z), the brute-force set of all valid (r, s) is exactly what signing with k = 1..78 produces", () => {
    const P = at(11n), z = 30n;
    const viaSign = new Set<string>();
    for (let k = 1n; k < n; k++) { const t = ecdsaSign(11n, k, z); if (t.ok) viaSign.add(`${t.r},${t.s}`); }
    const viaBrute = new Set<string>();
    for (let r = 1n; r < n; r++) for (let s = 1n; s < n; s++) if (ecdsaVerify(P, z, r, s).ok) viaBrute.add(`${r},${s}`);
    expect(viaBrute).toEqual(viaSign);
  });
  it("u1·G + u2·P = (u1 + u2·d)·G = k·G", () => {
    for (let k = 1n; k < n; k++) {
      const t = ecdsaSign(23n, k, 17n);
      if (!t.ok) continue;
      const v = ecdsaVerify(t.P, 17n, t.r, t.s);
      expect(modn(v.u1! + v.u2! * 23n)).toBe(k);
      expect(same(v.X!, at(k))).toBe(true);
    }
  });
  it("rejects out-of-range r or s with a range failure", () => {
    expect(ecdsaVerify(at(11n), 30n, 0n, 57n).failStep).toBe("range");
    expect(ecdsaVerify(at(11n), 30n, 12n, 79n).failStep).toBe("range");
    expect(ecdsaVerify(at(11n), 30n, 12n, 0n).failStep).toBe("range");
  });
  it("refuses k whose R has x ≡ 0 (mod 79), and s = 0", () => {
    // x = 79 不在点集里（x ≥ 79 的点只有 82, 85, 88, 95, 96），所以 r = 0 不会出现；但 s = 0 会出现。
    let sawSZero = false;
    for (let k = 1n; k < n; k++) for (let z = 0n; z < n; z++) {
      const t = ecdsaSign(11n, k, z);
      if (!t.ok) { sawSZero = true; expect(t.reason).toMatch(/s = 0/); }
    }
    expect(sawSZero).toBe(true);
  });
  it("refuses an invalid private key or nonce", () => {
    expect(ecdsaSign(0n, 7n, 30n).ok).toBe(false);
    expect(ecdsaSign(11n, 0n, 30n).ok).toBe(false);
    expect(ecdsaSign(11n, 79n, 30n).ok).toBe(false);
  });
  it("(r, n − s) also verifies (the malleability of 6.6)", () => {
    const t = ecdsaSign(11n, 7n, 30n);
    if (!t.ok) throw new Error();
    expect(ecdsaVerify(t.P, 30n, t.r, n - t.s).ok).toBe(true);
  });
});

describe("toy Schnorr identification (6.2)", () => {
  it("worked example: d = 11, k = 5, e = 9 → s = 25, and sG = R + eP = (57, 30)", () => {
    const s = idRespond(11n, 5n, 9n);
    expect(s).toBe(25n);
    const chk = idCheck(at(11n), at(5n), 9n, s);
    expect(chk.ok).toBe(true);
    expect(chk.left).toEqual({ x: 57n, y: 30n });
    expect(chk.right).toEqual({ x: 57n, y: 30n });
  });
  it("response s is uniformly distributed over 0..78 when k is uniform, whatever d is", () => {
    for (const d of [3n, 11n, 60n]) {
      const seen = new Set<bigint>();
      for (let k = 0n; k < n; k++) seen.add(idRespond(d, k, 9n));
      expect(seen.size).toBe(79);
    }
  });
  it("knowing e in advance lets a cheater pass without d: R = sG − eP", () => {
    const P = at(11n);
    const R = idForge(P, 9n, 40n);
    expect(R).toEqual({ x: 45n, y: 7n });
    expect(same(R, add(c, at(40n), neg(c, at(99n))))).toBe(true);
    expect(idCheck(P, R, 9n, 40n).ok).toBe(true);
  });
  it("two answers to one R reveal d: d = (s1 − s2)/(e1 − e2)", () => {
    const s1 = idRespond(11n, 5n, 9n), s2 = idRespond(11n, 5n, 20n);
    expect(s2).toBe(67n);
    expect(schnorrRecoverFromReuse(9n, s1, 20n, s2)).toEqual({ ok: true, d: 11n });
  });
});

describe("toy Schnorr signature (Fiat–Shamir)", () => {
  it("challenge is toyHash of 'Rx,Ry|Px,Py|message'", () => {
    expect(schnorrChallenge({ x: 20n, y: 76n }, { x: 65n, y: 5n }, "hi")).toBe(toyHash("20,76|65,5|hi"));
  });
  it("sign → verify for all d and k; changed message fails (unless the 79-value toy hash collides)", () => {
    let collisions = 0;
    for (let d = 1n; d < n; d += 7n) for (let k = 1n; k < n; k += 5n) {
      const sig = schnorrSign(d, k, "pay Bob 3");
      expect(sig.ok).toBe(true);
      if (!sig.ok) continue;
      expect(same(sig.R, at(k))).toBe(true);
      expect(sig.s).toBe(modn(k + sig.e * d));
      expect(schnorrVerify(at(d), "pay Bob 3", sig.R, sig.s).ok).toBe(true);
      const bad = schnorrVerify(at(d), "pay Bob 4", sig.R, sig.s);
      if (bad.ok) { collisions++; expect(bad.e).toBe(sig.e); }
    }
    expect(collisions).toBeLessThan(10);
  });
});

describe("nonce reuse attack (6.4)", () => {
  it("worked example: (r, s1, z1) = (12, 57, 30), (12, 26, 50) → k = 7, d = 11", () => {
    const a = recoverFromReuse(12n, 30n, 57n, 50n, 26n);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.dz).toBe(59n); // 30 − 50 ≡ 59
    expect(a.ds).toBe(31n);
    expect(a.dsInv).toBe(51n);
    expect(a.k).toBe(7n);
    expect(a.rInv).toBe(33n);
    expect(a.d).toBe(11n);
  });
  it("recovers the brute-force private key for every d, k and pair of distinct z", () => {
    for (let d = 1n; d < n; d += 4n) for (let k = 1n; k < n; k += 6n) {
      const z1 = 13n, z2 = 64n;
      const a1 = ecdsaSign(d, k, z1), a2 = ecdsaSign(d, k, z2);
      if (!a1.ok || !a2.ok) continue;
      const res = recoverFromReuse(a1.r, z1, a1.s, z2, a2.s);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.k).toBe(k);
        expect(res.d).toBe(dlogBrute(at(d)));
        expect(res.dsInv).toBe(invBrute(res.ds));
      }
    }
  });
  it("k₂ = 79 − k₁ gives the same r; flipping s₂ to 79 − s₂ still recovers d (as the widget explains)", () => {
    const a1 = ecdsaSign(11n, 7n, 30n), a2 = ecdsaSign(11n, 72n, 50n);
    if (!a1.ok || !a2.ok) throw new Error();
    expect(a2.r).toBe(a1.r);
    const naive = recoverFromReuse(a1.r, 30n, a1.s, 50n, a2.s);
    expect(naive.ok && naive.d).not.toBe(11n);
    const flipped = recoverFromReuse(a1.r, 30n, a1.s, 50n, 79n - a2.s);
    expect(flipped.ok && flipped.d).toBe(11n);
  });
  it("explains when it cannot work", () => {
    const same1 = recoverFromReuse(12n, 30n, 57n, 30n, 57n);
    expect(same1.ok).toBe(false);
    if (!same1.ok) expect(same1.reason).toMatch(/哈希相同/);
  });
});

describe("input parsing (Chinese messages, no crash)", () => {
  it("parseScalar accepts 1..78 and rejects everything else", () => {
    expect(parseScalar("11", n)).toEqual({ ok: true, value: 11n });
    expect(parseScalar(" 78 ", n)).toEqual({ ok: true, value: 78n });
    for (const bad of ["", "0", "79", "-3", "1.5", "abc", "1e2", "９"]) {
      const r = parseScalar(bad, n);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.msg).toMatch(/1 到 78/);
    }
  });
  it("parseInt0 accepts 0..78 (for hashes) and rejects the rest", () => {
    expect(parseInt0("0", n)).toEqual({ ok: true, value: 0n });
    expect(parseInt0("79", n).ok).toBe(false);
    const r = parseInt0("x", n);
    if (!r.ok) expect(r.msg).toMatch(/0 到 78/);
  });
});
