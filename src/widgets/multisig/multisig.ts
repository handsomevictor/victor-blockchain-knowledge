// 多签 / 门槛安全计算器的纯逻辑。
// n 个签名者（n 把钥匙），凑够 m 个签名就能放款（m-of-n）。
// 攻击：每把钥匙在一段时间内被攻破的概率 p；攻击者凑够 m 把就能伪造放款。
// 活性：每把钥匙离线的概率 q；离线的 ≥ n − m + 1 把时，剩下的不到 m 把，桥就卡住。
// “同一运营者控制 k 把”：前 k 把钥匙要么一起出事、要么都没事（概率同单把），其余 n − k 把各自独立。
// k = 1 就是最常见的“各自独立”假设。

/** 组合数 C(n, k)（n 不大时精确；这里 n ≤ 200）。 */
export function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/** 二项分布尾概率 P(X ≥ m)，X ~ Bin(n, p)。 */
export function tailAtLeast(n: number, m: number, p: number): number {
  if (m <= 0) return 1;
  if (m > n) return 0;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  // 从小项往大项加，减少舍入误差；用对数避免 p^k 下溢
  const lp = Math.log(p), lq = Math.log1p(-p);
  let s = 0;
  for (let k = n; k >= m; k--) s += Math.exp(logBinom(n, k) + k * lp + (n - k) * lq);
  // 真实概率 > 0，但可能小到超出双精度（< 5×10⁻³²⁴）而算成 0：保留一个最小正数，界面显示“小于 10⁻³⁰⁰”
  return Math.min(1, Math.max(s, Number.MIN_VALUE));
}

function logBinom(n: number, k: number): number {
  let r = 0;
  k = Math.min(k, n - k);
  for (let i = 1; i <= k; i++) r += Math.log(n - k + i) - Math.log(i);
  return r;
}

export type Setup = { n: number; m: number; k: number };

/** 至少有 need 把钥匙“出事”的概率：前 k 把同生共死（概率 x），其余 n − k 把各自独立（概率 x）。 */
function atLeastCorrelated(n: number, need: number, x: number, k: number): number {
  const kk = Math.max(1, Math.min(k, n));
  if (kk === 1) return tailAtLeast(n, need, x);
  const rest = n - kk;
  return x * tailAtLeast(rest, need - kk, x) + (1 - x) * tailAtLeast(rest, need, x);
}

/** 攻击者凑够 m 把钥匙的概率。 */
export function attackProb(s: Setup & { p: number }): number {
  return atLeastCorrelated(s.n, s.m, s.p, s.k);
}

/** 卡住（凑不够 m 个在线签名者）的概率：离线 ≥ n − m + 1。 */
export function stuckProb(s: Setup & { q: number }): number {
  return atLeastCorrelated(s.n, s.n - s.m + 1, s.q, s.k);
}

/** 攻击者最少要攻破几个“独立的一方”：拿下那个控制 k 把的运营者算 1 个。 */
export function minEntities(n: number, m: number, k: number): number {
  const kk = Math.max(1, Math.min(k, n));
  if (kk >= m) return 1;
  return kk === 1 ? m : 1 + (m - kk);
}

/** 固定 n、p、q、k，门槛 m 从 1 到 n：攻击概率与卡住概率此消彼长。 */
export function tradeoff(n: number, p: number, q: number, k: number) {
  return Array.from({ length: n }, (_, i) => {
    const m = i + 1;
    return { m, attack: attackProb({ n, m, p, k }), stuck: stuckProb({ n, m, q, k }) };
  });
}

export type Preset = { id: string; name: string; n: number; m: number; k: number; note: string };

/** 预设：门槛与签名者数见正文（截至 2026-12 核实）；k 是“同一运营者控制的钥匙数”。 */
export const PRESETS: Preset[] = [
  { id: "ronin", name: "Ronin 2022（5/9）", n: 9, m: 5, k: 5, note: "Sky Mavis 自己有 4 把，还能替 Axie DAO 代签第 5 把：攻破一家就够了。" },
  { id: "harmony", name: "Harmony 2022（2/5）", n: 5, m: 2, k: 1, note: "5 把里 2 把就能放款，门槛极低。" },
  { id: "wormhole", name: "Wormhole 守护者（13/19）", n: 19, m: 13, k: 1, note: "19 个守护者各自独立运营，要 13 个签名。" },
  { id: "liquid", name: "Liquid 联盟（11/15）", n: 15, m: 11, k: 1, note: "15 个功能节点，11 个签名（16.7 节）。" },
  { id: "hyperliquid", name: "Hyperliquid 旧桥一组（3/4）", n: 4, m: 3, k: 1, note: "热、冷两组各 4 个签名者，要超过 2/3 的权重，即 4 个里 3 个（15.7 节）。" },
];

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 解析整数输入（签名者数、门槛等）。 */
export function parseCount(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim();
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^\d+$/.test(t)) return { ok: false, error: `${name}要填一个正整数（如 9）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min} 到 ${max} 之间。` };
  return { ok: true, value: v };
}

/** 解析百分比输入（可带 %），返回 0–1 的小数。 */
export function parsePct(text: string, name: string): Parsed {
  const t = text.trim().replace(/[%％]$/, "").trim();
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填 0 到 100 之间的数字（单位 %）。` };
  const v = Number(t);
  if (v > 100) return { ok: false, error: `${name}不能超过 100%。` };
  return { ok: true, value: v / 100 };
}

/** 把概率写成人话：“约 1/x”或百分比。 */
export function humanProb(x: number): string {
  if (x <= 0) return "0";
  if (x < 1e-300) return "小于 10⁻³⁰⁰";
  if (x >= 0.9995) return "约 100%";
  if (x >= 0.01) return `约 ${(x * 100).toFixed(x >= 0.1 ? 0 : 1)}%`;
  const inv = 1 / x;
  if (inv < 1e6) return `约 1/${Math.round(inv).toLocaleString("en-US")}`;
  let e = Math.floor(Math.log10(x));
  let mant = x / 10 ** e;
  if (Number(mant.toFixed(1)) >= 10) { mant /= 10; e += 1; }
  return `约 ${mant.toFixed(1)}×10${sup(e)}`;
}

/** “一家控制 k 把”的攻击概率 a 是独立假设下 b 的多少倍（文字，前面带空格以便接在“是独立假设的”后面）。 */
export function ratioText(a: number, b: number): string {
  if (a <= 0 && b <= 0) return "（两者都是 0）";
  if (b <= 0) return "无穷多倍";
  if (a < 1e-300 && b < 1e-300) return "多少倍算不出来（两者都小于 10⁻³⁰⁰）";
  const r = a / b;
  if (b < 1e-300 || !Number.isFinite(r) || r >= 1e300) return " 超过 10³⁰⁰ 倍";
  if (r < 1.05) return " 1 倍左右（差别不大）";
  if (r < 1000) return ` ${r < 10 ? r.toFixed(1) : Math.round(r).toLocaleString("en-US")} 倍`;
  let e = Math.floor(Math.log10(r));
  let mant = r / 10 ** e;
  if (Number(mant.toFixed(1)) >= 10) { mant /= 10; e += 1; }
  return ` 约 ${mant.toFixed(1)}×10${sup(e)} 倍`;
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
/** 把整数写成上标，如 -22 → ⁻²²。 */
export const sup = (n: number) => String(n).split("").map((ch) => SUP[ch] ?? ch).join("");
