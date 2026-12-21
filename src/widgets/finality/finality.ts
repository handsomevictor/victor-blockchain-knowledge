// Slot / epoch / 最终确认 + 不活跃泄漏的简化模拟。
// 模型：全网用 100 个“验证者份额”代表（每份初始 32 ETH 有效余额）。前 onlineCount 份在线、按时投票，其余离线。
// 每个 epoch 结束时（与共识规范的 epoch 处理对应，做了简化）：
//   1. 投票给本 epoch 检查点的有效余额 ≥ 总有效余额的 2/3 → 本检查点 justified（规范：3 × 投票 ≥ 2 × 总数）。
//   2. 本检查点与上一个检查点都 justified → 上一个 finalized（Casper FFG 最常见的“连续两个”规则）。
//   3. 距离上次最终确认超过 4 个 epoch（MIN_EPOCHS_TO_INACTIVITY_PENALTY）→ 处于不活跃泄漏。
//   4. 不活跃分数：离线 +4（INACTIVITY_SCORE_BIAS），在线 −1；不在泄漏时所有人再 −16（INACTIVITY_SCORE_RECOVERY_RATE）。
//   5. 离线者每 epoch 扣：漏投 source/target 的 base_reward × 40/64，加上 有效余额 × 分数 ÷ (4 × 2²⁴)（INACTIVITY_PENALTY_QUOTIENT_BELLATRIX）。
//      在线者不在泄漏时拿到 base_reward × 参与率（简化：投票、出块、同步委员会合计）；泄漏期间拿不到投票奖励。
//   6. 有效余额按 0.25 / 1.25 ETH 的滞后规则更新（HYSTERESIS），最多 32 ETH。
// 简化：不模拟余额降到 16 ETH 被强制退出（实际要排退出队列，期间仍在泄漏）；base_reward 按真实网络约 4,460 万 ETH 质押计。

export const N = 100;
export const MAX_EB = 32;
export const MIN_EPOCHS_TO_INACTIVITY_PENALTY = 4;
export const INACTIVITY_SCORE_BIAS = 4;
export const INACTIVITY_SCORE_RECOVERY_RATE = 16;
export const INACTIVITY_PENALTY_QUOTIENT = 2 ** 24;
export const EPOCHS_PER_DAY = 225;
export const MAX_EPOCHS = 40_000; // 约 178 天，演示上限
export const HISTORY_KEEP = 48; // 只保留最近这么多个 epoch 的记录（够画图用）
/** 真实网络约 4,460 万 ETH 质押时，每 1 ETH 有效余额每个 epoch 的 base reward：303 gwei。 */
export const BASE_REWARD_PER_ETH = 303e-9;

export type Val = { bal: number; eb: number; score: number };
export type Cp = "justified" | "finalized" | "missed";
export type EpochRec = { epoch: number; cp: Cp; onShare: number; leak: boolean };

export type Sim = {
  epoch: number; // 下一个要处理的 epoch
  vals: Val[];
  onlineCount: number;
  lastJustified: number; // −1 表示还没有
  lastFinalized: number;
  history: EpochRec[];
  leakStarted: number | null; // 本轮泄漏开始的 epoch
  recoveredAt: number | null; // 本轮泄漏后恢复最终确认的 epoch
};

export function newSim(onlineCount: number): Sim {
  return {
    epoch: 0,
    vals: Array.from({ length: N }, () => ({ bal: 32, eb: 32, score: 0 })),
    onlineCount: clampCount(onlineCount),
    lastJustified: -1,
    lastFinalized: -1,
    history: [],
    leakStarted: null,
    recoveredAt: null,
  };
}

function clampCount(n: number): number {
  return Math.max(0, Math.min(N, Math.round(n)));
}

export function setOnline(s: Sim, onlineCount: number): Sim {
  return { ...s, onlineCount: clampCount(onlineCount) };
}

export function isOnline(s: Sim, i: number): boolean {
  return i < s.onlineCount;
}

/** 在线与全部的有效余额（整数 ETH）。 */
export function weights(s: Sim): { on: number; total: number } {
  let on = 0, total = 0;
  s.vals.forEach((v, i) => {
    total += v.eb;
    if (isOnline(s, i)) on += v.eb;
  });
  return { on, total };
}

export function supermajority(on: number, total: number): boolean {
  return total > 0 && 3 * on >= 2 * total;
}

/** 距离上次最终确认的 epoch 数（规范里的 finality delay：上一个 epoch − 已最终确认的 epoch）。 */
export function finalityDelay(s: Sim): number {
  return s.epoch - 1 - s.lastFinalized;
}

export function inLeak(s: Sim): boolean {
  return finalityDelay(s) > MIN_EPOCHS_TO_INACTIVITY_PENALTY;
}

// —— 提议者抽签（确定性的伪随机，按有效余额加权，模拟 RANDAO + compute_proposer_index 的“接受-拒绝”抽样）——
function mulberry32(start: number): () => number {
  let a = start >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 某个 epoch 的 32 个提议者（份额编号）。 */
export function proposers(s: Sim, epoch: number, salt = 20221215): number[] {
  const rnd = mulberry32(salt ^ Math.imul(epoch + 1, 2654435761));
  const out: number[] = [];
  for (let k = 0; k < 32; k++) {
    for (let tries = 0; tries < 10_000; tries++) {
      const i = Math.floor(rnd() * N);
      if (rnd() * MAX_EB < s.vals[i].eb) {
        out.push(i);
        break;
      }
    }
    if (out.length === k) out.push(Math.floor(rnd() * N));
  }
  return out;
}

/** 处理一个 epoch，返回新状态。 */
export function stepEpoch(s: Sim): Sim {
  const e = s.epoch;
  const { on, total } = weights(s);
  const just = supermajority(on, total);

  let lastJustified = s.lastJustified;
  let lastFinalized = s.lastFinalized;
  const prevJustified = lastJustified === e - 1;
  if (just) {
    lastJustified = e;
    if (prevJustified) lastFinalized = e - 1;
  }

  // 泄漏判断用处理前的最终确认位置（规范在同一 epoch 处理里先算 justification，再算奖惩；这里取更新后的值）
  const delay = e - lastFinalized;
  const leak = delay > MIN_EPOCHS_TO_INACTIVITY_PENALTY;
  const part = total > 0 ? on / total : 0;

  const vals = s.vals.map((v, i) => {
    const online = i < s.onlineCount;
    let score = v.score;
    if (online) score -= Math.min(1, score);
    else score += INACTIVITY_SCORE_BIAS;
    if (!leak) score -= Math.min(INACTIVITY_SCORE_RECOVERY_RATE, score);

    const base = v.eb * BASE_REWARD_PER_ETH;
    let bal = v.bal;
    if (online) {
      if (!leak) bal += base * part;
    } else {
      bal -= (base * 40) / 64;
    }
    bal -= (v.eb * score) / (INACTIVITY_SCORE_BIAS * INACTIVITY_PENALTY_QUOTIENT);
    if (bal < 0) bal = 0;

    let eb = v.eb;
    if (bal + 0.25 < eb || eb + 1.25 < bal) eb = Math.min(Math.floor(bal), MAX_EB);
    return { bal, eb, score };
  });

  let cp: Cp = just ? "justified" : "missed";
  const history = s.history.slice(-(HISTORY_KEEP - 1));
  if (just && prevJustified && history.length) {
    history[history.length - 1] = { ...history[history.length - 1], cp: "finalized" };
  }
  history.push({ epoch: e, cp, onShare: part, leak });

  let leakStarted = s.leakStarted;
  let recoveredAt = s.recoveredAt;
  if (leak && leakStarted === null) { leakStarted = e; recoveredAt = null; }
  if (!leak && leakStarted !== null && recoveredAt === null) recoveredAt = e;
  if (leak && recoveredAt !== null) { leakStarted = e; recoveredAt = null; }

  return { ...s, epoch: e + 1, vals, lastJustified, lastFinalized, history, leakStarted, recoveredAt };
}

export function run(s: Sim, epochs: number): Sim {
  let cur = s;
  for (let k = 0; k < epochs && cur.epoch < MAX_EPOCHS; k++) cur = stepEpoch(cur);
  return cur;
}

/** 离线份额的平均余额（ETH）。没有离线时返回 null。 */
export function offlineAvg(s: Sim): number | null {
  const off = s.vals.filter((_, i) => !isOnline(s, i));
  if (!off.length) return null;
  return off.reduce((a, v) => a + v.bal, 0) / off.length;
}

/** 离线者的有效余额要降到多少，在线者才能重新占到 2/3（整数 ETH）；在线为 0 时返回 null。 */
export function recoveryEb(onlineCount: number): number | null {
  const n = clampCount(onlineCount);
  if (n === 0) return null;
  if (n === N) return MAX_EB;
  // 3·n·32 ≥ 2·(n·32 + (N−n)·x)  ⇒  x ≤ n·32 / (2(N−n))
  return Math.min(MAX_EB, Math.floor((n * MAX_EB) / (2 * (N - n))));
}

export function epochsToText(ep: number): string {
  if (ep < 10) return `${ep} 个 epoch（约 ${Math.round(ep * 6.4)} 分钟）`;
  if (ep < EPOCHS_PER_DAY) return `${ep} 个 epoch（约 ${(ep * 6.4 / 60).toFixed(1)} 小时）`;
  return `${ep.toLocaleString("en-US")} 个 epoch（约 ${(ep / EPOCHS_PER_DAY).toFixed(1)} 天）`;
}
