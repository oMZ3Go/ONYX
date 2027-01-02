import type { Chart } from "./mapping";

type UV = { x: number; y: number };
export type Anchor = UV & { chart: Chart; left: number; top: number };
type Box = { centerX: number; centerY: number; width: number; height: number; rotationDeg: number };
export function screenFrame(
  box: Box,
  project: (x: number, y: number) => Anchor | undefined,
  visible: (a: Anchor) => boolean,
  last: number | undefined,
) {
  const rotation = (box.rotationDeg * Math.PI) / 180,
    c = Math.cos(rotation),
    s = Math.sin(rotation);
  const at = (x: number, y: number) =>
    project(
      box.centerX + c * x * box.width - s * y * box.height,
      box.centerY + s * x * box.width + c * y * box.height,
    );
  const samples: Anchor[] = [];
  for (const v of [0, -0.5, 0.5, -0.25, 0.25])
    for (const u of [0, -0.5, 0.5, -0.25, 0.25]) {
      const p = at(u, v);
      if (p && visible(p)) samples.push(p);
    }
  if (!samples.length) return;
  const center = at(0, 0);
  const move = samples.reduce((a, b) =>
    Math.hypot(a.x - box.centerX, a.y - box.centerY) <
    Math.hypot(b.x - box.centerX, b.y - box.centerY)
      ? a
      : b,
  );
  const pivot = center ?? move;
  const along = (x: number, y: number) => {
    const a = project(move.x - x * 8, move.y - y * 8) ?? move;
    const b = project(move.x + x * 8, move.y + y * 8) ?? move;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return [(b.left - a.left) / d, (b.top - a.top) / d] as const;
  };
  // The local tangent plane maps pointer offsets back into the print frame.
  // Use its inverse even if a rotation grip is beyond the sleeve silhouette.
  const [ax, ay] = along(1, 0),
    [bx, by] = along(0, 1);
  const det = ax * by - ay * bx;
  const toChart = (dx: number, dy: number): UV =>
    Math.abs(det) < 0.025
      ? { x: dx / Math.max(0.12, Math.hypot(ax, ay)), y: dy / Math.max(0.12, Math.hypot(bx, by)) }
      : { x: (by * dx - bx * dy) / det, y: (ax * dy - ay * dx) / det };
  const ux = c * ax + s * bx,
    uy = c * ay + s * by;
  let angle = Math.atan2(uy, ux);
  if (last !== undefined) {
    const length = Math.hypot(ux, uy);
    if (length < 0.07) angle = last;
    else {
      // The box is unchanged by half a turn. At grazing angles keep its
      // handles on the same sides if the local tangent changes sign.
      const period = Math.abs(det) < 0.045 ? Math.PI : Math.PI * 2;
      angle += Math.round((last - angle) / period) * period;
    }
  }
  const co = Math.cos(angle),
    si = Math.sin(angle);
  const local = (x: number, y: number) => ({
    x: (x - pivot.left) * co + (y - pivot.top) * si,
    y: (y - pivot.top) * co - (x - pivot.left) * si,
  });
  const points = samples.map((p) => local(p.left, p.top));
  const minX = Math.min(...points.map((p) => p.x)) - 3,
    maxX = Math.max(...points.map((p) => p.x)) + 3;
  const minY = Math.min(...points.map((p) => p.y)) - 3,
    maxY = Math.max(...points.map((p) => p.y)) + 3;
  const place = (x: number, y: number) => ({
    left: pivot.left + x * co - y * si,
    top: pivot.top + x * si + y * co,
  });
  const midX = (minX + maxX) / 2,
    midY = (minY + maxY) / 2;
  const width = Math.max(13, maxX - minX),
    height = Math.max(13, maxY - minY);
  const mid = place(midX, midY);
  return {
    move,
    pivot,
    toChart,
    angle,
    width,
    height,
    mid,
    scaleX: Math.max(0.09, Math.hypot(ax, ay)),
    scaleY: Math.max(0.09, Math.hypot(bx, by)),
    rotate: place(midX, midY - Math.max(47, height / 2 + 25)),
    resize: place(midX + Math.max(33, width / 2 + 7), midY + Math.max(33, height / 2 + 7)),
    contains(x: number, y: number) {
      const p = local(x, y);
      return Math.abs(p.x - midX) <= width / 2 && Math.abs(p.y - midY) <= height / 2;
    },
  };
}
export type ScreenFrame = NonNullable<ReturnType<typeof screenFrame>>;
