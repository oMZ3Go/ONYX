import { describe, expect, it } from "vitest";
import {
  defaultDesktopLayout,
  desktopPanels,
  panelTargets,
  panelTargetAt,
  placePanel,
  dockWidths,
  readDesktopLayout,
  stackHeights,
} from "./desktop-layout";
import { artworkViewport, fitViewport } from "./viewport";

describe("desktop workspace preferences", () => {
  it("anchors the graphical drop regions to either panel and resists boundary jitter", () => {
    for (const center of [100, 265, 530]) {
      const targets = panelTargets(620, 160, center);
      for (const box of targets) {
        expect(
          panelTargetAt(targets, box.left + box.width / 2, box.top + box.height / 2, null),
        ).toBe(box.zone);
      }
      expect(panelTargetAt(targets, center, 20, null)).toBe("top");
      expect(panelTargetAt(targets, center, 84, "top")).toBe("top");
      expect(panelTargetAt(targets, center, 90, "top")).toBe("bottom");
      expect(panelTargetAt(targets, -20, 80, "split-left")).toBeNull();
    }
  });
  it("migrates desktop dimensions without importing the mobile dock", () => {
    const legacy = JSON.stringify({
      library: 410,
      inspector: 276,
      split: 0.65,
      dock: "floating",
      mobileWidth: 388,
    });
    const result = readDesktopLayout(legacy);
    expect(result.widths).toEqual({ library: 410, layers: 276 });
    expect(result.split).toBe(0.65);
    expect(result.preset).toBe("split");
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

  it("merges v2 Properties into Layers and retains visible physical order and side", () => {
    const old = {
      version: 2,
      columns: { left: ["layers"], right: ["properties", "library"] },
      widths: { left: 300, right: 350 },
      collapsed: { left: true, right: false },
    };
    expect(readDesktopLayout(JSON.stringify(old))).toMatchObject({
      preset: "split",
      first: "layers",
      widths: { layers: 300, library: 350 },
      collapsed: { library: false, layers: true },
    });
    expect(readDesktopLayout(JSON.stringify({ ...old, hidden: ["layers"] }))).toMatchObject({
      preset: "stacked",
      side: "right",
      first: "layers",
      stackWidth: 350,
      collapsed: { library: false, layers: false },
    });
  });
  it("clamps widths and split ratio and accepts only known boolean visibility flags", () => {
    expect(
      readDesktopLayout(
        JSON.stringify({
          ...defaultDesktopLayout(),
          widths: { library: 1000, layers: -100 },
          stackWidth: 0,
          collapsed: { library: true, layers: "true", other: true },
          split: 1.9,
        }),
      ),
    ).toEqual({
      ...defaultDesktopLayout(),
      widths: { library: 440, layers: 260 },
      stackWidth: 260,
      collapsed: { library: true, layers: false },
      split: 0.9,
    });
  });
  it("places either pane relative to the other without mutating existing preferences", () => {
    const layout = defaultDesktopLayout(315, "right");
    for (const panel of desktopPanels) {
      const other = panel === "library" ? "layers" : "library";
      expect(placePanel(layout, panel, "top")).toMatchObject({
        preset: "stacked",
        side: "right",
        first: panel,
      });
      expect(placePanel(layout, panel, "bottom")).toMatchObject({
        preset: "stacked",
        side: "right",
        first: other,
      });
      expect(placePanel(layout, panel, "left")).toMatchObject({
        preset: "adjacent",
        side: "right",
        first: panel,
      });
      expect(placePanel(layout, panel, "right")).toMatchObject({
        preset: "adjacent",
        side: "right",
        first: other,
      });
      expect(placePanel(layout, panel, "split-left")).toMatchObject({
        preset: "split",
        first: panel,
      });
      expect(placePanel(layout, panel, "split-right")).toMatchObject({
        preset: "split",
        first: other,
      });
    }
    expect(layout).toEqual(defaultDesktopLayout(315, "right"));
  });
  it("allocates every pixel and constrains extreme splits", () => {
    for (const height of [80, 250, 640, 1200])
      for (const first of desktopPanels) {
        const { start, minimum, available } = stackHeights(
          { ...defaultDesktopLayout(), first, split: 0.001 },
          height,
        );
        expect(Math.min(start, available - start)).toBeGreaterThanOrEqual(minimum);
        expect(available + 12).toBe(height);
      }
    expect(
      stackHeights({ ...defaultDesktopLayout(), collapsed: { library: true, layers: false } }, 416)
        .start,
    ).toBe(46);
  });
  it("preserves the preferred widths across narrow desktop viewports and collapse", () => {
    for (const preset of ["split", "adjacent"] as const) {
      const layout = { ...defaultDesktopLayout(440), preset };
      const small = dockWidths(layout, 1000);
      expect(small.library + small.layers).toBeLessThanOrEqual(1000 - 420 - 56);
      expect(Math.min(small.library, small.layers)).toBeGreaterThanOrEqual(260);
      expect(
        dockWidths({ ...layout, collapsed: { library: false, layers: true } }, 1000),
      ).toMatchObject({ library: 440, layers: 44 });
      expect(dockWidths(layout, 1536)).toMatchObject({ library: 440, layers: 440 });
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
