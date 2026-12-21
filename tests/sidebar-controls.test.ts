import { describe, it, expect } from "vitest";
import { clampSidebarWidth, parseStoredWidth, SB_MIN, SB_MAX } from "../src/lib/sidebar-controls";

describe("clampSidebarWidth", () => {
  it("keeps widths inside the allowed range", () => expect(clampSidebarWidth(300)).toBe(300));
  it("raises tiny widths to the minimum", () => expect(clampSidebarWidth(50)).toBe(SB_MIN));
  it("caps huge widths at the maximum", () => expect(clampSidebarWidth(2000)).toBe(SB_MAX));
  it("rounds to whole pixels", () => expect(clampSidebarWidth(301.6)).toBe(302));
});

describe("parseStoredWidth", () => {
  it("returns null when nothing is stored", () => expect(parseStoredWidth(null)).toBeNull());
  it("returns null for garbage", () => expect(parseStoredWidth("abc")).toBeNull());
  it("clamps a stored value", () => expect(parseStoredWidth("9999")).toBe(SB_MAX));
  it("accepts a valid stored value", () => expect(parseStoredWidth("280")).toBe(280));
});
