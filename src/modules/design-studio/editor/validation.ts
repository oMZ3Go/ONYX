import { isMaster, masterLimits } from "../pixels/png";
import { isAlignment } from "./stroke";
import { currentWrapMapping, documentNumberLimit, type EditorProject } from "./document";
import { hasSeamRegistration } from "./seam-mapping";
import { cottonMaterial, fleeceMaterial } from "./garment-material";
import { validImageEdit } from "./image-model";
import { hasPartOnSide, hoodieColors, vectorRegistration } from "./garment-parts";
import { textLimits } from "./text-model";
import { validateShapeData, validateStickerData, vectorLimits } from "./vector-model";

/** Provisional defensive parsing limits, not measured editor or print capacity. */
export const documentLimits = {
  objectsPerSide: 1000,
  assets: 1000,
  fonts: 100,
  textLength: 10000,
} as const;
type RecordValue = Record<string, unknown>;
function fail(path: string): never {
  throw new Error(`Invalid ONYX document: ${path}`);
}
function record(value: unknown, path: string): RecordValue {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail(path);
  return value as RecordValue;
}
function exact(value: unknown, keys: string[], path: string, optional: string[] = []) {
  const r = record(value, path);
  const expected = keys.length + optional.filter((k) => Object.hasOwn(r, k)).length;
  if (Object.keys(r).length !== expected || keys.some((k) => !Object.hasOwn(r, k)))
    fail(`${path}.keys`);
  return r;
}
function string(value: unknown, path: string, max = 256): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > max) fail(path);
}
function id(value: unknown, path: string): asserts value is string {
  string(value, path);
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/.test(value) ||
    ["__proto__", "constructor", "prototype"].includes(value)
  )
    fail(path);
}
function number(
  value: unknown,
  path: string,
  min = -documentNumberLimit,
  max = documentNumberLimit,
): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
    fail(path);
}
function positive(value: unknown, path: string) {
  number(value, path, Number.MIN_VALUE);
}
function integer(value: unknown, path: string, min = 0) {
  number(value, path, min, Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(value)) fail(path);
}
function boolean(value: unknown, path: string) {
  if (typeof value !== "boolean") fail(path);
}
function enumeration(value: unknown, choices: readonly unknown[], path: string) {
  if (!choices.includes(value)) fail(path);
}
function ref(value: unknown, path: string) {
  const r = exact(value, ["id", "revision"], path);
  id(r.id, `${path}.id`);
  string(r.revision, `${path}.revision`);
}
function manifest(value: unknown, path: string, max: number) {
  const r = record(value, path);
  if (Object.keys(r).length > max) fail(`${path}.budget`);
  for (const key of Object.keys(r)) id(key, `${path}.key`);
  return r;
}
function timestamp(value: unknown, path: string): asserts value is string {
  string(value, path);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) fail(path);
}

/** Pure structural validation followed by a detached copy; no fetch, renderer or active-state mutation. */
export function parseEditorProject(input: unknown): EditorProject {
  const reviewed = Object.hasOwn(record(input, "project"), "review");
  const p = exact(
    input,
    [
      "schemaVersion",
      "id",
      "revision",
      "createdAt",
      "updatedAt",
      "catalogRevision",
      "garment",
      ...(reviewed ? ["review"] : []),
      "sides",
      "assets",
      "fonts",
      "productionSpecRef",
    ],
    "project",
  );
  if (p.schemaVersion !== 2) fail("schemaVersion (only version 2 is supported)");
  id(p.id, "id");
  integer(p.revision, "revision");
  timestamp(p.createdAt, "createdAt");
  timestamp(p.updatedAt, "updatedAt");
  if (Date.parse(p.updatedAt) < Date.parse(p.createdAt)) fail("updatedAt precedes createdAt");
  string(p.catalogRevision, "catalogRevision");
  const garment = record(p.garment, "garment");
  const vector = Object.hasOwn(garment, "registration");
  const material = vector && Object.hasOwn(garment, "material");
  exact(
    garment,
    [
      "productId",
      "variantId",
      "sizeId",
      ...(vector ? ["registration", "color"] : []),
      ...(material ? ["material"] : []),
    ],
    "garment",
  );
  if (vector) {
    if (garment.registration !== vectorRegistration) fail("garment.registration");
    if (material && garment.material !== cottonMaterial && garment.material !== fleeceMaterial)
      fail("garment.material");
    enumeration(garment.color, hoodieColors, "garment.color");
  }
  id(garment.productId, "garment.productId");
  id(garment.variantId, "garment.variantId");
  if (garment.sizeId !== null) id(garment.sizeId, "garment.sizeId");
  if (reviewed) {
    const review = exact(p.review, ["quantity"], "review", ["otherSizes"]);
    integer(review.quantity, "review.quantity", 1);
    if (Object.hasOwn(review, "otherSizes")) {
      const lines = review.otherSizes;
      if (!garment.sizeId || !Array.isArray(lines) || !lines.length || lines.length > 63)
        fail("review.otherSizes");
      const seen = new Set([garment.sizeId]);
      for (const line of lines) {
        const item = exact(line, ["sizeId", "quantity"], "review.otherSizes");
        id(item.sizeId, "review.otherSizes.sizeId");
        integer(item.quantity, "review.otherSizes.quantity", 1);
        if (seen.has(item.sizeId)) fail("review.otherSizes.duplicate");
        seen.add(item.sizeId);
      }
    }
  }
  if (p.productionSpecRef !== null) ref(p.productionSpecRef, "productionSpecRef");
  const referencedMasters = new Set<string>();
  const assets = manifest(p.assets, "assets", documentLimits.assets);
  for (const [key, value] of Object.entries(assets)) {
    const a = exact(
      value,
      ["id", "sha256", "mime", "byteLength", "pixels", "source"],
      `assets.${key}`,
    );
    if (a.id !== key) fail(`assets.${key}.id`);
    if (typeof a.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(a.sha256))
      fail(`assets.${key}.sha256`);
    enumeration(
      a.mime,
      ["image/png", "image/jpeg", "image/webp", "font/woff2"],
      `assets.${key}.mime`,
    );
    integer(a.byteLength, `assets.${key}.byteLength`, 1);
    if (a.mime === "font/woff2") {
      if (a.pixels !== null) fail(`assets.${key}.pixels`);
    } else {
      const pixels = exact(a.pixels, ["width", "height"], `assets.${key}.pixels`);
      integer(pixels.width, "pixels.width", 1);
      integer(pixels.height, "pixels.height", 1);
    }
    const source = record(a.source, "asset.source");
    if (source.kind === "catalog") {
      exact(source, ["kind", "ref"], "asset.source");
      ref(source.ref, "asset.source.ref");
    } else {
      exact(source, ["kind"], "asset.source");
      if (source.kind !== "local") fail("asset.source.kind");
    }
  }
  const fonts = manifest(p.fonts, "fonts", documentLimits.fonts);
  for (const [key, value] of Object.entries(fonts)) {
    const f = exact(
      value,
      ["id", "assetId", "family", "version", "license", "redistributable"],
      `fonts.${key}`,
    );
    if (f.id !== key) fail(`fonts.${key}.id`);
    id(f.assetId, "font.assetId");
    if (
      !Object.hasOwn(assets, f.assetId) ||
      record(assets[f.assetId], "font.asset").mime !== "font/woff2"
    )
      fail("font.assetId");
    for (const field of ["family", "version", "license"]) string(f[field], `font.${field}`);
    boolean(f.redistributable, "font.redistributable");
  }
  const sides = exact(p.sides, ["front", "back"], "sides");
  const seen = new Set<string>();
  let hasWrappedArtwork = false;
  for (const side of ["front", "back"] as const) {
    const s = exact(sides[side], ["space", "objectsById", "layerOrder"], `sides.${side}`);
    const space = record(s.space, "space");
    if (space.unit === "preview-px") {
      exact(space, ["unit", "width", "height", "mockup"], "space");
      ref(space.mockup, "space.mockup");
      if (!vector && record(space.mockup, "space.mockup").revision === vectorRegistration)
        fail("garment.registration");
      if (p.productionSpecRef !== null) fail("preview space cannot be production calibrated");
    } else {
      exact(space, ["unit", "width", "height", "calibration"], "space");
      if (space.unit !== "mm" || p.productionSpecRef === null)
        fail("mm space requires a production reference");
      ref(space.calibration, "space.calibration");
    }
    positive(space.width, "space.width");
    positive(space.height, "space.height");
    const objects = manifest(s.objectsById, "objects", documentLimits.objectsPerSide);
    if (
      !Array.isArray(s.layerOrder) ||
      s.layerOrder.length !== Object.keys(objects).length ||
      new Set(s.layerOrder).size !== s.layerOrder.length
    )
      fail("layerOrder");
    for (const key of s.layerOrder) {
      id(key, "layerOrder.id");
      if (!Object.hasOwn(objects, key)) fail("layerOrder.missing");
    }
    let vectorCount = 0;
    for (const [key, value] of Object.entries(objects)) {
      const o = record(value, `objects.${key}`);
      const fields = ["id", "kind", "name", "visible", "locked", "opacity", "transform"];
      if (Object.hasOwn(o, "customName")) {
        fields.push("customName");
        if (o.customName !== true) fail("object.customName");
      }
      if (Object.hasOwn(o, "garmentPart")) {
        fields.push("garmentPart");
        if (!vector || !hasPartOnSide(o.garmentPart, side)) fail("object.garmentPart");
        if (
          Object.hasOwn(o, "seamWrap") &&
          !hasPartOnSide(o.garmentPart, side === "front" ? "back" : "front")
        )
          fail("seamWrap.garmentPart");
      }
      if (o.kind === "artwork" || o.kind === "image") {
        if (Object.hasOwn(o, "sourceAssetId")) fields.push("sourceAssetId");
        if (o.kind === "artwork") fields.push("artwork", "assetId", "rights");
        else fields.push("assetId");
        if (o.kind === "image" || Object.hasOwn(o, "crop") || Object.hasOwn(o, "imageEdit")) {
          fields.push("crop");
          if (Object.hasOwn(o, "imageEdit")) fields.push("imageEdit");
        }
      } else if (o.kind === "text") {
        fields.push(
          "text",
          "fontId",
          "fontSize",
          "weight",
          "style",
          "lineHeight",
          "align",
          "direction",
          "language",
          "fill",
        );
        if (Object.hasOwn(o, "typography")) fields.push("typography");
      } else if (o.kind === "shape" || o.kind === "sticker") {
        if (++vectorCount > vectorLimits.objects) fail("vector count");
        if (o.kind === "shape") fields.push("geometry", "fill", "stroke", "shadow");
        else fields.push("sticker", "colors");
      } else fail(`objects.${key}.kind`);
      if (Object.hasOwn(o, "seamWrap")) {
        fields.push("seamWrap");
        const wrap = exact(o.seamWrap, ["mapping", "sourceSide"], "seamWrap");
        if (vector && wrap.mapping !== currentWrapMapping) fail("seamWrap.registration");
        if (
          !(
            wrap.mapping === currentWrapMapping ||
            wrap.mapping === "black-hoodie-edges-v3" ||
            wrap.mapping === "black-hoodie-edges-v2" ||
            (o.kind === "artwork" && wrap.mapping === "black-hoodie-body-v1")
          ) ||
          wrap.sourceSide !== side
        )
          fail("seamWrap.registration");
        hasWrappedArtwork = true;
      }
      exact(o, fields, `objects.${key}`);
      if (o.id !== key || seen.has(key)) fail(`objects.${key}.id`);
      seen.add(key);
      string(o.name, "object.name");
      boolean(o.visible, "object.visible");
      boolean(o.locked, "object.locked");
      number(o.opacity, "object.opacity", 0, 1);
      const t = exact(
        o.transform,
        ["centerX", "centerY", "width", "height", "rotationDeg", "flipX", "flipY"],
        "transform",
      );
      number(t.centerX, "transform.centerX");
      number(t.centerY, "transform.centerY");
      positive(t.width, "transform.width");
      positive(t.height, "transform.height");
      number(t.rotationDeg, "transform.rotationDeg", -180, 180);
      if (t.rotationDeg === 180) fail("rotationDeg uses [-180, 180)");
      boolean(t.flipX, "transform.flipX");
      boolean(t.flipY, "transform.flipY");
      if (o.kind === "shape") validateShapeData(o.geometry, o.fill, o.stroke, o.shadow);
      else if (o.kind === "sticker") validateStickerData(o.sticker, o.colors);
      else if (o.kind === "text") {
        if (typeof o.text !== "string" || o.text.length > documentLimits.textLength) fail("text");
        id(o.fontId, "text.fontId");
        if (!Object.hasOwn(fonts, o.fontId)) fail("text.fontId");
        positive(o.fontSize, "text.fontSize");
        positive(o.lineHeight, "text.lineHeight");
        integer(o.weight, "text.weight", 1);
        number(o.weight, "text.weight", 1, 1000);
        enumeration(o.style, ["normal", "italic"], "text.style");
        enumeration(o.align, ["left", "center", "right"], "text.align");
        enumeration(o.direction, ["auto", "ltr", "rtl"], "text.direction");
        if (Object.hasOwn(o, "typography")) {
          const a = exact(
            o.typography,
            ["layoutWidth", "letterSpacing", "underline", "strike", "stroke", "shadow"],
            "text.typography",
            ["scaleX", "scaleY", "noFill"],
          );
          for (const key of ["scaleX", "scaleY"])
            if (Object.hasOwn(a, key))
              number(a[key], "text." + key, textLimits.scale.min, textLimits.scale.max);
          number(
            a.layoutWidth,
            "text.layoutWidth",
            textLimits.layoutWidth.min,
            textLimits.layoutWidth.max,
          );
          number(
            a.letterSpacing,
            "text.letterSpacing",
            textLimits.letterSpacing.min,
            textLimits.letterSpacing.max,
          );
          boolean(a.underline, "text.underline");
          boolean(a.strike, "text.strike");
          if (Object.hasOwn(a, "noFill")) boolean(a.noFill, "text.noFill");
          if (a.noFill && a.stroke === null) fail("text.noFill");
          const color = (value: unknown, path: string) => {
            if (typeof value !== "string" || !/^#[a-f\d]{6}$/iu.test(value)) fail(path);
          };
          if (a.stroke !== null) {
            const stroke = exact(a.stroke, ["color", "width"], "text.stroke", ["alignment"]);
            if (Object.hasOwn(stroke, "alignment") && !isAlignment(stroke.alignment))
              fail("text.stroke.alignment");
            color(stroke.color, "text.stroke.color");
            number(stroke.width, "text.stroke.width", 0, textLimits.strokeWidth.max);
            if (a.noFill && !stroke.width) fail("text.noFill");
          }
          if (a.shadow !== null) {
            const shadow = exact(
              a.shadow,
              ["color", "opacity", "offsetX", "offsetY", "blur"],
              "text.shadow",
            );
            color(shadow.color, "text.shadow.color");
            number(shadow.opacity, "text.shadow.opacity", 0, 1);
            number(shadow.blur, "text.shadow.blur", 0, textLimits.shadowBlur.max);
            for (const k of ["offsetX", "offsetY"])
              number(
                shadow[k],
                "text.shadow." + k,
                textLimits.shadowOffset.min,
                textLimits.shadowOffset.max,
              );
          }
          number(o.fontSize, "text.fontSize", textLimits.fontSize.min, textLimits.fontSize.max);
          number(
            o.lineHeight,
            "text.lineHeight",
            textLimits.lineHeight.min,
            textLimits.lineHeight.max,
          );
          if (
            typeof o.text !== "string" ||
            o.text.length > textLimits.length ||
            !o.text.trim() ||
            o.text.split("\n").length > textLimits.lines
          )
            fail("text.content");
        }
        string(o.language, "text.language", 64);
        if (typeof o.fill !== "string" || !/^#[a-fA-F0-9]{6}$/.test(o.fill)) fail("text.fill");
      } else {
        id(o.assetId, "object.assetId");
        if (!Object.hasOwn(assets, o.assetId)) fail("object.assetId");
        const asset = record(assets[o.assetId], "asset");
        if (asset.mime === "font/woff2") fail("image.assetId");
        if (isMaster(o.assetId)) {
          id(o.sourceAssetId, "original");
          if (!Object.hasOwn(assets, o.sourceAssetId) || isMaster(o.sourceAssetId))
            fail("master.original");
          const original = record(assets[o.sourceAssetId], "original");
          const input = record(original.pixels, "input"),
            output = record(asset.pixels, "output");
          if (
            asset.mime !== "image/png" ||
            asset.id !== "master-" + asset.sha256 ||
            record(asset.source, "master").kind !== "local" ||
            (asset.byteLength as number) > masterLimits.fileBytes ||
            record(original.source, "original").kind !==
              (o.kind === "artwork" ? "catalog" : "local") ||
            output.width !== input.width ||
            output.height !== input.height
          )
            fail("master");
          referencedMasters.add(o.assetId);
        } else if (Object.hasOwn(o, "sourceAssetId")) fail("unexpected sourceAssetId");
        if (o.kind === "artwork") {
          ref(o.artwork, "artwork");
          const r = exact(o.rights, ["status", "commercialUse", "attribution"], "rights");
          enumeration(r.status, ["unverified", "provisional", "approved"], "rights.status");
          boolean(r.commercialUse, "rights.commercialUse");
          if (r.attribution !== null) string(r.attribution, "rights.attribution", 2000);
        }
        if (o.kind === "image" || Object.hasOwn(o, "crop")) {
          const c = exact(o.crop, ["x", "y", "width", "height"], "crop"),
            pixels = record(asset.pixels, "pixels");
          number(c.x, "crop.x", 0);
          number(c.y, "crop.y", 0);
          positive(c.width, "crop.width");
          positive(c.height, "crop.height");
          if (
            (c.x as number) + (c.width as number) > (pixels.width as number) ||
            (c.y as number) + (c.height as number) > (pixels.height as number)
          )
            fail("crop.bounds");
          if (
            Object.hasOwn(o, "imageEdit") &&
            !validImageEdit(
              o.imageEdit,
              { width: c.width as number, height: c.height as number },
              { width: pixels.width as number, height: pixels.height as number },
            )
          )
            fail("imageEdit");
        }
      }
    }
  }
  let masterCost = 0;
  for (const key of Object.keys(assets)) {
    if (!isMaster(key)) continue;
    if (!referencedMasters.has(key) || referencedMasters.size > masterLimits.count)
      fail("orphan master");
    const asset = record(assets[key], "master"),
      size = record(asset.pixels, "pixels");
    masterCost +=
      (asset.byteLength as number) + 4 * (size.width as number) * (size.height as number);
    if (masterCost > masterLimits.activeBytes) fail("master budget");
  }
  const project = input as EditorProject;
  if ((vector || hasWrappedArtwork) && !hasSeamRegistration(project)) fail("garment.mockups");
  return structuredClone(project);
}
