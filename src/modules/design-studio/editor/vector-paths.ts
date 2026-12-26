import { stickerDefinition } from "./vector-catalog";
import { cornerRadii } from "./vector-model";
import type {
  ShapeGeometry,
  ShapeSpec,
  StickerSpec,
  VectorFill,
  VectorStroke,
  VectorShadow,
} from "./vector-model";
export interface VectorPath {
  readonly d: string;
  readonly fill: VectorFill | null;
  readonly stroke: VectorStroke | null;
}
export interface VectorDrawing {
  readonly box: readonly [number, number, number, number];
  readonly paths: readonly VectorPath[];
  readonly shadow?: VectorShadow;
}
const circle = (r: number) =>
  `M${50 - r} 50a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
function radial(points: number, innerRadius?: number) {
  const length = innerRadius === undefined ? points : points * 2;
  const vertices = Array.from({ length }, (_, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / length;
    const r = innerRadius !== undefined && i % 2 === 1 ? innerRadius : 1;
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  });
  const xs = vertices.map((p) => p.x),
    ys = vertices.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  return (
    vertices
      .map(
        (p, i) =>
          (i ? "L" : "M") + ((p.x - left) * 100) / width + " " + ((p.y - top) * 100) / height,
      )
      .join("") + "Z"
  );
}
export function shapePath(g: ShapeGeometry): string {
  switch (g.type) {
    case "rectangle":
    case "square":
    case "rounded-rectangle": {
      const [tl, tr, br, bl] = cornerRadii(g);
      if (!(tl || tr || br || bl)) return "M0 0H100V100H0Z";
      const arc = (r: number, x: number, y: number) => (r ? `A${r} ${r} 0 0 1 ${x} ${y}` : "");
      return `M${tl} 0H${100 - tr}${arc(tr, 100, tr)}V${100 - br}${arc(br, 100 - br, 100)}H${bl}${arc(bl, 0, 100 - bl)}V${tl}${arc(tl, tl, 0)}Z`;
    }
    case "circle":
    case "ellipse":
      return circle(50);
    case "triangle":
      return "M50 0 100 100H0Z";
    case "diamond":
      return "M50 0 100 50 50 100 0 50Z";
    case "pentagon":
      return radial(5);
    case "hexagon":
      return "M25 0H75L100 50 75 100H25L0 50Z";
    case "polygon":
      return radial(g.sides);
    case "star":
      return radial(g.points, g.innerRadius);
    case "heart":
      return "M50 100C43 91 0 67 0 30 0 0 29-12 50 15 71-12 100 0 100 30 100 66 58 91 50 100Z";
    case "line":
      return "M0 50H100";
    case "arrow": {
      const neck = (1 - g.headLength) * 100,
        top = (1 - g.shaftWidth) * 50;
      return `M0 ${top}H${neck}V0L100 50 ${neck} 100V${100 - top}H0Z`;
    }
    case "ring":
      return circle(50) + circle(50 - 100 * g.thickness);
  }
}
export function vectorDrawing(spec: ShapeSpec | StickerSpec): VectorDrawing {
  if (spec.kind === "sticker") {
    const def = stickerDefinition(spec.sticker.id),
      colors = def.mode === "fixed" ? def.palette : spec.colors;
    return {
      box: def.viewBox,
      paths: def.paths.map((path) => ({
        d: path.d,
        fill: { color: colors[path.color]!, opacity: 1 },
        stroke: null,
      })),
    };
  }
  const stroke = spec.stroke;
  // All ink fits inside the editable frame, including an acute capped miter or square line cap.
  const pad =
    stroke && stroke.alignment !== "inner"
      ? (stroke.alignment === "outer" ? 2 : 1) * stroke.width * (stroke.join === "miter" ? 1 : 0.5)
      : 0;
  const shade = spec.shadow && spec.shadow.opacity > 0 ? spec.shadow : undefined;
  const feather = 2 * (shade?.blur ?? 0),
    dx = shade?.offsetX ?? 0,
    dy = shade?.offsetY ?? 0;
  const left = pad + Math.max(0, feather - dx),
    top = pad + Math.max(0, feather - dy);
  return {
    box: [
      -left,
      -top,
      100 + left + pad + Math.max(0, feather + dx),
      100 + top + pad + Math.max(0, feather + dy),
    ],
    shadow: shade,
    paths: [{ d: shapePath(spec.geometry), fill: spec.fill, stroke }],
  };
}
export function strokeDash(stroke: VectorStroke): number[] {
  if (stroke.style === "dash") return [stroke.width * 3, stroke.width * 2];
  if (stroke.style === "dot") return [0, stroke.width * 2];
  return [];
}
