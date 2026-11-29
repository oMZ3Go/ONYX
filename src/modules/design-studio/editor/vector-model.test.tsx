import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { VectorPreview } from "./vector-preview";
import { shapeCatalog, stickerCatalog, stickerRevision } from "./vector-catalog";
import {
  defaultShape,
  defaultSticker,
  defaultStroke,
  validateShapeData,
  validateStickerData,
  vectorLimits,
  type ShapeGeometry,
} from "./vector-model";
import { shapePath, vectorDrawing } from "./vector-paths";

async function pixels(svg: string) {
  const { data, info } = await sharp(Buffer.from(svg))
    .resize(128, 128, { fit: "contain", background: "#00000000" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alphas = data.filter((_, i) => i % 4 === 3);
  return {
    alpha: (x: number, y: number) => data[(y * info.width + x) * 4 + 3]!,
    visible: alphas.filter((a) => a > 0).length,
    transparent: alphas.filter((a) => a === 0).length,
  };
}
describe("bundled vector geometry", () => {
  it("resolves each versioned sticker to its own compatible palette, geometry and transparent vector preview", async () => {
    const pinned = JSON.parse(
      readFileSync("docs/spikes/evidence/wrap-stickers-shapes/sticker-source-sha256.json", "utf8"),
    );
    expect(pinned.revision).toBe(stickerRevision);
    expect(new Set(stickerCatalog.map((s) => s.id)).size).toBe(stickerCatalog.length);
    expect(new Set(stickerCatalog.map((s) => s.mode))).toEqual(
      new Set(["single", "regions", "fixed"]),
    );
    for (const sticker of stickerCatalog) {
      const source = JSON.stringify([
        sticker.viewBox,
        sticker.paths,
        sticker.palette,
        sticker.mode,
      ]);
      expect(createHash("sha256").update(source, "utf8").digest("hex")).toBe(
        pinned.assets[sticker.id],
      );
      const instance = defaultSticker(sticker.id);
      expect(instance.sticker.revision).toBe(stickerRevision);
      expect(() => validateStickerData(instance.sticker, instance.colors)).not.toThrow();
      expect(sticker.colorLabels).toHaveLength(
        sticker.mode === "fixed" ? 0 : sticker.palette.length,
      );
      for (const path of sticker.paths) {
        expect(path.d).toMatch(/^[MmLlHhVvCcSsQqTtAaZz\d.,+\s-]+$/u);
        expect(sticker.palette[path.color]).toMatch(/^#[\da-f]{6}$/iu);
      }
      const sample = await pixels(
        renderToStaticMarkup(<VectorPreview kind="sticker" id={sticker.id} />),
      );
      expect(sample.visible, sticker.id).toBeGreaterThan(200);
      expect(sample.transparent, sticker.id).toBeGreaterThan(200);
    }
  });
  it("draws every advertised shape and preserves the ring's transparent center", async () => {
    for (const { type } of shapeCatalog) {
      const shape = defaultShape(type);
      validateShapeData(shape.geometry, shape.fill, shape.stroke, shape.shadow);
      const sample = await pixels(renderToStaticMarkup(<VectorPreview kind="shape" type={type} />));
      expect(sample.visible, type).toBeGreaterThan(10);
      if (type === "ring") {
        expect(sample.alpha(64, 64)).toBe(0);
        expect(sample.alpha(64, 8)).toBeGreaterThan(240);
      }
    }
  });
  it("regenerates procedural paths from each editable geometry parameter, without changing sibling stickers", () => {
    const cases: [ShapeGeometry, ShapeGeometry][] = [
      [
        { type: "polygon", sides: 3 },
        { type: "polygon", sides: 8 },
      ],
      [
        { type: "star", points: 4, innerRadius: 0.3 },
        { type: "star", points: 4, innerRadius: 0.8 },
      ],
      [
        { type: "star", points: 4, innerRadius: 0.4 },
        { type: "star", points: 9, innerRadius: 0.4 },
      ],
      [
        { type: "ring", thickness: 0.12 },
        { type: "ring", thickness: 0.3 },
      ],
      [
        { type: "rounded-rectangle", radius: 0 },
        { type: "rounded-rectangle", radius: 30 },
      ],
      [
        { type: "arrow", headLength: 0.2, shaftWidth: 0.4 },
        { type: "arrow", headLength: 0.6, shaftWidth: 0.4 },
      ],
      [
        { type: "arrow", headLength: 0.4, shaftWidth: 0.1 },
        { type: "arrow", headLength: 0.4, shaftWidth: 0.8 },
      ],
    ];
    for (const [left, right] of cases) {
      expect(shapePath(left)).not.toBe(shapePath(right));
      expect(shapePath(structuredClone(left))).toBe(shapePath(left));
    }
    const original = defaultSticker("afterburn");
    const recolored = vectorDrawing({ ...original, colors: ["#122334", "#445566"] });
    expect(recolored.paths.map((p) => p.d)).toEqual(vectorDrawing(original).paths.map((p) => p.d));
    expect(recolored.paths.map((p) => p.fill?.color)).toEqual(["#122334", "#445566"]);
    expect(defaultSticker("afterburn")).toEqual(original);
  });
  it("rejects unsupported kinds, injected geometry, invalid styles and color/parameter boundaries", () => {
    for (const geometry of [
      { type: "polygon", sides: 3.5 },
      { type: "polygon", sides: 25 },
      { type: "ring", thickness: 0.6 },
      { type: "star", points: 4, innerRadius: NaN },
      { type: "circle", path: "M0 0" },
      { type: "path", d: "M0 0" },
    ]) {
      expect(() => validateShapeData(geometry, null, null, null)).toThrow();
    }
    const line = { type: "line" };
    expect(() => validateShapeData(line, { color: "#ffffff", opacity: 1 }, null, null)).toThrow();
    for (const patch of [
      { width: vectorLimits.strokeWidth + 1 },
      { color: "url(#paint)" },
      { style: ["solid"] },
      { opacity: Infinity },
      { cap: "joined" },
      { join: "sharp" },
    ]) {
      expect(() => validateShapeData(line, null, { ...defaultStroke, ...patch }, null)).toThrow();
    }
    expect(() => validateStickerData({ id: "unknown", revision: stickerRevision }, [])).toThrow();
    expect(() => validateStickerData({ id: "afterburn", revision: "v99" }, [])).toThrow();
    expect(() => validateStickerData(defaultSticker("afterburn").sticker, ["#ffffff"])).toThrow();
    expect(() => validateStickerData(defaultSticker("night-shift").sticker, ["#000000"])).toThrow();
    expect(() =>
      validateShapeData(line, null, defaultStroke, {
        color: "#123123",
        opacity: 1,
        offsetX: 41,
        offsetY: 0,
        blur: 1,
      }),
    ).toThrow();
  });
});
