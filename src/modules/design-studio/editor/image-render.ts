import { sourceBox, type ImageDraft, type ImageMask } from "./image-model";
import { shapePath } from "./vector-paths";

/** Reuse the Studio's 100-unit shape box for SVG, Konva and native export. */
export function maskPath(mask: ImageMask) {
  switch (mask.type) {
    case "custom":
      return "M" + mask.points.map(({ x, y }) => x * 100 + " " + y * 100).join("L") + "Z";
    case "rounded-rectangle":
      return shapePath({ type: mask.type, radius: 18 });
    case "star":
      return shapePath({ type: mask.type, points: 5, innerRadius: 0.48 });
    default:
      return shapePath({ type: mask.type });
  }
}

const paths = new WeakMap<ImageMask, Path2D>();
/** Caller has already applied garment projection, object rotation and flips.
 * The clip lives inside that transform. No per-layer backing canvas. */
export function drawEditedImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | ImageBitmap | HTMLCanvasElement,
  draft: ImageDraft,
  width: number,
  height: number,
) {
  const mask = draft.imageEdit.mask;
  const box = sourceBox(
    draft,
    "naturalWidth" in image ? { width: image.naturalWidth, height: image.naturalHeight } : image,
  );
  ctx.save();
  ctx.scale(width / 100, height / 100);
  if (mask.type !== "rectangle") {
    let path = paths.get(mask);
    if (!path) {
      path = new Path2D(maskPath(mask));
      paths.set(mask, path);
    }
    ctx.clip(path, "evenodd");
  }
  ctx.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, 100, 100);
  ctx.restore();
}
