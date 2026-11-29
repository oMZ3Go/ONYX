import { expect, it } from "vitest";
import { renderPixelRatio, MAX_SURFACE_PIXELS, toolbarPosition } from "./render-quality";

it("matches screen density without double-applying zoom to geometry", () => {
  expect(renderPixelRatio(600, 300, 1, 200)).toBe(2);
  expect(renderPixelRatio(600, 300, 2, 200)).toBe(4);
  expect(renderPixelRatio(600, 300, 2, 50)).toBe(1);
});
it("bounds large backing buffers instead of globally lowering DPR", () => {
  for (const [width, height] of [
    [2000, 1000],
    [6000, 1000],
    [390, 195],
  ]) {
    const ratio = renderPixelRatio(width!, height!, 3, 600);
    expect(width! * height! * ratio ** 2).toBeLessThanOrEqual(MAX_SURFACE_PIXELS + 0.01);
    expect(Math.max(width!, height!) * ratio).toBeLessThanOrEqual(4096);
  }
});
it("keeps contextual controls within narrow and wide viewports", () => {
  for (const width of [288, 390, 1200])
    for (const left of [-300, 100, 2000]) {
      const p = toolbarPosition(
        { left, top: 500, right: left + 70, bottom: 560 },
        { width, height: 600 },
      );
      expect(p.left).toBeGreaterThanOrEqual(8);
      expect(p.left + p.width).toBeLessThanOrEqual(width - 8);
      expect(p.top).toBeGreaterThanOrEqual(8);
      expect(p.top + p.height).toBeLessThanOrEqual(592);
      expect(p.target).toBeGreaterThanOrEqual(width < 700 ? 44 : 34);
    }
});

it.each([
  [288, 4, 2],
  [320, 4, 2],
  [335, 4, 2],
  [336, 7, 1],
  [344, 7, 1],
  [359, 7, 1],
  [375, 7, 1],
  [390, 7, 1],
])("fits balanced rows of 44px touch targets in a %ipx preview", (width, columns, rows) => {
  const p = toolbarPosition({ left: 30, top: 30, right: 70, bottom: 70 }, { width, height: 400 });
  const inset = (p.padding + 1) * 2;
  expect(p.target).toBe(44);
  expect(p.width).toBe(columns * 44 + (columns - 1) * p.gap + inset);
  expect(p.height).toBe(rows * 44 + (rows - 1) * p.gap + inset);
  expect(p.width).toBeLessThanOrEqual(width - 16);
});
