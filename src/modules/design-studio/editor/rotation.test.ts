import { describe, expect, it } from "vitest";
import { angle } from "./controller";
import type { Transform } from "./document";
import { selectionFrame } from "./resize";
import { magneticAngle, rotateSelection } from "./rotation";

const object: Transform = {
  centerX: 720.5,
  centerY: 412,
  width: 253.5,
  height: 174.75,
  rotationDeg: -12.625,
  flipX: true,
  flipY: false,
};

describe("magnetic rotation", () => {
  it("captures every 15° from either direction over multiple turns", () => {
    for (let stop = -720; stop <= 720; stop += 15) {
      for (const offset of [-1, 1]) {
        expect(magneticAngle(stop + offset, null, true)).toEqual({
          degrees: angle(stop),
          snapped: true,
        });
        expect(magneticAngle(stop + offset * 6, null, true).snapped).toBe(false);
      }
    }
  });

  it.each([
    [90, 3],
    [315, 2.25],
    [-30, 1.5],
  ] as const)("gives %i° a narrow entry and a wider exit", (stop, acquire) => {
    const lock = magneticAngle(stop - acquire, null, true);
    expect(lock).toEqual({ degrees: angle(stop), snapped: true });
    const outside = stop + acquire + 0.5;
    expect(magneticAngle(outside, null, true).snapped).toBe(false);
    expect(magneticAngle(outside, lock.degrees, true)).toEqual(lock);
    expect(magneticAngle(outside + 1, lock.degrees, true).snapped).toBe(false);
    expect(magneticAngle(outside, lock.degrees, false)).toEqual({
      degrees: angle(outside),
      snapped: false,
    });
  });

  it("holds through 360° and the signed half-turn boundary", () => {
    expect(magneticAngle(356, 0, true)).toEqual({ degrees: 0, snapped: true });
    expect(magneticAngle(176, -180, true)).toEqual({ degrees: -180, snapped: true });
    expect(magneticAngle(-176, -180, true)).toEqual({ degrees: -180, snapped: true });
    expect(magneticAngle(-174, -180, true)).toEqual({ degrees: -174, snapped: false });
  });

  it("preserves a stationary press and snaps the absolute mirrored angle across zero", () => {
    const before = { item: { ...object, rotationDeg: -14.75 } };
    const frame = selectionFrame([before.item]);
    const at = (deg: number) => ({
      x: frame.centerX + 120 * Math.sin((deg * Math.PI) / 180),
      y: frame.centerY - 120 * Math.cos((deg * Math.PI) / 180),
    });
    const drag = (end: number) => rotateSelection(before, frame, at(-13), at(end), null, true);
    expect(drag(-13).transforms).toBe(before);
    expect(drag(1).transforms.item).toEqual({ ...object, rotationDeg: 0 });
    expect(drag(17).transforms.item).toEqual({ ...object, rotationDeg: 15 });
    expect(drag(-29).transforms.item).toEqual({ ...object, rotationDeg: -30 });
  });

  it("rotates a mixed selection about its original center through snap and release", () => {
    const before = { a: object, b: { ...object, rotationDeg: 27, centerX: 990, flipY: true } };
    const frame = selectionFrame(Object.values(before));
    expect(frame.independent).toBe(false);
    const start = { x: frame.centerX, y: frame.centerY - 100 };
    for (const degrees of [89, 94, 96]) {
      const radians = (degrees * Math.PI) / 180;
      const point = {
        x: frame.centerX + 100 * Math.sin(radians),
        y: frame.centerY - 100 * Math.cos(radians),
      };
      const { transforms, preview } = rotateSelection(before, frame, start, point, 90, true);
      const delta = degrees === 96 ? 96 : 90;
      expect(preview).toEqual({ frame: { ...frame, rotationDeg: delta }, snapped: delta === 90 });
      for (const id of ["a", "b"] as const) {
        const t = transforms[id]!;
        const original = before[id];
        const distance = (item: Transform) =>
          Math.hypot(item.centerX - frame.centerX, item.centerY - frame.centerY);
        expect(distance(t)).toBeCloseTo(distance(original), 10);
        expect(t).toMatchObject({
          width: original.width,
          height: original.height,
          flipX: original.flipX,
          flipY: original.flipY,
          rotationDeg: original.rotationDeg + delta,
        });
      }
    }
  });
});
