import { describe, it, expect } from "vitest";
import { parseSignature, encode, selectorOf, PRESETS, type Encoded } from "../src/widgets/abienc/abienc";

const enc = (sig: string, args: string[]): Encoded => {
  const p = parseSignature(sig);
  if (!p.ok) throw new Error(p.error);
  const r = encode(p, args);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const hex = (e: Encoded) => e.selector + e.words.map((w) => w.bytes.join("")).join("");
const err = (sig: string, args: string[] = []) => {
  const p = parseSignature(sig);
  if (!p.ok) return p.error;
  const r = encode(p, args);
  return r.ok ? null : r.error;
};
const word = (n: bigint | number) => n.toString(16).padStart(64, "0");

describe("selectors", () => {
  it("matches the selectors solc reports for Jar.sol and the well-known ERC-20 ones", () => {
    expect(selectorOf("deposit()")).toBe("d0e30db0");
    expect(selectorOf("withdraw(uint256)")).toBe("2e1a7d4d");
    expect(selectorOf("balanceOf(address)")).toBe("70a08231");
    expect(selectorOf("total()")).toBe("2ddbd13a");
    expect(selectorOf("transfer(address,uint256)")).toBe("a9059cbb");
    expect(selectorOf("approve(address,uint256)")).toBe("095ea7b3");
  });
  it("canonicalises spaces, full-width punctuation, parameter names and the uint alias", () => {
    for (const s of ["withdraw(uint)", " withdraw ( uint256 amount ) ", "withdraw（uint256）", "function withdraw(uint256 amount) external"]) {
      const p = parseSignature(s);
      expect(p.ok && p.canonical, s).toBe("withdraw(uint256)");
    }
    const p = parseSignature("transfer(address to，uint256 amount)");
    expect(p.ok && p.canonical).toBe("transfer(address,uint256)");
    const q = parseSignature("withdraw(uint)");
    expect(q.ok && q.notes).toEqual(["uint 是 uint256 的简写，算选择器时要写全名。"]);
    const r = parseSignature("withdraw(uint256)");
    expect(r.ok && r.notes).toEqual([]);
  });
  it("one letter changes the selector", () => {
    expect(selectorOf("Withdraw(uint256)")).not.toBe(selectorOf("withdraw(uint256)"));
    expect(selectorOf("withdraw(uint128)")).not.toBe(selectorOf("withdraw(uint256)"));
  });
});

describe("encoding", () => {
  it("no arguments: only the four selector bytes", () => {
    const e = enc("deposit()", []);
    expect(hex(e)).toBe("d0e30db0");
    expect(e.size).toBe(4);
  });
  it("uint256 is left-padded to 32 bytes", () => {
    const e = enc("withdraw(uint256)", ["500000000000000000"]);
    expect(hex(e)).toBe("2e1a7d4d" + word(500000000000000000n));
    expect(e.size).toBe(36);
    expect(e.words[0].payload).toEqual([24, 32]); // 0x06f05b59d3b20000 是 8 字节
  });
  it("zero highlights its last byte only", () => {
    expect(enc("withdraw(uint256)", ["0"]).words[0].payload).toEqual([31, 32]);
  });
  it("“无限” is 32 bytes of ff, only for uint256", () => {
    const e = enc("approve(address,uint256)", ["Alice", "无限"]);
    expect(e.words[1].bytes.every((b) => b === "ff")).toBe(true);
    expect(e.words[1].payload).toEqual([0, 32]);
    expect(err("f(uint8)", ["无限"])).toBe("第 1 个参数：“无限”只用于 uint256。");
  });
  it("address placeholders keep the 12 zero bytes and never invent an address", () => {
    const w = enc("balanceOf(address)", ["Bob"]).words[0];
    expect(w.bytes.slice(0, 12)).toEqual(Array(12).fill("00"));
    expect(w.bytes.slice(12)).toEqual(Array(20).fill("··"));
    expect(w.payload).toEqual([12, 32]);
    expect(w.note).toBe("Bob 的地址，20 字节（占位，用 ·· 表示）；前面补 12 个 0。");
  });
  it("accepts a pasted 20-byte hex address", () => {
    const raw = Array.from({ length: 20 }, (_, i) => ((i * 37 + Math.floor(Math.random() * 200)) % 256).toString(16).padStart(2, "0"));
    const w = enc("balanceOf(address)", ["0x" + raw.join("")]).words[0];
    expect(w.bytes.slice(12)).toEqual(raw);
    expect(w.bytes.slice(0, 12)).toEqual(Array(12).fill("00"));
  });
  it("bool is 1 or 0", () => {
    expect(hex(enc("f(bool)", ["true"])).slice(8)).toBe(word(1));
    expect(hex(enc("f(bool)", ["false"])).slice(8)).toBe(word(0));
  });
  it("string: offset in the head, then length, then right-padded data", () => {
    const e = enc("say(string)", ["dApp"]);
    expect(hex(e).slice(8)).toBe(word(32) + word(4) + "64417070".padEnd(64, "0"));
    expect(e.words.map((w) => w.kind)).toEqual(["offset", "length", "data"]);
    expect(e.words[2].payload).toEqual([0, 4]);
  });
  it("two strings and a number: offsets count from the start of the arguments", () => {
    const long = "a".repeat(33);
    const e = enc("f(string,uint8,string)", [long, "7", "存"]);
    expect(hex(e).slice(8)).toBe(
      word(96) + word(7) + word(96 + 32 + 64) + word(33) + "61".repeat(32) + "61".padEnd(64, "0") + word(3) + "e5ad98".padEnd(64, "0"),
    );
    expect(e.size).toBe(4 + 32 * 8);
    expect(e.words.map((w) => w.pos)).toEqual([0, 32, 64, 96, 128, 160, 192, 224]);
  });
  it("spaces inside a string are data, not trimmed", () => {
    expect(enc("f(string)", [" a "]).words[2].bytes.slice(0, 4)).toEqual(["20", "61", "20", "00"]);
  });
  it("empty string has a length word and no data words", () => {
    expect(hex(enc("f(string)", [""])).slice(8)).toBe(word(32) + word(0));
  });
  it("every word is exactly 32 bytes and size adds up", () => {
    for (const p of PRESETS) {
      const e = enc(p.sig, p.args);
      for (const w of e.words) expect(w.bytes).toHaveLength(32);
      expect(e.size).toBe(4 + 32 * e.words.length);
    }
  });
});

describe("bad input gets a Chinese message", () => {
  it("signature problems", () => {
    expect(err("")).toBe("请输入函数签名，例如 withdraw(uint256)。");
    expect(err("withdraw")).toBe("要写成“函数名(参数类型,…)”，例如 withdraw(uint256)。");
    expect(err("withdraw(uint256")).toBe("要写成“函数名(参数类型,…)”，例如 withdraw(uint256)。");
    expect(err("1x(uint256)")).toBe("函数名只能用字母、数字、_ 和 $，而且不能以数字开头。");
    expect(err("f(uint256,)")).toBe("第 2 个参数是空的，检查一下多余的逗号。");
    expect(err("f(uint7)")).toBe("没有 uint7 这种类型：位数要是 8 到 256 之间、8 的倍数。");
    expect(err("f(uint12)")).toBe("没有 uint12 这种类型：位数要是 8 到 256 之间、8 的倍数。");
    expect(err("f(uint264)")).toBe("没有 uint264 这种类型：位数要是 8 到 256 之间、8 的倍数。");
    expect(err("f(uint256[])")).toBe("这个小工具只支持 uint、address、bool、string，不支持“uint256[]”。");
    expect(err("f(" + Array(7).fill("bool").join(",") + ")")).toBe("最多支持 6 个参数。");
  });
  it("argument problems name the argument", () => {
    expect(err("f(uint8)", ["256"])).toBe("第 1 个参数：uint8 最大是 255。");
    expect(err("f(uint8)", ["255"])).toBeNull();
    expect(err("f(uint256)", [(2n ** 256n).toString()])).toBe("第 1 个参数：超过了 uint256 能装的最大数。");
    expect(err("f(uint256)", ["-1"])).toBe("第 1 个参数：uint 是无符号整数，不能是负数。");
    expect(err("f(uint256)", ["1.5"])).toBe("第 1 个参数：只能填整数。合约里没有小数，1.5 ETH 要写成 1500000000000000000 wei。");
    expect(err("f(uint256)", [""])).toBe("第 1 个参数还没填。");
    expect(err("f(bool,bool)", ["true", "yes"])).toBe("第 2 个参数：bool 只能填 true 或 false。");
    expect(err("f(address)", ["Carol"])).toBe("第 1 个参数：地址请填 Alice、Bob、存钱罐（占位），或粘贴 0x 开头的 40 位十六进制。");
    expect(err("f(string)", ["a".repeat(97)])).toBe("第 1 个参数：文字太长，这里最多 96 字节（一个汉字占 3 字节）。");
    expect(err("f(string)", ["a".repeat(96)])).toBeNull();
  });
});

describe("every preset, every explanation, written out by hand", () => {
  const notes = (label: string) => {
    const p = PRESETS.find((x) => x.label === label)!;
    return enc(p.sig, p.args).words.map((w) => `参数${w.arg + 1}|${w.kind}|${w.pos}|${w.payload.join("-")}|${w.note}`);
  };
  it("covers all presets", () => {
    expect(PRESETS.map((p) => p.label)).toEqual(["存入", "取回 0.5 ETH", "查余额", "ERC-20 转账", "无限授权", "NFT 全部授权", "带文字"]);
  });
  it("存入", () => expect(notes("存入")).toEqual([]));
  it("取回 0.5 ETH", () =>
    // 5×10¹⁷ = 0x06f0…，8 字节，所以占第 24–31 字节
    expect(notes("取回 0.5 ETH")).toEqual(["参数1|value|0|24-32|数字 500,000,000,000,000,000，写成十六进制，靠右放，左边补 0。"]));
  it("查余额", () => expect(notes("查余额")).toEqual(["参数1|value|0|12-32|Alice 的地址，20 字节（占位，用 ·· 表示）；前面补 12 个 0。"]));
  it("ERC-20 转账", () =>
    // 1,000,000 = 0x0f4240，3 字节
    expect(notes("ERC-20 转账")).toEqual([
      "参数1|value|0|12-32|Bob 的地址，20 字节（占位，用 ·· 表示）；前面补 12 个 0。",
      "参数2|value|32|29-32|数字 1,000,000，写成十六进制，靠右放，左边补 0。",
    ]));
  it("无限授权", () =>
    expect(notes("无限授权")).toEqual([
      "参数1|value|0|12-32|存钱罐 的地址，20 字节（占位，用 ·· 表示）；前面补 12 个 0。",
      "参数2|value|32|0-32|2²⁵⁶ − 1，全是 ff：这就是“无限授权”的样子。",
    ]));
  it("NFT 全部授权", () =>
    expect(notes("NFT 全部授权")).toEqual([
      "参数1|value|0|12-32|Bob 的地址，20 字节（占位，用 ·· 表示）；前面补 12 个 0。",
      "参数2|value|32|31-32|true：用 1 表示，也占满 32 字节。",
    ]));
  it("带文字", () =>
    // “你好 dApp”：两个汉字 6 字节 + 空格 1 + dApp 4 = 11 字节；两个参数的头部占 64 字节
    expect(notes("带文字")).toEqual([
      "参数1|value|0|31-32|数字 7，写成十六进制，靠右放，左边补 0。",
      "参数2|offset|32|31-32|长度不固定，这里只放位置：内容从参数区第 64 字节开始。",
      "参数2|length|64|31-32|文字长度：11 字节。",
      "参数2|data|96|0-11|文字的 UTF-8 编码，靠左放，右边补 0。",
    ]));
  it("false, and a pasted address", () => {
    expect(enc("f(bool)", ["false"]).words[0].note).toBe("false：用 0 表示，也占满 32 字节。");
    const raw = "0x" + Array.from({ length: 20 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
    expect(enc("f(address)", [raw]).words[0].note).toBe("你粘贴的地址，20 字节；前面补 12 个 0。");
  });
});
