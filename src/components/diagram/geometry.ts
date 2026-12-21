// 流程图的几何计算：箭头从一个方框的边缘指向另一个方框的边缘。
export type Rect = { x: number; y: number; w: number; h: number };
export type Pt = { x: number; y: number };

const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** 从方框中心朝 toward 方向出发，与方框边界的交点。 */
export function rectEdgePoint(r: Rect, toward: Pt): Pt {
  const c = centre(r);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const sx = dx === 0 ? Infinity : r.w / 2 / Math.abs(dx);
  const sy = dy === 0 ? Infinity : r.h / 2 / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: c.x + dx * s, y: c.y + dy * s };
}

/** 两个方框之间的连线（起点、终点、中点，中点用来放标签）。 */
export function edgePath(a: Rect, b: Rect) {
  const p1 = rectEdgePoint(a, centre(b));
  const p2 = rectEdgePoint(b, centre(a));
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
}
