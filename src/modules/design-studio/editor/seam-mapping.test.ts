import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import type { Side } from "../types";
import { EditorController } from "./controller";
import { migrateProject } from "./migration";
import { parseEditorProject } from "./validation";
import {
  artworkFragments,
  hasSeamRegistration,
  otherSide,
  seamScene,
  seamX,
  torsoBand,
  type SeamEdge,
} from "./seam-mapping";
import type { Transform } from "./document";

function setup(side: Side = "back", edge: SeamEdge = "left") {
  const shell = createProject(catalog.revision, "onyx-hoodie", "hoodie-black");
  const identity = { id: "seams", now: "2026-11-22T00:00:00.000Z" };
  let sequence = 0;
  let c = new EditorController(
    migrateProject(shell, catalog, identity),
    catalog,
    () => identity.now,
    () => "art-" + ++sequence,
  );
  c.add(side, "crown");
  const project = () => c.getSnapshot().project;
  const object = () => {
    const obj = project().sides[side].objectsById["art-1"];
    if (obj?.kind !== "artwork") throw new Error("Missing source artwork");
    return obj;
  };
  const pose = (t: Partial<Transform>) =>
    c.transforms(side, { "art-1": { ...object().transform, ...t } });
  pose({ centerX: seamX(side, edge, 660), centerY: 660, width: 120, height: 100 });
  const parts = () => seamScene(project(), otherSide(side), c.getSnapshot().transient).incoming;
  const loadLegacy = () => {
    const p = project(),
      doc = p.sides[side],
      o = object();
    c = new EditorController(
      {
        ...p,
        sides: {
          ...p.sides,
          [side]: {
            ...doc,
            objectsById: {
              ...doc.objectsById,
              [o.id]: { ...o, seamWrap: { sourceSide: side, mapping: "black-hoodie-body-v1" } },
            },
          },
        },
      },
      catalog,
    );
  };
  return { c, project, object, pose, parts, loadLegacy };
}
describe("black hoodie lateral preview registration", () => {
  for (const side of ["front", "back"] as const) {
    it(side + " registration follows the torso and stays clear of sleeve islands", async () => {
      const path = "public/images/design-studio/hoodies/hoodie-black-" + side + ".png";
      const { data, info } = await sharp(path)
        .extractChannel("alpha")
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect([info.width, info.height, info.channels]).toEqual([1774, 887, 1]);
      let maxError = 0;
      for (let y = torsoBand.top; y <= torsoBand.bottom; y++) {
        const row = data.subarray(y * info.width, (y + 1) * info.width);
        let left = 887,
          right = 887;
        while (row[left - 1]! >= 128) left--;
        while (row[right]! >= 128) right++;
        maxError = Math.max(
          maxError,
          Math.abs(left - seamX(side, "left", y)),
          Math.abs(right - seamX(side, "right", y)),
        );
        expect(row.subarray(left - torsoBand.depth, left).every((a) => a < 128)).toBe(true);
        expect(row.subarray(right, right + torsoBand.depth).every((a) => a < 128)).toBe(true);
      }
      expect(maxError).toBeLessThan(3);
    });
    for (const edge of ["left", "right"] as const) {
      it(
        side + " " + edge + " transfers the transformed source to the inverse-facing side, once",
        () => {
          const { loadLegacy, object, pose, parts, project } = setup(side, edge);
          expect(parts()).toHaveLength(0);
          loadLegacy();
          pose({ rotationDeg: 37, flipX: true, flipY: true });
          const [part] = parts();
          expect(parts()).toHaveLength(1);
          expect(part?.object).toBe(object());
          expect(part?.sourceEdge).toBe(edge);
          const dest = otherSide(side);
          const opposite = edge === "left" ? "right" : "left";
          part!.patches[0]!.source[0]!.forEach((p, i) => {
            const q = part!.patches[0]!.target[0]![i]!;
            expect(q.y).toBe(p.y);
            expect(q.x - seamX(dest, opposite, q.y)).toBeCloseTo(p.x - seamX(side, edge, p.y), 10);
            expect(q.x + seamX(side, edge, q.y) - seamX(dest, opposite, q.y)).toBeCloseTo(p.x, 10);
          });
          const origin = seamScene(project(), side);
          expect(origin.outgoing.get(object().id)).toEqual(parts());
          expect(origin.incoming).toEqual([]);
          expect(project().sides[dest].layerOrder).toEqual([]);
          for (const { x, y } of [
            { x: 0, y: 660 },
            { x: 1774, y: 660 },
            { x: 580, y: 250 },
            { x: 580, y: 835 },
            { x: 350, y: 640 },
            { x: 887, y: 650 },
          ]) {
            pose({ centerX: x, centerY: y, width: 16, height: 16 });
            expect(parts()).toEqual([]);
          }
          pose({ centerX: 887, centerY: 660, width: 20000, height: 20000 });
          expect(parts().map((p) => p.sourceEdge)).toEqual(["left", "right"]);
          for (const p of parts()) {
            if (p.sourceEdge !== "left" && p.sourceEdge !== "right")
              throw new Error("Unexpected legacy edge");
            expect(p.patches[0]!.source[0]).toHaveLength(4);
            for (const point of p.patches[0]!.source[0]!) {
              expect(point.y).toBeGreaterThanOrEqual(torsoBand.top - 1e-7);
              expect(point.y).toBeLessThanOrEqual(torsoBand.bottom + 1e-7);
              expect(Math.abs(point.x - seamX(side, p.sourceEdge, point.y))).toBeLessThanOrEqual(
                torsoBand.depth + 1e-7,
              );
            }
          }
        },
      );
    }
  }
  it("keeps ordinary v1/v2 behavior, rejects forged source sides, mappings, registration and renderer data", () => {
    const { c, object, project } = setup();
    expect(Object.hasOwn(object(), "seamWrap")).toBe(false);
    const old = JSON.parse(JSON.stringify(project()));
    expect(parseEditorProject(old)).toEqual(old);
    c.setSeamWrap(true);
    const wrapped = JSON.parse(JSON.stringify(project()));
    expect(wrapped.sides.back.objectsById["art-1"].seamWrap).toEqual({
      sourceSide: "back",
      mapping: "black-hoodie-edges-v4",
    });
    expect(parseEditorProject(wrapped)).toEqual(project());
    const conflicting = structuredClone(wrapped);
    conflicting.sides.front.layerOrder.push("art-1");
    conflicting.sides.front.objectsById["art-1"] = old.sides.back.objectsById["art-1"];
    expect(() => parseEditorProject(conflicting)).toThrow(/objects\.art-1\.id/);
    const modified = (wrap: unknown) => {
      const bad = structuredClone(wrapped);
      bad.sides.back.objectsById["art-1"].seamWrap = wrap;
      return bad;
    };
    for (const wrap of [
      { mapping: "newer", sourceSide: "back" },
      { mapping: "black-hoodie-body-v1", sourceSide: "front" },
      { mapping: "black-hoodie-body-v1", sourceSide: "back", canvas: {} },
      true,
      null,
    ])
      expect(() => parseEditorProject(modified(wrap))).toThrow();
    wrapped.sides.front.space.mockup.revision = "other";
    expect(hasSeamRegistration(wrapped)).toBe(false);
    expect(() => parseEditorProject(wrapped)).toThrow(/mockups/);
    c.setSeamWrap(false);
    expect(object()).toEqual(old.sides.back.objectsById["art-1"]);
  });
  it("one source tracks transient and committed edits, view, direction, mask, hide, lock, delete and history", () => {
    const { c, project, parts, object } = setup();
    const before = c.getSnapshot().undoCount;
    c.setSeamWrap(true);
    c.setSeamWrap(true);
    expect(c.getSnapshot().undoCount).toBe(before + 1);
    c.history("undo");
    expect(parts()).toEqual([]);
    c.history("redo");
    expect(parts()).toHaveLength(1);
    const source = object();
    for (const view of ["front", "both", "back"] as const) {
      c.setView(view);
      expect(parts()).toHaveLength(1);
    }
    c.setClip(false);
    expect(parts()).toHaveLength(1);
    c.setClip(true);
    expect(parts()).toHaveLength(1);
    const t = { ...source.transform, width: 240, rotationDeg: 48, flipX: true };
    const old = c.getSnapshot().undoCount;
    c.begin();
    c.preview({ [source.id]: t });
    expect(parts()[0]?.transform).toEqual(t);
    expect(object().transform).toEqual(source.transform);
    c.cancel();
    expect(parts()[0]?.transform).toEqual(source.transform);
    c.begin();
    c.preview({ [source.id]: t });
    c.finish();
    expect(c.getSnapshot().undoCount).toBe(old + 1);
    c.history("undo");
    expect(parts()[0]?.transform).toEqual(source.transform);
    c.history("redo");
    expect(parts()[0]?.transform).toEqual(t);
    c.flip("y");
    c.setOpacity(0.27);
    expect(parts()[0]?.object.opacity).toBe(0.27);
    expect(parts()[0]?.transform.flipY).toBe(true);
    c.flag(source.id, "locked");
    expect(parts()[0]?.object.locked).toBe(true);
    c.setSeamWrap(false);
    expect(object().seamWrap).toBeDefined();
    c.flag(source.id, "locked");
    c.flag(source.id, "visible");
    expect(parts()).toEqual([]);
    c.history("undo");
    expect(new Set(parts().map((part) => part.object.id))).toEqual(new Set([source.id]));
    c.select("back", [source.id]);
    c.remove();
    expect(parts()).toEqual([]);
    c.history("undo");
    expect(new Set(parts().map((part) => part.object.id))).toEqual(new Set([source.id]));
    c.history("redo");
    expect(parts()).toEqual([]);
    expect(project().sides.front.layerOrder).toEqual([]);
  });
  it("paints incoming objects in their source layer order without touching native order or assets", () => {
    const { c, project, parts, object } = setup();
    c.setSeamWrap(true);
    c.duplicate();
    c.add("front", "crown");
    const native = project().sides.front;
    expect(parts().map((p) => p.object.id)).toEqual(["art-1", "art-2"]);
    c.select("back", ["art-1", "art-2"]);
    const group = Object.fromEntries(
      parts().map((p) => [p.object.id, { ...p.transform, centerX: p.transform.centerX + 600 }]),
    );
    const beforeMove = c.getSnapshot().undoCount;
    c.begin();
    c.preview(group);
    expect(parts().map((p) => p.sourceEdge)).toEqual(["right", "right"]);
    c.finish();
    expect(c.getSnapshot().undoCount).toBe(beforeMove + 1);
    expect(project().sides.front).toEqual(native);
    c.history("undo");
    expect(parts().map((p) => p.sourceEdge)).toEqual(["left", "left"]);
    c.select("back", ["art-1"]);
    c.order("front");
    expect(parts().map((p) => p.object.id)).toEqual(["art-2", "art-1"]);
    expect(project().sides.front).toEqual(native);
    expect(Object.keys(project().assets)).toHaveLength(1);
    c.setSeamWrap(false);
    expect(artworkFragments(object(), object().transform, "back")).toEqual([]);
    expect(parts().map((p) => p.object.id)).toEqual(["art-2"]);
  });
});
