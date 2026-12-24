import { angle } from "./controller";
import type { Point } from "./coordinates";
import type { Transform } from "./document";
import type { selectionFrame } from "./resize";

type Frame = ReturnType<typeof selectionFrame>;
export interface RotationPreview {
  frame: Frame;
  snapped: boolean;
}

// Acquire narrowly, then give the pointer a little room to move before releasing.
// The nearest stop is unique throughout every release band (all are under 7.5°).
export function magneticAngle(degrees: number, previous: number | null, enabled: boolean) {
  const raw = angle(degrees);
  const stop = angle(Math.round(raw / 15) * 15);
  const acquire = stop % 90 === 0 ? 3 : stop % 45 === 0 ? 2.25 : 1.5;
  const threshold = previous === stop ? acquire + 1.25 : acquire;
  const snapped = enabled && Math.abs(angle(raw - stop)) <= threshold;
  return { degrees: snapped ? stop : raw, snapped };
}

/** Measure from the captured grip, including any off-center touch offset. */
export function rotateSelection(
  before: Readonly<Record<string, Transform>>,
  frame: Frame,
  start: Point,
  point: Point,
  previous: number | null,
  enabled: boolean,
) {
  const bearing = (p: Point) => Math.atan2(p.y - frame.centerY, p.x - frame.centerX);
  const raw = frame.rotationDeg + ((bearing(point) - bearing(start)) * 180) / Math.PI;
  const moved = point.x !== start.x || point.y !== start.y;
  const { degrees, snapped } = magneticAngle(raw, previous, enabled && moved);
  const delta = angle(degrees - frame.rotationDeg);
  const preview = { frame: { ...frame, rotationDeg: degrees }, snapped };
  if (!delta) return { transforms: before, preview };

  // Apply a single rigid rotation to the original group. Incremental rotations
  // would drift at the wrap boundary and lose the unsnapped pointer position.
  const radians = (delta * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const transforms = Object.fromEntries(
    Object.entries(before).map(([id, t]) => {
      const x = t.centerX - frame.centerX;
      const y = t.centerY - frame.centerY;
      return [
        id,
        {
          ...t,
          centerX: frame.centerX + x * cos - y * sin,
          centerY: frame.centerY + x * sin + y * cos,
          rotationDeg: t.rotationDeg === frame.rotationDeg ? degrees : angle(t.rotationDeg + delta),
        },
      ];
    }),
  );
  return { transforms, preview };
}
