// 预言机操纵模拟的纯逻辑。
// 一个虚构的 XYZ/USDC 恒定乘积池（x·y = k，Uniswap v2 式，手续费从输入里扣、留在池子里），公允价 10 USDC。
// 一个虚构的借贷协议：接受 XYZ 作抵押，按预言机价 × LTV（如 75%）借出 USDC，最多借出 lendable。
// 攻击者：先在别处按公允价买好 V 美元的 XYZ 当抵押品；用 F USDC 在池子里买 XYZ 把价格抬高；
// 趁预言机读到高价时押上抵押品、借走 USDC，然后不还（抵押品留给协议）。
//
// 三种预言机：
//   spot   读池子当下的价格。攻击者用闪电贷在同一笔交易里抬价、借款、卖回，成本 = 一次来回的手续费。
//   twap   读最近 N 个区块的平均价（Uniswap v2 的累计价格法）。闪电贷必须在同一笔交易内还清，
//          高价留不到下一个区块，TWAP 纹丝不动；想让 TWAP 动，攻击者得用真金白银把高价“撑”住 k 个区块，
//          而每个区块之间套利者都会把价格打回去，攻击者每个区块都要重新抬价：
//          每个区块的成本 ≈ F − out·公允价（高价买入的币，回落后只值公允价）。
//   median 三个独立来源取中位数；攻击者操纵其中 j 个（假设每个来源都是同样深度的池子）。
// 攻击者最优的抵押品：若 LTV × (预言机价/公允价) ≤ 1，押多少都借不到比抵押品更值钱的东西，就不押；
// 否则押 V* = lendable / (LTV × 比值)，正好借光协议的钱。坏账 = 借走的 − 抵押品按公允价的价值。

export const FAIR = 10; // XYZ 的公允价（USDC）
export const FEE = 0.003; // 池子手续费
export const FLASH_FEE = 0.0005; // 闪电贷手续费（Aave V3 部署时的默认值 0.05%，可由治理调整）

export type Pool = { usdc: number; token: number; fee: number };
export type Kind = "spot" | "twap" | "median";
export type Setup = {
  depth: number; // 池子 USDC 一侧的深度
  kind: Kind;
  N: number; // TWAP 窗口（区块数）
  k: number; // 攻击者撑住高价的区块数（仅 twap）
  j: number; // 被操纵的来源数（仅 median，1–3）
  lendable: number; // 借贷协议可借出的 USDC 上限
  ltv: number; // 抵押率上限
  F: number; // 每次抬价投入的 USDC
};

export function makePool(depth: number, fee = FEE): Pool {
  return { usdc: depth, token: depth / FAIR, fee };
}

export function getOut(amountIn: number, reserveIn: number, reserveOut: number, fee: number): number {
  if (amountIn <= 0) return 0;
  const g = (1 - fee) * amountIn;
  return (g * reserveOut) / (reserveIn + g);
}

/** 用 F USDC 买 XYZ：买到多少、池子变成什么样、新价格。 */
export function pump(p: Pool, F: number) {
  const out = getOut(F, p.usdc, p.token, p.fee);
  const after: Pool = { usdc: p.usdc + F, token: p.token - out, fee: p.fee };
  return { out, after, price: after.usdc / after.token };
}

/** 同一笔交易里“借闪电贷 → 抬价 → 卖回 → 还款”的成本：借来的 F 加闪电贷费，减去卖回拿到的 USDC。 */
export function roundTripCost(p: Pool, F: number, flashFee = FLASH_FEE): number {
  if (F <= 0) return 0;
  const { out, after } = pump(p, F);
  const back = getOut(out, after.token, after.usdc, p.fee);
  return F * (1 + flashFee) - back;
}

/** 有套利者时把高价撑过一个区块的成本：花 F 买到 out 个币，价格被打回后它们只值 out × 公允价。 */
export function holdCost(p: Pool, F: number): number {
  if (F <= 0) return 0;
  return F - pump(p, F).out * FAIR;
}

/** 最近 N 个区块价格的算术平均。 */
export function twap(prices: number[], N: number): number {
  const w = prices.slice(-N);
  return w.reduce((a, b) => a + b, 0) / w.length;
}

/** Uniswap v2 的做法：累计价格 = Σ 价格 × 持续时间；TWAP = (累计差) / (时间差)。每个区块 dt 秒。 */
export function twapCumulative(prices: number[], N: number, dt: number): number {
  const cum: number[] = [0];
  for (const p of prices) cum.push(cum[cum.length - 1] + p * dt);
  const end = cum.length - 1, start = end - N;
  return (cum[end] - cum[start]) / (N * dt);
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

export type AttackResult = {
  pumpedPrice: number; // 池子被抬到的价格
  oraclePrice: number; // 预言机报出的价格
  ratio: number; // 预言机价 / 公允价
  collateral: number; // 攻击者押的抵押品（按公允价，美元）
  fairBorrow: number; // 按公允价本来能借的：LTV × collateral
  borrowed: number; // 实际借走的
  extraBorrow: number; // 多借的：borrowed − fairBorrow
  badDebt: number; // 协议坏账：borrowed − collateral（不为负）
  cost: number; // 攻击成本：手续费 + 滑点（+ 撑价损失）
  profit: number; // 攻击者净利 = 坏账 − 成本（抵押品不要了）
};

export function attack(s: Setup): AttackResult {
  const pool = makePool(s.depth);
  const pumped = pump(pool, s.F).price;
  let oraclePrice: number, cost: number;
  if (s.kind === "spot") {
    oraclePrice = pumped;
    cost = roundTripCost(pool, s.F);
  } else if (s.kind === "twap") {
    const k = Math.max(0, Math.min(s.k, s.N));
    const series = [...Array(s.N - k).fill(FAIR), ...Array(k).fill(pumped)];
    oraclePrice = k === 0 ? FAIR : twap(series, s.N);
    cost = k === 0 ? roundTripCost(pool, s.F) : k * holdCost(pool, s.F);
  } else {
    const j = Math.max(0, Math.min(s.j, 3));
    oraclePrice = median([...Array(j).fill(pumped), ...Array(3 - j).fill(FAIR)]);
    cost = j * roundTripCost(pool, s.F);
  }
  const ratio = oraclePrice / FAIR;
  const lever = s.ltv * ratio; // 每 1 美元抵押品能借多少
  let collateral = 0, borrowed = 0;
  if (lever > 1 + 1e-12 && s.F > 0) {
    collateral = s.lendable / lever;
    borrowed = s.lendable;
  }
  const fairBorrow = s.ltv * collateral;
  const badDebt = Math.max(0, borrowed - collateral);
  return {
    pumpedPrice: pumped, oraclePrice, ratio, collateral, fairBorrow, borrowed,
    extraBorrow: borrowed - fairBorrow, badDebt, cost, profit: badDebt - cost,
  };
}

export type Best = { F: number; k: number; worth: boolean; result: AttackResult };

/** 攻击者的最优选择：在 F（以及 twap 时的 k）上找净利最大的组合；都亏就不攻击。 */
export function bestAttack(s: Omit<Setup, "F">): Best {
  const ks = s.kind === "twap" ? Array.from({ length: s.N }, (_, i) => i + 1) : [s.k];
  let best: Best = { F: 0, k: ks[0], worth: false, result: attack({ ...s, F: 0 }) };
  for (const k of ks) {
    const f = (F: number) => attack({ ...s, k, F }).profit;
    // 对数网格：池子深度的 0.1% 到 50 倍
    const lo = s.depth * 1e-3, hi = s.depth * 50, n = 240;
    let bi = 0, bv = -Infinity;
    const at = (i: number) => lo * Math.pow(hi / lo, i / n);
    for (let i = 0; i <= n; i++) {
      const v = f(at(i));
      if (v > bv) { bv = v; bi = i; }
    }
    // 黄金分割细化
    let a = at(Math.max(0, bi - 1)), b = at(Math.min(n, bi + 1));
    const phi = (Math.sqrt(5) - 1) / 2;
    let c = b - phi * (b - a), d = a + phi * (b - a);
    let fc = f(c), fd = f(d);
    for (let it = 0; it < 60; it++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - phi * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + phi * (b - a); fd = f(d); }
    }
    let F = (a + b) / 2, v = f(F);
    if (bv > v) { F = at(bi); v = bv; }
    if (v > best.result.profit || (!best.worth && v > 0)) {
      best = { F, k, worth: v > 0, result: attack({ ...s, k, F }) };
    }
  }
  if (!best.worth) {
    return { F: 0, k: ks[0], worth: false, result: attack({ ...s, k: ks[0], F: 0 }) };
  }
  return best;
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parseNum(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个正数（如 1000000）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}
