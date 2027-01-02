import type { Side } from "../types";
import { garmentPartClip } from "../editor/vector-hoodie";
import { vectorRegistration } from "../editor/garment-parts";
import { ProjectPaint, registeredHeight, registeredWidth } from "../projects/project-paint";
import type { ProjectContent } from "../projects/project-types";
import { seamScene } from "../editor/seam-mapping";

// ONYX3D05. Coordinates are physical observer-left to right, top to bottom,
// separately for the two 1774 x 887 templates. Wearer left is +X in world
// space, screen right when facing the chest, screen left facing the back.
// A Rest layer is painted once across both rear sleeve charts and the body.
export const charts = { front: "front", back: "back", hood: "back", rim: "front" } as const;
export type Chart = keyof typeof charts;
export const clothSide = (name: string): Side | undefined =>
  Object.hasOwn(charts, name) ? charts[name as Chart] : undefined;
export const isDetached = (name: string) => name === "hood" || name === "rim" || name === "lining";
export const hoodBox = { x: 650, y: 0, width: 474, height: 300 };
export function region(chart: Chart) {
  return chart === "hood" || chart === "rim"
    ? hoodBox
    : { x: 0, y: 0, width: registeredWidth, height: registeredHeight };
}
export async function renderChart(
  ctx: CanvasRenderingContext2D,
  paint: ProjectPaint,
  content: ProjectContent,
  chart: Chart,
  id?: string,
) {
  const side = charts[chart];
  const vector = content.project.garment.registration === vectorRegistration;
  ctx.save();
  if (vector && (chart === "hood" || chart === "rim")) ctx.clip(garmentPartClip(side, "hood"));
  if (vector && chart === "front") {
    const cut = new Path2D();
    cut.rect(0, 0, registeredWidth, registeredHeight);
    cut.addPath(garmentPartClip(side, "hood"));
    ctx.clip(cut, "evenodd");
  }
  await paint.side(ctx, side, id, chart === "back" ? "hidden" : "natural");
  ctx.restore();
}
export async function pickInk(
  content: ProjectContent,
  chart: Chart,
  x: number,
  y: number,
  signal: AbortSignal,
  samples: { x: number; y: number }[] = [{ x, y }],
) {
  const side = charts[chart],
    doc = content.project.sides[side];
  const paint = new ProjectPaint(content, signal);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 47;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const candidates = [
    ...doc.layerOrder.map((id) => ({ object: doc.objectsById[id]!, side })).reverse(),
    ...seamScene(content.project, side)
      .incoming.map(({ object }) => ({
        object,
        side: side === "front" ? ("back" as const) : ("front" as const),
      }))
      .reverse(),
  ];
  try {
    for (const { object, side: source } of candidates) {
      if (!object.visible) continue;
      ctx.resetTransform();
      ctx.clearRect(0, 0, 47, 47);
      ctx.translate(23.5 - x, 23.5 - y);
      await renderChart(ctx, paint, content, chart, object.id);
      const alpha = ctx.getImageData(0, 0, 47, 47).data;
      if (
        samples.some(
          (p) => alpha[4 * ((23 + Math.round(p.y - y)) * 47 + 23 + Math.round(p.x - x)) + 3]! > 6,
        )
      )
        return object.locked ? null : { id: object.id, side: source };
    }
  } finally {
    paint.dispose();
    canvas.width = canvas.height = 0;
  }
  return null;
}
