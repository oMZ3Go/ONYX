import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import { EditorController } from "./controller";
import { apply, objectToDocument } from "./coordinates";
import type { Transform } from "./document";
import { correspondingPlacement, reflectPlacement } from "./garment-placement";
import { migrateProject } from "./migration";

const base: Transform = {
  centerX: 320.125,
  centerY: 514.25,
  width: 173,
  height: 69,
  rotationDeg: 32.75,
  flipX: true,
  flipY: false,
};
const centers = { back: { x: 887, y: 442 }, front: { x: 887, y: 443 } };
function controller() {
  return new EditorController(
    migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, {
      id: "test",
      now: "2026-11-22T00:00:00.000Z",
    }),
    catalog,
  );
}

describe("hoodie-relative placement", () => {
  for (const side of ["front", "back"] as const)
    for (const axis of ["x", "y"] as const)
      it(`reflects every local point across the registered ${side} ${axis} axis`, () => {
        const center = centers[side];
        for (const rotationDeg of [-180, -90, -0.05, 0, 32.75, 179.5])
          for (const flipX of [true, false])
            for (const flipY of [true, false]) {
              const original = { ...base, rotationDeg, flipX, flipY };
              const reflected = reflectPlacement(original, center, axis, false);
              for (const p of [
                { x: -0.5, y: 0.5 },
                { x: 0.43, y: -0.24 },
                { x: -0.2, y: -0.31 },
              ]) {
                const before = apply(objectToDocument(original), p),
                  after = apply(objectToDocument(reflected), p);
                for (const coordinate of ["x", "y"] as const)
                  expect(after[coordinate]).toBeCloseTo(
                    coordinate === axis
                      ? 2 * center[coordinate] - before[coordinate]
                      : before[coordinate],
                    10,
                  );
              }
              expect(reflectPlacement(reflected, center, axis, false)).toEqual(original);
              const readable = reflectPlacement(original, center, axis, true);
              expect(readable).toEqual({
                ...original,
                centerX: reflected.centerX,
                centerY: reflected.centerY,
              });
            }
      });

  it("maps real cuff and forearm centerlines measured from both PNGs while preserving intrinsic geometry", async () => {
    async function scan(side: "front" | "back") {
      const { data, info } = await sharp(
        `public/images/design-studio/hoodies/hoodie-black-${side}.png`,
      )
        .extractChannel("alpha")
        .raw()
        .toBuffer({ resolveWithObject: true });
      return (x: number) => {
        const rows = Array.from({ length: info.height }, (_, y) => y).filter(
          (y) => data[y * info.width + x]! >= 128,
        );
        return (rows[0]! + rows.at(-1)! + 1) / 2;
      };
    }
    const frontY = await scan("front"),
      backY = await scan("back");
    // Includes columns between the measured knots, on both anatomical sleeves.
    for (const x of [39, 80, 170, 320, 380, 530, 1230, 1355, 1510, 1664, 1733]) {
      const t = { ...base, centerX: x, centerY: backY(x) };
      const mapped = correspondingPlacement(t, "back", centers.back, centers.front);
      expect(Math.abs(mapped.centerY - frontY(Math.round(mapped.centerX)))).toBeLessThan(4);
      expect(Math.sign(mapped.centerX - 887)).toBe(-Math.sign(t.centerX - 887));
      expect(mapped).toEqual({ ...t, centerX: mapped.centerX, centerY: mapped.centerY });
      const roundTrip = correspondingPlacement(mapped, "front", centers.front, centers.back);
      expect(roundTrip.centerX).toBeCloseTo(t.centerX, 10);
      expect(roundTrip.centerY).toBeCloseTo(t.centerY, 10);
    }
  });

  it("preserves logical source order/styles and wraps, commits one command and edits copies independently in Both", () => {
    const c = controller();
    c.add("back", "crown");
    const [artId] = c.getSnapshot().selection.back;
    c.setSeamWrap(true);
    c.transforms("back", { [artId!]: base });
    const shape = c.addShape("back", "rectangle");
    c.select("back", [shape.id, artId!]);
    c.setView("both");
    const before = c.getSnapshot();
    expect(c.placeSelection("mirrorCopy", "x")).toBe(true);
    const mirrored = c.getSnapshot(),
      ids = mirrored.selection.back;
    expect(mirrored.undoCount).toBe(before.undoCount + 1);
    expect(mirrored.project.sides.back.layerOrder).toEqual([artId, shape.id, ...ids]);
    expect(mirrored.project.sides.back.objectsById[ids[0]!]!).toMatchObject({
      kind: "artwork",
      seamWrap: { sourceSide: "back" },
      transform: { centerX: 1774 - base.centerX },
    });
    c.history("undo");
    expect(c.getSnapshot().project.sides).toEqual(before.project.sides);
    c.history("redo");
    expect(c.getSnapshot().project.sides).toEqual(mirrored.project.sides);
    c.select("back", [shape.id, artId!]);
    expect(c.placeSelection("oppositeCopy")).toBe(true);
    const copied = c.getSnapshot(),
      copiedIds = copied.selection.front;
    expect(copied).toMatchObject({
      view: "both",
      activeSide: "front",
      undoCount: mirrored.undoCount + 1,
    });
    expect(copied.project.sides.back).toEqual(mirrored.project.sides.back);
    expect(copied.project.sides.front.layerOrder).toEqual(copiedIds);
    expect(copied.project.sides.front.objectsById[copiedIds[0]!]!).toMatchObject({
      kind: "artwork",
      seamWrap: { sourceSide: "front" },
      transform: { rotationDeg: base.rotationDeg, flipX: base.flipX },
    });
    expect(copied.project.sides.front.objectsById[copiedIds[1]!]!).toMatchObject({
      ...shape,
      id: copiedIds[1],
      transform: expect.objectContaining({ width: shape.transform.width }),
    });
    expect(copied.project.assets).toEqual(before.project.assets);
    c.remove();
    expect(c.getSnapshot().project.sides.back).toEqual(mirrored.project.sides.back);
    c.history("undo");
    expect(c.getSnapshot().project.sides.front).toEqual(copied.project.sides.front);
  });

  it("recovers offscreen artwork in one step and rejects mixed locked/hidden selections atomically", () => {
    const c = controller(),
      o = c.addShape("back", "rectangle"),
      second = c.addShape("back", "rectangle");
    c.transforms("back", { [o.id]: { ...base, centerX: -3000, centerY: -1500 } });
    c.select("back", [o.id]);
    const before = c.getSnapshot();
    c.centerSelection("both");
    expect(c.getSnapshot()).toMatchObject({
      undoCount: before.undoCount + 1,
      project: {
        sides: {
          back: {
            objectsById: {
              [o.id]: { transform: { centerX: 887, centerY: 442, rotationDeg: base.rotationDeg } },
            },
          },
        },
      },
    });
    c.history("undo");
    expect(c.getSnapshot().project.sides).toEqual(before.project.sides);
    c.select("back", [o.id, second.id]);
    c.flag(second.id, "locked");
    for (const state of ["locked", "hidden"]) {
      if (state === "hidden") {
        c.flag(second.id, "locked");
        c.flag(second.id, "visible");
      }
      const snapshot = c.getSnapshot();
      expect(c.placeSelection("mirror")).toBe(false);
      expect(c.placeSelection("mirrorCopy")).toBe(false);
      expect(c.placeSelection("oppositeCopy")).toBe(false);
      c.centerSelection("both");
      expect(c.getSnapshot()).toBe(snapshot);
    }
  });

  it("mirrors the complete selected layout on the vertical garment axis while retaining readable artwork", () => {
    const c = controller();
    const a = c.addSticker("front", "afterburn");
    const b = c.addShape("front", "ring");
    c.transforms("front", {
      [a.id]: { ...base, centerX: 540, centerY: 183, rotationDeg: -43 },
      [b.id]: { ...base, centerX: 633, centerY: 302, rotationDeg: 77, flipY: true },
    });
    c.select("front", [b.id, a.id]);
    const before = c.getSnapshot();
    expect(c.begin()).toBe(true);
    c.preview({ [a.id]: base, [b.id]: base });
    expect(c.placeSelection("mirror", "y", true)).toBe(true);
    const after = c.getSnapshot();
    expect(after.undoCount).toBe(before.undoCount + 1);
    expect(after.transient).toEqual({});
    for (const id of [a.id, b.id]) {
      const original = before.project.sides.front.objectsById[id]!;
      expect(after.project.sides.front.objectsById[id]).toEqual({
        ...original,
        transform: { ...original.transform, centerY: 886 - original.transform.centerY },
      });
    }
    expect(c.placeSelection("mirror", "y", true)).toBe(true);
    expect(c.getSnapshot().project.sides).toEqual(before.project.sides);
  });
});
