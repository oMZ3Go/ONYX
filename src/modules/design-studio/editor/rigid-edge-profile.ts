import type { Side } from "../types";
import type { Point } from "./coordinates";
import {
  bounds,
  decodeCells,
  intersects,
  polygonArea,
  rectIntersection,
  type Cell,
  type EdgeFamily,
  type EdgePatch,
} from "./edge-profile";
import profile from "./black-hoodie-rigid-profile.json";
import continuation from "./black-hoodie-continuation-atlas.json";

// An uncut registered triangle is immutable across pointer frames. Retain its
// exact mapped vertices so unchanged neighboring cuts can be identified by reference.
function memoizedPoints(map: (p: Point) => Point) {
  const results = new WeakMap<Point[], Point[]>();
  return (points: Point[]) => {
    let next = results.get(points);
    if (!next) {
      next = points.map(map);
      results.set(points, next);
    }
    return next;
  };
}

function read(side: Side) {
  return profile[side].map((entry) => {
    const [name, edge, rotation, x, y, contact, encoded] = entry as [
      string,
      EdgeFamily,
      number,
      number,
      number,
      Array<[number, number]>,
      string[],
    ];
    const angle = (rotation * Math.PI) / 180;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const bands = encoded.map((mesh) => (mesh ? decodeCells(mesh) : []));
    return {
      name,
      edge,
      rotation,
      x,
      y,
      bands,
      contact: contact.map(([x, y]) => ({ x, y })),
      bounds: bounds(bands.flatMap((cells) => cells.flatMap((cell) => cell.points))),
      forward: memoizedPoints((p: Point) => ({
        x: x + c * p.x - s * p.y,
        y: y + s * p.x + c * p.y,
      })),
      inverse: memoizedPoints((p: Point) => ({
        x: c * (p.x - x) + s * (p.y - y),
        y: -s * (p.x - x) + c * (p.y - y),
      })),
    };
  });
}

type Chart = ReturnType<typeof read>[number];

function appendPatch(groups: Map<EdgeFamily, EdgePatch[]>, chart: Chart, target: Point[][]) {
  if (!target.length) return;
  const patch: EdgePatch = {
    x: chart.x,
    y: chart.y,
    rotation: chart.rotation,
    skewX: 0,
    skewY: 0,
    target,
    source: target.map((ring) => chart.inverse(ring)),
  };
  const family = groups.get(chart.edge) ?? [];
  family.push(patch);
  groups.set(chart.edge, family);
}

function touches(frame: Point[], contact: Point[]) {
  // Clip each finite seam segment against the four axes of the transformed object.
  const winding = Math.sign(polygonArea(frame));
  return contact.slice(1).some((end, i) => {
    const start = contact[i]!;
    let lo = 0,
      hi = 1;
    for (let j = 0; j < frame.length; j++) {
      const a = frame[j]!,
        b = frame[(j + 1) % frame.length]!;
      const d = (p: Point) => winding * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
      const u = d(start),
        v = d(end);
      if (u < 0 && v < 0) return false;
      if (u < 0) lo = Math.max(lo, u / (u - v));
      if (v < 0) hi = Math.min(hi, u / (u - v));
      if (hi < lo) return false;
    }
    return true;
  });
}

type Entry = { owner: number; cell: Cell; visited: number };
// A cache hit requires the complete ordered list of actual intersecting cutters.
// A moved boundary, new owner or newly occupied piece invalidates its own cut.
const cuts = new WeakMap<Point[], { neighbors: Point[][]; result: Point[][] }>();
class Occupied {
  // A polygon can occupy several tiles. Visit each candidate only once.
  private visit = 0;
  private tiles = new Map<string, Entry[]>();
  private keys(b: ReturnType<typeof bounds>) {
    const keys: string[] = [];
    for (let x = Math.floor(b.left / 96); x <= Math.floor(b.right / 96); x++)
      for (let y = Math.floor(b.top / 96); y <= Math.floor(b.bottom / 96); y++)
        keys.push(x + "," + y);
    return keys;
  }
  add(owner: number, points: Point[]) {
    const cell = { points, box: bounds(points) };
    const record = { owner, cell, visited: 0 };
    for (const key of this.keys(cell.box)) {
      const tile = this.tiles.get(key);
      if (tile) tile.push(record);
      else this.tiles.set(key, [record]);
    }
  }
  available(owner: number, polygon: Point[]) {
    const box = bounds(polygon);
    const nearby: Cell[] = [];
    const current = ++this.visit;
    for (const key of this.keys(box))
      for (const entry of this.tiles.get(key) ?? []) {
        if (entry.owner === owner || entry.visited === current) continue;
        entry.visited = current;
        if (intersects(box, entry.cell.box)) nearby.push(entry.cell);
      }
    if (!nearby.length) return [polygon];
    const old = cuts.get(polygon);
    if (
      old &&
      old.neighbors.length === nearby.length &&
      nearby.every((cell, i) => cell.points === old.neighbors[i])
    )
      return old.result;
    let available = [polygon];
    for (const cell of nearby) {
      available = available.flatMap((p) => subtract(p, cell));
      if (!available.length) break;
    }
    cuts.set(polygon, { neighbors: nearby.map((c) => c.points), result: available });
    return available;
  }
}
const charts: Partial<Record<Side, ReturnType<typeof read>>> = {};
const complete: Partial<Record<Side, Map<EdgeFamily, EdgePatch[]>>> = {};
const extent: Partial<Record<Side, Point[]>> = {};
function containsFrame(frame: Point[], points: Point[]) {
  const winding = Math.sign(polygonArea(frame));
  return frame.every((a, i) => {
    const b = frame[(i + 1) % frame.length]!;
    return points.every(
      (p) => winding * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) >= 0,
    );
  });
}

function cleanVertices(points: Point[]) {
  return points.filter((p, i) => {
    const prev = points[(i + points.length - 1) % points.length]!;
    return Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) > 1e-6;
  });
}

// Subtract a convex occupied region. Each returned piece remains convex, so
// the hit geometry and renderer can use the same polygons, including at a corner.
function subtract(polygon: Point[], occupied: Cell): Point[][] {
  const box = bounds(polygon);
  if (!intersects(box, occupied.box) || !rectIntersection(polygon, box, occupied).length)
    return [polygon];
  const outside: Point[][] = [];
  const winding = Math.sign(polygonArea(occupied.points));
  let inside = polygon;
  for (let i = 0; i < occupied.points.length && inside.length; i++) {
    const a = occupied.points[i]!,
      b = occupied.points[(i + 1) % occupied.points.length]!;
    const distance = (p: Point) =>
      winding * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    const retained: Point[] = [],
      removed: Point[] = [];
    let prev = inside[inside.length - 1]!,
      before = distance(prev);
    for (const point of inside) {
      const after = distance(point);
      if (before < 0 !== after < 0) {
        const t = before / (before - after);
        const cross = { x: prev.x + t * (point.x - prev.x), y: prev.y + t * (point.y - prev.y) };
        removed.push(cross);
        retained.push(cross);
      }
      (after < 0 ? removed : retained).push(point);
      prev = point;
      before = after;
    }
    if (Math.abs(polygonArea(removed)) > 0.0001) outside.push(cleanVertices(removed));
    inside = cleanVertices(retained);
  }
  return outside;
}

/** Each chart is an unfolded, rigid copy of its paired contact. Source
 * ownership is registered once. Only THIS object's actual fragments occupy
 * destination space, so an absent sleeve, torso or hem cannot steal pixels.
 */
export function projectRigidEdges(side: Side, frame: Point[]) {
  const groups = new Map<EdgeFamily, EdgePatch[]>();
  const frameBox = bounds(frame);
  const all = (charts[side] ??= read(side));
  const fullBox = (extent[side] ??= (() => {
    const b = bounds(
      all.flatMap((c) => [
        { x: c.bounds.left, y: c.bounds.top },
        { x: c.bounds.right, y: c.bounds.bottom },
      ]),
    );
    return [
      { x: b.left, y: b.top },
      { x: b.right, y: b.top },
      { x: b.right, y: b.bottom },
      { x: b.left, y: b.bottom },
    ];
  })());
  // Once a very large rotated frame contains every registered point, moving
  // its source changes only its paint transform. The partition is identical.
  const whole = containsFrame(frame, fullBox);
  if (whole && complete[side]) return complete[side]!;
  const candidates = all.filter((c) => intersects(frameBox, c.bounds));
  const crossing = candidates.filter((c) => touches(frame, c.contact));
  const active = crossing.length ? crossing : candidates;
  const parts = active.map(() => [] as Point[][]);
  const usedSource = new Occupied(),
    usedTarget = new Occupied();
  // First assign points nearest BOTH paired contacts. Then use the rest of
  // each native contact's exterior. Only genuinely crossed seams may take
  // neighboring unused area; nothing from another object reserves that space.
  for (let rank = 0; rank < (crossing.length ? 3 : 2); rank++) {
    for (const [id, chart] of active.entries()) {
      for (const cell of chart.bands[rank]!) {
        if (!intersects(frameBox, cell.box)) continue;
        const native = containsFrame(frame, cell.points)
          ? cell.points
          : cleanVertices(rectIntersection(frame, frameBox, cell));
        if (!native.length) continue;
        if (active.length === 1) {
          parts[id]!.push(chart.forward(native));
          continue;
        }
        const sources = rank === 2 ? usedSource.available(id, native) : [native];
        for (const source of sources) {
          const mapped = chart.forward(source);
          const accepted = rank === 0 ? [mapped] : usedTarget.available(id, mapped);
          for (const ring of accepted) {
            parts[id]!.push(ring);
            usedTarget.add(id, ring);
            usedSource.add(id, chart.inverse(ring));
          }
        }
      }
    }
  }
  for (const [id, chart] of active.entries()) {
    appendPatch(groups, chart, parts[id]!);
  }
  if (whole) complete[side] = groups;
  return groups;
}

// A source sample stays attached to one paired contact throughout a gesture.
// Candidate charts cannot claim or release another chart's source when an
// unrelated corner of the object's frame happens to touch a seam.
type AtlasEntry = [string, string, [number, string][]];
function unfoldedCharts(side: Side) {
  const atlas = continuation[side] as unknown as Record<string, AtlasEntry>;
  return (charts[side] ??= read(side)).map((chart) => {
    const [extra, runs, splits] = atlas[chart.name]!;
    const cells = [...chart.bands[1]!, ...(extra ? decodeCells(extra) : [])];
    const sets = new Map<number, Cell[]>([[0, [...chart.bands[0]!]]]);
    function include(mask: number, pieces: Cell[]) {
      const group = sets.get(mask);
      if (group) group.push(...pieces);
      else sets.set(mask, pieces);
    }
    let offset = 0;
    for (const run of runs.split(" ").filter(Boolean)) {
      const [mask, count] = run.split(",").map((value) => parseInt(value, 36));
      if (mask! >= 0) include(mask!, cells.slice(offset, offset + count!));
      offset += count!;
    }
    for (const [mask, encoded] of splits) include(mask, decodeCells(encoded));
    const regions = [...sets].map(([mask, pieces]) => ({
      pieces,
      covers: profile[side].flatMap((_, i) => (mask & (1 << i) ? [i] : [])),
    }));
    return { chart, regions };
  });
}
const unfolded: Partial<Record<Side, ReturnType<typeof unfoldedCharts>>> = {};
const fullContinuation: Partial<Record<Side, Map<EdgeFamily, EdgePatch[]>>> = {};
export function projectContinuousEdges(side: Side, frame: Point[]) {
  const groups = new Map<EdgeFamily, EdgePatch[]>();
  const box = bounds(frame);
  const all = (unfolded[side] ??= unfoldedCharts(side));
  const full = all.every(({ chart }) => {
    const b = chart.bounds;
    return containsFrame(frame, [
      { x: b.left, y: b.top },
      { x: b.right, y: b.top },
      { x: b.right, y: b.bottom },
      { x: b.left, y: b.bottom },
    ]);
  });
  if (full && fullContinuation[side]) return fullContinuation[side]!;
  // The authored target atlas already knows exactly which higher-priority
  // contacts can cover each region. Only their four moving frame edges can
  // change coverage. An absent sleeve cannot reserve a distant target pixel.
  const frames = all.map(({ chart }) => {
    const points = chart.forward(frame);
    return { points, box: bounds(points) };
  });
  for (const { chart, regions } of all) {
    if (!intersects(box, chart.bounds)) continue;
    const target: Point[][] = [];
    for (const { pieces, covers } of regions) {
      for (const cell of pieces) {
        if (!intersects(box, cell.box)) continue;
        const source = containsFrame(frame, cell.points)
          ? cell.points
          : rectIntersection(frame, box, cell);
        if (!source.length) continue;
        let visible = [chart.forward(source)];
        for (const id of covers) {
          const cut = frames[id]!;
          visible = visible.flatMap((ring) => {
            if (!intersects(bounds(ring), cut.box)) return [ring];
            if (containsFrame(cut.points, ring)) return [];
            return subtract(ring, cut);
          });
          if (!visible.length) break;
        }
        target.push(...visible);
      }
    }
    appendPatch(groups, chart, target);
  }
  if (full) fullContinuation[side] = groups;
  return groups;
}
