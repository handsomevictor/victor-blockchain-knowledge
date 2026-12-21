// 攻击者占比（算力或质押）落在哪个区间、能做什么。
// 三条轨道：比特币式 PoW 最长链；一般 BFT（法定人数 = 超过 2/3，如 CometBFT、HyperBFT）；
// 以太坊 Gasper（“超级多数” = 至少 2/3 的质押；细节见第 11 章）。
// 边界只在 1/3、1/2、2/3 上有区别：滑块按 1% 走，33% < 1/3 < 34%，66% < 2/3 < 67%。

export type Tone = "ok" | "mid" | "bad" | "worst";
export type Band = { id: string; tone: Tone; title: string; can: string; cannot: string; contains: (x: number) => boolean };
export type Track = { id: string; name: string; sub: string; bands: Band[]; marks: number[] };

const T = 1 / 3, H = 1 / 2, TT = 2 / 3;

export const TRACKS: Track[] = [
  {
    id: "pow",
    name: "比特币：PoW + 最长链",
    sub: "按算力",
    marks: [H],
    bands: [
      {
        id: "minority", tone: "ok", title: "少数算力（≤ 50%）",
        can: "可以试着双花自己付出的钱，但成功率随确认数按指数下降（算力 10%、等 6 个确认时约万分之六）；可以审查自己出的块；还可能用“自私挖矿”多拿一点奖励。",
        cannot: "不能阻止别人出块，也挡不住等够确认数的交易。",
        contains: (x) => x <= H,
      },
      {
        id: "majority", tone: "bad", title: "多数算力（> 50%）",
        can: "迟早追上诚实链：双花自己的钱、审查交易、把别人的块挤掉独占奖励。改得越深越久（第 8.7 节）。",
        cannot: "不能凭空造币、不能花别人的币、不能改规则：全节点先查规则再比工作量。",
        contains: (x) => x > H,
      },
    ],
  },
  {
    id: "bft",
    name: "一般 BFT（如 CometBFT、HyperBFT）",
    sub: "按投票权，法定人数 = 超过 2/3",
    marks: [T, TT],
    bands: [
      {
        id: "safe", tone: "ok", title: "不到 1/3",
        can: "轮到自己当领导者时可以不出块、拖一拖，超时后换人。",
        cannot: "不能让链停下（诚实方自己就超过 2/3），也不能让两个冲突的块都被确认。",
        contains: (x) => x < T,
      },
      {
        id: "halt", tone: "bad", title: "1/3 到 2/3",
        can: "只要不投票，诚实方就凑不够 2/3，链停住（破坏活性）。如果诚实节点又恰好被网络分成两半，它两边都签名，就能让两个冲突的块都被确认。",
        cannot: "冲突确认会留下双签证据：至少 1/3 的投票权可被点名，有罚没的链上会被罚没。不能独自确认任何东西。",
        contains: (x) => x >= T && x <= TT,
      },
      {
        id: "control", tone: "worst", title: "超过 2/3",
        can: "自己就凑够法定人数：想确认什么就确认什么，可以长期审查、随意排序，诚实方无法阻止。",
        cannot: "仍然造不出违反规则的交易：全节点会拒绝无效区块。推翻自己签过的确认同样要双签，会留下证据。",
        contains: (x) => x > TT,
      },
    ],
  },
  {
    id: "eth",
    name: "以太坊：PoS + Gasper",
    sub: "按质押，最终确认要至少 2/3",
    marks: [T, H, TT],
    bands: [
      {
        id: "safe", tone: "ok", title: "不超过 1/3",
        can: "轮到自己出块时可以漏掉某些交易，影响很小（下一个出块者会收录）。",
        cannot: "不能阻止最终确认（诚实方仍有至少 2/3），不能推翻已最终确认的块。",
        contains: (x) => x <= T,
      },
      {
        id: "halt", tone: "mid", title: "超过 1/3，不超过 1/2",
        can: "不投票就能让最终确认停下。但“不活跃泄漏”会逐渐扣减不投票者的质押，直到诚实方重新达到 2/3，最终确认恢复。",
        cannot: "不能控制分叉选择；想造成冲突的最终确认必须双签，这至少 1/3 的质押会被罚没。",
        contains: (x) => x > T && x <= H,
      },
      {
        id: "forkchoice", tone: "bad", title: "超过 1/2，不到 2/3",
        can: "还能主导“尚未最终确认”那一段的分叉选择：审查交易、做短程重组、抢 MEV（MEV：靠决定交易顺序多赚的钱，第 12 章）。",
        cannot: "不能独自最终确认；推翻已最终确认的块要双签，会被罚没。",
        contains: (x) => x > H && x < TT,
      },
      {
        id: "control", tone: "worst", title: "至少 2/3",
        can: "能独自最终确认自己想要的链，包括长期审查。最后的防线是“社会层”：社区协调分叉，把攻击者的质押作废。",
        cannot: "仍不能造币、不能花别人的币（无效区块全节点不认）；推翻已最终确认的历史意味着至少 1/3 的验证者双签，会被罚没。",
        contains: (x) => x >= TT,
      },
    ],
  },
];

export function bandAt(track: Track, x: number): Band {
  const b = track.bands.find((b) => b.contains(x));
  if (!b) throw new Error(`no band for ${x}`);
  return b;
}

/** 以太坊总质押量（百万 ETH），截至 2026-12 约 4,460 万（validatorqueue.com）。 */
export const ETH_STAKED_M = 44.6;

/** 攻击者从外面新买入 X 并质押，使 X / (H + X) = share：X = share · H / (1 − share)。 */
export function stakeNeeded(honest: number, share: number): number {
  if (share >= 1) return Infinity;
  if (share <= 0) return 0;
  return (share * honest) / (1 - share);
}

/** 全部 ETH（百万），≈ 44.6 ÷ 36.45%，截至 2026-12 约 1.224 亿枚。 */
export const ETH_SUPPLY_M = 122.4;

/**
 * 从外面新买入质押，使攻击者占总质押的 share。
 * 需要的数量超过“全部 ETH − 已质押”时，单靠买入不可能做到。
 */
export function buyToReach(share: number): { need: number; shareOfSupply: number; impossible: boolean } {
  const need = stakeNeeded(ETH_STAKED_M, share);
  const unstaked = ETH_SUPPLY_M - ETH_STAKED_M;
  return { need, shareOfSupply: need / ETH_SUPPLY_M, impossible: !(need <= unstaked) };
}

export function validatePct(x: number): string | null {
  if (!Number.isFinite(x)) return "请输入 0 到 100 之间的数字（百分比）。";
  if (x < 0 || x > 100) return "攻击者占比要在 0% 到 100% 之间。";
  return null;
}
