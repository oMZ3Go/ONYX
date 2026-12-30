import { describe, expect, it } from "vitest";
import { contrastTone } from "./backdrop";
import { controls, record, sectionOf, maxOperations, type History } from "./draft";
import { initial, neutral, processImage } from "./process";
import { wheelFactor } from "../wheel-zoom";
const blank: History = { past: [], now: initial, future: [] };
const red = {
  color: "#ff0000",
  replace: "#0000ff",
  solid: true,
  x: 0,
  y: 0,
  tolerance: 1,
  softness: 0,
  spill: 0,
  connected: false,
};
const raster = (...rgba: number[]) => ({
  width: rgba.length / 4,
  height: 1,
  data: new Uint8ClampedArray(rgba),
});
describe("continuous draft", () => {
  it("coalesces slider previews, preserving the absolute last value", () => {
    let h = record(blank, { adjust: { ...neutral, hue: 10 } });
    for (let hue = 11; hue <= 70; hue++) h = record(h, { adjust: { ...neutral, hue } }, true);
    expect(h.past).toEqual([initial]);
    expect(h.now.adjust.hue).toBe(70);
    expect(h.now.steps).toBeUndefined();
  });
  it("never journals tab navigation and preserves native source color keys", () => {
    const h = record(blank, { adjust: { ...neutral, hue: 120 } });
    expect(controls(h.now, "effects").steps).toHaveLength(1);
    expect(controls(h.now, "remove")).toBe(h.now);
    expect(controls(h.now, "adjust")).toBe(h.now);
    expect(h.past).toHaveLength(1);
  });
  it("a second sample operates on the first result", () => {
    const a = record(blank, { key: red });
    const b = record(
      a,
      { key: { ...red, color: "#0000ff", replace: "#00ff00" } },
      false,
      controls(a.now, "remove", true),
    );
    expect(b.now.steps).toHaveLength(1);
    const src = raster(255, 0, 0, 255);
    expect([...processImage(src, b.now).data]).toEqual([0, 255, 0, 255]);
    expect([...processImage(src, b.past[1]!).data]).toEqual([0, 0, 255, 255]);
    expect(src.data[0]).toBe(255);
  });
  it("branches, discards redo and caps live history", () => {
    let h: History = { ...blank, future: [initial] };
    for (let fade = 1; fade <= 71; fade++) h = record(h, { fade });
    expect(h.future).toEqual([]);
    expect(h.past).toHaveLength(maxOperations);
    expect(sectionOf(h.now)).toBe("edges");
    expect(record(h, { fade: 71 })).toBe(h);
  });
  it("never discards the earliest cumulative edit at the limit", () => {
    let h = blank;
    for (let i = 0; i < maxOperations; i++)
      h = record(h, { key: red }, false, controls(h.now, "remove", true));
    expect(record(h, { key: red }, false, controls(h.now, "remove", true))).toBe(h);
  });
});
describe("transparency preview", () => {
  it("finds an isolated translucent white mark between samples in a transparent black image", () => {
    const data = new Uint8ClampedArray(1024 * 1024 * 4);
    data.set([255, 255, 255, 55], (601 * 1024 + 503) * 4);
    expect(contrastTone({ data, width: 1024, height: 1024 })).toBe("dark");
  });
  it("ignores hidden white and gives opaque dark ink a light grid", () => {
    expect(contrastTone(raster(255, 255, 255, 0, 0, 0, 0, 255))).toBe("light");
  });
  it("falls back to neutral without a clear winner", () => {
    expect(contrastTone(raster(1, 2, 3, 0), "dark")).toBe("neutral");
    expect(contrastTone(raster(255, 255, 255, 255, 0, 0, 0, 255))).toBe("neutral");
  });
  it("adapts after inversion without changing RGBA", () => {
    const src = raster(0, 0, 0, 255);
    expect(
      contrastTone(processImage(src, { ...initial, adjust: { ...neutral, invert: 100 } })),
    ).toBe("dark");
    expect([...src.data]).toEqual([0, 0, 0, 255]);
  });
});
it("normalizes scroll units and preserves the direction of a trackpad pinch", () => {
  const factor = (deltaY: number, deltaMode = 0, ctrlKey = false) =>
    wheelFactor({ deltaY, deltaMode, ctrlKey }, 640);
  expect(factor(-3, 1)).toBe(factor(-48));
  expect(factor(1, 2)).toBe(factor(640));
  expect(factor(-2, 0, true)).toBeGreaterThan(factor(-2));
  expect(factor(-4) * factor(4)).toBeCloseTo(1);
});
