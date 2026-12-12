import { describe, expect, it } from "vitest";
import {
  finishLasso,
  fitRatio,
  handles,
  imageMasks,
  originalDraft,
  reframe,
  resizeCrop,
  sourceBox,
  validImageEdit,
} from "./image-model";
import { maskPath } from "./image-render";

const size = { width: 4000, height: 3000 };
const base = originalDraft(size);
describe("Image frames and source-local masks", () => {
  it("keeps all eight handle anchors stable and clamps locked frames to the source", () => {
    const crop = { x: 1000, y: 500, width: 2000, height: 2000 };
    for (const handle of handles) {
      for (const delta of [
        { x: 155, y: -89 },
        { x: -6000, y: 3000 },
        { x: 9000, y: -8000 },
      ]) {
        const next = resizeCrop(crop, size, handle, delta, 1);
        expect(next.width).toBeCloseTo(next.height, 10);
        expect(next.width).toBeGreaterThan(0);
        expect(next.x).toBeGreaterThanOrEqual(0);
        expect(next.x + next.width).toBeLessThanOrEqual(size.width);
        expect(next.y).toBeGreaterThanOrEqual(0);
        expect(next.y + next.height).toBeLessThanOrEqual(size.height);
        const ax = handle.includes("w") ? 1 : handle.includes("e") ? 0 : 0.5;
        const ay = handle.includes("n") ? 1 : handle.includes("s") ? 0 : 0.5;
        expect(next.x + ax * next.width).toBeCloseTo(crop.x + ax * crop.width, 10);
        expect(next.y + ay * next.height).toBeCloseTo(crop.y + ay * crop.height, 10);
      }
    }
    expect(resizeCrop(crop, size, "nw", { x: 400, y: 200 }, null)).toEqual({
      x: 1400,
      y: 700,
      width: 1600,
      height: 1800,
    });
  });
  it("separates source pan and zoom from frame resize and accounts for both source dimensions", () => {
    const frame = fitRatio(size, 1);
    const panned = reframe(base, size, { zoom: 2, centerX: 0.375, centerY: 0.6 }, frame);
    expect(sourceBox(panned, size)).toEqual({ x: 750, y: 1050, width: 1500, height: 1500 });
    const changes = resizeCrop(frame, size, "w", { x: 400, y: 0 }, null);
    expect(sourceBox(reframe(panned, size, {}, changes), size)).toEqual({
      x: 950,
      y: 1050,
      width: 1300,
      height: 1500,
    });
    expect(sourceBox(reframe(panned, size, { centerX: -10, centerY: 2 }), size)).toEqual({
      x: 0,
      y: 1500,
      width: 1500,
      height: 1500,
    });
  });
  it("retains closed, high-resolution curves within a bounded point budget", () => {
    const points = Array.from({ length: 4000 }, (_, i) => ({
      x: 0.5 + 0.45 * Math.sin((i * Math.PI) / 2000),
      y: 0.5 + 0.4 * Math.cos((i * Math.PI) / 2000),
    }));
    const mask = finishLasso(points)!;
    expect(mask?.type).toBe("custom");
    if (mask.type !== "custom") throw new Error();
    expect(mask.points.length).toBeLessThanOrEqual(512);
    expect(mask.points.length).toBeGreaterThan(40);
    expect(maskPath(mask)).toMatch(/^M.*Z$/);
    expect(
      finishLasso([
        { x: 0.2, y: 0.2 },
        { x: 0.3, y: 0.3 },
        { x: 0.4, y: 0.4 },
      ]),
    ).toBeNull();
    expect(finishLasso([])).toBeNull();
  });
  it("accepts only known local masks and bounded edits", () => {
    for (const type of imageMasks) {
      expect(validImageEdit({ ...base.imageEdit, mask: { type } }, base.crop, size)).toBe(true);
      expect(maskPath({ type })).toMatch(/^M.*Z$/);
    }
    for (const patch of [
      { version: 2 },
      { url: "external" },
      { zoom: 9 },
      { centerX: -0.1 },
      { zoom: NaN },
      { centerY: 1 },
      { mask: { type: "custom", points: [] } },
      { mask: { type: "custom", points: Array(513).fill({ x: 0, y: 0 }) } },
      {
        mask: {
          type: "custom",
          points: [
            { x: 0, y: 0 },
            { x: 3, y: 0 },
            { x: 0, y: 1 },
          ],
        },
      },
      {
        mask: {
          type: "custom",
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 0, y: 1, d: "path" },
          ],
        },
      },
      { mask: { type: "circle", url: "external" } },
      { mask: { type: "url" } },
    ])
      expect(validImageEdit({ ...base.imageEdit, ...patch }, base.crop, size)).toBe(false);
  });
});
