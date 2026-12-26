import { strokeDash, type VectorDrawing } from "./vector-paths";
import { drawIsolated } from "./composite-cache";

const paths = new Map<string, Path2D>();
function compiled(d: string) {
  let path = paths.get(d);
  if (!path) {
    path = new Path2D(d);
    if (paths.size >= 256) paths.delete(paths.keys().next().value!);
    paths.set(d, path);
  }
  return path;
}
function paint(
  ctx: CanvasRenderingContext2D,
  drawing: VectorDrawing,
  width: number,
  height: number,
) {
  const [x, y, w, h] = drawing.box;
  ctx.save();
  ctx.scale(width / w, height / h);
  ctx.translate(-x, -y);
  const alpha = ctx.globalAlpha;
  for (const path of drawing.paths) {
    const geometry = compiled(path.d);
    if (path.fill && path.fill.opacity > 0) {
      ctx.fillStyle = path.fill.color;
      ctx.globalAlpha = alpha * path.fill.opacity;
      ctx.fill(geometry, "evenodd");
    }
    const s = path.stroke;
    if (s && s.width > 0 && s.opacity > 0) {
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * s.opacity;
      ctx.save();
      const aligned = s.alignment && s.alignment !== "center";
      if (aligned) {
        const clip = new Path2D(geometry);
        if (s.alignment === "outer") clip.rect(x, y, w, h);
        ctx.clip(clip, "evenodd");
      }
      ctx.lineWidth = s.width * (aligned ? 2 : 1);
      ctx.lineCap = s.style === "dot" ? "round" : s.cap;
      ctx.lineJoin = s.join;
      ctx.miterLimit = 2;
      ctx.setLineDash(strokeDash(s));
      ctx.stroke(geometry);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** The same prepared drawing and cache identity feed the source and every registered projection. */
export function drawVector(
  ctx: CanvasRenderingContext2D,
  drawing: VectorDrawing,
  identity: string,
  width: number,
  height: number,
) {
  const multiple = drawing.paths.length > 1 || drawing.paths.some((p) => p.fill && p.stroke);
  const shade = drawing.shadow;
  const draw = (target: CanvasRenderingContext2D) => paint(target, drawing, width, height);
  if (!shade && (!multiple || ctx.globalAlpha === 1)) {
    draw(ctx);
    return;
  }
  const scaleX = width / drawing.box[2],
    scaleY = height / drawing.box[3];
  drawIsolated(
    ctx,
    identity,
    width,
    height,
    draw,
    shade
      ? {
          color:
            shade.color +
            Math.round(255 * shade.opacity)
              .toString(16)
              .padStart(2, "0"),
          blur: shade.blur * Math.min(scaleX, scaleY),
          offsetX: shade.offsetX * scaleX,
          offsetY: shade.offsetY * scaleY,
        }
      : undefined,
  );
}
