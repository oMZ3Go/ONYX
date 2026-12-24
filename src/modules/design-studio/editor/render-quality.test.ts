import { expect, it } from "vitest";
import { renderPixelRatio, MAX_SURFACE_PIXELS, toolbarLayout } from "./render-quality";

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
  for (const width of [288, 390, 420, 1200])
    for (const count of [7, 8, 9]) {
      const rail = toolbarLayout(width, count);
      const extent =
        rail.columns * rail.target + (rail.columns - 1) * rail.gap + 2 * (rail.padding + 1);
      expect(extent).toBeLessThanOrEqual(width);
      expect(rail.target).toBe(44);
      expect(rail.rows * rail.columns).toBeGreaterThanOrEqual(count);
      if (width >= 420) expect(rail.rows).toBe(1);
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
  const p = toolbarLayout(width - 16, 7);
  expect(p.target).toBe(44);
  expect(p.columns).toBe(columns);
  expect(p.rows).toBe(rows);
  const extent = columns * p.target + (columns - 1) * p.gap + (p.padding + 1) * 2;
  expect(extent).toBeLessThanOrEqual(width - 16);
});
