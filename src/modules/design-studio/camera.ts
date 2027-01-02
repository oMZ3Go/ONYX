export interface Camera {
  zoom: number;
  x: number;
  y: number;
}
export const initialCamera: Camera = { zoom: 100, x: 0, y: 0 };
export interface CameraGeometry {
  width: number;
  height: number;
  contentWidth: number;
  contentHeight: number;
  cloth?: { imageHeight: number; mockups: readonly { x: number; y: number; width: number }[] };
  minimum: number;
  maximum: number;
}
const clothSpans: [number, number, number, number][] = [
  [0.4, 0.6, 0.18, 0.96],
  [0.46, 0.54, 0.04, 0.22],
  [0.36, 0.64, 0.31, 0.64],
];
for (let i = 0; i < 32; i++) {
  const u = 0.032 + i * 0.0105,
    y = 0.758 - i * 0.012;
  clothSpans.push([u, u + 0.012, y - 0.055, y + 0.02], [0.988 - u, 1 - u, y - 0.055, y + 0.02]);
}
export function boundCamera(camera: Camera, g: CameraGeometry): Camera {
  const zoom = Math.min(g.maximum, Math.max(g.minimum, camera.zoom));
  const bound = (viewport: number, content: number) =>
    Math.max(
      0,
      (viewport + (content * zoom) / 100) / 2 -
        Math.min(44, viewport * 0.17, content * zoom * 0.002),
    );
  const x = bound(g.width, g.contentWidth),
    y = bound(g.height, g.contentHeight);
  const px = Math.max(-x, Math.min(x, camera.x)),
    py = Math.max(-y, Math.min(y, camera.y));
  // The actual 2D panels are much narrower than the template at the
  // shoulders. A rectangular bound alone admits fully transparent corners.
  if (!g.cloth || (Math.abs(px) < g.width * 0.25 && Math.abs(py) < g.height * 0.25))
    return { zoom, x: px, y: py };
  const scale = zoom / 100,
    inset = Math.min(32, g.width * 0.13, g.height * 0.13, g.cloth.imageHeight * scale * 0.14);
  let nearest = Infinity,
    dx = 0,
    dy = 0;
  for (const panel of g.cloth.mockups) {
    // Horizontal samples in normalized mockup coordinates. Each interior
    // span follows the torso, hood or one of the two sloped sleeves.
    for (const [u, v, a, b] of clothSpans) {
      const x0 = px + scale * (panel.x - g.contentWidth / 2 + panel.width * u);
      const x1 = px + scale * (panel.x - g.contentWidth / 2 + panel.width * v);
      const y0 = py + scale * (panel.y - g.contentHeight / 2 + g.cloth.imageHeight * a);
      const y1 = py + scale * (panel.y - g.contentHeight / 2 + g.cloth.imageHeight * b);
      const ex = Math.min(0, x1 + g.width / 2 - inset) + Math.max(0, x0 - g.width / 2 + inset);
      const ey = Math.min(0, y1 + g.height / 2 - inset) + Math.max(0, y0 - g.height / 2 + inset);
      const d = ex * ex + ey * ey;
      if (d < nearest) {
        nearest = d;
        dx = ex;
        dy = ey;
      }
      if (!d) return { zoom, x: px, y: py };
    }
  }
  return { zoom, x: px - dx, y: py - dy };
}
/** Anchor is in viewport CSS pixels relative to its center, never garment pixels. */
export function zoomAt(
  camera: Camera,
  zoom: number,
  anchor: { x: number; y: number },
  g: CameraGeometry,
): Camera {
  const next = Math.min(g.maximum, Math.max(g.minimum, zoom));
  const ratio = next / camera.zoom;
  return boundCamera(
    {
      zoom: next,
      x: anchor.x - (anchor.x - camera.x) * ratio,
      y: anchor.y - (anchor.y - camera.y) * ratio,
    },
    g,
  );
}

type Point = { x: number; y: number };
export function panFrom(start: Camera, origin: Point, current: Point, geometry: CameraGeometry) {
  return boundCamera(
    { ...start, x: start.x + current.x - origin.x, y: start.y + current.y - origin.y },
    geometry,
  );
}

// Both pointers are measured against one immutable camera. Sampling one finger
// more frequently than the other cannot compound scale or pan rounding.
export function pinchFrom(
  start: Camera,
  initial: readonly [Point, Point],
  current: readonly [Point, Point],
  viewportCenter: Point,
  geometry: CameraGeometry,
) {
  const midpoint = (p: readonly [Point, Point]) => ({
    x: (p[0].x + p[1].x) / 2,
    y: (p[0].y + p[1].y) / 2,
  });
  const length = (p: readonly [Point, Point]) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const a = midpoint(initial),
    b = midpoint(current),
    original = length(initial);
  const next = zoomAt(
    start,
    start.zoom * (original > 2 ? length(current) / original : 1),
    { x: a.x - viewportCenter.x, y: a.y - viewportCenter.y },
    geometry,
  );
  return boundCamera({ ...next, x: next.x + b.x - a.x, y: next.y + b.y - a.y }, geometry);
}
