import { it, expect } from "vitest";
import { finishPolygon, maxPoints, originalDraft, validImageEdit } from "./image-model";
import { maskPath } from "./image-render";

const triangle = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0.2, y: 1 },
];
const size = { width: 1024, height: 900 };
const valid = (mask: unknown) =>
  validImageEdit({ ...originalDraft(size).imageEdit, mask }, size, size);
it("preserves normalized polygon corners and the straight closing edge", () => {
  const mask = finishPolygon(triangle)!;
  expect(mask).toEqual({ type: "custom", polygon: true, points: triangle });
  expect(valid(mask)).toBe(true);
  expect(valid({ type: "custom", points: triangle })).toBe(true);
  expect(maskPath(mask)).toMatch(/Z$/i);
  expect(maskPath(mask)).not.toMatch(/[CQ]/i);
  const ring = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      x: 0.5 + 0.4 * Math.cos((2 * Math.PI * i) / n),
      y: 0.5 + 0.4 * Math.sin((2 * Math.PI * i) / n),
    }));
  expect(valid(finishPolygon(ring(maxPoints)))).toBe(true);
  for (const points of [
    ring(maxPoints + 1),
    triangle.slice(0, 2),
    [...triangle, triangle[0]!],
    [...triangle, { x: NaN, y: 0 }],
    [...triangle, { x: 1.002, y: 0.4 }],
    [...triangle.slice(0, 2), { x: 0.4, y: 0 }],
  ]) {
    expect(finishPolygon(points)).toBeNull();
    expect(valid({ type: "custom", polygon: true, points })).toBe(false);
  }
  expect(valid({ type: "custom", polygon: false, points: triangle })).toBe(false);
});
