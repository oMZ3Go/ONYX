import { expect, it, describe } from "vitest";
import sharp from "sharp";
import { projectEdges, polygonArea, sourceSurfaceArea, type EdgeFamily } from "./edge-profile";
import { artworkFragments, exceedsEdgeProfile } from "./seam-mapping";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import { migrateProject } from "./migration";
import { parseEditorProject } from "./validation";
import { EditorController } from "./controller";
import type { DesignObject, Transform } from "./document";
import type { Side } from "../types";

const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const sample = async (side: Side) =>
  await sharp("public/images/design-studio/hoodies/hoodie-black-" + side + ".png")
    .extractChannel("alpha")
    .raw()
    .toBuffer();
function boundary(alpha: Buffer, axis: "x" | "y", fixed: number, near: number, sign: number) {
  const read = (coord: number) =>
    axis === "x" ? alpha[fixed * 1774 + coord] : alpha[coord * 1774 + fixed];
  let v = near;
  while (v >= 0 && v < (axis === "x" ? 1774 : 887) && (read(v) ?? 0) >= 128) v += sign;
  return sign < 0 ? v + 1 : v;
}
for (const side of ["front", "back"] as const)
  describe(side + " silhouette correspondence", () => {
    it("recovers four asymmetric source landmarks at the opposite alpha edge without reflection", async () => {
      const dest = side === "front" ? "back" : "front";
      const [a, b] = await Promise.all([sample(side), sample(dest)]);
      const tests: [EdgeFamily, number, number][] = [
        ["left", 550, 630],
        ["right", 1220, 630],
        ["top", 860, -34],
        ["bottom", 920, 916],
      ];
      for (const [edge, x, y] of tests) {
        const horizontal = edge === "left" || edge === "right",
          negative = edge === "left" || edge === "top";
        const groups = projectEdges(side, rect(x - 0.25, y - 0.25, 0.5, 0.5));
        expect([...groups.keys()]).toEqual([edge]);
        const patch = groups.get(edge)![0]!;
        const dx =
          boundary(
            b,
            horizontal ? "x" : "y",
            horizontal ? y : x,
            horizontal ? 887 : 360,
            negative ? 1 : -1,
          ) -
          boundary(
            a,
            horizontal ? "x" : "y",
            horizontal ? y : x,
            horizontal ? 887 : 360,
            negative ? -1 : 1,
          );
        const u = x + patch.x + y * patch.skewX,
          v = y + patch.y + x * patch.skewY;
        expect(Math.abs(u - (horizontal ? x + dx : x))).toBeLessThan(3.1);
        expect(Math.abs(v - (horizontal ? y : y + dx))).toBeLessThan(3.1);
        expect(b[Math.round(v) * 1774 + Math.round(u)]).toBeGreaterThanOrEqual(128);
        const area = [...groups.values()]
          .flat()
          .reduce(
            (s, p) => s + p.source.reduce((n, poly) => n + Math.abs(polygonArea(poly)), 0),
            0,
          );
        expect(area).toBeCloseTo(0.25, 4);
      }
    });
    it("pairs separate cuff runs and the sloped shoulder using their own native boundaries", async () => {
      const dest = side === "front" ? "back" : "front";
      const [source, target] = await Promise.all([sample(side), sample(dest)]);
      for (const [y, sourceNear, targetNear] of [
        [250, 887, 887],
        [560, 220, 1500],
      ] as const) {
        const start = boundary(source, "x", y, sourceNear, -1);
        const end = boundary(target, "x", y, targetNear, 1);
        const x = start - 4;
        const patches = projectEdges(side, rect(x - 0.1, y - 0.1, 0.2, 0.2));
        expect([...patches.keys()]).toEqual(["left"]);
        const patch = patches.get("left")![0]!;
        const u = x + patch.x + y * patch.skewX;
        expect(Math.abs(u - (end - 4))).toBeLessThan(3.1);
        expect(source[y * 1774 + x]).toBeLessThan(128);
        expect(target[y * 1774 + Math.round(u)]).toBeGreaterThanOrEqual(128);
      }
    });
    it("partitions the lower corner, reports over-capacity frames, and allocates at most one pass per family", () => {
      const make = (pose: Partial<Transform> = {}) => {
        const transform = {
          centerX: 685,
          centerY: 785,
          width: 380,
          height: 360,
          rotationDeg: 12,
          flipX: true,
          flipY: false,
          ...pose,
        };
        const object: Extract<DesignObject, { kind: "image" }> = {
          id: "upload",
          assetId: "local",
          kind: "image",
          name: "Asymmetric upload",
          visible: true,
          locked: false,
          opacity: 0.7,
          crop: { x: 0, y: 0, width: 97, height: 53 },
          transform,
          seamWrap: { mapping: "black-hoodie-edges-v2", sourceSide: side },
        };
        return { object, transform };
      };
      const { object, transform } = make();
      const parts = artworkFragments(object, transform, side);
      expect(parts.map((p) => p.sourceEdge)).toEqual(expect.arrayContaining(["left", "bottom"]));
      for (const p of parts) {
        expect(p.object).toBe(object);
        expect(p.transform).toBe(transform);
        for (const patch of p.patches) {
          expect(1 - patch.skewX * patch.skewY).toBe(1);
          patch.source.forEach((ring, i) => {
            expect(polygonArea(ring)).toBeCloseTo(polygonArea(patch.target[i]!), 5);
          });
        }
      }
      const big = make({ centerX: 887, centerY: 445, width: 8000, height: 5000 });
      const all = artworkFragments(big.object, big.transform, side);
      expect(new Set(all.map((p) => p.sourceEdge))).toEqual(
        new Set(["top", "bottom", "left", "right"]),
      );
      expect(all).toHaveLength(4);
      expect(exceedsEdgeProfile(side, big.transform, all)).toBe(true);
      expect(artworkFragments({ ...object, visible: false }, transform, side)).toEqual([]);
      expect(sourceSurfaceArea(side, rect(850, 320, 70, 50))).toBeCloseTo(3500, 3);
      expect(projectEdges(side, rect(850, 320, 70, 50)).size).toBe(0);
      expect(projectEdges(side, rect(850, -3500, 70, 50)).size).toBe(0);
    });
  });
it("keeps imported local-image crop and asset identity across toggling, history and v2 round trip", () => {
  const shell = migrateProject(
    createProject(catalog.revision, "onyx-hoodie", "hoodie-black"),
    catalog,
    { id: "seams", now: "2026-11-22T00:00:00.000Z" },
  );
  const seeded = new EditorController(shell, catalog);
  seeded.add("back", "crown");
  const p = JSON.parse(JSON.stringify(seeded.getSnapshot().project));
  const id = p.sides.back.layerOrder[0],
    o = p.sides.back.objectsById[id];
  const asset = p.assets[o.assetId];
  asset.source = { kind: "local" };
  delete o.rights;
  delete o.artwork;
  o.kind = "image";
  o.crop = { x: 4, y: 10, width: 80, height: 33 };
  const controller = new EditorController(parseEditorProject(p), catalog);
  controller.select("back", [id]);
  controller.setSeamWrap(true);
  const changed = controller.getSnapshot().project;
  expect(changed.sides.back.objectsById[id]).toEqual({
    ...o,
    seamWrap: { mapping: "black-hoodie-edges-v4", sourceSide: "back" },
  });
  expect(changed.sides.front.layerOrder).toEqual([]);
  expect(changed.assets).toEqual(p.assets);
  expect(parseEditorProject(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
  controller.history("undo");
  expect(controller.getSnapshot().project.sides.back.objectsById[id]).toEqual(o);
});
