import type { Side } from "../types";
import type { Point } from "./coordinates";
import type { Transform } from "./document";

export function reflectPlacement(
  t: Transform,
  center: Point,
  axis: "x" | "y",
  keepOrientation: boolean,
): Transform {
  const x = axis === "x";
  // For diagonal reflection F, F R(theta) = R(-theta) F. The dimensions
  // stay positive and the new local flip composes with any existing flips.
  return {
    ...t,
    centerX: x ? 2 * center.x - t.centerX : t.centerX,
    centerY: x ? t.centerY : 2 * center.y - t.centerY,
    ...(!keepOrientation && {
      rotationDeg: t.rotationDeg === -180 ? -180 : -t.rotationDeg || 0,
      flipX: x ? !t.flipX : t.flipX,
      flipY: x ? t.flipY : !t.flipY,
    }),
  };
}

// Columns and midpoints of the alpha >= 128 spans on the two original
// 1774 x 887 mockups, from the armpit through the cuff. Each row pairs
// anatomical landmarks on the displayed left and right sleeves.
const sleeves = {
  front: {
    left: [
      [570, 352.5],
      [450, 412.5],
      [320, 474.5],
      [200, 532],
      [110, 574],
      [80, 598],
      [33, 591.5],
    ],
    right: [
      [1204, 353.5],
      [1324, 413],
      [1454, 475.5],
      [1574, 533.5],
      [1664, 575],
      [1694, 599.5],
      [1740, 591.5],
    ],
  },
  back: {
    left: [
      [570, 361.5],
      [450, 436.5],
      [320, 514],
      [200, 582.5],
      [110, 632],
      [80, 657],
      [39, 652.5],
    ],
    right: [
      [1204, 364],
      [1324, 439],
      [1454, 517.5],
      [1574, 586],
      [1664, 635.5],
      [1694, 660],
      [1733, 654],
    ],
  },
} as const;

/** Transfer the anchor between views. Source pixels keep their axes and scale. */
export function correspondingPlacement(
  t: Transform,
  side: Side,
  from: Point,
  to: Point,
): Transform {
  const destination = side === "front" ? "back" : "front";
  const left = t.centerX < from.x;
  const source = sleeves[side][left ? "left" : "right"];
  const target = sleeves[destination][left ? "right" : "left"];
  const sign = left ? -1 : 1;
  const distance = Math.abs(t.centerX - from.x);
  // On the central body use the registered midlines and vertical centers.
  // Blend smoothly as the anchor leaves the torso for the sloping sleeve.
  let previousDistance = 266,
    previousTargetDistance = 266,
    previousOffset = to.y - from.y;
  let targetDistance = distance,
    offset = previousOffset;
  if (distance > previousDistance) {
    for (const [index, point] of source.entries()) {
      const nextDistance = Math.abs(point[0] - from.x);
      const paired = target[index]!;
      const nextTargetDistance = Math.abs(paired[0] - to.x);
      const nextOffset = paired[1] - point[1];
      if (distance <= nextDistance) {
        const u = (distance - previousDistance) / (nextDistance - previousDistance);
        targetDistance = previousTargetDistance + u * (nextTargetDistance - previousTargetDistance);
        offset = previousOffset + u * (nextOffset - previousOffset);
        break;
      }
      previousDistance = nextDistance;
      previousTargetDistance = nextTargetDistance;
      previousOffset = nextOffset;
      targetDistance = nextTargetDistance + distance - nextDistance;
      offset = nextOffset;
    }
  }
  return { ...t, centerX: to.x - sign * targetDistance, centerY: t.centerY + offset };
}
