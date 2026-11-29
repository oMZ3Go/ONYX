import { Group } from "react-konva";
import type { ReactNode } from "react";
import type { SceneContext } from "konva/lib/Context";
import type { Point } from "./coordinates";
import type { EdgePatch } from "./edge-profile";
import type { SeamFragment } from "./seam-mapping";

function polygon(ctx: SceneContext, points: Point[]) {
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
}
// Independent antialiased polygon clips leave translucent hairlines where two
// opaque registrations meet. Assign each backing pixel center to one patch.
// Only coverage is quantized. The original image keeps its native transform,
// interpolation and alpha, including all transparent and translucent pixels.
const rasterPaths = new WeakMap<EdgePatch, { key: string; path: Path2D }>();
function registeredClip(ctx: SceneContext, patch: EdgePatch) {
  const native = ctx._context;
  const m = native.getTransform();
  const key = [m.a, m.d, m.e, m.f, native.canvas.width, native.canvas.height].join(",");
  const old = rasterPaths.get(patch);
  if (old?.key === key) return old.path;
  const rows = new Map<number, [number, number][]>();
  for (const polygon of patch.target) {
    const points = polygon.map((p) => ({ x: m.a * p.x + m.e, y: m.d * p.y + m.f }));
    const ys = points.map((p) => p.y);
    const top = Math.max(0, Math.ceil(Math.min(...ys) - 0.5));
    const bottom = Math.min(native.canvas.height, Math.ceil(Math.max(...ys) - 0.5));
    for (let y = top; y < bottom; y++) {
      const scan = y + 0.5;
      let left = Infinity,
        right = -Infinity;
      for (let i = 0; i < points.length; i++) {
        const a = points[i]!,
          b = points[(i + 1) % points.length]!;
        if (a.y <= scan === b.y <= scan) continue;
        const x = a.x + ((b.x - a.x) * (scan - a.y)) / (b.y - a.y);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      const start = Math.max(0, Math.ceil(left - 0.5));
      const end = Math.min(native.canvas.width, Math.ceil(right - 0.5));
      if (end <= start) continue;
      const spans = rows.get(y);
      if (spans) spans.push([start, end]);
      else rows.set(y, [[start, end]]);
    }
  }
  const path = new Path2D();
  for (const [row, spans] of rows) {
    spans.sort((a, b) => a[0] - b[0]);
    let [start, end] = spans[0]!;
    const rect = () =>
      path.rect((start - m.e) / m.a, (row - m.f) / m.d, (end - start) / m.a, 1 / m.d);
    for (const span of spans.slice(1)) {
      if (span[0] > end) {
        rect();
        [start, end] = span;
      } else end = Math.max(end, span[1]);
    }
    rect();
  }
  rasterPaths.set(patch, { key, path });
  return path;
}
/** Remove transferred pixels even with the garment alpha mask switched off. */
export function SourceRemainder({
  parts,
  children,
}: {
  parts: SeamFragment[];
  children: ReactNode;
}) {
  const t = parts[0]!.transform;
  const r = Math.hypot(t.width, t.height) / 2 + 1;
  return (
    <Group
      clipFunc={(ctx) => {
        ctx.rect(t.centerX - r, t.centerY - r, 2 * r, 2 * r);
        for (const part of parts)
          for (const patch of part.patches) for (const ring of patch.source) polygon(ctx, ring);
        return ["evenodd"];
      }}
    >
      {children}
    </Group>
  );
}
export function ProjectedFragment({ part, children }: { part: SeamFragment; children: ReactNode }) {
  return (
    <>
      {part.patches.map((patch, i) => (
        <Group key={i} clipFunc={(ctx) => [registeredClip(ctx, patch)]}>
          <Group
            x={patch.x}
            y={patch.y}
            rotation={patch.rotation}
            skewX={patch.skewX}
            skewY={patch.skewY}
          >
            {children}
          </Group>
        </Group>
      ))}
    </>
  );
}
