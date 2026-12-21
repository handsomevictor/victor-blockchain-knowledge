// 交易排序游戏的纯逻辑。读者扮演建块者：内存池里有三笔用户交易，
// 还可以插入自己的三笔交易（前置买入、后置卖出、清算），排好顺序后看这个区块能赚多少。
// 所有人名、金额都是虚构的；金额折合美元，便于比较。
import { DEFAULT_POOL, getOut, quote } from "../sandwich/sandwich";

export type TxId = "alice" | "oracle" | "bob" | "front" | "back" | "liq";

export const FRONT_USDC = 15_000; // 建块者前置买入用的 USDC
export const LIQ_BONUS = 400; // 清算奖励（美元，虚构）
export const OWN_GAS = 1; // 建块者自己的每笔交易烧掉的 base fee（美元，虚构）
export const ALICE_USDC = 30_000;
const ALICE_SLIP = 0.01;
const ETH_USD = 3_000; // 没卖掉的 ETH 按这个价折算
const ORACLE_OLD = 3_000;
const ORACLE_NEW = 2_900;
const CAROL_LIQ_PRICE = 2_950; // Carol 的贷款在 ETH 报价低于这个数时可以被清算

export const TXS: Record<TxId, { name: string; who: string; tip: number; own: boolean; desc: string }> = {
  alice: { name: "Alice 买 ETH", who: "用户", tip: 3, own: false, desc: `在池子里用 ${ALICE_USDC.toLocaleString("en-US")} USDC 买 ETH，滑点容忍 1%，小费 $3` },
  oracle: { name: "预言机更新报价", who: "用户", tip: 2, own: false, desc: `借贷协议的 ETH 报价 ${ORACLE_OLD} → ${ORACLE_NEW}，小费 $2` },
  bob: { name: "Bob 转账", who: "用户", tip: 1, own: false, desc: "给朋友转 1 ETH，小费 $1" },
  front: { name: "你：先买", who: "建块者", tip: 0, own: true, desc: `用 ${FRONT_USDC.toLocaleString("en-US")} USDC 在同一个池子买 ETH` },
  back: { name: "你：再卖", who: "建块者", tip: 0, own: true, desc: "把“先买”买到的 ETH 全部卖回池子" },
  liq: { name: "你：清算 Carol", who: "建块者", tip: 0, own: true, desc: `Carol 的贷款在报价低于 ${CAROL_LIQ_PRICE} 时可被清算，奖励 $${LIQ_BONUS}` },
};

export const USER_TXS: TxId[] = ["alice", "oracle", "bob"];
export const OWN_TXS: TxId[] = ["front", "back", "liq"];
/** 三笔用户交易到达内存池的先后顺序。 */
export const ARRIVAL: TxId[] = ["bob", "alice", "oracle"];

export type Row = { id: TxId; ok: boolean; note: string; delta: number };
export type RunResult = { rows: Row[]; tips: number; ownPnl: number; gas: number; total: number; aliceOut: number };

const f2 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const f4 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 4, minimumFractionDigits: 4 });

export function run(order: TxId[]): RunResult {
  if (new Set(order).size !== order.length) throw new Error("同一笔交易不能出现两次");
  for (const id of USER_TXS) if (!order.includes(id)) throw new Error("用户交易必须全部打包");
  let x = DEFAULT_POOL.usdc, y = DEFAULT_POOL.eth;
  const fee = DEFAULT_POOL.fee;
  const minOut = quote(DEFAULT_POOL, ALICE_USDC) * (1 - ALICE_SLIP);
  let oracle = ORACLE_OLD;
  let ethHeld = 0, usdc = 0, tips = 0, gas = 0, liqGain = 0, aliceOut = 0;
  const rows: Row[] = [];
  for (const id of order) {
    const t = TXS[id];
    if (!t.own) tips += t.tip;
    else gas += OWN_GAS;
    switch (id) {
      case "alice": {
        const out = getOut(ALICE_USDC, x, y, fee);
        if (out >= minOut) {
          x += ALICE_USDC; y -= out; aliceOut = out;
          rows.push({ id, ok: true, note: `成交，拿到 ${f4(out)} ETH（不被插队应得 ${f4(quote(DEFAULT_POOL, ALICE_USDC))}）`, delta: t.tip });
        } else {
          rows.push({ id, ok: false, note: `回滚：只能拿到 ${f4(out)} ETH，低于她的“最少收到” ${f4(minOut)}`, delta: t.tip });
        }
        break;
      }
      case "oracle":
        oracle = ORACLE_NEW;
        rows.push({ id, ok: true, note: `报价更新为 ${ORACLE_NEW}`, delta: t.tip });
        break;
      case "bob":
        rows.push({ id, ok: true, note: "成交", delta: t.tip });
        break;
      case "front": {
        const out = getOut(FRONT_USDC, x, y, fee);
        x += FRONT_USDC; y -= out; ethHeld += out; usdc -= FRONT_USDC;
        rows.push({ id, ok: true, note: `花 ${FRONT_USDC.toLocaleString("en-US")} USDC 买到 ${f4(out)} ETH，均价 ${f2(FRONT_USDC / out)}`, delta: -OWN_GAS });
        break;
      }
      case "back": {
        if (ethHeld <= 0) {
          rows.push({ id, ok: false, note: "失败：手里还没有 ETH 可卖", delta: -OWN_GAS });
          break;
        }
        const back = getOut(ethHeld, y, x, fee);
        x -= back; y += ethHeld;
        rows.push({ id, ok: true, note: `卖出 ${f4(ethHeld)} ETH，拿回 ${f2(back)} USDC`, delta: back - OWN_GAS });
        usdc += back; ethHeld = 0;
        break;
      }
      case "liq":
        if (oracle < CAROL_LIQ_PRICE) {
          liqGain += LIQ_BONUS;
          rows.push({ id, ok: true, note: `清算成功，奖励 $${LIQ_BONUS}`, delta: LIQ_BONUS - OWN_GAS });
        } else {
          rows.push({ id, ok: false, note: `失败：报价还是 ${oracle}，Carol 的贷款还安全`, delta: -OWN_GAS });
        }
        break;
    }
  }
  // “先买”那一行的 delta 只记 gas；买入花的 USDC 在“再卖”时一起结算。没卖掉的 ETH 按 3000 折算。
  const ownPnl = usdc + ethHeld * ETH_USD + liqGain;
  const total = tips + ownPnl - gas;
  return { rows, tips, ownPnl, gas, total, aliceOut };
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  const out: T[][] = [];
  xs.forEach((x, i) => {
    for (const p of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) out.push([x, ...p]);
  });
  return out;
}

/** 暴力搜索：建块者自己的三笔交易任选若干笔，和三笔用户交易一起尝试所有顺序。 */
export function bestOrder(): { order: TxId[]; total: number } {
  let best = { order: ARRIVAL, total: run(ARRIVAL).total };
  for (let mask = 0; mask < 1 << OWN_TXS.length; mask++) {
    const own = OWN_TXS.filter((_, i) => mask & (1 << i));
    for (const p of permutations<TxId>([...USER_TXS, ...own])) {
      const r = run(p);
      if (r.total > best.total + 1e-9) best = { order: p, total: r.total };
    }
  }
  return best;
}
