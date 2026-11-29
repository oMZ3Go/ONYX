import { describe, expect, it } from "vitest";
import { defaultShape, cornerRadii, validateShapeData, type ShapeObject } from "./vector-model";
import { dragShapeHandle, shapeHandles } from "./shape-handles";
import { shapePath } from "./vector-paths";

function rectangle(): ShapeObject {
  return {
    ...defaultShape("rectangle"),
    id: "shape",
    name: "Rectangle",
    locked: false,
    visible: true,
    opacity: 1,
    transform: {
      centerX: 400,
      centerY: 500,
      width: 240,
      height: 120,
      rotationDeg: 0,
      flipX: false,
      flipY: false,
    },
  };
}
describe("direct geometry", () => {
  it("accepts earlier rectangle records and bounds four clockwise corners independently", () => {
    const g = { type: "rectangle", corners: [0, 50, 15, 28] } as const;
    expect(() => validateShapeData({ type: "square" }, null, null, null)).not.toThrow();
    expect(() => validateShapeData(g, null, null, null)).not.toThrow();
    expect(shapePath(g)).toContain("H50A50 50 0 0 1 100 50");
    expect(shapePath(g)).toContain("V85A15 15 0 0 1 85 100");
    for (const invalid of [
      [1, 2, 3],
      [51, 0, 0, 0],
      [0, 2, 4, -1],
      [0, 2, Infinity, 0],
      [0, 2, "4", 0],
    ])
      expect(() => validateShapeData({ ...g, corners: invalid }, null, null, null)).toThrow();
    expect(() => validateShapeData({ ...g, radius: 0 }, null, null, null)).toThrow();
  });
  it("places the edit anchor on the painted arc after stroke and shadow padding, then rotates and mirrors pointer motion once", () => {
    const o = rectangle();
    const obj = {
      ...o,
      geometry: { type: "rectangle", corners: [20, 0, 10, 3] },
      transform: { ...o.transform, rotationDeg: 90, flipX: true },
      shadow: { color: "#334455", blur: 0, offsetX: 10, offsetY: 20, opacity: 1 },
    } as const;
    const [h] = shapeHandles(obj, 240, 120);
    const k = 1 - Math.SQRT1_2;
    expect(h!.position.x).toBeCloseTo(1 - (20 * k) / 110, 9);
    expect(h!.position.y).toBeCloseTo((20 * k) / 120, 9);
    const dx = (-10 * k * 120) / 120,
      dy = (-10 * k * 240) / 110;
    expect(dragShapeHandle(obj.geometry, h!, { x: dx, y: dy })).toEqual({
      type: "rectangle",
      corners: [30, 0, 10, 3],
    });
    expect(dragShapeHandle(obj.geometry, h!, { x: -9000, y: -9000 })).toEqual({
      type: "rectangle",
      corners: [50, 0, 10, 3],
    });
    expect(cornerRadii(obj.geometry)).toEqual([20, 0, 10, 3]);
  });
  it("edits the ring and arrow in source space and leaves the other parameters intact", () => {
    const o = rectangle();
    for (const [shape, property, from, to] of [
      ["ring", "thickness", 0.19, 0.35],
      ["arrow", "headLength", 0.38, 0.55],
    ] as const) {
      const obj = { ...o, ...defaultShape(shape) };
      const [h] = shapeHandles(obj, 60, 30);
      expect(h?.property).toBe(property);
      expect(
        dragShapeHandle(obj.geometry, h!, {
          x: (to - from) * h!.motion.x,
          y: (to - from) * h!.motion.y,
        }),
      ).toEqual({ ...obj.geometry, [property]: to });
    }
  });
});
