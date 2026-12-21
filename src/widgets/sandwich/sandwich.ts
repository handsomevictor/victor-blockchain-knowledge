// 三明治攻击模拟器的纯逻辑。
// 一个虚构的恒定乘积池（Uniswap v2 式，x·y = k）：USDC 储备 x、ETH 储备 y、手续费 f。
// 手续费从输入里扣，留在池子里，所以每笔交易后 x·y 只会略增、不会减少。
//   用 in 换出：out = (1−f)·in·R_out / (R_in + (1−f)·in)
// 三笔交易：攻击者前置买入 a USDC → 用户买入 u USDC → 攻击者把前置买到的 ETH 全部卖回。
// 用户的“最少收到”= 按签名时的池子报价 × (1 − 滑点容忍度)；收到的少于它，用户交易回滚。
// 攻击者在“不让用户交易回滚”的前提下，选利润最大的前置买入量。

export type Pool = { usdc: number; eth: number; fee: number };

/** 虚构的池子：1,000 ETH + 3,000,000 USDC，现价 3000 USDC/ETH，手续费 0.3%。 */
export const DEFAULT_POOL: Pool = { usdc: 3_000_000, eth: 1_000, fee: 0.003 };

export function getOut(amountIn: number, reserveIn: number, reserveOut: number, fee: number): number {
  if (amountIn <= 0) return 0;
  const g = (1 - fee) * amountIn;
  return (g * reserveOut) / (reserveIn + g);
}

/** 没有人插队时，u USDC 能买到多少 ETH（钱包签名前给你看的报价）。 */
export const quote = (p: Pool, u: number) => getOut(u, p.usdc, p.eth, p.fee);

/**
 * 不让用户回滚的最大前置买入量（解析解）。
 * 记 γ = 1 − f，m = 最少收到。前置 a 之后池子是 (X + a, X·Y/(X + γa))，
 * 用户收到 γ·u·X·Y / ((X + γa)(X + a + γu))，令它 ≥ m，整理成
 *   γ·a² + (X(1+γ) + γ²u)·a + X(X + γu) − γ·u·X·Y/m ≤ 0，
 * 取正根。
 */
export function maxFrontrun(p: Pool, u: number, slip: number): number {
  if (u <= 0 || slip <= 0) return 0;
  const g = 1 - p.fee;
  const X = p.usdc, Y = p.eth;
  const m = quote(p, u) * (1 - slip);
  const A = g;
  const B = X * (1 + g) + g * g * u;
  const C = X * (X + g * u) - (g * u * X * Y) / m;
  if (C >= 0) return 0;
  // 数值稳定的求根写法：(−B + √(B² − 4AC)) / 2A = −2C / (B + √(B² − 4AC))
  return (-2 * C) / (B + Math.sqrt(B * B - 4 * A * C));
}

export type SandwichResult = {
  a: number; // 前置买入的 USDC
  frontEth: number; // 前置买到的 ETH
  quoteOut: number; // 没人插队时用户本该拿到的 ETH
  minOut: number; // 用户的“最少收到”
  victimOut: number; // 用户实际拿到的 ETH（回滚时为 0）
  victimOk: boolean;
  backUsdc: number; // 后置卖出拿回的 USDC
  grossProfit: number; // backUsdc − a（未扣 gas / 小费）
  victimLossEth: number; // quoteOut − victimOut
  prices: [number, number, number, number]; // 初始、前置后、用户后、后置后 的池内价格（USDC/ETH）
  finalPool: { usdc: number; eth: number };
};

const price = (x: number, y: number) => x / y;

export function sandwich(p: Pool, u: number, slip: number, a: number): SandwichResult {
  const q = quote(p, u);
  const minOut = q * (1 - slip);
  let x = p.usdc, y = p.eth;
  const prices: number[] = [price(x, y)];
  const e = getOut(a, x, y, p.fee);
  x += a; y -= e;
  prices.push(price(x, y));
  const v = getOut(u, x, y, p.fee);
  // 允许极小的浮点误差（相对 1e-12），避免恰好卡在边界上时被误判回滚
  const victimOk = v >= minOut * (1 - 1e-12);
  if (victimOk) { x += u; y -= v; }
  prices.push(price(x, y));
  const back = getOut(e, y, x, p.fee);
  x -= back; y += e;
  prices.push(price(x, y));
  return {
    a, frontEth: e, quoteOut: q, minOut,
    victimOut: victimOk ? v : 0, victimOk,
    backUsdc: back, grossProfit: back - a,
    victimLossEth: victimOk ? q - v : 0,
    prices: prices as SandwichResult["prices"],
    finalPool: { usdc: x, eth: y },
  };
}

export type Best = { a: number; gross: number; net: number; worth: boolean; result: SandwichResult };

/** 攻击者的最优选择：在 [0, 最大前置量] 上找毛利最大的 a；cost 是两笔交易的 gas + 给建块者的小费。 */
export function bestSandwich(p: Pool, u: number, slip: number, cost: number): Best {
  const hi = maxFrontrun(p, u, slip);
  const profit = (a: number) => sandwich(p, u, slip, a).grossProfit;
  if (hi <= 0) {
    const r = sandwich(p, u, slip, 0);
    return { a: 0, gross: 0, net: -cost, worth: false, result: r };
  }
  // 先粗网格，再在最好的格子附近做黄金分割搜索
  const N = 512;
  let bi = 0, bv = -Infinity;
  for (let i = 0; i <= N; i++) {
    const v = profit((hi * i) / N);
    if (v > bv) { bv = v; bi = i; }
  }
  let lo = (hi * Math.max(0, bi - 1)) / N, up = (hi * Math.min(N, bi + 1)) / N;
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = up - phi * (up - lo), d = lo + phi * (up - lo);
  let fc = profit(c), fd = profit(d);
  for (let k = 0; k < 80; k++) {
    if (fc > fd) { up = d; d = c; fd = fc; c = up - phi * (up - lo); fc = profit(c); }
    else { lo = c; c = d; fc = fd; d = lo + phi * (up - lo); fd = profit(d); }
  }
  let a = (lo + up) / 2;
  let g = profit(a);
  if (bv > g) { a = (hi * bi) / N; g = bv; }
  if (g <= 0) {
    // 前置多少都亏：不夹
    const r = sandwich(p, u, slip, 0);
    return { a: 0, gross: 0, net: -cost, worth: false, result: r };
  }
  const net = g - cost;
  return { a, gross: g, net, worth: net >= MIN_WORTH_USD, result: sandwich(p, u, slip, a) };
}

/** 滑点从 s0 到 s1 均匀取 n 个点，每个点上攻击者的最优净利润（不值得夹时记 0）。 */
export function profitCurve(p: Pool, u: number, s0: number, s1: number, n: number, cost = 0) {
  return Array.from({ length: n }, (_, i) => {
    const slip = n === 1 ? s0 : s0 + ((s1 - s0) * i) / (n - 1);
    const b = bestSandwich(p, u, slip, cost);
    return { slip, net: b.worth ? b.net : 0 };
  });
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 解析输入框：允许千分位逗号和首尾空格；空、非数字、超出范围都给中文提示。 */
export function parseNum(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个普通数字（如 30000 或 0.5）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}

export type Accounting = {
  lossEth: number; // 用户少拿的 ETH（留在了池子里）
  postPrice: number; // 没人插队时、用户成交后的池内价格（USDC/ETH）
  lossUsd: number; // lossEth × postPrice
  gross: number; // 攻击者毛利（从池子里拿走的 USDC）
  poolNet: number; // 池子净得 = lossUsd − gross（归流动性提供者）
  attackerFees: number; // 攻击者两次交易付给池子的手续费，按 postPrice 折算
};

/**
 * 对账：与“没人插队”相比，池子最后多了用户少拿的那些 ETH、少了攻击者毛利那么多 USDC（精确成立）。
 * 把 ETH 按“用户本该成交后的池价”折算，池子净得 = 用户损失 − 攻击者毛利；
 * 滑点不大时它约等于攻击者两次交易付的手续费。
 */
export function accounting(p: Pool, u: number, slip: number, a: number): Accounting {
  const r = sandwich(p, u, slip, a);
  const q = quote(p, u);
  const postPrice = (p.usdc + u) / (p.eth - q);
  const lossUsd = r.victimLossEth * postPrice;
  return {
    lossEth: r.victimLossEth,
    postPrice,
    lossUsd,
    gross: r.grossProfit,
    poolNet: lossUsd - r.grossProfit,
    attackerFees: p.fee * a + p.fee * r.frontEth * postPrice,
  };
}

/** 净利润不到半美分就算“不值得夹”（显示会是 $0.00，避免“会被夹但赚 $0.00”的矛盾）。 */
export const MIN_WORTH_USD = 0.005;
