import type { Side } from "../types";
import type { GarmentPart, HoodieColor } from "./garment-parts";
import geometry from "./vector-hoodie-geometry.json";
import regions from "./hoodie-regions.json";

/** Canonical 1774 × 887 material boundaries, after fabric paint-order and aperture subtraction. */
export function garmentPartPath(side: Side, part?: GarmentPart) {
  const view = geometry[side];
  if (!part) return view.surface;
  if (part === "hood" || part === "torso-full") return regions[side][part].path;
  const parts: Partial<Record<GarmentPart, string>> = view.parts;
  return parts[part] ?? "";
}

export const garmentOutlinePath = (side: Side) => geometry[side].outline;

export function garmentPartVerticalBounds(side: Side, part: GarmentPart) {
  if (part === "hood" || part === "torso-full") return regions[side][part].bounds;
  const bounds: Partial<Record<GarmentPart, { top: number; bottom: number }>> =
    geometry[side].verticalBounds;
  return bounds[part];
}

/** Interior recovery point in the largest contiguous patch of this visible material. */
export function garmentPartAnchor(side: Side, part: GarmentPart) {
  if (part === "hood" || part === "torso-full") return regions[side][part].anchor;
  const anchors: Partial<Record<GarmentPart, { x: number; y: number }>> = geometry[side].anchors;
  const anchor = anchors[part];
  if (!anchor) throw new RangeError("The garment part is unavailable on this side");
  return anchor;
}

const paths = new Map<string, Path2D>();
export function garmentPartClip(side: Side, part?: GarmentPart) {
  const key = side + ":" + (part ?? "entire");
  let path = paths.get(key);
  if (!path) {
    path = new Path2D(garmentPartPath(side, part));
    paths.set(key, path);
  }
  return path;
}

const masks: Partial<Record<Side, string>> = {};
export function vectorMaskURL(side: Side) {
  return (masks[side] ??=
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1774 887"><path fill="white" d="' +
        garmentPartPath(side) +
        '"/></svg>',
    ));
}

export function vectorHoodieSrc(side: Side, color: HoodieColor) {
  const name = side === "front" ? "Front" : "Back";
  const tone = color === "black" ? "" : "-" + color;
  return "/images/design-studio/hoodies/vector/ONYX-Hoodie-" + name + tone + ".svg";
}
