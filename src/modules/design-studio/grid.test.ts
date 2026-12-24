import { expect, it } from "vitest";
import { gridSpacing, registerGrid, magneticMove, magneticPan, noSnapLines } from "./grid";
import { readStudioGuides } from "./use-studio-guides";
import { panFrom, pinchFrom } from "./camera";

it("registers fixed workspace lines in each side's document through scale and translation", () => {
  const viewport = { left: 100, top: 80, width: 600, height: 400 };
  for (const zoom of [25, 50, 100, 125, 300, 600])
    for (const left of [-131.25, 481.75]) {
      const rect = { left, top: 42.5, width: (887 * zoom) / 100, height: (443.5 * zoom) / 100 };
      const step = gridSpacing(zoom);
      expect(step).toBeGreaterThanOrEqual(20);
      expect(step).toBeLessThan(40);
      const grid = registerGrid(rect, viewport, { width: 1774, height: 887 }, step);
      for (const index of [-5, 0, 6]) {
        expect((grid.x.origin + index * grid.x.step) * grid.x.pixels + rect.left).toBeCloseTo(
          viewport.left + index * step,
          9,
        );
        expect((grid.y.origin + index * grid.y.step) * grid.y.pixels + rect.top).toBeCloseTo(
          viewport.top + index * step,
          9,
        );
      }
    }
});
it("attaches within five screen pixels, holds through small reversals, releases beyond eight", () => {
  const grid = { x: { origin: 0, step: 64, pixels: 0.5 }, y: { origin: 0, step: 64, pixels: 0.5 } };
  const move = (x: number, lines = noSnapLines) =>
    magneticMove({ x: 0, y: 13 }, { x, y: 0 }, grid, lines);
  expect(move(53).lines.x).toBeNull();
  const captured = move(54);
  expect(captured).toEqual({ delta: { x: 64, y: 0 }, lines: { x: 64, y: null } });
  expect(move(50, captured.lines).lines.x).toBe(64);
  expect(move(47, captured.lines).delta.x).toBe(47);
  expect(move(0, captured.lines).delta.x).toBe(0);
  expect(magneticPan({ x: 66, y: 12 }, { x: 0, y: 12 }, 100)).toEqual({ x: 64, y: 12 });
  expect(magneticPan({ x: 58, y: 12 }, { x: 0, y: 12 }, 100)).toEqual({ x: 58, y: 12 });
});
it("derives pan and pinch from captured origins regardless of intermediate event counts", () => {
  const g = {
    width: 600,
    height: 500,
    contentWidth: 900,
    contentHeight: 500,
    minimum: 25,
    maximum: 600,
  };
  const base = { x: 12, y: -7, zoom: 125 },
    origin = { x: 100.25, y: 211.5 };
  expect(panFrom(base, origin, { x: 134.5, y: 270 }, g)).toEqual({ x: 46.25, y: 51.5, zoom: 125 });
  const p = pinchFrom(
    base,
    [
      { x: 220, y: 240 },
      { x: 280, y: 240 },
    ],
    [
      { x: 210, y: 250 },
      { x: 330, y: 250 },
    ],
    { x: 300, y: 250 },
    g,
  );
  expect(p).toEqual({ x: 94, y: 6, zoom: 250 });
});
it.each([0.25, 0.8, 2, 6])(
  "resolves garment priority and release in screen pixels at scale %s",
  (pixels) => {
    const axis = { origin: 3 / pixels, step: 32 / pixels, pixels };
    const grid = { x: axis, y: axis },
      center = { x: 0, y: 0 };
    const move = (x: number, y: number, previous = noSnapLines, magnet = true) =>
      magneticMove(center, { x: x / pixels, y: y / pixels }, grid, previous, {
        grid: magnet,
        garment: center,
      });
    const aligned = move(3, -4);
    expect(aligned.lines).toEqual(center);
    expect(move(7, 14, aligned.lines)).toEqual({
      delta: { x: 0, y: 14 / pixels },
      lines: { x: 0, y: null },
    });
    expect(move(9, 35, aligned.lines).lines).toEqual({ x: null, y: 35 / pixels });
    expect(move(9, 35, aligned.lines, false).lines).toEqual(noSnapLines);
    expect(move(0, 0).lines).toEqual(noSnapLines);
  },
);
it("defaults grid, magnet and outline independently and ignores invalid preference values", () => {
  expect(readStudioGuides('{"version":1,"outline":false}').outline).toBe(false);
  expect(readStudioGuides('{"version":1,"rotation":false}').rotation).toBe(false);
  expect(readStudioGuides('{"version":1,"rotation":"false"}').rotation).toBe(true);
  for (const raw of ["", "null", "{", "[]", '{"version":2,"snap":true}'])
    expect(readStudioGuides(raw)).toEqual({
      grid: false,
      snap: false,
      outline: true,
      smart: false,
      rotation: true,
    });
  expect(readStudioGuides('{"version":1,"grid":false,"snap":true,"outline":"true"}')).toEqual({
    grid: false,
    snap: true,
    outline: true,
    smart: false,
    rotation: true,
  });
});
