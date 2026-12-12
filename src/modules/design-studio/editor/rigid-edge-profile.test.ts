import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import type { Side } from "../types";
import type { Point } from "./coordinates";
import { EditorController } from "./controller";
import { polygonArea } from "./edge-profile";
import { migrateProject } from "./migration";
import { projectContinuousEdges, projectRigidEdges } from "./rigid-edge-profile";
import { parseEditorProject } from "./validation";
import { garmentPartPath } from "./vector-hoodie";

const quad = (x: number, y: number, w: number, h: number) =>
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map(([x, y]) => ({ x: x!, y: y! }));
const contains = (ring: Point[], { x, y }: Point) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
const alpha = (side: Side) =>
  sharp("public/images/design-studio/hoodies/hoodie-black-" + side + ".png")
    .extractChannel("alpha")
    .raw()
    .toBuffer();
const area = (rings: Point[][]) => rings.reduce((n, p) => n + Math.abs(polygonArea(p)), 0);

it("keeps all three front-only materials local even for a frame covering the entire atlas", () => {
  const frame = quad(-600, -700, 3200, 2400);
  for (const part of ["pocket", "hood-lining", "hood-crown"] as const)
    expect(projectContinuousEdges("front", frame, part).size).toBe(0);
});

for (const side of ["front", "back"] as const) {
  it(
    side +
      " continues named rims onto the same material with exclusive source and destination ownership",
    async () => {
      const target = side === "front" ? "back" : "front";
      for (const part of ["waistband", "hood-wearer-right", "hood-wearer-left", "hood"] as const) {
        const whole = quad(-100, -320, 1990, 1600);
        const groups = projectContinuousEdges(side, whole, part);
        const rims = groups.get(part === "waistband" ? "bottom" : "top")!;
        const material = await sharp(
          Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="1774" height="887"><path d="' +
              garmentPartPath(target, part) +
              '"/></svg>',
          ),
        )
          .extractChannel("alpha")
          .raw()
          .toBuffer();
        const patches = [...groups.values()].flat();
        let probes = 0;
        for (const piece of rims) {
          expect(area(piece.target)).toBeCloseTo(area(piece.source), 4);
          for (let j = 0; j < piece.target.length; j++) {
            const ring = piece.target[j]!;
            const c = ring.reduce(
              (a, p) => ({ x: a.x + p.x / ring.length, y: a.y + p.y / ring.length }),
              { x: 0, y: 0 },
            );
            if (!material[Math.floor(c.y) * 1774 + Math.floor(c.x)]) continue;
            const native = { x: piece.x - c.x, y: piece.y - piece.skewY * (piece.x - c.x) - c.y };
            expect(contains(piece.source[j]!, native)).toBe(true);
            const count = (which: "source" | "target", p: Point) =>
              patches.reduce(
                (n, other) => n + other[which].filter((r) => contains(r, p)).length,
                0,
              );
            expect(count("target", c)).toBe(1);
            expect(count("source", native)).toBe(1);
            probes++;
          }
        }
        expect(probes, part).toBeGreaterThan(0);
      }
    },
  );
}

for (const [version, project] of [
  ["v3", projectRigidEdges],
  ["v4", projectContinuousEdges],
] as const)
  for (const side of ["front", "back"] as const)
    describe(version + " " + side + " rigid continuation", () => {
      it("preserves distance, handedness and area for every physical contact; source and destination each assign one owner", async () => {
        const groups = project(side, quad(-700, -650, 3200, 2300));
        expect(new Set(groups.keys())).toEqual(new Set(["left", "right", "top", "bottom"]));
        const patches = [...groups.values()].flat();
        expect(patches).toHaveLength(12);
        const masks = await Promise.all([alpha(side), alpha(side === "front" ? "back" : "front")]);
        const sampled = [new Set<string>(), new Set<string>()];
        for (const p of patches) {
          expect(area(p.source)).toBeCloseTo(area(p.target), 4);
          for (const [i, ring] of p.source.entries()) {
            const next = p.target[i]!;
            expect(Math.sign(polygonArea(next))).toBe(Math.sign(polygonArea(ring)));
            for (let j = 1; j < ring.length; j++) {
              const a = ring[0]!,
                b = ring[j]!,
                c = next[0]!,
                d = next[j]!;
              expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(
                Math.hypot(d.x - c.x, d.y - c.y),
                6,
              );
            }
            for (const [view, poly] of [ring, next].entries()) {
              const xs = poly.map((v) => v.x),
                ys = poly.map((v) => v.y);
              // Offset probes from triangle borders; check against the unaltered PNG.
              for (
                let y = Math.ceil((Math.min(...ys) - 0.317) / 9) * 9 + 0.317;
                y < Math.max(...ys);
                y += 9
              )
                for (
                  let x = Math.ceil((Math.min(...xs) - 0.653) / 9) * 9 + 0.653;
                  x < Math.max(...xs);
                  x += 9
                ) {
                  if (!contains(poly, { x, y })) continue;
                  const key = Math.round(x) + "," + Math.round(y);
                  expect(sampled[view]!.has(key), "duplicate " + view + " " + key).toBe(false);
                  sampled[view]!.add(key);
                  // Native silhouette simplification has a 1.5px tolerance.
                  const alphas = [
                    [-2, 0],
                    [2, 0],
                    [0, -2],
                    [0, 2],
                    [0, 0],
                  ].map(([dx, dy]) => {
                    const u = Math.floor(x + dx!),
                      v = Math.floor(y + dy!);
                    return u < 0 || v < 0 || u >= 1774 || v >= 887
                      ? 0
                      : masks[view]![v * 1774 + u]!;
                  });
                  expect(
                    view === 0 ? Math.min(...alphas) < 128 : Math.max(...alphas) >= 128,
                    key,
                  ).toBe(true);
                }
            }
          }
        }
        expect(sampled[0]!.size).toBeGreaterThan(4000);
        expect(sampled[1]!.size).toBeGreaterThan(4000);
      });
      it("uses opposite sleeve contacts and never allocates detached strips on the other arm", () => {
        // Separately traced first/last alpha runs sampled every eight native rows;
        // the central 18–82% of sleeve arclength determines its tangent.
        const [angle, offsetX, offsetY] =
          side === "front"
            ? ([-111.16656, 1206.9354, 847.9049] as const)
            : ([-111.39846, 1196.0615, 838.2189] as const);
        const a = (angle * Math.PI) / 180;
        const samples =
          side === "front"
            ? [
                [355, 335],
                [305, 364],
                [325, 324],
              ]
            : [
                [388, 347],
                [345, 382],
                [360, 335],
              ];
        for (const [x, y] of samples) {
          const u = offsetX + Math.cos(a) * x! - Math.sin(a) * y!,
            v = offsetY + Math.sin(a) * x! + Math.cos(a) * y!;
          const groups = project(side, quad(x! - 0.1, y! - 0.1, 0.2, 0.2));
          const patches = [...groups.values()].flat();
          expect(patches, "sample " + x + "," + y).toHaveLength(1);
          const p = patches[0]!;
          expect(area(p.source)).toBeCloseTo(0.04, 4);
          const points = p.target.flat();
          expect(Math.abs(points[0]!.x - u!)).toBeLessThan(3.5);
          expect(Math.abs(points[0]!.y - v!)).toBeLessThan(3.5);
        }
        const sleeve = [...project(side, quad(285, 241, 220, 165)).values()].flat();
        for (const p of sleeve) for (const q of p.target.flat()) expect(q.x).toBeGreaterThan(1100);
        // This frame just touches the armpit with its lower right corner. A
        // round endpoint formerly sent a detached 100px stripe to mid-torso.
        const broad = [
          ...project(side, quad(280, 335 - (160 * 368) / 364, 320, (320 * 368) / 364)).values(),
        ].flat();
        for (const p of broad) for (const q of p.target.flat()) expect(q.x).toBeGreaterThan(1100);
      });
      it("partitions both hem corners and hood corners and reports no continuation from distant or interior frames", () => {
        for (const x of [620, 1140]) {
          const groups = project(side, quad(x - 100, 760, 200, 220));
          expect(groups.has(x < 887 ? "left" : "right")).toBe(true);
          expect(groups.has("bottom")).toBe(true);
        }
        for (const x of [725, 1045]) {
          const groups = project(side, quad(x - 88, -65, 176, 180));
          expect(groups.has("top")).toBe(true);
          expect(groups.has(x < 887 ? "left" : "right")).toBe(true);
        }
        expect(project(side, quad(750, 270, 100, 80)).size).toBe(0);
        expect(project(side, quad(-1200, -1400, 210, 240)).size).toBe(0);
      });
    });

for (const side of ["front", "back"] as const) {
  it(
    side +
      " gives deep flank samples one continuous physical receiver as the source frame loses edge contact",
    async () => {
      const [source, target] = await Promise.all([
        alpha(side),
        alpha(side === "front" ? "back" : "front"),
      ]);
      const sign = side === "front" ? 1 : -1;
      const boundary = (mask: Buffer, y: number, direction: number) => {
        let x = 887;
        while (mask[1774 * y + x]! >= 128) x += direction;
        return direction < 0 ? x + 1 : x;
      };
      const own = boundary(source, 650, sign),
        opposite = boundary(target, 650, -sign);
      const tangent = (mask: Buffer, direction: number) =>
        Math.atan2(200, boundary(mask, 750, direction) - boundary(mask, 550, direction));
      const angle = tangent(target, -sign) - tangent(source, sign);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      for (const dx of [-2, -1, 0, 1, 2]) {
        const cx = (side === "front" ? 1322 : 457) + dx,
          cy = side === "front" ? 714 : 719;
        const patches = [
          ...projectContinuousEdges(side, quad(cx - 130, cy - 115, 260, 230)).values(),
        ].flat();
        for (const depth of [37, 59, 79])
          for (const y of [670, 699, 720]) {
            const p = { x: own + sign * depth, y };
            const samples = patches.filter((patch) =>
              patch.source.some((ring) => contains(ring, p)),
            );
            expect(samples).toHaveLength(1);
            const patch = samples[0]!,
              r = (patch.rotation! * Math.PI) / 180;
            const q = {
              x: patch.x + Math.cos(r) * p.x - Math.sin(r) * p.y,
              y: patch.y + Math.sin(r) * p.x + Math.cos(r) * p.y,
            };
            // The independent physical ruler uses 200 native rows, while the
            // authored tangent spans ~250; allow two original silhouette pixels.
            expect(
              Math.hypot(
                q.x - (opposite + c * (p.x - own) - s * (y - 650)),
                q.y - (650 + s * (p.x - own) + c * (y - 650)),
              ),
            ).toBeLessThan(2);
          }
      }
    },
  );
}
it("round-trips the recorded legacy mapping and upgrades it only after an undoable user choice", () => {
  const initial = migrateProject(
    createProject(catalog.revision, "onyx-hoodie", "hoodie-black"),
    catalog,
    { id: "rigid", now: "2026-11-28T00:00:00.000Z" },
  );
  const creator = new EditorController(initial, catalog);
  creator.add("front", "crown");
  const saved = JSON.parse(JSON.stringify(creator.getSnapshot().project));
  const id = saved.sides.front.layerOrder[0];
  for (const mapping of [
    "black-hoodie-body-v1",
    "black-hoodie-edges-v2",
    "black-hoodie-edges-v3",
  ]) {
    saved.sides.front.objectsById[id].seamWrap = { mapping, sourceSide: "front" };
    const c = new EditorController(parseEditorProject(structuredClone(saved)), catalog);
    c.select("front", [id]);
    expect(c.getSnapshot().project).toEqual(saved);
    c.setSeamWrap(false);
    c.setSeamWrap(true);
    expect(c.getSnapshot().project.sides.front.objectsById[id]!.seamWrap?.mapping).toBe(
      "black-hoodie-edges-v4",
    );
    c.history("undo");
    c.history("undo");
    expect(c.getSnapshot().project.sides.front.objectsById[id]).toEqual(
      saved.sides.front.objectsById[id],
    );
  }
});
