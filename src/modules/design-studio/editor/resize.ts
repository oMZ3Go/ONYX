import { bounds } from "./controller";
import type { Point } from "./coordinates";
import { documentNumberLimit, type Transform } from "./document";

export const handleDirections = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
} as const;
export type ResizeHandle = keyof typeof handleDirections;
export const resizeHandles = Object.keys(handleDirections) as ResizeHandle[];
export const rotationHandleOffset = 32; // CSS pixels at every zoom.
type Selection = Readonly<Record<string, Transform>>;
interface SelectionFrame {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  rotationDeg: number;
  independent: boolean;
}

function rotate(x: number, y: number, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  return {
    x: x * Math.cos(radians) - y * Math.sin(radians),
    y: x * Math.sin(radians) + y * Math.cos(radians),
  };
}

/** Mirroring changes source pixels inside the rectangle, never its physical handles. */
export function selectionFrame(transforms: readonly Transform[]): SelectionFrame {
  const first = transforms[0]!;
  if (transforms.length === 1) return { ...first, independent: true };
  const independent = transforms.every((t) => {
    const turns = (t.rotationDeg - first.rotationDeg) / 90;
    return Math.abs(turns - Math.round(turns)) < 1e-10;
  });
  // Nonuniform scaling across unrelated axes would require shear in the document.
  const rotationDeg = independent ? first.rotationDeg : 0;
  const local = bounds(
    transforms.map((t) => {
      const p = rotate(t.centerX - first.centerX, t.centerY - first.centerY, -rotationDeg);
      return { ...t, centerX: p.x, centerY: p.y, rotationDeg: t.rotationDeg - rotationDeg };
    }),
  );
  const center = rotate(local.centerX, local.centerY, rotationDeg);
  return {
    centerX: first.centerX + center.x,
    centerY: first.centerY + center.y,
    width: local.width,
    height: local.height,
    rotationDeg,
    independent,
  };
}

export function resizeCursor(handle: ResizeHandle, rotationDeg: number) {
  const [x, y] = handleDirections[handle];
  const eighthTurns = Math.round((rotationDeg + (Math.atan2(y, x) * 180) / Math.PI) / 45);
  return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][((eighthTurns % 4) + 4) % 4]!;
}

/** The captured pointer delta preserves the grab offset, including off-center touch starts. */
export function resizeSelection(
  before: Selection,
  frame: SelectionFrame,
  handle: ResizeHandle,
  delta: Point,
): Selection {
  const [x, y] = handleDirections[handle];
  const corner = x !== 0 && y !== 0;
  if ((!corner && !frame.independent) || (!delta.x && !delta.y)) return before;
  const local = rotate(delta.x, delta.y, -frame.rotationDeg);
  const vx = x * frame.width,
    vy = y * frame.height;
  const requested = 1 + (vx * local.x + vy * local.y) / (vx * vx + vy * vy);
  if (!Number.isFinite(requested)) return before;
  const entries = Object.entries(before);
  const swapsAxes = (t: Transform) =>
    Math.abs(Math.round((t.rotationDeg - frame.rotationDeg) / 90)) % 2 === 1;
  let minimum = 0,
    maximum = Infinity;
  const members = entries.map(([id, t]) => {
    const swap = !corner && swapsAxes(t);
    const dimensions = corner ? [t.width, t.height] : [Boolean(x) !== swap ? t.width : t.height];
    minimum = Math.max(minimum, 1 / Math.min(...dimensions));
    maximum = Math.min(maximum, documentNumberLimit / Math.max(...dimensions));
    const relative = rotate(
      t.centerX - frame.centerX,
      t.centerY - frame.centerY,
      -frame.rotationDeg,
    );
    // A member's center moves by shift * (factor - 1) about the fixed anchor.
    const shift = rotate(
      x ? relative.x + vx / 2 : 0,
      y ? relative.y + vy / 2 : 0,
      frame.rotationDeg,
    );
    for (const [center, slope] of [
      [t.centerX, shift.x],
      [t.centerY, shift.y],
    ] as const) {
      if (slope === 0) continue;
      const a = 1 + (-documentNumberLimit - center) / slope;
      const b = 1 + (documentNumberLimit - center) / slope;
      minimum = Math.max(minimum, Math.min(a, b));
      maximum = Math.min(maximum, Math.max(a, b));
    }
    return { id, t, swap, shift };
  });
  if (minimum > maximum) return before;
  const factor = Math.max(minimum, Math.min(maximum, requested));
  if (factor === 1) return before;
  const sx = x ? factor : 1,
    sy = y ? factor : 1;
  return Object.fromEntries(
    members.map(({ id, t, swap, shift }) => {
      const widthFactor = swap ? sy : sx,
        heightFactor = swap ? sx : sy;
      return [
        id,
        {
          ...t,
          centerX: Math.max(
            -documentNumberLimit,
            Math.min(documentNumberLimit, t.centerX + shift.x * (factor - 1)),
          ),
          centerY: Math.max(
            -documentNumberLimit,
            Math.min(documentNumberLimit, t.centerY + shift.y * (factor - 1)),
          ),
          width:
            widthFactor === 1
              ? t.width
              : Math.min(documentNumberLimit, Math.max(1, t.width * widthFactor)),
          height:
            heightFactor === 1
              ? t.height
              : Math.min(documentNumberLimit, Math.max(1, t.height * heightFactor)),
        },
      ];
    }),
  );
}
