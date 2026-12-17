import type { Point } from "./coordinates";

type Pixels = { readonly width: number; readonly height: number };
export type Crop = Pixels & Point;
export const imageMasks = [
  "rectangle",
  "rounded-rectangle",
  "circle",
  "ellipse",
  "triangle",
  "star",
  "heart",
  "hexagon",
] as const;
export type MaskType = (typeof imageMasks)[number];
export type ImageMask =
  | { readonly type: MaskType }
  | { readonly type: "custom"; readonly polygon?: true; readonly points: readonly Point[] };

/** crop is the editing window in upright original pixels at 1×. The focal
 * point is relative to the original. Mask vertices are relative to the crop.
 * Neither coordinate system knows the placement, garment, camera or DPR. */
export interface ImageEdit {
  readonly version: 1;
  readonly centerX: number;
  readonly centerY: number;
  readonly zoom: number;
  readonly mask: ImageMask;
}
export type ImageDraft = { readonly crop: Crop; readonly imageEdit: ImageEdit };
export const maxImageZoom = 8;
export const maxPoints = 512;
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
const unit = (n: number) => typeof n === "number" && n >= 0 && n <= 1;
export function originalDraft(
  size: Pixels,
  crop: Crop = { x: 0, y: 0, width: size.width, height: size.height },
): ImageDraft {
  return {
    crop,
    imageEdit: {
      version: 1,
      zoom: 1,
      mask: { type: "rectangle" },
      centerX: (crop.x + crop.width / 2) / size.width,
      centerY: (crop.y + crop.height / 2) / size.height,
    },
  };
}

export function sourceBox({ crop, imageEdit: edit }: ImageDraft, size: Pixels): Crop {
  const width = crop.width / edit.zoom,
    height = crop.height / edit.zoom;
  return {
    x: clamp(edit.centerX * size.width - width / 2, 0, size.width - width),
    y: clamp(edit.centerY * size.height - height / 2, 0, size.height - height),
    width,
    height,
  };
}

export function reframe(
  draft: ImageDraft,
  size: Pixels,
  patch: Partial<ImageEdit>,
  crop = draft.crop,
): ImageDraft {
  const next = { ...draft.imageEdit, ...patch };
  const zoom = clamp(next.zoom, 1, maxImageZoom);
  const halfX = crop.width / (2 * size.width * zoom),
    halfY = crop.height / (2 * size.height * zoom);
  return {
    crop,
    imageEdit: {
      ...next,
      zoom,
      centerX: clamp(
        next.centerX +
          (crop.x - draft.crop.x + (crop.width - draft.crop.width) / 2) / (zoom * size.width),
        halfX,
        1 - halfX,
      ),
      centerY: clamp(
        next.centerY +
          (crop.y - draft.crop.y + (crop.height - draft.crop.height) / 2) / (zoom * size.height),
        halfY,
        1 - halfY,
      ),
    },
  };
}

export function fitRatio(size: Pixels, ratio: number) {
  const width = Math.min(size.width, size.height * ratio);
  const height = Math.min(size.height, width / ratio);
  return { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height };
}

export const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type CropHandle = (typeof handles)[number];
/** Keep the opposite corner (or edge midpoint) anchored. */
export function resizeCrop(
  crop: Crop,
  size: Pixels,
  handle: CropHandle,
  delta: Point,
  ratio: number | null,
): Crop {
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  const ax = crop.x + ((1 - sx) * crop.width) / 2;
  const ay = crop.y + ((1 - sy) * crop.height) / 2;
  const mx = sx === 1 ? size.width - ax : sx === -1 ? ax : Math.min(ax, size.width - ax) * 2;
  const my = sy === 1 ? size.height - ay : sy === -1 ? ay : Math.min(ay, size.height - ay) * 2;
  const dx = sx * delta.x,
    dy = sy * delta.y;
  let w = crop.width + dx,
    h = crop.height + dy;
  // Maintain usable handles on a phone, even on a small cropped image.
  const minimum = Math.min(size.width, size.height) * 0.12;
  if (ratio) {
    const change = !sx ? dy * ratio : !sy ? dx : ((dx * ratio + dy) * ratio) / (1 + ratio * ratio);
    const max = Math.min(mx, my * ratio);
    w = clamp(crop.width + change, Math.min(max, minimum * Math.max(1, ratio)), max);
    h = w / ratio;
  } else {
    w = clamp(w, Math.min(mx, minimum), mx);
    h = clamp(h, Math.min(my, minimum), my);
  }
  const x = Math.max(0, ax - ((1 - sx) * w) / 2),
    y = Math.max(0, ay - ((1 - sy) * h) / 2);
  return { x, y, width: Math.min(w, size.width - x), height: Math.min(h, size.height - y) };
}

function usable(points: readonly Point[]) {
  if (points.length < 3) return false;
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    if (!a || !b || !unit(a.x) || !unit(a.y) || Object.keys(a).length !== 2) return false;
    twiceArea += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twiceArea) >= 0.0004;
}

/** Preserve the exact tap order. The closing edge is implicit (SVG Z). */
export function finishPolygon(points: readonly Point[]): ImageMask | null {
  if (
    points.length > maxPoints ||
    !usable(points) ||
    new Set(points.map((p) => p.x + "," + p.y)).size !== points.length
  )
    return null;
  return { type: "custom", polygon: true, points };
}
/** Iterative Ramer-Douglas-Peucker. Tight normalized tolerance for normal
 * strokes and a strict bound for pathological input, without recursive calls. */
export function finishLasso(points: readonly Point[]): ImageMask | null {
  if (!usable(points)) return null;
  let tolerance = 0.00035;
  for (;;) {
    const keep = new Set([0, points.length - 1]);
    const stack: [number, number][] = [[0, points.length - 1]];
    while (stack.length && keep.size <= maxPoints) {
      const [first, last] = stack.pop()!,
        a = points[first]!,
        b = points[last]!;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        length = dx * dx + dy * dy;
      let split = 0,
        farthest = tolerance * tolerance;
      for (let i = first + 1; i < last; i++) {
        const x = points[i]!.x - a.x,
          y = points[i]!.y - a.y;
        const t = length ? clamp((x * dx + y * dy) / length, 0, 1) : 0;
        const distance = (x - t * dx) ** 2 + (y - t * dy) ** 2;
        if (distance > farthest) {
          split = i;
          farthest = distance;
        }
      }
      if (split) {
        keep.add(split);
        stack.push([first, split], [split, last]);
      }
    }
    if (keep.size <= maxPoints) {
      const reduced = points.filter((_, i) => keep.has(i));
      return usable(reduced) ? { type: "custom", points: reduced } : null;
    }
    tolerance *= 2;
  }
}

/** Only authored geometry. Never accept executable SVG, URL or unbounded path data. */
export function validImageEdit(value: unknown, crop: Pixels, size: Pixels) {
  const e = value as ImageEdit;
  if (
    !e ||
    Object.keys(e).length !== 5 ||
    e.version !== 1 ||
    !unit(e.centerX) ||
    !unit(e.centerY) ||
    typeof e.zoom !== "number" ||
    !(e.zoom >= 1 && e.zoom <= maxImageZoom) ||
    !e.mask
  )
    return false;
  const halfX = crop.width / (2 * size.width * e.zoom),
    halfY = crop.height / (2 * size.height * e.zoom);
  if (
    Math.abs(e.centerX - 0.5) + halfX > 0.5 + Number.EPSILON ||
    Math.abs(e.centerY - 0.5) + halfY > 0.5 + Number.EPSILON
  )
    return false;
  if (e.mask.type === "custom" && Object.hasOwn(e.mask, "polygon"))
    return (
      Object.keys(e.mask).length === 3 &&
      e.mask.polygon === true &&
      Array.isArray(e.mask.points) &&
      !!finishPolygon(e.mask.points)
    );
  if (e.mask.type === "custom")
    return (
      Object.keys(e.mask).length === 2 &&
      Array.isArray(e.mask.points) &&
      e.mask.points.length <= maxPoints &&
      usable(e.mask.points)
    );
  return Object.keys(e.mask).length === 1 && imageMasks.includes(e.mask.type);
}
