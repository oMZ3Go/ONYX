import { garmentCenter, magneticMove, noSnapLines, type SnapLines } from "../grid";
import { onDecorationSurface } from "../editor/decoration-surface";
import type { DesignObject, Transform } from "../editor/document";
import { type GarmentPart } from "../editor/garment-parts";
import { isHood } from "../editor/hood-view";
import type { Side } from "../types";

type Point = { x: number; y: number };
const axes = ["x", "y"] as const;
export function material(side: Side, p: Point, hood: boolean): GarmentPart {
  if (hood) return "hood";
  for (const part of [
    "cuff-wearer-left",
    "cuff-wearer-right",
    "sleeve-wearer-left",
    "sleeve-wearer-right",
    "waistband",
    "pocket",
  ] as const) {
    if (part === "pocket" && side === "back") continue;
    if (onDecorationSurface(side, p.x, p.y, true, part)) return part;
  }
  return "torso";
}
function half(t: Pick<Transform, "width" | "height" | "rotationDeg">) {
  const rad = (t.rotationDeg * Math.PI) / 180,
    c = Math.abs(Math.cos(rad)),
    s = Math.abs(Math.sin(rad));
  return { x: (t.width * c + t.height * s) / 2, y: (t.height * c + t.width * s) / 2 };
}
export function alignment(
  side: Side,
  region: GarmentPart,
  origin: ReturnType<typeof garmentCenter>,
  box: Pick<Transform, "centerX" | "centerY" | "width" | "height" | "rotationDeg">,
  others: DesignObject[],
  scale: Point,
) {
  const center = { x: box.centerX, y: box.centerY },
    extent = half(box);
  const targets = { x: [] as number[], y: [] as number[] };
  const onCut = (p: Point) =>
    onDecorationSurface(side, p.x, p.y, true, region, side === "back" && region === "torso");
  for (const axis of axes) {
    if (onCut({ ...center, [axis]: origin[axis] })) targets[axis].push(origin[axis]);
    // Locate the first exit from this exact cut, not a bounding box around
    // all islands. Capture the intersections once per gesture.
    for (const sign of [-1, 1]) {
      let d = 0;
      while (d < 1774 && onCut({ ...center, [axis]: center[axis] + sign * d })) d += 6;
      if (!d || d >= 1774) continue;
      let lo = d - 6,
        hi = d;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        if (onCut({ ...center, [axis]: center[axis] + sign * mid })) lo = mid;
        else hi = mid;
      }
      targets[axis].push(center[axis] + sign * lo);
    }
  }
  for (const item of others) {
    const t = item.transform,
      p = { x: t.centerX, y: t.centerY };
    if (
      !item.visible ||
      !item.opacity ||
      isHood(item.garmentPart) !== (region === "hood") ||
      material(side, p, region === "hood") !== region
    )
      continue;
    const size = half(t);
    for (const axis of axes)
      targets[axis].push(p[axis], p[axis] - size[axis], p[axis] + size[axis]);
  }
  let last: SnapLines = noSnapLines,
    lines: SnapLines = noSnapLines;
  const grid = {
    x: { origin: 0, step: 1, pixels: scale.x },
    y: { origin: 0, step: 1, pixels: scale.y },
  };
  return {
    region,
    get lines() {
      return lines;
    },
    move(d: Point, bypass: boolean) {
      const delta = { ...d },
        next: SnapLines = { ...noSnapLines };
      lines = { ...noSnapLines };
      if (!bypass)
        for (const axis of axes) {
          let best = Infinity;
          for (const target of targets[axis])
            for (const shift of [0, -extent[axis], extent[axis]]) {
              const aim = target + shift;
              const hit = magneticMove(center, d, grid, last, {
                grid: false,
                garment: { ...origin, [axis]: aim },
              });
              if (hit.lines[axis] === null) continue;
              const distance = aim === last[axis] ? -1 : Math.abs(hit.delta[axis] - d[axis]);
              if (distance >= best) continue;
              best = distance;
              next[axis] = aim;
              lines[axis] = target;
              delta[axis] = hit.delta[axis];
            }
        }
      last = next;
      return delta;
    },
  };
}
