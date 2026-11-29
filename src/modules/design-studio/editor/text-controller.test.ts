import { describe, it, expect, vi } from "vitest";
import { EditorController } from "./controller";
import { createProject } from "../state";
import { migrateProject } from "./migration";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { defaultTextSettings, textSettings, type TextSettings } from "./text-model";
import { parseEditorProject } from "./validation";
import { verifiedTextFont } from "./text-fonts";
import { resizeSelection, selectionFrame } from "./resize";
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
