import { describe, it, expect } from "vitest";
import { TRACKS, bandAt, stakeNeeded, validatePct, ETH_STAKED_M, ETH_SUPPLY_M, buyToReach } from "../src/widgets/thresholds/thresholds";

const track = (id: string) => TRACKS.find((t) => t.id === id)!;

describe("bands cover 0–100% without gaps", () => {
  it("every integer percentage falls in exactly one band per track", () => {
    for (const t of TRACKS) {
      for (let p = 0; p <= 100; p++) {
        const hits = t.bands.filter((b) => b.contains(p / 100));
        expect(hits.length, `${t.id} ${p}%`).toBe(1);
      }
    }
  });
});

describe("PoW longest chain", () => {
  const pow = track("pow");
  it("50% is not yet a majority; 51% is", () => {
    expect(bandAt(pow, 0.5).id).toBe("minority");
    expect(bandAt(pow, 0.51).id).toBe("majority");
    expect(bandAt(pow, 0.1).id).toBe("minority");
  });
});

describe("generic BFT (quorum = more than 2/3)", () => {
  const bft = track("bft");
  it("below 1/3 is safe and live", () => {
    expect(bandAt(bft, 0.33).id).toBe("safe");
  });
  it("from 1/3 the attacker can halt the chain", () => {
    expect(bandAt(bft, 1 / 3).id).toBe("halt");
    expect(bandAt(bft, 0.34).id).toBe("halt");
    expect(bandAt(bft, 0.66).id).toBe("halt");
  });
  it("above 2/3 the attacker decides alone", () => {
    expect(bandAt(bft, 2 / 3).id).toBe("halt");
    expect(bandAt(bft, 0.67).id).toBe("control");
  });
});

describe("Ethereum (supermajority = at least 2/3)", () => {
  const eth = track("eth");
  it("exactly 1/3 cannot stop finality; just above can", () => {
    expect(bandAt(eth, 1 / 3).id).toBe("safe");
    expect(bandAt(eth, 0.33).id).toBe("safe");
    expect(bandAt(eth, 0.34).id).toBe("halt");
  });
  it("above 1/2 controls the fork choice of non-finalized blocks", () => {
    expect(bandAt(eth, 0.5).id).toBe("halt");
    expect(bandAt(eth, 0.51).id).toBe("forkchoice");
    expect(bandAt(eth, 0.66).id).toBe("forkchoice");
  });
  it("at 2/3 can finalize alone", () => {
    expect(bandAt(eth, 2 / 3).id).toBe("control");
    expect(bandAt(eth, 0.67).id).toBe("control");
  });
});

describe("stakeNeeded", () => {
  it("solves X / (H + X) = s", () => {
    expect(stakeNeeded(100, 0.5)).toBeCloseTo(100, 10);
    expect(stakeNeeded(100, 1 / 3)).toBeCloseTo(50, 10);
    expect(stakeNeeded(100, 2 / 3)).toBeCloseTo(200, 10);
    expect(stakeNeeded(100, 0)).toBe(0);
  });
  it("is infinite at 100%", () => {
    expect(stakeNeeded(100, 1)).toBe(Infinity);
  });
  it("with ETH_STAKED_M ≈ 44.6M: 1/3 → ≈ 22.3M, 2/3 → ≈ 89.2M", () => {
    expect(ETH_STAKED_M).toBeCloseTo(44.6, 5);
    expect(stakeNeeded(ETH_STAKED_M, 1 / 3)).toBeCloseTo(22.3, 5);
    expect(stakeNeeded(ETH_STAKED_M, 2 / 3)).toBeCloseTo(89.2, 5);
  });
});

describe("validatePct", () => {
  it("accepts 0–100", () => {
    expect(validatePct(0)).toBeNull();
    expect(validatePct(100)).toBeNull();
    expect(validatePct(33.5)).toBeNull();
  });
  it("rejects bad input in Chinese", () => {
    for (const x of [NaN, -1, 101, Infinity]) expect(validatePct(x)).toMatch(/[\u4e00-\u9fff]/);
  });
});

describe("buyToReach（从外面买入能否做到）", () => {
  it("unstaked ETH ≈ 77.8M", () => {
    expect(ETH_SUPPLY_M - ETH_STAKED_M).toBeCloseTo(77.8, 1);
  });
  it("1/3 and 1/2 are possible in principle", () => {
    const a = buyToReach(1 / 3);
    expect(a.impossible).toBe(false);
    expect(a.need).toBeCloseTo(22.3, 5);
    expect(Math.round(a.shareOfSupply * 100)).toBe(18);
    expect(buyToReach(0.5).impossible).toBe(false);
  });
  it("2/3 needs more than all unstaked ETH → impossible", () => {
    const r = buyToReach(2 / 3);
    expect(r.need).toBeCloseTo(89.2, 5);
    expect(r.impossible).toBe(true);
  });
  it("the cut-off is where X = supply − H, i.e. s = (S − H) / S ≈ 63.6%", () => {
    expect(buyToReach(0.63).impossible).toBe(false);
    expect(buyToReach(0.64).impossible).toBe(true);
    expect(buyToReach(1).impossible).toBe(true);
  });
  it("0% needs nothing", () => {
    expect(buyToReach(0)).toMatchObject({ need: 0, impossible: false });
  });
});

describe("MEV is explained where it first appears in the widget", () => {
  it("forkchoice band defines MEV", () => {
    const b = TRACKS.find((t) => t.id === "eth")!.bands.find((b) => b.id === "forkchoice")!;
    expect(b.can).toMatch(/MEV：/);
  });
});
