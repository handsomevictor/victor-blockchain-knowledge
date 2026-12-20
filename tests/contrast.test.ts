import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// WCAG 2 contrast ratio between two opaque hex colours.
function lum(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Blend `fg` at `alpha` over opaque `bg`. */
function blend(fg: string, alpha: number, bg: string) {
  const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map((i) => Math.round(ch(fg, i) * alpha + ch(bg, i) * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}

const css = readFileSync("src/styles/theme.css", "utf8");
const light = css.slice(css.indexOf(':root[data-theme="light"]'));
const dark = css.slice(0, css.indexOf(':root[data-theme="light"]'));
const token = (block: string, name: string) => {
  const m = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token ${name} not found`);
  return m[1].toLowerCase();
};

for (const [mode, block] of [["light", light], ["dark", dark]] as const) {
  describe(`${mode} mode text contrast ≥ 4.5:1 (WCAG AA)`, () => {
    const bg = token(block, "--sl-color-black");
    const warn = token(block, "--kb-warn");
    const chain = token(block, "--kb-chain");
    const def = token(block, "--kb-def");
    it("warning text on page background", () => expect(ratio(warn, bg)).toBeGreaterThanOrEqual(4.5));
    it("warning label on pitfall tint (7%)", () => expect(ratio(warn, blend(warn, 0.07, bg))).toBeGreaterThanOrEqual(4.5));
    it("block height on block-head tint (8%)", () => expect(ratio(chain, blend(chain, 0.08, bg))).toBeGreaterThanOrEqual(4.5));
    it("definition label on definition tint (9%)", () => expect(ratio(def, blend(def, 0.09, bg))).toBeGreaterThanOrEqual(4.5));
  });
}
