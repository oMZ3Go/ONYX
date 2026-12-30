import { useId, type ReactNode } from "react";
import type { Side } from "../types";
import { silhouetteOutline, sourceSurfaceArea } from "./edge-profile";
import type { DesignObject, Transform } from "./document";
import { objectCorners } from "./seam-mapping";
import profile from "./hoodie-surfaces.json";
import { garmentPartClip, garmentPartPath } from "./vector-hoodie";
import type { GarmentPart } from "./garment-parts";
import { isHood, type HoodView } from "./hood-view";
import type { Point } from "./coordinates";

export function decorationMask(side: Side, original: string) {
  const path = "/images/design-studio/hoodies/";
  const name = "hoodie-black-" + side + ".png";
  return original === path + name ? path + "surfaces/" + name : original;
}

export const hitOutline = (side: Side) =>
  silhouetteOutline(side) + (side === "front" ? " " + profile.frontOpening : "");
const outlines: Partial<Record<Side, Path2D>> = {};
let opening: Path2D | undefined;
const clippedFrames = {
  front: new WeakMap<Transform, boolean>(),
  back: new WeakMap<Transform, boolean>(),
};
let tester: CanvasRenderingContext2D | null | undefined;
/** Uses precisely the same filled path and hole winding as the visible hit surface. */
export function onDecorationSurface(
  side: Side,
  x: number,
  y: number,
  vector = false,
  part?: GarmentPart,
  exposed = false,
) {
  const outline = vector
    ? garmentPartClip(side, part, exposed)
    : (outlines[side] ??= new Path2D(hitOutline(side)));
  tester ??= document.createElement("canvas").getContext("2d");
  return tester?.isPointInPath(outline, x, y, "evenodd") ?? true;
}

// Build visible row spans once per registered cut, lazily after a committed
// center leaves its material. No pixel readback happens on pointer-move frames.
const spanCache = new WeakMap<Path2D, number[][]>();
function surfaceSpans(path: Path2D) {
  const cached = spanCache.get(path);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = profile.width;
  canvas.height = profile.height;
  const ctx = canvas.getContext("2d")!;
  ctx.fill(path);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const rows = Array.from({ length: canvas.height }, (_, y) => {
    const row: number[] = [];
    for (let x = 0; x < canvas.width; x++) {
      const painted = pixels[(y * canvas.width + x) * 4 + 3]! > 0;
      if (painted !== (row.length % 2 === 1)) row.push(x);
    }
    if (row.length % 2) row.push(canvas.width);
    return row;
  });
  canvas.width = canvas.height = 0;
  spanCache.set(path, rows);
  return rows;
}

function intersectsVectorSurface(path: Path2D, corners: Point[]) {
  const ys = corners.map((p) => p.y);
  const top = Math.max(0, Math.floor(Math.min(...ys)));
  const bottom = Math.min(profile.height, Math.ceil(Math.max(...ys)));
  if (bottom <= top || corners.every((p) => p.x <= 0) || corners.every((p) => p.x >= profile.width))
    return false;
  const rows = surfaceSpans(path);
  for (let y = top; y < bottom; y++) {
    // Clip the transformed rectangle to this one-pixel row strip; consider both
    // ends and any vertices, so thin rotated layers remain recoverable.
    const xs: number[] = [];
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length]!;
      if (a.y >= y && a.y <= y + 1) xs.push(a.x);
      if (a.y !== b.y)
        for (const limit of [y, y + 1]) {
          const t = (limit - a.y) / (b.y - a.y);
          if (t >= 0 && t <= 1) xs.push(a.x + t * (b.x - a.x));
        }
    });
    const lo = Math.min(...xs),
      hi = Math.max(...xs),
      spans = rows[y]!;
    for (let i = 0; i < spans.length; i += 2) if (hi > spans[i]! && lo < spans[i + 1]!) return true;
  }
  return false;
}

const vectorFrames = new WeakMap<Path2D, WeakMap<Transform, boolean>>();
/** Use the committed object's oriented rectangle, independently of camera and raster density. */
export function fullyClippedFrame(
  side: Side,
  t: Transform,
  vector = false,
  part?: GarmentPart,
  exposed = false,
) {
  const path = vector ? garmentPartClip(side, part, exposed) : undefined;
  let cache = clippedFrames[side];
  if (path) {
    cache = vectorFrames.get(path) ?? new WeakMap();
    vectorFrames.set(path, cache);
  }
  const cached = cache.get(t);
  if (cached !== undefined) return cached;
  let clipped = false;
  if (!onDecorationSurface(side, t.centerX, t.centerY, vector, part, exposed)) {
    const corners = objectCorners(t);
    // The front neckline is one convex hole inside the exterior silhouette.
    // Four corners in that hole imply that the whole oriented rectangle is inside.
    const inOpening =
      side === "front" &&
      corners.every((p) =>
        tester?.isPointInPath((opening ??= new Path2D(profile.frontOpening)), p.x, p.y),
      );
    clipped =
      inOpening ||
      (path ? !intersectsVectorSurface(path, corners) : sourceSurfaceArea(side, corners) === 0);
  }
  cache.set(t, clipped);
  return clipped;
}

/** CSS masks affect paint, while SVG clip paths also exclude invisible pointer targets. */
export function SurfaceHits({
  side,
  clipped,
  children,
  vector = false,
  part,
  exposed = false,
  offset = 0,
}: {
  side: Side;
  clipped: boolean;
  children: ReactNode;
  vector?: boolean;
  part?: GarmentPart;
  exposed?: boolean;
  offset?: number;
}) {
  const id = useId();
  const shape = clipped
    ? vector
      ? garmentPartPath(side, part, exposed)
      : hitOutline(side)
    : undefined;
  return (
    <>
      {clipped && (
        <svg aria-hidden="true" className="ds-edge-clip-def" width="0" height="0">
          <defs>
            <clipPath id={id} clipPathUnits="objectBoundingBox">
              <path
                transform={`scale(${1 / profile.width} ${1 / profile.height})`}
                d={shape}
                clipRule="evenodd"
              />
            </clipPath>
          </defs>
        </svg>
      )}
      <div
        className="ds-surface-hits"
        // Firefox otherwise hit-tests overflowing children outside this SVG clip.
        // The independent off-fabric editing targets live outside this container.
        style={
          clipped
            ? {
                clipPath: "url(#" + id + ")",
                overflow: "clip",
                transform: offset ? `translateY(${(offset / profile.height) * 100}%)` : undefined,
              }
            : undefined
        }
      >
        {children}
      </div>
    </>
  );
}

// Do not expose selection handles or keyboard targets through the resting hood.
// A layer entirely outside both cuts must retain its usual recovery grip.
export function coveredByHood(side: Side, mode: HoodView, object: DesignObject) {
  if (side !== "back") return false;
  const { garmentPart: part, transform } = object;
  if (mode === "hidden") return isHood(part);
  return (
    mode === "natural" &&
    (part === "torso-full" || part === "torso") &&
    fullyClippedFrame(side, transform, true, part) &&
    !fullyClippedFrame(side, transform, true, part, true)
  );
}
