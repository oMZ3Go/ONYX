import { describe, expect, it } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import { EditorController } from "./controller";
import { migrateProject } from "./migration";
import { parseEditorProject } from "./validation";
import { defaultStroke, vectorLimits } from "./vector-model";
import { shapeCatalog, stickerCatalog, vectorName } from "./vector-catalog";

function fresh() {
  return new EditorController(
    migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, {
      now: "2026-11-28T00:00:00.000Z",
      id: "vectors",
    }),
    catalog,
  );
}
describe("canonical sticker and shape commands", () => {
  it("places configured vector ink in one transaction and rejects invalid or fixed color overrides", () => {
    const c = fresh();
    const color = "#264d72";
    const line = c.addShape("back", "line", { ink: color });
    expect(line.fill).toBeNull();
    expect(line.stroke).toMatchObject({ color, width: 12 });
    const frame = c.addShape("back", "rounded-rectangle", { ink: color, outline: true });
    expect(frame.fill).toBeNull();
    expect(frame.stroke?.color).toBe(color);
    expect(frame.geometry).toEqual({ type: "rounded-rectangle", radius: 16 });
    const colors = [color, "#bc7822"];
    const sticker = c.addSticker("front", "afterburn", colors);
    colors[0] = "#ffff00";
    expect(sticker.colors[0]).toBe(color);
    expect(c.getSnapshot().undoCount).toBe(3);
    expect(() => c.addSticker("back", "night-shift", [color])).toThrow();
    expect(() => c.addShape("back", "star", { ink: "invalid" })).toThrow();
    expect(c.getSnapshot().undoCount).toBe(3);
    expect(c.getSnapshot().project.sides.back.layerOrder).toEqual([line.id, frame.id]);
  });
  it("owns a direct corner edit through cancel, stale release, undo and layer protection", () => {
    const c = fresh(),
      a = c.addShape("front", "rectangle"),
      b = c.addShape("front", "square");
    const original = c.getSnapshot().project;
    const count = c.getSnapshot().undoCount;
    expect(c.begin(b.id)).toBe(true);
    const first = c.getGesture()!.id;
    c.previewShape(b.id, { geometry: { type: "square", radius: 24 } });
    expect(c.getSnapshot().project).toBe(original);
    c.cancel();
    expect(c.getSnapshot().vectorPreview).toBeNull();
    expect(c.begin(b.id)).toBe(true);
    const next = c.getGesture()!.id;
    c.previewShape(b.id, { geometry: { type: "square", corners: [5, 10, 15, 20] } });
    c.finish(first);
    expect(c.getGesture()?.id).toBe(next);
    expect(c.getSnapshot().undoCount).toBe(count);
    c.finish(next);
    expect(c.getSnapshot().undoCount).toBe(count + 1);
    const saved = c.getSnapshot().project;
    expect(parseEditorProject(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    c.history("undo");
    expect(c.getSnapshot().project.sides.front).toEqual(original.sides.front);
    c.history("redo");
    expect(c.getSnapshot().project.sides.front).toEqual(saved.sides.front);
    c.select("front", [a.id]);
    c.lockSelection();
    c.select("front", [a.id, b.id]);
    expect(c.begin(b.id)).toBe(false);
  });
  it("inserts every preset and sticker in order on the requested side and reconstructs from pure JSON", () => {
    const c = fresh();
    const shapes = shapeCatalog.map((s) => c.addShape("front", s.type));
    const stickers = stickerCatalog.map((s) => c.addSticker("back", s.id));
    const p = c.getSnapshot().project;
    expect(p.sides.front.layerOrder).toEqual(shapes.map((o) => o.id));
    expect(p.sides.back.layerOrder).toEqual(stickers.map((o) => o.id));
    expect(c.getSnapshot().selection.back).toEqual([stickers.at(-1)!.id]);
    expect(p.assets).toEqual({});
    expect(p.revision).toBe(shapes.length + stickers.length);
    expect(parseEditorProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(vectorName(stickers[0]!, "ar")).toBe(stickerCatalog[0]!.name.ar);
    expect(vectorName({ ...shapes[0]!, name: "Sleeve mark" }, "ar")).toBe("Sleeve mark");
  });
  it("keeps live geometry independent of the project and commits a slider drag as one reversible step", () => {
    const c = fresh(),
      o = c.addShape("front", "star"),
      p = c.getSnapshot().project;
    for (const points of [6, 7, 8])
      c.previewShape(o.id, { geometry: { type: "star", points, innerRadius: 0.3 } });
    expect(c.getSnapshot().vectorPreview).toMatchObject({ geometry: { points: 8 } });
    expect(c.getSnapshot().project).toBe(p);
    c.updateShape(o.id, {
      geometry: { type: "star", points: 8, innerRadius: 0.3 },
      fill: null,
      stroke: { ...defaultStroke, width: 8, style: "dash" },
    });
    expect(c.getSnapshot().vectorPreview).toBeNull();
    expect(c.getSnapshot().undoCount).toBe(2);
    expect(c.getSnapshot().project.sides.front.objectsById[o.id]).toMatchObject({
      geometry: { points: 8 },
      fill: null,
      transform: o.transform,
    });
    c.history("undo");
    expect(c.getSnapshot().project.sides.front.objectsById[o.id]).toEqual(o);
    c.history("redo");
    expect(c.getSnapshot().project.sides.front.objectsById[o.id]).toMatchObject({
      geometry: { points: 8 },
    });
    c.previewShape(o.id, { fill: null });
    c.setView("back");
    expect(c.getSnapshot().vectorPreview).toBeNull();
    expect(c.updateShape(o.id, { fill: null })).toBe(false);
  });
  it("recolors independent sticker regions without changing another instance, a fixed palette or a locked object", () => {
    const c = fresh(),
      a = c.addSticker("back", "afterburn"),
      b = c.addSticker("back", "afterburn");
    const colors = ["#ff0000", "#3355aa"];
    c.previewSticker(b.id, colors);
    colors[0] = "#00ff00";
    expect(c.getSnapshot().vectorPreview).toMatchObject({ colors: ["#ff0000", "#3355aa"] });
    c.select("back", [a.id]);
    expect(c.getSnapshot().vectorPreview).toBeNull();
    expect(c.updateSticker(b.id, colors)).toBe(false);
    c.updateSticker(a.id, colors);
    c.setSeamWrap(true);
    const before = c.getSnapshot().project;
    expect(before.sides.back.objectsById[a.id]).toMatchObject({
      colors,
      seamWrap: { mapping: "black-hoodie-edges-v4", sourceSide: "back" },
    });
    expect(before.sides.back.objectsById[b.id]).toEqual(b);
    c.duplicate();
    c.order("back");
    expect(c.getSnapshot().project.sides.back.layerOrder[0]).toBe(
      c.getSnapshot().selection.back[0],
    );
    c.remove();
    expect(c.getSnapshot().project.sides.back.objectsById).toEqual(before.sides.back.objectsById);
    c.select("back", [a.id]);
    c.lockSelection();
    expect(c.updateSticker(a.id, ["#111111", "#222222"])).toBe(false);
    const fixed = c.addSticker("front", "night-shift");
    expect(() => c.updateSticker(fixed.id, ["#123123"])).toThrow();
  });
  it("rejects malformed parameters and sticker references on reconstruction without mutating valid state", () => {
    const c = fresh(),
      r = c.addShape("front", "ring"),
      s = c.addSticker("front", "transit-tag");
    const p = c.getSnapshot().project,
      d = p.sides.front;
    const malformed = (id: string, patch: Record<string, unknown>) => ({
      ...p,
      sides: {
        ...p.sides,
        front: {
          ...d,
          objectsById: { ...d.objectsById, [id]: { ...d.objectsById[id], ...patch } },
        },
      },
    });
    expect(() =>
      parseEditorProject(malformed(r.id, { geometry: { type: "ring", thickness: 1 } })),
    ).toThrow();
    expect(() =>
      parseEditorProject(
        malformed(s.id, { sticker: { id: "unknown", revision: s.sticker.revision } }),
      ),
    ).toThrow();
    expect(() =>
      parseEditorProject(malformed(r.id, { geometry: { type: "circle", d: "M0 0" } })),
    ).toThrow();
    expect(c.getSnapshot().project).toBe(p);
    const many = Array.from({ length: vectorLimits.objects + 1 }, (_, i) => ({
      ...r,
      id: "s" + i,
    }));
    expect(() =>
      parseEditorProject({
        ...p,
        sides: {
          ...p.sides,
          front: {
            ...d,
            layerOrder: many.map((o) => o.id),
            objectsById: Object.fromEntries(many.map((o) => [o.id, o])),
          },
        },
      }),
    ).toThrow();
  });
});
