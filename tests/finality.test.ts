import { describe, it, expect } from "vitest";
import {
  newSim,
  stepEpoch,
  run,
  weights,
  supermajority,
  inLeak,
  recoveryEb,
  offlineAvg,
  proposers,
  setOnline,
  epochsToText,
  N,
  EPOCHS_PER_DAY,
  MAX_EPOCHS,
  HISTORY_KEEP,
} from "../src/widgets/finality/finality";

function runUntilRecovered(online: number, limit = 20_000) {
  let s = newSim(online);
  while (s.epoch < limit && s.recoveredAt === null) s = stepEpoch(s);
  return s;
}

describe("supermajority rule: 3 × votes ≥ 2 × total", () => {
  it("exactly 2/3 counts, just below does not", () => {
    expect(supermajority(2, 3)).toBe(true);
    expect(supermajority(66, 100)).toBe(false);
    expect(supermajority(67, 100)).toBe(true);
    expect(supermajority(0, 0)).toBe(false);
  });
});

describe("everyone online", () => {
  it("every checkpoint is justified and the previous one finalized; no leak", () => {
    const s = run(newSim(N), 10);
    expect(s.lastJustified).toBe(9);
    expect(s.lastFinalized).toBe(8);
    expect(inLeak(s)).toBe(false);
    expect(s.history.slice(0, -1).every((h) => h.cp === "finalized")).toBe(true);
    expect(s.history[s.history.length - 1].cp).toBe("justified");
    // 在线者拿奖励，余额略增
    expect(s.vals[0].bal).toBeGreaterThan(32);
  });
});

describe("at least 2/3 online: finality continues", () => {
  it("70% and 67% online never leak", () => {
    for (const on of [70, 67]) {
      const s = run(newSim(on), 2000);
      expect(s.leakStarted).toBeNull();
      expect(s.lastFinalized).toBe(s.epoch - 2);
      // 离线者只被扣漏投的小额罚金：2000 个 epoch 不到 0.2 ETH
      expect(32 - offlineAvg(s)!).toBeLessThan(0.2);
    }
  });
});

describe("more than 1/3 offline: finality stops, inactivity leak starts after 4 epochs", () => {
  it("66% online: no justification at first, leak from epoch 4", () => {
    let s = newSim(66);
    s = run(s, 4);
    expect(s.lastFinalized).toBe(-1);
    expect(inLeak(s)).toBe(false);
    s = run(s, 2);
    expect(inLeak(s)).toBe(true);
    expect(s.leakStarted).not.toBeNull();
  });

  it("offline balances shrink until online validators hold 2/3 again, then finality resumes", () => {
    for (const on of [66, 60, 50, 40, 34]) {
      const s = runUntilRecovered(on);
      expect(s.recoveredAt, `${on}%`).not.toBeNull();
      const w = weights(s);
      expect(supermajority(w.on, w.total)).toBe(true);
      // 离线者的有效余额降到了 recoveryEb 以下
      const offEb = s.vals[N - 1].eb;
      expect(offEb).toBeLessThanOrEqual(recoveryEb(on)!);
      expect(s.lastFinalized).toBeGreaterThan(0);
    }
  });

  it("the more are offline, the longer it takes (60% online ≈ 2 weeks, 50% ≈ 3 weeks)", () => {
    const d60 = runUntilRecovered(60).recoveredAt! / EPOCHS_PER_DAY;
    const d50 = runUntilRecovered(50).recoveredAt! / EPOCHS_PER_DAY;
    const d66 = runUntilRecovered(66).recoveredAt! / EPOCHS_PER_DAY;
    expect(d66).toBeLessThan(d60);
    expect(d60).toBeLessThan(d50);
    expect(d60).toBeGreaterThan(10);
    expect(d60).toBeLessThan(16);
    expect(d50).toBeGreaterThan(17);
    expect(d50).toBeLessThan(25);
  });

  it("the leak is roughly quadratic in time: early losses are tiny", () => {
    const s = run(newSim(60), 4 + 225); // 泄漏约 1 天
    expect(32 - offlineAvg(s)!).toBeLessThan(0.1);
    const t = run(newSim(60), 4 + 2250); // 约 10 天
    expect(32 - offlineAvg(t)!).toBeGreaterThan(3);
  });
});

describe("nobody online", () => {
  it("never justifies anything and never recovers", () => {
    const s = run(newSim(0), 3000);
    expect(s.lastJustified).toBe(-1);
    expect(s.recoveredAt).toBeNull();
    expect(recoveryEb(0)).toBeNull();
  });
});

describe("recoveryEb", () => {
  it("solves 3·n·32 ≥ 2·(n·32 + (100−n)·x)", () => {
    expect(recoveryEb(100)).toBe(32);
    expect(recoveryEb(60)).toBe(24);
    expect(recoveryEb(50)).toBe(16);
    for (const n of [10, 34, 55, 66]) {
      const x = recoveryEb(n)!;
      expect(3 * n * 32 >= 2 * (n * 32 + (100 - n) * x)).toBe(true);
      expect(3 * n * 32 >= 2 * (n * 32 + (100 - n) * (x + 1))).toBe(false);
    }
  });
});

describe("misc", () => {
  it("bringing validators back online stops the leak", () => {
    let s = run(newSim(50), 300);
    expect(inLeak(s)).toBe(true);
    s = run(setOnline(s, 100), 10);
    expect(inLeak(s)).toBe(false);
  });
  it("proposers are 32 valid indices, weighted by effective balance", () => {
    const s = newSim(50);
    let online = 0, total = 0;
    for (let e = 0; e < 200; e++) {
      const p = proposers(s, e);
      expect(p.length).toBe(32);
      for (const i of p) {
        expect(i >= 0 && i < N).toBe(true);
        total++;
        if (i < 50) online++;
      }
    }
    // 份额相同 → 在线份额被抽中的比例应接近 50%（6400 次抽样，宽松区间）
    expect(online / total).toBeGreaterThan(0.4);
    expect(online / total).toBeLessThan(0.6);
  });
  it("history is capped and the simulation stops at MAX_EPOCHS", () => {
    const s = run(newSim(100), 500);
    expect(s.history.length).toBe(HISTORY_KEEP);
    expect(s.history[s.history.length - 1].epoch).toBe(499);
    expect(MAX_EPOCHS).toBeGreaterThan(10_000);
  });
  it("epochsToText", () => {
    expect(epochsToText(2)).toContain("13 分钟");
    expect(epochsToText(2950)).toContain("13.1 天");
  });
});
