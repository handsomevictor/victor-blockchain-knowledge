// 协议收入拆分：用户付的钱分给谁，并按 DeFiLlama 的口径标注。
// 费用（Fees）= 用户付给协议的全部；供给方收入（Supply-side revenue）= 分给 LP / 存款人的部分；
// 收入（Revenue）= 协议自己留下的部分；持有者收入（Holders revenue）= 其中流向代币持有者的部分（回购、销毁、分红）。
// 前端公司另收的费用不算协议的费用（DeFiLlama 把它记在前端自己名下）。

export type Mode = "trade" | "lend";
export type Inputs = {
  mode: Mode;
  base: number; // 交易量，或借出的金额（美元）
  rate: number; // 交易费率（%），或借款年利率（%）
  protocolShare: number; // 协议从费用里拿走的比例（%）：费用开关 / 储备因子
  holderShare: number; // 协议收入里拿去回购销毁或分给持有者的比例（%）
  frontFee: number; // 前端另收的费率（%，只在交易类里有）
};

export function split(inp: Inputs) {
  const fees = (inp.base * inp.rate) / 100;
  const revenue = (fees * inp.protocolShare) / 100;
  const supplySide = fees - revenue;
  const holders = (revenue * inp.holderShare) / 100;
  const treasury = revenue - holders;
  const frontend = inp.mode === "trade" ? (inp.base * inp.frontFee) / 100 : 0;
  return { fees, revenue, supplySide, holders, treasury, frontend, userCost: fees + frontend };
}

export const PRESETS: { id: string; label: string; note: string; inputs: Inputs; shareText: string }[] = [
  {
    id: "uni-before", label: "Uniswap 0.3% 池（开关打开前）",
    note: "2025-12 之前：0.3% 全部归 LP，协议收入为 0；Uniswap Labs 的官方前端另对部分交易收 0.25%（2024-04 起），这笔钱归公司，不算协议收入。",
    inputs: { mode: "trade", base: 1e9, rate: 0.3, protocolShare: 0, holderShare: 0, frontFee: 0.25 }, shareText: "0",
  },
  {
    id: "uni-after", label: "Uniswap 0.3% 池（开关打开后）",
    note: "UNIfication（2025-12 通过）：0.3% 档的池子，协议拿 LP 手续费的 1/6（v2 即 0.05%），这部分全部用来销毁 UNI；Labs 前端费降为 0。",
    inputs: { mode: "trade", base: 1e9, rate: 0.3, protocolShare: 100 / 6, holderShare: 100, frontFee: 0 }, shareText: "1/6",
  },
  {
    id: "lend", label: "借贷协议（储备因子 15%）",
    note: "借款人付的利息就是费用；协议按储备因子（这里假设 15%）留下一部分进金库，其余分给存款人。拿多少去回购代币由治理决定，这里先填 0。",
    inputs: { mode: "lend", base: 1e9, rate: 5, protocolShare: 15, holderShare: 0, frontFee: 0 }, shareText: "15",
  },
  {
    id: "hl", label: "Hyperliquid 式（几乎全部回购）",
    note: "起步档吃单费 0.045%；官方没公布分成，常见说法是约 97%–99% 进援助基金自动买入 HYPE、视同销毁（15.8 节），这里取 99%；剩下的给 HLP。",
    inputs: { mode: "trade", base: 1e9, rate: 0.045, protocolShare: 99, holderShare: 100, frontFee: 0 }, shareText: "99",
  },
];

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

const num = /^\d+(\.\d+)?$/;

/** 比例：可以写百分数（15）或分数（1/6）。返回百分数。 */
export function parseShare(text: string, name: string): Parsed {
  const t = text.trim().replace(/[%％\s]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  const m = t.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  let v: number;
  if (m) {
    const d = Number(m[2]);
    if (d === 0) return { ok: false, error: `${name}的分母不能是 0。` };
    v = (Number(m[1]) / d) * 100;
  } else if (num.test(t)) {
    v = Number(t);
  } else {
    return { ok: false, error: `${name}要填 0 到 100 的百分数（如 15），或分数（如 1/6）。` };
  }
  if (v > 100 + 1e-9) return { ok: false, error: `${name}不能超过 100%。` };
  return { ok: true, value: Math.min(100, v) };
}

export function parseBase(text: string): Parsed {
  const t = text.trim().replace(/[,，\s]/g, "");
  if (t === "") return { ok: false, error: "请填写金额。" };
  if (!num.test(t)) return { ok: false, error: "金额要填一个正数（如 1000000000）。" };
  const v = Number(t);
  if (!(v > 0)) return { ok: false, error: "金额要大于 0。" };
  if (v > 1e15) return { ok: false, error: "金额太大了（上限 1,000 万亿美元）。" };
  return { ok: true, value: v };
}

export function parseRate(text: string, name: string, min: number, max: number): Parsed {
  const t = text.trim().replace(/[%％\s]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!num.test(t)) return { ok: false, error: `${name}要填一个不小于 0 的数（如 0.3）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min} 到 ${max} 之间（单位 %）。` };
  return { ok: true, value: v };
}
