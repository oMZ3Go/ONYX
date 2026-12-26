import { isAlignment } from "./stroke";
import { shapeCatalog, stickerDefinition, stickerRevision, type ShapeType } from "./vector-catalog";
import type { DesignObject, WrapSetting } from "./document";
export type { ShapeType } from "./vector-catalog";

/** Source-local corners in clockwise order, starting at the upper left. */
export type CornerRadii = readonly [number, number, number, number];
export type RectangleGeometry = {
  readonly type: "rectangle" | "square" | "rounded-rectangle";
  readonly radius?: number;
  readonly corners?: CornerRadii;
};
export function isRectangle(g: ShapeGeometry): g is RectangleGeometry {
  return g.type === "rectangle" || g.type === "square" || g.type === "rounded-rectangle";
}
export function cornerRadii(g: RectangleGeometry): CornerRadii {
  const r = g.radius ?? 0;
  return g.corners ?? [r, r, r, r];
}
export function roundCorner(
  g: RectangleGeometry,
  index: number,
  radius: number,
): RectangleGeometry {
  if (radius === cornerRadii(g)[index]) return g;
  if (!g.corners) return { type: g.type, radius };
  const corners: [number, number, number, number] = [...g.corners];
  corners[index] = radius;
  return { type: g.type, corners };
}
export type ShapeGeometry =
  | {
      readonly type: Exclude<
        ShapeType,
        RectangleGeometry["type"] | "polygon" | "star" | "arrow" | "ring"
      >;
    }
  | RectangleGeometry
  | { readonly type: "polygon"; readonly sides: number }
  | { readonly type: "star"; readonly points: number; readonly innerRadius: number }
  | { readonly type: "arrow"; readonly headLength: number; readonly shaftWidth: number }
  | { readonly type: "ring"; readonly thickness: number };
export interface VectorFill {
  readonly color: string;
  readonly opacity: number;
}
export interface VectorStroke extends VectorFill {
  readonly alignment?: import("./stroke").StrokeAlignment;
  readonly width: number;
  readonly style: "solid" | "dash" | "dot";
  readonly cap: "round" | "butt" | "square";
  readonly join: "round" | "bevel" | "miter";
}
export interface ShapeSpec {
  readonly kind: "shape";
  readonly geometry: ShapeGeometry;
  readonly fill: VectorFill | null;
  readonly stroke: VectorStroke | null;
  readonly shadow: VectorShadow | null;
}
export interface VectorShadow extends VectorFill {
  readonly blur: number;
  readonly offsetX: number;
  readonly offsetY: number;
}
export interface StickerSpec {
  readonly kind: "sticker";
  readonly sticker: { readonly id: string; readonly revision: string };
  readonly colors: readonly string[];
}
type VectorBase = Pick<
  DesignObject,
  "id" | "name" | "locked" | "visible" | "opacity" | "transform"
> & { readonly seamWrap?: WrapSetting };
export type ShapeObject = ShapeSpec & VectorBase;
export type StickerObject = StickerSpec & VectorBase;
export type ShapePatch = Partial<Pick<ShapeSpec, "geometry" | "fill" | "stroke" | "shadow">>;
export const defaultStroke: VectorStroke = {
  color: "#182632",
  opacity: 1,
  width: 3,
  style: "solid",
  cap: "round",
  join: "round",
};
export const vectorLimits = {
  objects: 192,
  strokeWidth: 24,
  shadowBlur: 20,
  shadowOffset: 40,
  radius: [0, 50],
  sides: [3, 24],
  points: [3, 24],
  innerRadius: [0.1, 0.9],
  headLength: [0.12, 0.75],
  shaftWidth: [0.1, 0.85],
  thickness: [0.04, 0.48],
} as const;
export function defaultGeometry(type: ShapeType): ShapeGeometry {
  switch (type) {
    case "rounded-rectangle":
      return { type, radius: 16 };
    case "polygon":
      return { type, sides: 7 };
    case "star":
      return { type, points: 5, innerRadius: 0.45 };
    case "arrow":
      return { type, headLength: 0.38, shaftWidth: 0.4 };
    case "ring":
      return { type, thickness: 0.19 };
    default:
      return { type };
  }
}
export interface ShapeCreationPaint {
  ink?: string;
  outline?: boolean;
  alignment?: import("./stroke").StrokeAlignment;
}
export function defaultShape(
  type: ShapeType,
  { ink = "#a8d2e6", outline = false, alignment }: ShapeCreationPaint = {},
): ShapeSpec {
  if (!color(ink)) throw new Error("Invalid shape ink");
  return {
    kind: "shape",
    geometry: defaultGeometry(type),
    fill: type === "line" || outline ? null : { color: ink, opacity: 1 },
    stroke:
      type === "line" || outline
        ? {
            ...defaultStroke,
            ...(type !== "line" && alignment && { alignment }),
            color: ink,
            width: type === "line" ? 12 : defaultStroke.width,
          }
        : null,
    shadow: null,
  };
}
export function defaultSticker(id: string): StickerSpec {
  const definition = stickerDefinition(id);
  return {
    kind: "sticker",
    sticker: { id, revision: stickerRevision },
    colors: definition.mode === "fixed" ? [] : [...definition.palette],
  };
}
function fields(value: unknown, names: readonly string[]): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.keys(value).length === names.length &&
    names.every((k) => Object.hasOwn(value, k))
  );
}
function bounded(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}
const color = (v: unknown) => typeof v === "string" && /^#[a-f\d]{6}$/iu.test(v);
function validGeometry(value: unknown): value is ShapeGeometry {
  if (!value || typeof value !== "object" || !("type" in value)) return false;
  const entry = shapeCatalog.find((shape) => shape.type === value.type);
  if (!entry) return false;
  const defaults = defaultGeometry(entry.type);
  const data: unknown = value;
  if (isRectangle(defaults)) {
    if (fields(data, ["type", "radius"])) return bounded(data.radius, ...vectorLimits.radius);
    if (fields(data, ["type", "corners"]))
      return (
        Array.isArray(data.corners) &&
        data.corners.length === 4 &&
        Array.from(data.corners).every((r) => bounded(r, ...vectorLimits.radius))
      );
    return defaults.type !== "rounded-rectangle" && fields(data, ["type"]);
  }
  if (!fields(data, Object.keys(defaults))) return false;
  for (const field of Object.keys(defaults)) {
    if (field === "type") continue;
    const key = field as
      "radius" | "sides" | "points" | "innerRadius" | "headLength" | "shaftWidth" | "thickness";
    const [min, max] = vectorLimits[key];
    if (
      !bounded(data[key], min, max) ||
      ((key === "sides" || key === "points") && !Number.isInteger(data[key]))
    )
      return false;
  }
  return true;
}
export function validateShapeData(
  geometry: unknown,
  fill: unknown,
  stroke: unknown,
  shadow: unknown,
) {
  if (!validGeometry(geometry)) throw new Error("Invalid shape geometry");
  if (
    fill !== null &&
    (geometry.type === "line" ||
      !fields(fill, ["color", "opacity"]) ||
      !color(fill.color) ||
      !bounded(fill.opacity, 0, 1))
  )
    throw new Error("Invalid shape fill");
  if (
    stroke !== null &&
    (!fields(stroke, [
      "color",
      "opacity",
      "width",
      "style",
      "cap",
      "join",
      ...(Object.hasOwn(stroke as object, "alignment") ? ["alignment"] : []),
    ]) ||
      (Object.hasOwn(stroke, "alignment") &&
        (geometry.type === "line" || !isAlignment(stroke.alignment))) ||
      !color(stroke.color) ||
      !bounded(stroke.opacity, 0, 1) ||
      !bounded(stroke.width, 0, vectorLimits.strokeWidth) ||
      typeof stroke.style !== "string" ||
      !["solid", "dash", "dot"].includes(stroke.style) ||
      typeof stroke.cap !== "string" ||
      !["round", "butt", "square"].includes(stroke.cap) ||
      typeof stroke.join !== "string" ||
      !["round", "bevel", "miter"].includes(stroke.join))
  )
    throw new Error("Invalid shape stroke");
  if (
    shadow !== null &&
    (!fields(shadow, ["color", "opacity", "blur", "offsetX", "offsetY"]) ||
      !color(shadow.color) ||
      !bounded(shadow.opacity, 0, 1) ||
      !bounded(shadow.blur, 0, vectorLimits.shadowBlur) ||
      !bounded(shadow.offsetX, -vectorLimits.shadowOffset, vectorLimits.shadowOffset) ||
      !bounded(shadow.offsetY, -vectorLimits.shadowOffset, vectorLimits.shadowOffset))
  )
    throw new Error("Invalid shape shadow");
}
export function validateStickerData(ref: unknown, colors: unknown) {
  if (
    !fields(ref, ["id", "revision"]) ||
    typeof ref.id !== "string" ||
    ref.revision !== stickerRevision
  )
    throw new Error("Invalid sticker revision");
  const definition = stickerDefinition(ref.id);
  if (
    !Array.isArray(colors) ||
    colors.length !== (definition.mode === "fixed" ? 0 : definition.palette.length) ||
    !Array.from(colors).every(color)
  )
    throw new Error("Invalid sticker color regions");
}
