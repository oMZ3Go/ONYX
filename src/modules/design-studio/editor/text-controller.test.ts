import { describe, it, expect, vi } from "vitest";
import { EditorController } from "./controller";
import { createProject } from "../state";
import { createEditorProject, migrateProject } from "./migration";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { defaultTextSettings, textSettings, type TextSettings } from "./text-model";
import { parseEditorProject } from "./validation";
import { verifiedTextFont } from "./text-fonts";
import { resizeSelection, selectionFrame } from "./resize";
import { textPaintScale } from "./text-stretch";
vi.mock("./text-fonts", async (original) => ({
  ...(await original<typeof import("./text-fonts")>()),
  textFontReady: () => true,
}));
vi.mock("./text-layout", () => {
  const layoutText = (s: TextSettings) => ({
    width: s.layoutWidth,
    height: s.fontSize * s.lineHeight * Math.ceil((s.text.length * s.fontSize) / s.layoutWidth),
  });
  return { layoutText, availableTextLayout: layoutText };
});
function setup() {
  return new EditorController(
    migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, {
      id: "test",
      now: new Date().toISOString(),
    }),
    catalog,
  );
}
describe("editable text commands", () => {
  it.each([
    [50, 100],
    [150, 100],
    [200, 100],
    [100, 50],
    [100, 170.25],
    [75, 150],
    [750, 1000],
    [1000, 750],
  ])("paints %i%% by %i%% without rewrapping and restores editable text", (scaleX, scaleY) => {
    const c = setup();
    const settings = { ...defaultTextSettings("ar"), text: "سَلامٌ\nONYX ١٢٣" };
    const o = c.addText("back", settings);
    const selected = () => c.getSnapshot().project.sides.back.objectsById[o.id] as typeof o;
    expect(o.typography).not.toHaveProperty("scaleX");
    expect(o.typography).not.toHaveProperty("scaleY");
    c.updateText(o.id, { scaleX, scaleY });
    const scaled = selected();
    expect(textSettings(scaled)).toEqual({ ...settings, scaleX, scaleY });
    expect(scaled.transform.width).toBeCloseTo((o.transform.width * scaleX) / 100);
    expect(scaled.transform.height).toBeCloseTo((o.transform.height * scaleY) / 100);
    expect(textPaintScale(o.transform, textSettings(scaled), scaled.transform)).toEqual({
      x: scaleX / 100,
      y: scaleY / 100,
    });
    const restored = parseEditorProject(JSON.parse(JSON.stringify(c.getSnapshot().project)));
    expect(restored.sides.back.objectsById[o.id]).toEqual(scaled);
    c.history("undo");
    expect(selected()).toEqual(o);
    c.history("redo");
    expect(selected()).toEqual(scaled);
    c.updateText(o.id, { scaleX: 100, scaleY: 100 });
    expect(selected().typography).toEqual(o.typography);
    expect(selected().transform.width).toBeCloseTo(o.transform.width);
    expect(selected().transform.height).toBeCloseTo(o.transform.height);
  });
  it("rejects out-of-range or malformed percentages in commands and stored documents", () => {
    const c = setup();
    const o = c.addText("back", { ...defaultTextSettings("en"), text: "TEST" });
    for (const axis of ["scaleX", "scaleY"])
      for (const n of [0, 9, -1, 1001, NaN, Infinity, null, "150"]) {
        expect(() => c.updateText(o.id, { [axis]: n })).toThrow();
        const p = structuredClone(c.getSnapshot().project);
        Object.assign((p.sides.back.objectsById[o.id] as typeof o).typography!, { [axis]: n });
        expect(() => parseEditorProject(p)).toThrow();
      }
    expect(c.getSnapshot().undoCount).toBe(1);
  });
  it("stretches rotated mirrored edges about their opposite anchor and preserves corners", () => {
    const c = setup();
    const o = c.addText("back", { ...defaultTextSettings("ar"), text: "سَلامٌ ONYX" });
    c.numeric("rotationDeg", 90);
    c.flip("x");
    c.flip("y");
    c.setSeamWrap(true);
    c.setTextResize("stretch");
    const selected = () => c.getSnapshot().project.sides.back.objectsById[o.id] as typeof o;
    const drag = (handle: "e" | "s" | "se", x: number, y: number) => {
      c.begin();
      const { before, id } = c.getGesture()!;
      const frame = selectionFrame(Object.values(before));
      for (let step = 1; step <= 12; step++) {
        c.preview(
          resizeSelection(before, frame, handle, { x: (x * step) / 12, y: (y * step) / 12 }),
          id,
        );
      }
      const preview = c.getSnapshot().transientText[o.id]!;
      c.finish(id);
      expect(selected()).toEqual(preview);
      return selected();
    };
    const t = selected().transform;
    const wide = drag("e", 0, t.width / 2);
    expect(wide.typography!.scaleX).toBeCloseTo(150);
    expect(wide.transform.centerY - wide.transform.width / 2).toBeCloseTo(t.centerY - t.width / 2);
    const tall = drag("s", -t.height, 0);
    expect(tall.typography!.scaleY).toBeCloseTo(200);
    expect(tall.transform.centerX + tall.transform.height / 2).toBeCloseTo(
      t.centerX + t.height / 2,
    );
    const corner = drag("se", -tall.transform.height, tall.transform.width);
    expect(corner.typography).toEqual(tall.typography);
    expect(corner.transform.width).toBeCloseTo(tall.transform.width * 2);
    expect(corner.transform.height).toBeCloseTo(tall.transform.height * 2);
    expect(corner.transform).toMatchObject({ flipX: true, flipY: true, rotationDeg: 90 });
    const limit = drag("e", 0, t.width * 20);
    expect(limit.typography!.scaleX).toEqual(1000);
    expect(limit.transform.centerY - limit.transform.width / 2).toBeCloseTo(
      t.centerY - t.width / 2,
    );
    c.history("undo");
    expect(selected()).toEqual(corner);
    c.duplicate();
    const doc = c.getSnapshot().project.sides.back;
    expect(doc.objectsById[doc.layerOrder.at(-1)!]).toMatchObject({
      typography: corner.typography,
      seamWrap: corner.seamWrap,
    });
  });
  it("keeps precise proportions through repeated edits and frame reflow", () => {
    const c = setup();
    const s = { ...defaultTextSettings("en"), text: "ONYX EDITION", scaleX: 123.75, scaleY: 75 };
    const o = c.addText("back", s);
    const selected = () => c.getSnapshot().project.sides.back.objectsById[o.id] as typeof o;
    for (let n = 0; n < 100; n++) {
      c.updateText(o.id, { scaleX: 35.675, scaleY: 199 });
      c.updateText(o.id, { scaleX: s.scaleX, scaleY: s.scaleY });
    }
    expect(selected().transform.width).toBeCloseTo(o.transform.width, 9);
    expect(selected().transform.height).toBeCloseTo(o.transform.height, 9);
    c.numeric("width", o.transform.width / 2, false);
    expect(selected().typography).toMatchObject({
      layoutWidth: s.layoutWidth / 2,
      scaleX: s.scaleX,
      scaleY: s.scaleY,
    });
  });
  it("commits font manifests atomically and restores Unicode content across history and reconstruction", () => {
    const c = setup(),
      s = { ...defaultTextSettings("ar"), text: "مُحَمَّد ONYX ١٢٣" },
      o = c.addText("front", s);
    expect(verifiedTextFont(c.getSnapshot().project, s.fontId)).toBe(true);
    expect(c.getSnapshot().project.sides.back.layerOrder).toEqual([]);
    expect(c.getSnapshot().undoCount).toBe(1);
    c.beginTextEdit(o.id);
    c.cancelTextEdit();
    expect(c.getSnapshot().undoCount).toBe(1);
    c.beginTextEdit(o.id);
    c.updateText(o.id, { text: "مرحبا\n2026" });
    expect(c.getSnapshot().editingText).toBeNull();
    const restored = parseEditorProject(JSON.parse(JSON.stringify(c.getSnapshot().project)));
    expect(restored.sides.front.objectsById[o.id]).toMatchObject({
      kind: "text",
      text: "مرحبا\n2026",
      transform: { centerX: o.transform.centerX, centerY: o.transform.centerY },
    });
    c.history("undo");
    expect(c.getSnapshot().project.sides.front.objectsById[o.id]).toMatchObject({ text: s.text });
    c.history("undo");
    expect(c.getSnapshot().project.fonts).toEqual({});
    c.history("redo");
    expect(verifiedTextFont(c.getSnapshot().project, s.fontId)).toBe(true);
  });
  it("does not commit live color, no-op updates, invalid values, or locked/hidden edits", () => {
    const c = setup(),
      o = c.addText("back", { ...defaultTextSettings("en"), text: "ONYX" });
    c.previewTextAppearance(o.id, { fill: "#ff1122" });
    expect(c.getSnapshot().textAppearance?.fill).toBe("#ff1122");
    expect(c.getSnapshot().undoCount).toBe(1);
    expect(c.updateText(o.id, { fill: o.fill })).toBe(false);
    expect(() => c.updateText(o.id, { fontId: "untrusted" })).toThrow();
    expect(() => c.updateText(o.id, { stroke: { color: "purple", width: 4 } })).toThrow();
    c.flag(o.id, "locked");
    expect(c.updateText(o.id, { text: "new" })).toBe(false);
    expect(c.beginTextEdit(o.id)).toBe(false);
    c.flag(o.id, "locked");
    c.flag(o.id, "visible");
    expect(c.beginTextEdit(o.id)).toBe(false);
  });
  it("reflows horizontal resizing, preserves the glyph scale on vertical and proportional resizing, and wraps once", () => {
    const c = setup(),
      o = c.addText("back", {
        ...defaultTextSettings("en"),
        text: "ONYX COLLECTION ONYX COLLECTION",
      });
    const selected = () => c.getSnapshot().project.sides.back.objectsById[o.id] as typeof o;
    c.begin();
    const gesture = c.getGesture()!;
    c.preview(
      resizeSelection(gesture.before, selectionFrame(Object.values(gesture.before)), "e", {
        x: -o.transform.width / 2,
        y: 0,
      }),
      gesture.id,
    );
    c.finish(gesture.id);
    expect(selected().transform.height).toBeGreaterThan(o.transform.height);
    expect(textSettings(selected()).layoutWidth).toBeCloseTo(textSettings(o).layoutWidth / 2);
    c.history("undo");
    c.numeric("width", o.transform.width / 2, false);
    expect(textSettings(selected()).layoutWidth).toBeCloseTo(textSettings(o).layoutWidth / 2);
    expect(selected().transform.height).toBe(o.transform.height);
    const narrow = selected();
    c.numeric("height", narrow.transform.height * 1.4, false);
    expect(selected().fontSize).toBe(o.fontSize);
    expect(selected().transform.width).toBe(narrow.transform.width);
    const w = selected().typography!.layoutWidth;
    c.numeric("width", selected().transform.width * 1.2, true);
    expect(selected().typography!.layoutWidth).toBe(w);
    c.setSeamWrap(true);
    expect(selected().seamWrap?.sourceSide).toBe("back");
    c.duplicate();
    expect(c.getSnapshot().project.sides.back.layerOrder).toHaveLength(2);
    expect(Object.keys(c.getSnapshot().project.fonts)).toEqual(["inter"]);
  });
});
it("keeps the hood independent of edits to Rest and restores geometry/order on transfer", () => {
  const c = new EditorController(
    createEditorProject(catalog, "onyx-hoodie", "hoodie-black", {
      id: "test",
      now: new Date().toISOString(),
    }),
    catalog,
  );
  c.setView("back");
  const hood = c.addText("back", { ...defaultTextSettings("ar"), text: "نور" }, "hood");
  const body = c.addText("back", { ...defaultTextSettings("en"), text: "WAVE" }, "torso-full");
  const doc = () => c.getSnapshot().project.sides.back;
  const verify = () => expect(doc().objectsById[hood.id]).toEqual(hood);
  const before = structuredClone(doc());
  c.transforms("back", {
    [body.id]: { ...body.transform, rotationDeg: 37, centerX: 960, width: 410, height: 115 },
  });
  c.updateText(body.id, { fill: "#ff4400" });
  verify();
  c.flag(body.id, "locked");
  expect(c.insertLayer("back", body.id, true, 0)).toBe(false);
  verify();
  c.flag(body.id, "locked");
  c.flag(body.id, "visible");
  c.setHoodView("hidden");
  c.setHoodView("unfold");
  expect(c.getSnapshot().hoodView).toBe("natural");
  expect(doc().objectsById[body.id]?.visible).toBe(false);
  verify();
  c.flag(body.id, "visible");
  c.select("back", [body.id]);
  c.duplicate();
  verify();
  c.remove();
  verify();
  const from = structuredClone(doc());
  expect(c.insertLayer("back", body.id, true, 1)).toBe(true);
  const moved = structuredClone(doc());
  verify();
  expect(moved.layerOrder).toEqual([body.id, hood.id]);
  expect(moved.objectsById[body.id]).toMatchObject({
    garmentPart: "hood",
    fill: "#ff4400",
    transform: { rotationDeg: 37 },
  });
  expect(
    parseEditorProject(JSON.parse(JSON.stringify(c.getSnapshot().project))).sides.back,
  ).toEqual(doc());
  c.history("undo");
  expect(doc()).toEqual(from);
  c.history("redo");
  expect(doc()).toEqual(moved);
  expect(before.objectsById[hood.id]).toEqual(hood);
});
