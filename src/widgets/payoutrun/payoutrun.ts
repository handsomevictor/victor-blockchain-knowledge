// 100 个人每人存 100。现金 cash 人份能马上付；其余借出去了，最后能收回 recover%。
// 今天有 runners 个人来取，先到先得，每人取 100；没拿到的和没来的，最后平分剩下的钱。
export type Input = { cash: number; recover: number; runners: number };
export type Out = { served: number; stuck: number; left: number; leftEach: number | null; prorata: number; loss: number };
export type Seat = "paid" | "stuck" | "stay";

export const PEOPLE = 100;
export const PRESETS = [
  { label: "现金够", cash: 60, recover: 100, runners: 40 },
  { label: "钱都借出去了", cash: 5, recover: 100, runners: 40 },
  { label: "账上有窟窿", cash: 30, recover: 40, runners: 40 },
] as const;

export function payout({ cash, recover, runners }: Input): Out {
  const served = Math.min(runners, cash);
  const left = PEOPLE - served;
  const lent = (PEOPLE - cash) * recover; // 收得回来的钱
  return {
    served,
    stuck: runners - served,
    left,
    leftEach: left === 0 ? null : ((cash - served) * 100 + lent) / left,
    prorata: (cash * 100 + lent) / PEOPLE,
    loss: (PEOPLE - cash) * (100 - recover),
  };
}

export function seats(i: Input): Seat[] {
  const o = payout(i);
  return Array.from({ length: PEOPLE }, (_, k) => (k < o.served ? "paid" : k < i.runners ? "stuck" : "stay"));
}

export const fmt = (x: number) => Number(x.toFixed(1)).toString();

export function verdict(i: Input): string {
  const o = payout(i);
  const hole = o.loss > 0;
  if (i.runners === 0) {
    return hole
      ? `今天没有人取款，窟窿还没有显出来。真要分，每人只能拿到 ${fmt(o.prorata)}，总损失 ${o.loss}。`
      : "今天没有人取款。账上没有窟窿，每人都是 100。";
  }
  if (o.served === 0) {
    return hole
      ? `一点现金都没有，今天谁也取不出。最后每人只能分到 ${fmt(o.prorata)}，总损失 ${o.loss}。`
      : "一点现金都没有，今天谁也取不出，要等借款还回来。账上没有窟窿，等到最后每人仍是 100。";
  }
  if (o.left === 0) return `想走的 ${o.served} 人今天都拿到 100，池子清空，没有人亏。`;
  if (hole) {
    const head = o.stuck > 0 ? `排在最前面的 ${o.served} 人今天拿到 100` : `去取的 ${o.served} 人今天都拿到 100`;
    return `${head}，剩下的 ${o.left} 人平均只能分到 ${fmt(o.leftEach!)}。如果一开始就按比例分，每人都是 ${fmt(o.prorata)}。两种分法的总损失都是 ${o.loss}，跑得快只是把它推给了后面的人。`;
  }
  return o.stuck > 0
    ? `排在最前面的 ${o.served} 人今天拿到 100，另外 ${o.stuck} 人今天取不出，要等借款还回来。账上没有窟窿，等到最后每人仍是 100。`
    : `想走的 ${o.served} 人今天都拿到 100。没走的 ${o.left} 人也没有亏：借出去的钱收得回来。`;
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };
export function parsePct(s: string, name: string): Parsed {
  const t = s.trim();
  if (!/^\d{1,3}$/.test(t) || Number(t) > 100) return { ok: false, error: `“${name}”要填 0 到 100 的整数。` };
  return { ok: true, value: Number(t) };
}
