import cuts from "./hood-body.json";
import type { Side } from "../types";
import type { EditorProject, Transform } from "./document";
import { logicalRegion, vectorRegistration, type GarmentPart } from "./garment-parts";

export type HoodView = "natural" | "unfold" | "hidden";
// A V5 workspace can still reference the former working view. Never migrate
// its canonical artwork, including marks outside the resting silhouette.
export const hoodVisibility = (stored: HoodView): "natural" | "hidden" =>
  stored === "hidden" ? "hidden" : "natural";
export const hoodLift = cuts.lift;
export const isHood = (part?: GarmentPart) => !!part && logicalRegion(part) === "hood";
export const hoodOffset = (view: HoodView, part?: GarmentPart) =>
  view === "unfold" && isHood(part) ? -hoodLift : 0;
export function hoodViewFor(
  { project, hoodView }: { project: EditorProject; hoodView: HoodView },
  side: Side,
): HoodView {
  return side === "back" && project.garment.registration === vectorRegistration
    ? hoodVisibility(hoodView)
    : "natural";
}
export function hoodTarget(side: Side, project: EditorProject) {
  if (side !== "back" || project.garment.registration !== vectorRegistration) return undefined;
  return "torso-full";
}
export function workingHood(color: EditorProject["garment"]["color"]) {
  return "/images/design-studio/hoodies/hood-workspace/open-" + (color ?? "black") + ".svg";
}
export function workingBack(color: EditorProject["garment"]["color"]) {
  return "/images/design-studio/hoodies/hood-workspace/back-" + (color ?? "black") + ".svg";
}
export function shiftTransform(t: Transform, offset: number) {
  return offset ? { ...t, centerY: t.centerY + offset } : t;
}
export const hoodScale = 887 / (887 + hoodLift);
// Keep the full opened cut within a 2:1 Review frame.
export function fitOpenedBack(ctx: CanvasRenderingContext2D) {
  ctx.translate(887 * (1 - hoodScale), hoodLift * hoodScale);
  ctx.scale(hoodScale, hoodScale);
}
// A single whole-garment layer can span a seam. Project its existing ink on
// each exposed cut while retaining a single source, transform and layer ID.
export function projectedParts(
  view: HoodView,
  part: GarmentPart | undefined,
  t: Transform,
): readonly (GarmentPart | undefined)[] {
  if (view === "hidden" && isHood(part)) return [];
  if (view === "unfold" && !part) {
    const radius = Math.hypot(t.width, t.height) / 2;
    if (t.centerY - radius < 282 && Math.abs(t.centerX - 887) < radius + 204)
      return [undefined, "hood"];
  }
  return [part];
}
// A transfer maps the layer centre into the destination's safe interior.
// Preserve the original axes, mirrors and angle. Only downscale if needed.
export function transferPlacement(t: Transform, hood: boolean) {
  const angle = (t.rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle));
  const w = c * t.width + s * t.height,
    h = s * t.width + c * t.height;
  const width = hood ? 310 : 464,
    height = hood ? 206 : 570;
  const scale = Math.min(1, width / w, height / h);
  const nx = Math.max(-1, Math.min(1, (t.centerX - 887) / (hood ? 232 : 155)));
  const ny = Math.max(-1, Math.min(1, (t.centerY - (hood ? 476 : 166)) / (hood ? 285 : 103)));
  return {
    ...t,
    width: t.width * scale,
    height: t.height * scale,
    centerX: 887 + (nx * (width - w * scale)) / 2,
    centerY: (hood ? 166 : 476) + (ny * (height - h * scale)) / 2,
  };
}
