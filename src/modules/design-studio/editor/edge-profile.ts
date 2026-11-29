import type { Side } from "../types";
import type { Point } from "./coordinates";
import profile from "./black-hoodie-edge-profile.json";

export type EdgeFamily = "left" | "right" | "top" | "bottom";
type Bounds = { left: number; right: number; top: number; bottom: number };
export interface EdgePatch {
  rotation?: number;
  x: number;
  y: number;
  skewX: number;
  skewY: number;
  source: Point[][];
  target: Point[][];
}
export type Cell = { points: Point[]; box: Bounds };
type Chart = {
  edge: EdgeFamily;
  x: number;
  y: number;
  skewX: number;
  skewY: number;
  cells: Cell[];
  box: Bounds;
};

export function bounds(points: Point[]): Bounds {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const p of points) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  return { left, right, top, bottom };
}
export function intersects(a: Bounds, b: Bounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}
export function decodeCells(encoded: string): Cell[] {
  const [coordinates, indices] = encoded.split("|");
  let x = 0,
    y = 0;
  const vertices = coordinates!.split(" ").map((pair) => {
    const [dx, dy] = pair.split(",");
    x += parseInt(dx!, 36);
    y += parseInt(dy!, 36);
    return { x: x / 10000, y: y / 10000 };
  });
  return indices!.split(" ").map((triangle) => {
    const points = triangle.split(",").map((i) => vertices[parseInt(i, 36)]!);
    return { points, box: bounds(points) };
  });
}
interface ViewProfile {
  charts: Chart[];
}
const profiles: Partial<Record<Side, ViewProfile>> = {};
function forSide(side: Side) {
  if (profiles[side]) return profiles[side]!;
  const { charts } = profile[side];
  const decoded = charts.map((raw) => {
    const [direction, slope, offset, encoded] = raw as [EdgeFamily, number, number, string];
    const horizontal = direction === "left" || direction === "right";
    const cells = decodeCells(encoded);
    return {
      edge: direction,
      cells,
      box: bounds(cells.flatMap((c) => c.points)),
      x: horizontal ? offset : 0,
      y: horizontal ? 0 : offset,
      skewX: horizontal ? slope : 0,
      skewY: horizontal ? 0 : slope,
    };
  });
  return (profiles[side] = { charts: decoded });
}
export function silhouetteOutline(side: Side) {
  return profile[side].outline;
}
export function polygonArea(points: Point[]) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}
export function rectIntersection(rect: Point[], box: Bounds, cell: Cell) {
  if (!intersects(box, cell.box)) return [];
  let points = cell.points;
  const winding = Math.sign(polygonArea(rect));
  for (let i = 0; i < rect.length && points.length > 0; i++) {
    const a = rect[i]!,
      b = rect[(i + 1) % rect.length]!;
    const distance = (p: Point) =>
      winding * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    const next: Point[] = [];
    let last = points[points.length - 1]!,
      dl = distance(last);
    for (const p of points) {
      const d = distance(p);
      if (dl < 0 !== d < 0) {
        const t = dl / (dl - d);
        next.push({ x: last.x + t * (p.x - last.x), y: last.y + t * (p.y - last.y) });
      }
      if (d >= 0) next.push(p);
      last = p;
      dl = d;
    }
    points = next;
  }
  return Math.abs(polygonArea(points)) > 0.0001 ? points : [];
}
export function projectEdges(side: Side, rect: Point[]) {
  const groups = new Map<EdgeFamily, EdgePatch[]>();
  const box = bounds(rect);
  for (const chart of forSide(side).charts) {
    if (!intersects(box, chart.box)) continue;
    const source: Point[][] = [];
    for (const cell of chart.cells) {
      const polygon = rectIntersection(rect, box, cell);
      if (polygon.length) source.push(polygon);
    }
    if (!source.length) continue;
    const { x, y, skewX, skewY } = chart;
    const target = source.map((poly) =>
      poly.map((p) => ({ x: p.x + x + skewX * p.y, y: p.y + y + skewY * p.x })),
    );
    const patches = groups.get(chart.edge) ?? [];
    patches.push({ x, y, skewX, skewY, source, target });
    groups.set(chart.edge, patches);
  }
  return groups;
}
const surfaces: Partial<Record<Side, Cell[]>> = {};
export function sourceSurfaceArea(side: Side, rect: Point[]) {
  const box = bounds(rect);
  const cells = (surfaces[side] ??= decodeCells(profile[side].surface));
  return cells.reduce(
    (total, c) => total + Math.abs(polygonArea(rectIntersection(rect, box, c))),
    0,
  );
}
