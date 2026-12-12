import type { Side } from "../types";
import { apply, objectToDocument, type Point } from "./coordinates";
import {
  currentWrapMapping,
  type DesignObject,
  type EditorProject,
  type Transform,
} from "./document";
import { projectContinuousEdges, projectRigidEdges } from "./rigid-edge-profile";
import { hasPartOnSide, vectorRegistration } from "./garment-parts";
import {
  projectEdges,
  sourceSurfaceArea,
  polygonArea,
  type EdgePatch,
  type EdgeFamily,
} from "./edge-profile";

// Pixel edges of the central torso component of the two original PNGs.
// See docs/spikes/hoodie-seam-preview.md for the alpha registration.
export const torsoBand = {
  top: 560,
  bottom: 760,
  depth: 128,
  front: { left: [581, 587], right: [1192, 1186] },
  back: { left: [586, 590], right: [1188, 1183] },
} as const;
export type SeamEdge = "left" | "right";
export const otherSide = (side: Side): Side => (side === "front" ? "back" : "front");
export function hasSeamRegistration(p: EditorProject) {
  return (
    p.garment.productId === "onyx-hoodie" &&
    p.garment.variantId === "hoodie-black" &&
    p.catalogRevision === "studio-preview-1" &&
    (["front", "back"] as const).every((side) => {
      const space = p.sides[side].space;
      return (
        space.unit === "preview-px" &&
        space.width === 1774 &&
        space.height === 887 &&
        space.mockup.id === "onyx-hoodie:hoodie-black:" + side &&
        space.mockup.revision ===
          (p.garment.registration === vectorRegistration ? vectorRegistration : p.catalogRevision)
      );
    })
  );
}
export function seamX(side: Side, edge: SeamEdge, y: number) {
  const [top, bottom] = torsoBand[side][edge];
  return top + ((bottom - top) * (y - torsoBand.top)) / (torsoBand.bottom - torsoBand.top);
}

// Intersect an ordered, convex polygon with a signed half-plane.
function clip(points: Point[], distance: (p: Point) => number): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length]!,
      b = points[i]!;
    const da = distance(a),
      db = distance(b);
    if (da < 0 !== db < 0) {
      const ratio = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
    }
    if (db >= 0) result.push(b);
  }
  return result;
}
export interface SeamFragment {
  sourceSide: Side;
  sourceEdge: EdgeFamily;
  object: DesignObject;
  transform: Transform;
  patches: EdgePatch[];
}
const corners = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [0.5, 0.5],
  [-0.5, 0.5],
] as const;
export function objectCorners(transform: Transform) {
  const matrix = objectToDocument(transform);
  return corners.map(([x, y]) => apply(matrix, { x, y }));
}
export function exceedsEdgeProfile(side: Side, transform: Transform, parts: SeamFragment[]) {
  const rect = objectCorners(transform);
  const transferred = parts.reduce(
    (total, f) =>
      total +
      f.patches.reduce(
        (a, p) => a + p.source.reduce((sum, poly) => sum + Math.abs(polygonArea(poly)), 0),
        0,
      ),
    0,
  );
  return (
    transform.width * transform.height - sourceSurfaceArea(side, rect) - transferred >
    Math.max(4, (transform.width + transform.height) * 0.35)
  );
}
export function artworkFragments(
  object: SeamFragment["object"],
  transform: Transform,
  side: Side,
): SeamFragment[] {
  if (!object.visible || object.seamWrap?.sourceSide !== side) return [];
  if (object.garmentPart && !hasPartOnSide(object.garmentPart, otherSide(side))) return [];
  const around = objectCorners(transform);
  if (object.seamWrap.mapping !== "black-hoodie-body-v1") {
    const groups =
      object.seamWrap.mapping === currentWrapMapping
        ? projectContinuousEdges(side, around, object.garmentPart)
        : (object.seamWrap.mapping === "black-hoodie-edges-v3" ? projectRigidEdges : projectEdges)(
            side,
            around,
          );
    return [...groups].map(([sourceEdge, patches]) => ({
      object,
      transform,
      sourceSide: side,
      sourceEdge,
      patches,
    }));
  }
  const band = clip(
    clip(around, (p) => p.y - torsoBand.top),
    (p) => torsoBand.bottom - p.y,
  );
  const fragments: SeamFragment[] = [];
  for (const edge of ["left", "right"] as const) {
    const outward = (p: Point) => (p.x - seamX(side, edge, p.y)) * (edge === "left" ? -1 : 1);
    const sourcePolygon = clip(clip(band, outward), (p) => torsoBand.depth - outward(p));
    const twiceArea = sourcePolygon.reduce((sum, p, i) => {
      const q = sourcePolygon[(i + 1) % sourcePolygon.length]!;
      return sum + p.x * q.y - p.y * q.x;
    }, 0);
    if (Math.abs(twiceArea) < 1e-7) continue;
    const target = otherSide(side),
      targetEdge = edge === "left" ? "right" : "left";
    const delta = (y: number) => seamX(target, targetEdge, y) - seamX(side, edge, y);
    const shear =
      (delta(torsoBand.bottom) - delta(torsoBand.top)) / (torsoBand.bottom - torsoBand.top);
    const offsetX = delta(torsoBand.top) - shear * torsoBand.top;
    const targetPolygon = sourcePolygon.map((p) => ({ x: p.x + offsetX + shear * p.y, y: p.y }));
    fragments.push({
      object,
      transform,
      sourceSide: side,
      sourceEdge: edge,
      patches: [
        {
          source: [sourcePolygon],
          target: [targetPolygon],
          skewX: shear,
          skewY: 0,
          x: offsetX,
          y: 0,
        },
      ],
    });
  }
  return fragments;
}
interface SideScene {
  outgoing: Map<string, SeamFragment[]>;
  incoming: SeamFragment[];
}
type Transient = Readonly<Record<string, Transform>>;
const committed: Transient = {};
// A drag publishes a fresh transient map on each frame. Neighboring wrapped
// layers can retain their clipped mesh while only the moving frame changes.
const objectMeshes = new WeakMap<
  SeamFragment["object"],
  { transform: Transform; parts: SeamFragment[] }
>();
// Both views and Layers share one projection per immutable document/gesture snapshot.
const scenes = new WeakMap<
  EditorProject,
  { transient: Transient; views: Record<Side, SideScene> }
>();
/** Only canonical objects contribute. Incoming fragments are painted under native layers. */
export function seamScene(project: EditorProject, side: Side, transient: Transient = committed) {
  const cached = scenes.get(project);
  if (cached?.transient === transient) return cached.views[side];
  const views: Record<Side, SideScene> = {
    front: { outgoing: new Map(), incoming: [] },
    back: { outgoing: new Map(), incoming: [] },
  };
  if (hasSeamRegistration(project)) {
    for (const source of ["front", "back"] as const) {
      const doc = project.sides[source];
      for (const id of doc.layerOrder) {
        const object = doc.objectsById[id]!;
        if (!object.seamWrap || !object.visible) continue;
        const transform = transient[id] ?? object.transform;
        const previous = objectMeshes.get(object);
        const parts =
          previous?.transform === transform
            ? previous.parts
            : artworkFragments(object, transform, source);
        if (parts !== previous?.parts) objectMeshes.set(object, { transform, parts });
        if (!parts.length) continue;
        views[source].outgoing.set(id, parts);
        views[otherSide(source)].incoming.push(...parts);
      }
    }
  }
  scenes.set(project, { transient, views });
  return views[side];
}
