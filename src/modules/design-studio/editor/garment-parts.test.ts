import { describe, expect, it } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import { EditorController } from "./controller";
import { createEditorProject, migrateProject } from "./migration";
import { hasSeamRegistration } from "./seam-mapping";
import { parseEditorProject } from "./validation";
import { logicalRegion, partsForSide, vectorRegistration } from "./garment-parts";
import { garmentPartAnchor } from "./vector-hoodie";

const identity = { id: "test-hoodie", now: "2026-12-01T12:00:00.000Z" };
const fresh = () => createEditorProject(catalog, "onyx-hoodie", "hoodie-black", identity);
const original = () =>
  migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, identity);

describe("registered garment controls", () => {
  it("keeps explicitly chosen visibility, one layer and its custom label through transfers", () => {
    const c = new EditorController(fresh(), catalog);
    c.setView("back");
    const a = c.add("back", "crown", "torso-full");
    expect(c.renameLayer(a.id, " ")).toBe(false);
    expect(c.renameLayer(a.id, "  غرزة R   ")).toBe(true);
    const renamed = c.getSnapshot().project.sides.back.objectsById[a.id];
    expect(renamed).toEqual({ ...a, customName: true, name: "غرزة R" });
    expect(
      parseEditorProject(JSON.parse(JSON.stringify(c.getSnapshot().project))).sides.back
        .objectsById[a.id],
    ).toEqual(renamed);
    for (const mode of ["hidden", "natural"] as const) {
      c.setHoodView(mode);
      for (const hood of [true, false]) {
        const before = c.getSnapshot();
        expect(c.insertLayer("back", a.id, hood, 0)).toBe(true);
        expect(c.getSnapshot().undoCount).toBe(before.undoCount + 1);
        expect(c.getSnapshot().hoodView).toBe(mode);
        c.history("undo");
        expect(c.getSnapshot().hoodView).toBe(mode);
        expect(c.getSnapshot().project.sides.back).toEqual(before.project.sides.back);
        c.history("redo");
        expect(c.getSnapshot().hoodView).toBe(mode);
        expect(c.getSnapshot().project.sides.back.layerOrder).toEqual([a.id]);
      }
    }
  });
  it("preserves legacy masks byte for byte until the customer explicitly expands them", () => {
    for (const [original, group] of [
      ["hood-lining", "torso-full"],
      ["torso", "torso-full"],
      ["hood-wearer-right", "hood"],
      ["hood-wearer-left", "hood"],
      ["hood-crown", "hood"],
    ] as const) {
      expect(logicalRegion(original)).toBe(group);
      expect(partsForSide("front")).not.toContain(original);
      const c = new EditorController(fresh(), catalog);
      const object = c.addShape("front", "rectangle");
      c.setGarmentPart(original);
      const source = JSON.stringify(c.getSnapshot().project);
      const restored = migrateProject(JSON.parse(source), catalog, identity);
      expect(JSON.stringify(restored)).toBe(source);
      const next = new EditorController(restored, catalog);
      next.select("front", [object.id]);
      expect(next.setGarmentPart(group)).toBe(true);
      const item = () => next.getSnapshot().project.sides.front.objectsById[object.id];
      expect(item()).toEqual({ ...object, garmentPart: group });
      next.history("undo");
      expect(item()).toEqual({ ...object, garmentPart: original });
    }
  });
  it("inserts every available region atomically, then recovers without changing rotation or size", () => {
    for (const side of ["front", "back"] as const) {
      expect(partsForSide(side)).toHaveLength(side === "front" ? 8 : 7);
      for (const part of partsForSide(side)) {
        const c = new EditorController(fresh(), catalog);
        const object = c.add(side, "crown", part);
        const { x, y } = garmentPartAnchor(side, part);
        const current = () => c.getSnapshot().project.sides[side].objectsById[object.id];
        expect(current()).toMatchObject({
          garmentPart: part,
          transform: { centerX: x, centerY: y },
        });
        expect(c.getSnapshot().undoCount).toBe(1);
        c.history("undo");
        expect(current()).toBeUndefined();
        c.history("redo");
        c.select(side, [object.id]);
        const transform = {
          ...object.transform,
          centerX: -220,
          centerY: -370,
          width: 187,
          height: 124,
          rotationDeg: 37,
        };
        c.transforms(side, { [object.id]: transform });
        c.recoverSelection();
        expect(current()?.transform).toEqual({ ...transform, centerX: x, centerY: y });
        c.history("undo");
        expect(current()?.transform).toEqual(transform);
        c.history("redo");
        c.lockSelection();
        const before = c.getSnapshot();
        c.recoverSelection();
        expect(c.getSnapshot()).toBe(before);
      }
    }
    const c = new EditorController(fresh(), catalog);
    expect(() => c.addShape("back", "rectangle", undefined, "pocket")).toThrow();
    expect(c.getSnapshot().undoCount).toBe(0);
  });
  it("preserves old registrations and validates the complete vector registration before loading", () => {
    const old = original();
    const shell = createProject(catalog.revision, "onyx-hoodie", "hoodie-black");
    expect(() =>
      migrateProject({ ...shell, garment: { ...shell.garment, color: "blue" } }, catalog, identity),
    ).toThrow();
    expect(parseEditorProject(old)).toEqual(old);
    expect(hasSeamRegistration(old)).toBe(true);
    expect(old.garment).not.toHaveProperty("color");
    const doc = fresh();
    expect(doc.garment).toMatchObject({ color: "black", registration: vectorRegistration });
    expect(hasSeamRegistration(doc)).toBe(true);
    expect(() => parseEditorProject({ ...doc, garment: old.garment })).toThrow();
    const otherRevision = { ...catalog, revision: "different-registration" };
    expect(
      createEditorProject(otherRevision, "onyx-hoodie", "hoodie-black", identity).garment,
    ).toEqual(old.garment);
    expect(() =>
      parseEditorProject({ ...doc, garment: { ...doc.garment, color: "green" } }),
    ).toThrow();
    expect(() =>
      parseEditorProject({ ...doc, garment: { ...old.garment, color: "white" } }),
    ).toThrow();
    expect(() =>
      parseEditorProject({ ...doc, sides: { ...doc.sides, front: old.sides.front } }),
    ).toThrow();
    const legacy = new EditorController(old, catalog);
    legacy.add("back", "crown");
    expect(legacy.setHoodieColor("blue")).toBe(false);
    expect(legacy.setGarmentPart("torso")).toBe(false);
  });

  it("records exactly one step per changed color or mask, preserving the original and selection", () => {
    const c = new EditorController(fresh(), catalog);
    const object = c.addShape("front", "rectangle");
    const initial = c.getSnapshot();
    c.setSeamWrap(true);
    c.setGarmentPart("pocket");
    const pocket = c.getSnapshot();
    expect(pocket.project.sides.front.objectsById[object.id]).toEqual({
      ...object,
      garmentPart: "pocket",
    });
    c.setSeamWrap(true);
    c.setGarmentPart("pocket");
    expect(c.getSnapshot().undoCount).toBe(initial.undoCount + 2);
    c.setHoodieColor("blue");
    c.setHoodieColor("blue");
    expect(c.getSnapshot().selection).toEqual(initial.selection);
    expect(c.getSnapshot().project.sides).toEqual(pocket.project.sides);
    c.history("undo");
    expect(c.getSnapshot().project.garment.color).toBe("black");
    c.history("redo");
    expect(c.getSnapshot().project.garment.color).toBe("blue");
    c.setHoodieColor("blue");
    expect(c.getSnapshot().undoCount).toBe(initial.undoCount + 3);
    c.setGarmentPart(undefined);
    expect(c.getSnapshot().project.sides.front.objectsById[object.id]).toEqual(object);
    c.history("undo");
    expect(c.getSnapshot().project.sides.front.objectsById[object.id]?.garmentPart).toBe("pocket");
  });

  it("requires a real destination for a pocket copy and never links a pocket to the back", () => {
    const c = new EditorController(fresh(), catalog);
    const object = c.addShape("front", "rectangle");
    c.setGarmentPart("pocket");
    const source = c.getSnapshot().project.sides.front.objectsById[object.id]!;
    const doc = c.getSnapshot().project;
    const invalid = (values: object) => ({
      ...doc,
      sides: {
        ...doc.sides,
        front: { ...doc.sides.front, objectsById: { [object.id]: { ...source, ...values } } },
      },
    });
    expect(() => parseEditorProject(invalid({ garmentPart: "badge" }))).toThrow();
    expect(() =>
      parseEditorProject(
        invalid({ seamWrap: { mapping: "black-hoodie-edges-v4", sourceSide: "front" } }),
      ),
    ).toThrow();
    expect(c.placeSelection("oppositeCopy")).toBe(false);
    expect(c.getSnapshot().project).toEqual(doc);
    expect(c.placeSelection("oppositeCopy", "x", false, "torso")).toBe(true);
    const back = c.getSnapshot().project.sides.back;
    expect(back.layerOrder).toHaveLength(1);
    const id = back.layerOrder[0]!;
    expect(id).not.toBe(object.id);
    expect(back.objectsById[id]).toMatchObject({
      garmentPart: "torso",
      transform: {
        centerX: garmentPartAnchor("back", "torso").x,
        centerY: garmentPartAnchor("back", "torso").y,
      },
    });
  });

  it("keeps wearer anatomy on duplicate, mirrored copy, matching transfer and off-part recovery", () => {
    const c = new EditorController(fresh(), catalog);
    const shape = c.addShape("back", "rectangle");
    const side = "back";
    c.setGarmentPart("sleeve-wearer-right");
    c.setSeamWrap(true);
    c.duplicate();
    const duplicate = c.getSnapshot().selection[side][0]!;
    expect(c.getSnapshot().project.sides.back.objectsById[duplicate]).toHaveProperty(
      "garmentPart",
      "sleeve-wearer-right",
    );
    c.select(side, [shape.id]);
    c.placeSelection("mirrorCopy", "x", true);
    const id = c.getSnapshot().selection[side][0]!;
    const mirrored = c.getSnapshot().project.sides.back.objectsById[id]!;
    expect(mirrored).toMatchObject({
      garmentPart: "sleeve-wearer-left",
      seamWrap: { sourceSide: side },
      transform: { flipX: shape.transform.flipX },
    });
    expect(c.getSnapshot().project.sides.back.objectsById[shape.id]?.garmentPart).toBe(
      "sleeve-wearer-right",
    );
    c.transforms(side, { [id]: { ...mirrored.transform, centerX: -500, centerY: -300 } });
    c.recoverSelection();
    const anchor = garmentPartAnchor(side, "sleeve-wearer-left");
    expect(c.getSnapshot().project.sides.back.objectsById[id]?.transform).toEqual({
      ...mirrored.transform,
      centerX: anchor.x,
      centerY: anchor.y,
    });
    c.placeSelection("oppositeCopy");
    const front = c.getSnapshot().project.sides.front,
      target = garmentPartAnchor("front", "sleeve-wearer-left");
    expect(front.objectsById[front.layerOrder[0]!]).toMatchObject({
      garmentPart: "sleeve-wearer-left",
      seamWrap: { sourceSide: "front" },
      transform: { centerX: target.x, centerY: target.y },
    });
  });
});
