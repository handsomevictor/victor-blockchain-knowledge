// ABI 编码器的纯逻辑：把“函数签名 + 参数”变成调用数据（calldata），逐字节标注含义。
// 支持 uintN、address、bool、string；地址只用占位名字，不造任何十六进制地址。
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type Param = { canon: string; kind: "uint" | "address" | "bool" | "string"; bits: number };
export type Sig = { ok: true; name: string; params: Param[]; canonical: string; notes: string[] };
export type Bad = { ok: false; error: string };
export type Word = {
  pos: number; // 从参数区开头数起的字节位置
  bytes: string[]; // 32 个：两位十六进制，或占位“··”
  payload: [number, number]; // 真正有内容的字节范围，其余是补的 0
  kind: "value" | "offset" | "length" | "data";
  arg: number; // 属于第几个参数（从 0 数）
  note: string;
};
export type Encoded = { ok: true; selector: string; words: Word[]; size: number };

export const ADDRESS_NAMES = ["Alice", "Bob", "存钱罐"];
const MAX_PARAMS = 6;
const MAX_STRING = 96;
export const MAX_UINT256 = 2n ** 256n - 1n;

export const PRESETS: { label: string; sig: string; args: string[] }[] = [
  { label: "存入", sig: "deposit()", args: [] },
  { label: "取回 0.5 ETH", sig: "withdraw(uint256)", args: ["500000000000000000"] },
  { label: "查余额", sig: "balanceOf(address)", args: ["Alice"] },
  { label: "ERC-20 转账", sig: "transfer(address,uint256)", args: ["Bob", "1000000"] },
  { label: "无限授权", sig: "approve(address,uint256)", args: ["存钱罐", "无限"] },
  { label: "NFT 全部授权", sig: "setApprovalForAll(address,bool)", args: ["Bob", "true"] },
  { label: "带文字", sig: "leaveNote(uint256,string)", args: ["7", "你好 dApp"] },
];

export const selectorOf = (canonical: string) => bytesToHex(keccak_256(utf8ToBytes(canonical)).slice(0, 4));

export function parseSignature(text: string): Sig | Bad {
  let t = text.trim().replace(/（/g, "(").replace(/）/g, ")").replace(/，/g, ",");
  if (t === "") return { ok: false, error: "请输入函数签名，例如 withdraw(uint256)。" };
  t = t.replace(/^function\s+/, "");
  const m = t.match(/^([^()]*)\(([^()]*)\)(?:\s+[\w\s()]*)?;?$/);
  if (!m) return { ok: false, error: "要写成“函数名(参数类型,…)”，例如 withdraw(uint256)。" };
  const name = m[1].trim();
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) return { ok: false, error: "函数名只能用字母、数字、_ 和 $，而且不能以数字开头。" };
  const params: Param[] = [];
  const notes: string[] = [];
  const raw = m[2].trim() === "" ? [] : m[2].split(",");
  if (raw.length > MAX_PARAMS) return { ok: false, error: `最多支持 ${MAX_PARAMS} 个参数。` };
  for (let i = 0; i < raw.length; i++) {
    const type = raw[i].trim().split(/\s+/)[0]; // 去掉参数名
    if (type === "") return { ok: false, error: `第 ${i + 1} 个参数是空的，检查一下多余的逗号。` };
    const u = type.match(/^uint(\d*)$/);
    if (u) {
      const bits = u[1] === "" ? 256 : Number(u[1]);
      if (bits < 8 || bits > 256 || bits % 8 !== 0) return { ok: false, error: `没有 ${type} 这种类型：位数要是 8 到 256 之间、8 的倍数。` };
      if (u[1] === "" && notes.length === 0) notes.push("uint 是 uint256 的简写，算选择器时要写全名。");
      params.push({ canon: `uint${bits}`, kind: "uint", bits });
    } else if (type === "address" || type === "bool" || type === "string") params.push({ canon: type, kind: type, bits: 0 });
    else return { ok: false, error: `这个小工具只支持 uint、address、bool、string，不支持“${type}”。` };
  }
  return { ok: true, name, params, canonical: `${name}(${params.map((p) => p.canon).join(",")})`, notes };
}

const zeros = (n: number): string[] => Array(n).fill("00");
const pairs = (hex: string): string[] => hex.match(/../g) ?? [];

/** 把一个非负整数放进 32 字节，靠右、左边补 0。 */
function numWord(v: bigint): { bytes: string[]; payload: [number, number] } {
  const bytes = pairs(v.toString(16).padStart(64, "0"));
  const first = bytes.findIndex((b) => b !== "00");
  return { bytes, payload: [first === -1 ? 31 : first, 32] };
}

export function encode(sig: Sig, args: string[]): Encoded | Bad {
  const n = sig.params.length;
  const head: Omit<Word, "pos">[] = [];
  const tail: Omit<Word, "pos">[] = [];
  for (let i = 0; i < n; i++) {
    const p = sig.params[i];
    const text = args[i] ?? "";
    const t = text.trim();
    const bad = (msg: string): Bad => ({ ok: false, error: `第 ${i + 1} 个参数${msg}` });
    if (t === "" && p.kind !== "string") return bad("还没填。");
    if (p.kind === "uint") {
      let v: bigint;
      const clean = t.replace(/[,，]/g, "");
      if (t === "无限") {
        if (p.bits !== 256) return bad("：“无限”只用于 uint256。");
        v = MAX_UINT256;
      } else if (/^-\d+$/.test(clean)) return bad("：uint 是无符号整数，不能是负数。");
      else if (!/^\d+$/.test(clean)) return bad("：只能填整数。合约里没有小数，1.5 ETH 要写成 1500000000000000000 wei。");
      else v = BigInt(clean);
      if (v >= 2n ** BigInt(p.bits)) return bad(p.bits <= 64 ? `：${p.canon} 最大是 ${2n ** BigInt(p.bits) - 1n}。` : `：超过了 ${p.canon} 能装的最大数。`);
      const w = numWord(v);
      const note = v === MAX_UINT256 ? "2²⁵⁶ − 1，全是 ff：这就是“无限授权”的样子。" : `数字 ${v.toLocaleString("en-US")}，写成十六进制，靠右放，左边补 0。`;
      head.push({ ...w, kind: "value", arg: i, note });
    } else if (p.kind === "bool") {
      if (t !== "true" && t !== "false") return bad("：bool 只能填 true 或 false。");
      head.push({ ...numWord(t === "true" ? 1n : 0n), kind: "value", arg: i, note: `${t}：用 ${t === "true" ? 1 : 0} 表示，也占满 32 字节。` });
    } else if (p.kind === "address") {
      const real = t.match(/^0x([0-9a-fA-F]{40})$/);
      if (!real && !ADDRESS_NAMES.includes(t)) return bad("：地址请填 Alice、Bob、存钱罐（占位），或粘贴 0x 开头的 40 位十六进制。");
      head.push({
        bytes: [...zeros(12), ...(real ? pairs(real[1].toLowerCase()) : Array(20).fill("··"))], payload: [12, 32], kind: "value", arg: i,
        note: real ? "你粘贴的地址，20 字节；前面补 12 个 0。" : `${t} 的地址，20 字节（占位，用 ·· 表示）；前面补 12 个 0。`,
      });
    } else {
      const data = utf8ToBytes(text);
      if (data.length > MAX_STRING) return bad(`：文字太长，这里最多 ${MAX_STRING} 字节（一个汉字占 3 字节）。`);
      const at = n * 32 + tail.length * 32;
      head.push({ ...numWord(BigInt(at)), kind: "offset", arg: i, note: `长度不固定，这里只放位置：内容从参数区第 ${at} 字节开始。` });
      tail.push({ ...numWord(BigInt(data.length)), kind: "length", arg: i, note: `文字长度：${data.length} 字节。` });
      for (let k = 0; k < data.length; k += 32) {
        const part = data.slice(k, k + 32);
        tail.push({ bytes: [...pairs(bytesToHex(part)), ...zeros(32 - part.length)], payload: [0, part.length], kind: "data", arg: i, note: "文字的 UTF-8 编码，靠左放，右边补 0。" });
      }
    }
  }
  const words = [...head, ...tail].map((w, i) => ({ ...w, pos: i * 32 }));
  return { ok: true, selector: selectorOf(sig.canonical), words, size: 4 + 32 * words.length };
}
