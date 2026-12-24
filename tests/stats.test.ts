import { describe, it, expect } from "vitest";
import { median } from "../scripts/stats.mjs";

describe("median (used by scripts/overview-snapshot.mjs)", () => {
  it("odd count: the middle one; even count: the average of the middle two", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([0.5, 0.3])).toBeCloseTo(0.4, 12);
    expect(median([7])).toBe(7);
  });
  it("sorts by number, leaves the input alone, and says null for nothing", () => {
    const a = [10, 9, 100, 1];
    expect(median(a)).toBe(9.5);
    expect(a).toEqual([10, 9, 100, 1]);
    expect(median([])).toBeNull();
  });
});
