import { describe, it, expect } from "vitest";
import { rectEdgePoint, edgePath } from "../src/components/diagram/geometry";

const box = { x: 0, y: 0, w: 100, h: 50 }; // centre (50, 25)

describe("rectEdgePoint", () => {
  it("exits through the right side towards a point on the right", () => {
    expect(rectEdgePoint(box, { x: 300, y: 25 })).toEqual({ x: 100, y: 25 });
  });
  it("exits through the bottom towards a point below", () => {
    expect(rectEdgePoint(box, { x: 50, y: 400 })).toEqual({ x: 50, y: 50 });
  });
  it("exits through the left side towards a point on the left", () => {
    expect(rectEdgePoint(box, { x: -200, y: 25 })).toEqual({ x: 0, y: 25 });
  });
  it("hits the corner-side correctly on a diagonal", () => {
    const p = rectEdgePoint(box, { x: 150, y: 125 }); // direction (100,100): hits bottom first (h/2 < w/2)
    expect(p.y).toBeCloseTo(50);
    expect(p.x).toBeCloseTo(75);
  });
});

describe("edgePath", () => {
  it("connects the facing edges of two boxes left-to-right", () => {
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 200, y: 0, w: 100, h: 50 };
    expect(edgePath(a, b)).toEqual({ x1: 100, y1: 25, x2: 200, y2: 25, mx: 150, my: 25 });
  });
});
