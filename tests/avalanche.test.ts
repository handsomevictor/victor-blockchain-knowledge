import { describe, it, expect } from "vitest";
import { ALGOS, hashText, toHex, toBits, diffBits, hexDiff, utf8Length, mutateOneChar } from "../src/widgets/avalanche/avalanche";

// 只用公开的标准测试向量（空字符串、"abc"），它们不是秘密。
describe("hashText (public standard vectors)", () => {
  it("SHA-256", () => {
    expect(toHex(hashText("sha256", ""))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(toHex(hashText("sha256", "abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("SHA-256d is SHA-256 applied twice", () => {
    const once = hashText("sha256", "abc");
    expect(toHex(hashText("sha256d", "abc"))).toBe("4f8b42c22dd3729b519ba6f68d2da7cc5b2d606d05daed5ad5128cc03e6c6358");
    expect(once.length).toBe(32);
  });
  it("Keccak-256 (Ethereum) differs from SHA3-256 (FIPS 202)", () => {
    expect(toHex(hashText("keccak256", ""))).toBe("c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
    expect(toHex(hashText("sha3_256", ""))).toBe("a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a");
  });
  it("RIPEMD-160 gives 160 bits", () => {
    expect(toHex(hashText("ripemd160", ""))).toBe("9c1185a5c5e9fc54612808977ee8f548b2258d31");
  });
  it("every algorithm's declared bit length matches its output", () => {
    for (const a of ALGOS) expect(hashText(a.id, "x").length * 8).toBe(a.bits);
  });
});

describe("bits and differences", () => {
  it("toBits is most-significant-bit first", () => {
    expect(toBits(new Uint8Array([0b10100000, 1]))).toEqual([1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });
  it("diffBits marks exactly the flipped bits", () => {
    const d = diffBits(new Uint8Array([0xff, 0x00]), new Uint8Array([0xfe, 0x80]));
    expect(d.filter(Boolean).length).toBe(2);
    expect(d[7]).toBe(true);
    expect(d[8]).toBe(true);
  });
  it("identical inputs differ in 0 bits", () => {
    expect(diffBits(hashText("sha256", "hello"), hashText("sha256", "hello")).some(Boolean)).toBe(false);
  });
  it("hello vs hellp: 131 of 256 bits differ", () => {
    expect(diffBits(hashText("sha256", "hello"), hashText("sha256", "hellp")).filter(Boolean).length).toBe(131);
  });
  it("hexDiff compares character by character", () => {
    expect(hexDiff("abcd", "abed")).toEqual([false, false, true, false]);
  });
  it("utf8Length counts bytes, not characters", () => {
    expect(utf8Length("abc")).toBe(3);
    expect(utf8Length("中")).toBe(3);
  });
});

describe("mutateOneChar", () => {
  const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  it("changes exactly one character and keeps the length", () => {
    const r = rng(7);
    for (let i = 0; i < 200; i++) {
      const s = "Alice pays Bob 5 BTC";
      const t = mutateOneChar(s, r);
      const a = [...s], b = [...t];
      expect(b.length).toBe(a.length);
      expect(a.filter((c, k) => c !== b[k]).length).toBe(1);
    }
  });
  it("turns an empty string into a one-character string", () => {
    expect([...mutateOneChar("", rng(1))].length).toBe(1);
  });
  it("on average flips about half of the 256 bits (avalanche)", () => {
    const r = rng(42);
    let total = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) {
      const s = `tx-${i}`;
      total += diffBits(hashText("sha256", s), hashText("sha256", mutateOneChar(s, r))).filter(Boolean).length;
    }
    const mean = total / N;
    expect(mean).toBeGreaterThan(124);
    expect(mean).toBeLessThan(132);
  });
});
