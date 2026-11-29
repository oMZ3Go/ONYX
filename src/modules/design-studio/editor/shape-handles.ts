import { objectToDocument } from "./coordinates";
import { vectorDrawing } from "./vector-paths";
import {
  cornerRadii,
  isRectangle,
  roundCorner,
  vectorLimits,
  type ShapeGeometry,
  type ShapeObject,
} from "./vector-model";

type Point = { x: number; y: number };
type Parameter = "radius" | "thickness" | "headLength";
export interface ShapeHandle {
  property: Parameter;
  corner: number;
  value: number;
  /** Fraction of the unrotated frame, with source mirroring already applied. */
  position: Point;
  /** Displacement in garment pixels per unit change in the parameter. */
  motion: Point;
  /** Screen-space displacement separating the widget from a resize control. */
  inset: Point;
}
const signs = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
] as const;
export function shapeHandles(
  shape: ShapeObject,
  screenWidth: number,
  screenHeight: number,
): ShapeHandle[] {
  const g = shape.geometry;
  if (!isRectangle(g) && g.type !== "ring" && g.type !== "arrow") return [];
  const [x, y, w, h] = vectorDrawing(shape).box;
  const t = shape.transform,
    m = objectToDocument(t);
  const add = (
    property: Parameter,
    corner: number,
    value: number,
    p: Point,
    d: Point,
    inset: Point,
  ): ShapeHandle => {
    const u = (p.x - x) / w,
      v = (p.y - y) / h;
    return {
      property,
      corner,
      value,
      position: { x: t.flipX ? 1 - u : u, y: t.flipY ? 1 - v : v },
      motion: { x: (m.a * d.x) / w + (m.c * d.y) / h, y: (m.b * d.x) / w + (m.d * d.y) / h },
      inset: { x: t.flipX ? -inset.x : inset.x, y: t.flipY ? -inset.y : inset.y },
    };
  };
  if (isRectangle(g)) {
    // The 45-degree point is on the actual (possibly stretched) corner arc.
    // At low zoom, move the hit target outside the frame and retain the leader.
    const offset = Math.min(screenWidth, screenHeight) < 72 ? -23 : 13;
    return (g.corners ? [0, 1, 2, 3] : [0]).map((corner) => {
      const [sx, sy] = signs[corner]!,
        radius = cornerRadii(g)[corner]!;
      const d = { x: sx * (1 - Math.SQRT1_2), y: sy * (1 - Math.SQRT1_2) };
      return add(
        "radius",
        corner,
        radius,
        { x: (sx < 0 ? 100 : 0) + d.x * radius, y: (sy < 0 ? 100 : 0) + d.y * radius },
        d,
        { x: offset * sx, y: offset * sy },
      );
    });
  }
  if (g.type === "ring") {
    const r = (50 - 100 * g.thickness) * Math.SQRT1_2;
    return [
      add(
        "thickness",
        0,
        g.thickness,
        { x: 50 + r, y: 50 - r },
        { x: -100 * Math.SQRT1_2, y: 100 * Math.SQRT1_2 },
        Math.min(screenWidth, screenHeight) < 72
          ? { x: screenWidth / 2 + 23, y: 0 }
          : { x: 0, y: 0 },
      ),
    ];
  }
  return [
    add(
      "headLength",
      0,
      g.headLength,
      { x: 100 * (1 - g.headLength), y: 50 * (1 - g.shaftWidth) },
      { x: -100, y: 0 },
      Math.min(screenWidth, screenHeight) < 72 ? { x: 0, y: screenHeight + 23 } : { x: 0, y: 0 },
    ),
  ];
}
export function dragShapeHandle(
  g: ShapeGeometry,
  handle: ShapeHandle,
  delta: Point,
): ShapeGeometry {
  const d = handle.motion,
    length = d.x * d.x + d.y * d.y;
  if (!length || (!delta.x && !delta.y)) return g;
  const [min, max] = vectorLimits[handle.property];
  const units = handle.property === "radius" ? 1 : 100;
  const raw = handle.value + (d.x * delta.x + d.y * delta.y) / length;
  if (Math.abs(raw - handle.value) < 0.000001) return g;
  const value = Math.min(max, Math.max(min, Math.round(raw * units) / units));
  if (isRectangle(g)) return roundCorner(g, handle.corner, value);
  if (g.type === "ring") return { ...g, thickness: value };
  if (g.type === "arrow") return { ...g, headLength: value };
  return g;
}
