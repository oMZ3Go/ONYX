import { describe, expect, it } from "vitest";
import { apply, objectToDocument } from "./coordinates";
import type { Transform } from "./document";
import { resizeCursor, resizeSelection, selectionFrame, type ResizeHandle } from "./resize";

const rectangle: Transform = {
  centerX: 711.123,
  centerY: 234.55,
  width: 275.125,
  height: 83.75,
  rotationDeg: 0,
  flipX: false,
  flipY: false,
};
const handles = {
  nw: [-0.5, -0.5],
  n: [0, -0.5],
  ne: [0.5, -0.5],
  e: [0.5, 0],
  se: [0.5, 0.5],
  s: [0, 0.5],
  sw: [-0.5, 0.5],
  w: [-0.5, 0],
} as const;
function physical(t: Transform, x: number, y: number) {
  return apply(objectToDocument({ ...t, flipX: false, flipY: false }), { x, y });
}

describe("selection-local resizing", () => {
  for (const [key, [x, y]] of Object.entries(handles)) {
    const handle = key as ResizeHandle;
    it(`${handle}: keeps its opposite anchor through rotation, mirror and min-size crossings`, () => {
      for (const rotationDeg of [-135, -42, 0, 37, 90, 179]) {
        for (const flipX of [true, false])
          for (const flipY of [true, false]) {
            const t = { ...rectangle, rotationDeg, flipX, flipY };
            const before = { a: t },
              frame = selectionFrame([t]);
            const anchor = physical(t, -x, -y),
              tip = physical(t, x, y);
            expect(resizeSelection(before, frame, handle, { x: 0, y: 0 })).toBe(before);
            for (const factor of [0.6, 1.75, -3]) {
              const delta = {
                x: (tip.x - anchor.x) * (factor - 1),
                y: (tip.y - anchor.y) * (factor - 1),
              };
              const result = resizeSelection(before, frame, handle, delta).a!;
              const other = physical(result, -x, -y);
              expect(other.x).toBeCloseTo(anchor.x, 9);
              expect(other.y).toBeCloseTo(anchor.y, 9);
              expect(result).toMatchObject({ rotationDeg, flipX, flipY });
              expect(result.width).toBeGreaterThanOrEqual(1);
              expect(result.height).toBeGreaterThanOrEqual(1);
              if (factor > 0) {
                expect(result.width).toBeCloseTo(t.width * (x ? factor : 1), 9);
                expect(result.height).toBeCloseTo(t.height * (y ? factor : 1), 9);
              } else
                expect(
                  Math.min(...[...(x ? [result.width] : []), ...(y ? [result.height] : [])]),
                ).toBeCloseTo(1);
              if (x && y) expect(result.width / result.height).toBeCloseTo(t.width / t.height, 9);
            }
          }
      }
    });
  }
  it("keeps the cursor on the physical resize axis", () => {
    expect(resizeCursor("nw", 0)).toBe("nwse-resize");
    expect(resizeCursor("sw", 90)).toBe("nwse-resize");
    expect(resizeCursor("e", 90)).toBe("ns-resize");
    expect(resizeCursor("s", -45)).toBe("nwse-resize");
  });
  it("preserves the untouched subpixel dimension of an existing v2 object", () => {
    const original = { ...rectangle, width: 0.75 };
    const result = resizeSelection({ a: original }, selectionFrame([original]), "s", {
      x: 0,
      y: 12,
    });
    expect(result.a!.width).toBe(0.75);
    expect(result.a!.height).toBeCloseTo(original.height + 12);
  });
  it("stretches compatible groups in frame axes and preserves arbitrary rotations during proportional group scaling", () => {
    const group = {
      a: { ...rectangle, rotationDeg: 22 },
      b: { ...rectangle, centerX: 900, rotationDeg: 112 },
    };
    const frame = selectionFrame(Object.values(group));
    expect(frame.independent).toBe(true);
    const vx = Math.cos((22 * Math.PI) / 180) * frame.width,
      vy = Math.sin((22 * Math.PI) / 180) * frame.width;
    const res = resizeSelection(group, frame, "e", { x: vx, y: vy });
    expect(res.a!.width).toBeCloseTo(group.a.width * 2);
    expect(res.a!.height).toBe(group.a.height);
    expect(res.b!.height).toBeCloseTo(group.b.height * 2);
    expect(res.b!.width).toBe(group.b.width);
    const expanded = selectionFrame(Object.values(res));
    expect(expanded.centerX - (expanded.width / 2) * Math.cos((22 * Math.PI) / 180)).toBeCloseTo(
      frame.centerX - vx / 2,
    );
    expect(expanded.centerY - (expanded.width / 2) * Math.sin((22 * Math.PI) / 180)).toBeCloseTo(
      frame.centerY - vy / 2,
    );
    const mixed = { ...group, b: { ...group.b, rotationDeg: 30 } };
    const mixedFrame = selectionFrame(Object.values(mixed));
    expect(mixedFrame.independent).toBe(false);
    expect(resizeSelection(mixed, mixedFrame, "w", { x: -100, y: 0 })).toBe(mixed);
    const doubled = resizeSelection(mixed, mixedFrame, "se", {
      x: mixedFrame.width,
      y: mixedFrame.height,
    });
    for (const [id, original] of Object.entries(mixed)) {
      expect(doubled[id]!.width).toBeCloseTo(original.width * 2);
      expect(doubled[id]!.height).toBeCloseTo(original.height * 2);
      expect(doubled[id]!.rotationDeg).toBe(original.rotationDeg);
    }
  });
});
