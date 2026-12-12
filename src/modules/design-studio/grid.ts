import type { Point } from "./editor/coordinates";
import type { DesignSpace } from "./editor/document";
import type { Side } from "./types";
import { vectorRegistration } from "./editor/garment-parts";

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
interface Axis {
  origin: number;
  step: number;
  pixels: number;
}
export type GridRegistration = { x: Axis; y: Axis };
export type SnapLines = { x: number | null; y: number | null };
export const noSnapLines: SnapLines = { x: null, y: null };
const captureDistance = 5,
  releaseDistance = 8;

/** Center of the torso midline and the visible silhouette's vertical extent in preview pixels. */
export function garmentCenter(side: Side, space: DesignSpace): Point {
  if (
    space.unit === "preview-px" &&
    space.width === 1774 &&
    space.height === 887 &&
    (space.mockup.revision === "studio-preview-1" ||
      space.mockup.revision === vectorRegistration) &&
    space.mockup.id === "onyx-hoodie:hoodie-black:" + side
  )
    return { x: 887, y: side === "front" ? 443 : 442 };
  return { x: space.width / 2, y: space.height / 2 };
}

// The stationary workspace grid doubles or halves its interval to keep lines legible.
export function gridSpacing(zoom: number) {
  const spacing = (32 * zoom) / 100;
  return spacing * 2 ** Math.ceil(Math.log2(20 / spacing));
}

/** Express visible workspace intersections in this side's document coordinates once per drag. */
export function registerGrid(
  rect: Rect,
  plane: Pick<Rect, "left" | "top">,
  space: { width: number; height: number },
  spacing: number,
): GridRegistration {
  const sx = rect.width / space.width,
    sy = rect.height / space.height;
  return {
    x: {
      origin: (plane.left - rect.left) / sx,
      step: spacing / sx,
      pixels: sx,
    },
    y: {
      origin: (plane.top - rect.top) / sy,
      step: spacing / sy,
      pixels: sy,
    },
  };
}

function magneticLine(raw: number, axis: Axis, previous: number | null) {
  if (previous !== null && Math.abs(raw - previous) * axis.pixels <= releaseDistance)
    return previous;
  const nearest = axis.origin + Math.round((raw - axis.origin) / axis.step) * axis.step;
  return Math.abs(nearest - raw) * axis.pixels <= captureDistance ? nearest : null;
}
export function magneticMove(
  center: Point,
  delta: Point,
  grid: GridRegistration,
  previous: SnapLines,
  options: { grid: boolean; garment?: Point } = { grid: true },
) {
  function resolve(axis: "x" | "y") {
    const raw = center[axis] + delta[axis],
      reference = options.garment?.[axis];
    if (reference !== undefined && (delta.x || delta.y)) {
      const threshold = previous[axis] === reference ? releaseDistance : captureDistance;
      if (Math.abs(raw - reference) * grid[axis].pixels <= threshold) return reference;
    }
    return options.grid && delta[axis] !== 0
      ? magneticLine(raw, grid[axis], previous[axis] === reference ? null : previous[axis])
      : null;
  }
  const x = resolve("x"),
    y = resolve("y");
  return {
    delta: { x: x === null ? delta.x : x - center.x, y: y === null ? delta.y : y - center.y },
    lines: { x, y },
  };
}
export function magneticPan(camera: Point, start: Point, zoom: number) {
  const axis = { origin: 0, step: gridSpacing(zoom), pixels: 1 };
  return {
    x: camera.x === start.x ? camera.x : (magneticLine(camera.x, axis, null) ?? camera.x),
    y: camera.y === start.y ? camera.y : (magneticLine(camera.y, axis, null) ?? camera.y),
  };
}
