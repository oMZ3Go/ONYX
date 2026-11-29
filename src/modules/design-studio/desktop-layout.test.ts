import { describe, expect, it } from "vitest";
import {
  defaultDesktopLayout,
  desktopPanels,
  moveDesktopPanel,
  readDesktopLayout,
  stackHeights,
} from "./desktop-layout";
import { artworkViewport, fitViewport } from "./viewport";

describe("desktop workspace preferences", () => {
  it("migrates desktop dimensions without importing the mobile dock", () => {
    const legacy = JSON.stringify({
      library: 410,
      inspector: 276,
      split: 0.65,
      dock: "floating",
      mobileWidth: 388,
    });
    const result = readDesktopLayout(null, legacy);
    expect(result.widths).toEqual({ left: 410, right: 276 });
    expect(result.weights.properties).toBe(0.65);
    expect(result.columns).toEqual({ left: ["library"], right: ["properties", "layers"] });
    expect(result).not.toHaveProperty("dock");
  });
  it("recovers from bad JSON, unknown versions, duplicate or missing pane identities", () => {
    for (const raw of [
      "null",
      "{",
      "42",
      JSON.stringify({ version: 3 }),
      JSON.stringify({ version: 2, columns: { left: ["layers"], right: ["layers", "library"] } }),
    ]) {
      expect(readDesktopLayout(raw)).toEqual(defaultDesktopLayout());
    }
  });
  it("clamps individual preferences and accepts only known visibility flags", () => {
    const layout = readDesktopLayout(
      JSON.stringify({
        ...defaultDesktopLayout(),
        widths: { left: 1000, right: -100 },
        hidden: ["library", "library", "invalid"],
        weights: { library: -13, properties: "bad" },
      }),
    );
    expect(layout.widths).toEqual({ left: 440, right: 260 });
    expect(layout.hidden).toEqual(["library"]);
    expect(layout.weights.library).toBeGreaterThan(0);
    expect(layout.weights.properties).toBe(0.55);
  });
  it("moves and swaps every pane without duplicating or modifying the input", () => {
    const initial = defaultDesktopLayout();
    const left = moveDesktopPanel(initial, "layers", "left", 0);
    const right = moveDesktopPanel(left, "library", "right", 1);
    expect(right.columns).toEqual({ left: ["layers"], right: ["properties", "library"] });
    expect(moveDesktopPanel(right, "library", "right", 0).columns.right).toEqual([
      "library",
      "properties",
    ]);
    expect(moveDesktopPanel(right, "library", "right", 1)).toBe(right);
    expect(initial).toEqual(defaultDesktopLayout());
  });
  it("allocates every pixel with two or three rows and constrains extreme splits", () => {
    for (const height of [80, 250, 640, 1200])
      for (const ids of [desktopPanels.slice(1), [...desktopPanels]]) {
        const { pixels, minimum, available } = stackHeights(
          ids,
          { library: 0.001, properties: 4, layers: 0.1 },
          height,
        );
        expect(Math.min(...pixels)).toBeGreaterThanOrEqual(minimum);
        expect(pixels.reduce((a, b) => a + b, 0)).toBeCloseTo(available);
        expect(available + 12 * (ids.length - 1)).toBe(height);
      }
  });
  it("registers both side canvases to the same camera while painting beneath the physical columns", () => {
    const image = { width: 1200, height: 800, src: "", originalSrc: "" };
    const viewport = { width: 640, height: 500 };
    const fit = fitViewport(640, 500, [image, image]);
    for (const zoom of [25, 100, 300, 600])
      for (const index of [0, 1]) {
        const camera = { x: -240, y: 100, zoom };
        const old = artworkViewport(viewport, fit, index, camera);
        const paint = artworkViewport(
          { ...viewport, paintLeft: 314, paintRight: 407 },
          fit,
          index,
          camera,
        );
        expect(paint.width).toBe(1361);
        expect(paint.height).toBe(500);
        expect(paint.originX - old.originX).toBeCloseTo(314);
        expect(paint.originY).toBe(old.originY);
      }
  });
});
