import { describe, it, expect } from "vitest";
import { N, value, grid, sameCells, shiftPerRow, checkGuess, classicalTries, pickSecret, board, afterText, LEAD } from "../src/widgets/periodgrid/periodgrid";

describe("the grid a·G + b·P on a group of size 13", () => {
  it("is a 13 × 13 table of numbers 0–12", () => {
    expect(N).toBe(13);
    for (let d = 1; d < N; d++) {
      const g = grid(d);
      expect(g).toHaveLength(13);
      for (const row of g) expect([...row].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    }
  });
  it("matches repeated addition, not the shortcut formula", () => {
    for (let d = 1; d < N; d++) for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      let s = 0;
      for (let i = 0; i < a; i++) s = s + 1 === 13 ? 0 : s + 1;            // a 次 +G
      for (let j = 0; j < b; j++) for (let i = 0; i < d; i++) s = s + 1 === 13 ? 0 : s + 1; // b 次 +P，每次 P = d 个 G
      expect(value(a, b, d)).toBe(s);
      expect(grid(d)[b][a]).toBe(s);
    }
  });
  it("hand-checked values: d = 5", () => {
    expect([value(0, 0, 5), value(5, 0, 5), value(0, 1, 5), value(3, 2, 5), value(12, 12, 5)]).toEqual([0, 5, 5, 0, 7]);
  });
});

describe("the hidden slant", () => {
  it("each value appears exactly once per row, and moves left by d from one row to the next", () => {
    for (let d = 1; d < N; d++) for (const v of [0, 4, 12]) {
      const c = sameCells(v, d);
      expect(c).toHaveLength(13);
      expect(new Set(c.map((x) => x.b)).size).toBe(13);
      for (const { a, b } of c) expect(value(a, b, d)).toBe(v);
      for (let b = 0; b + 1 < 13; b++) expect((c[b].a - c[b + 1].a + 13) % 13).toBe(d);
      expect(shiftPerRow(c)).toBe(d);
    }
  });
});

describe("guessing", () => {
  it("right, wrong and out of range", () => {
    expect(checkGuess("5", 5)).toEqual({ ok: true, right: true, text: "对了：每往上一行，同一种颜色就往左移 5 格，所以 P = 5G。" });
    expect(checkGuess("8", 5)).toEqual({ ok: true, right: false, text: "不是 8。选一种颜色，看它从第 0 行到第 1 行往左移了几格（移出左边就从右边回来）。" });
    for (const bad of ["", "0", "13", "2.5", "abc", "-1", "1e1"]) expect(checkGuess(bad, 5)).toEqual({ ok: false, right: false, text: "请填 1 到 12 之间的整数。" });
  });
  it("wrong for every other number", () => { for (let d = 1; d < N; d++) for (let g = 1; g < N; g++) expect(checkGuess(String(g), d).right).toBe(g === d); });
  it("picks 1–12, never 0 and never the previous one", () => {
    expect(pickSecret(() => 0)).toBe(1);
    expect(pickSecret(() => 0.999999)).toBe(12);
    for (let i = 0; i < 200; i++) { const p = 1 + (i % 12), d = pickSecret(Math.random, p); expect(d).toBeGreaterThanOrEqual(1); expect(d).toBeLessThanOrEqual(12); expect(d).not.toBe(p); }
  });
  it("trying one by one takes d tries", () => { expect(classicalTries(1)).toBe(1); expect(classicalTries(12)).toBe(12); });
});

describe("the board as drawn", () => {
  it("row 12 on top, row 0 at the bottom, columns left to right; every cell carries its own value", () => {
    for (let d = 1; d < N; d++) {
      const b = board(d, null);
      expect(b.map((r) => r.b)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
      for (const r of b) { expect(r.cells.map((c) => c.a)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); for (const c of r.cells) { expect(c.v).toBe(value(c.a, r.b, d)); expect(c.on).toBe(false); expect(c.aria).toBe(`第 ${r.b} 行第 ${c.a} 列，结果 ${c.v}`); } }
      expect(b[12].cells.map((c) => c.v)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    }
  });
  it("choosing a number lights exactly the cells with that number", () => {
    for (const d of [1, 5, 12]) for (const v of [0, 7]) for (const r of board(d, v)) for (const c of r.cells) expect(c.on).toBe(c.v === v);
  });
  it("sentences", () => {
    expect(LEAD).toBe("有一个 13 个元素的小群。已知 G 和 P，想知道 P 是几个 G。下面第 b 行、第 a 列的格子里，是 a·G ＋ b·P 算出来的结果（用 0–12 编号）。点任意一格，看同一个结果都出现在哪里。");
    expect(afterText(7)).toBe("逐个试要试 7 次。这里只有 13 个元素，怎么做都快；secp256k1 有约 2²⁵⁶ 个元素，这张表谁也画不出来，更别说用眼睛看。");
  });
});
