// Hyperliquid 资金费率（按官方文档“Funding”）。
//   溢价指数 P = [max(冲击买价 − 预言机价, 0) − max(预言机价 − 冲击卖价, 0)] / 预言机价
//     冲击买价 / 卖价：用一笔固定金额（冲击名义金额）去吃订单簿时的平均成交价；每 5 秒采样一次，一小时取平均。
//   8 小时费率 F = P + clamp(利率 − P, −0.05%, +0.05%)，利率部分固定为每 8 小时 0.01%。
//   每小时结算 F / 8，并限制在每小时 ±0.5% 以内（2026-09 宣布从 4% 下调）。
//   每小时资金费 = 仓位数量 × 预言机价 × 每小时费率；费率为正时多头付给空头，为负时空头付给多头。协议不抽成。

export const INTEREST_8H = 0.0001;
export const CLAMP_8H = 0.0005;
export const HOURLY_CAP = 0.005; // 2026 年网络升级后为每小时 0.5%（此前 4%）

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function premiumIndex(p: { oracle: number; impactBid: number; impactAsk: number }): number {
  return (Math.max(p.impactBid - p.oracle, 0) - Math.max(p.oracle - p.impactAsk, 0)) / p.oracle;
}

export function average(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

export function fundingRates(avgPremium: number) {
  const rate8h = avgPremium + clamp(INTEREST_8H - avgPremium, -CLAMP_8H, CLAMP_8H);
  const raw = rate8h / 8;
  const hourly = clamp(raw, -HOURLY_CAP, HOURLY_CAP);
  return { rate8h, hourly, annual: hourly * 24 * 365, capped: hourly !== raw };
}

/** 本小时这个仓位收到（正）或付出（负）的资金费，单位美元。side：1 多头，−1 空头。 */
export function fundingPayment(p: { side: 1 | -1; size: number; oracle: number; hourly: number }): number {
  return -p.side * p.size * p.oracle * p.hourly;
}

/**
 * 演示用：给定想要的溢价指数 premium，构造一对冲击买价 / 卖价，使 premiumIndex 恰好等于 premium。
 *   premium > 0：冲击买价 = 预言机价 × (1 + premium)，冲击卖价再高一点；
 *   premium < 0：冲击卖价 = 预言机价 × (1 + premium)，冲击买价再低一点；
 *   premium = 0：冲击买卖价把预言机价夹在中间。halfSpread 是比例。
 */
export function impactPrices(oracle: number, premium: number, halfSpread: number) {
  if (premium > 0) {
    const impactBid = oracle * (1 + premium);
    return { impactBid, impactAsk: impactBid * (1 + 2 * halfSpread) };
  }
  if (premium < 0) {
    const impactAsk = oracle * (1 + premium);
    return { impactBid: impactAsk * (1 - 2 * halfSpread), impactAsk };
  }
  return { impactBid: oracle * (1 - halfSpread), impactAsk: oracle * (1 + halfSpread) };
}

// ---------- 组件输入 ----------
/** 组件默认溢价（%），与正文例子一致。 */
export const DEFAULT_PREMIUM_PCT = 0.3;

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 解析“本小时平均溢价指数（%）”：允许正负号（含 Unicode 减号 −），范围 −10…10。 */
export function parsePremium(text: string): Parsed {
  const t = text.trim().replace(/−/g, "-");
  if (t === "") return { ok: false, error: "请填写溢价，例如 0.3 或 −0.05。" };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, error: "溢价要是数字，例如 0.3 或 −0.05。" };
  const v = Number(t);
  if (Math.abs(v) > 10) return { ok: false, error: "溢价请填 −10% 到 10% 之间。" };
  return { ok: true, value: v };
}

/** 滑块上方的文字；溢价无效时给提示，不显示问号。 */
export function premiumLabel(pct: number): string {
  if (!Number.isFinite(pct)) return "（先在上面填一个有效的溢价）";
  const word = pct > 0 ? "贵" : pct < 0 ? "便宜" : "持平";
  return `永续${pct === 0 ? "与现货" : "比现货"}${word} ${Math.abs(pct).toFixed(2)}%`;
}
