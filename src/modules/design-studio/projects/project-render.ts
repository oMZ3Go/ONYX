import { drawLiftedHood } from "../editor/hood-paint";
import { workingBack, workingHood, fitOpenedBack, type HoodView } from "../editor/hood-view";
import { vectorRegistration } from "../editor/garment-parts";
import { garmentPartClip } from "../editor/vector-hoodie";
import type { DesignObject } from "../editor/document";
import type { Side } from "../types";
import { OxError } from "./ox-zip";
import { archiveLimits, elementDirectory } from "./project-paths";
import { requiredResources } from "./project-resources";
import { ProjectPaint, registeredHeight, registeredWidth } from "./project-paint";
import type { ProjectContent } from "./project-types";

const sides = ["front", "back"] as const;
const thumbnailWidth = 384;
const maxElementEdge = 4096,
  maxElementPixels = 4_000_000;

async function canvas<T>(
  width: number,
  height: number,
  render: (ctx: CanvasRenderingContext2D) => Promise<T>,
) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  try {
    const ctx = element.getContext("2d");
    if (!ctx) throw new Error("Canvas rendering unavailable");
    return await render(ctx);
  } finally {
    element.width = element.height = 0;
  }
}
function encode(ctx: CanvasRenderingContext2D): Promise<Blob> {
  return new Promise((resolve, reject) =>
    ctx.canvas.toBlob((blob) => {
      if (blob?.type === "image/png") resolve(blob);
      else reject(new Error("Image encoding unavailable"));
    }, "image/png"),
  );
}
async function addHoodie(paint: ProjectPaint, ctx: CanvasRenderingContext2D, side: Side) {
  // Rasterize the registered SVG directly at the destination resolution. A Saved
  // thumbnail needs only 384 × 192 pixels, while exports keep the full native frame.
  const garment = await paint.garment(side, false, ctx.canvas.width, ctx.canvas.height);
  ctx.save();
  ctx.globalCompositeOperation = "destination-over";
  ctx.drawImage(garment, 0, 0, registeredWidth, registeredHeight);
  ctx.restore();
}

export async function renderThumbnails(
  content: ProjectContent,
  signal?: AbortSignal,
  unchanged?: Record<Side, Blob>,
): Promise<Record<Side, Blob>> {
  if (unchanged && unchanged.front.size && unchanged.back.size) {
    const valid = await Promise.all(
      sides.map(async (side) => {
        try {
          const image = await createImageBitmap(unchanged[side]);
          const matches = image.width === thumbnailWidth && image.height === thumbnailWidth / 2;
          image.close();
          return matches;
        } catch {
          return false;
        }
      }),
    );
    signal?.throwIfAborted();
    if (valid.every(Boolean)) return unchanged;
  }
  return renderProofs(content, signal, thumbnailWidth);
}

// Review and saved cards differ only in raster size. Both use the same
// registered artwork and destination-over garment composition as the archive.
export function renderReview(content: ProjectContent, signal: AbortSignal, paint: ProjectPaint) {
  return renderProofs(content, signal, registeredWidth, paint);
}

// On demand only. Working views are never saved as project thumbnails.
export async function inspectBack(
  content: ProjectContent,
  signal: AbortSignal,
  mode: Exclude<HoodView, "natural">,
) {
  const paint = new ProjectPaint(content, signal);
  try {
    return await canvas(registeredWidth, registeredHeight, async (ctx) => {
      const body = new Image();
      body.src = workingBack(content.project.garment.color);
      await body.decode();
      signal.throwIfAborted();
      if (mode === "unfold") {
        fitOpenedBack(ctx);
        const hood = new Image();
        hood.src = workingHood(content.project.garment.color);
        await hood.decode();
        drawLiftedHood(ctx, hood);
      }
      ctx.drawImage(body, 0, 0);
      await paint.side(ctx, "back", undefined, mode);
      signal.throwIfAborted();
      return encode(ctx);
    });
  } finally {
    paint.dispose();
  }
}

async function renderProofs(
  content: ProjectContent,
  signal: AbortSignal | undefined,
  width: number,
  shared?: ProjectPaint,
) {
  const paint = shared ?? new ProjectPaint(content, signal);
  const result = {} as Record<Side, Blob>;
  try {
    for (const side of sides) {
      result[side] = await canvas(width, width / 2, async (ctx) => {
        const scale = width / registeredWidth;
        ctx.scale(scale, scale);
        await paint.side(ctx, side);
        await addHoodie(paint, ctx, side);
        return encode(ctx);
      });
    }
    signal?.throwIfAborted();
    return result;
  } finally {
    if (!shared) paint.dispose();
  }
}

export function elementFrame(object: DesignObject) {
  const t = object.transform,
    radians = (Math.PI * t.rotationDeg) / 180;
  const c = Math.abs(Math.cos(radians)),
    s = Math.abs(Math.sin(radians));
  // Text and vector paint bounds include stroke, caps, decorations and shadow
  // padding in their local layout. Rotate the entire padded frame, then keep
  // one extra pixel on each edge for antialiasing.
  const halfWidth = (t.width * c + t.height * s) / 2;
  const halfHeight = (t.height * c + t.width * s) / 2;
  const x = Math.floor(t.centerX - halfWidth) - 1,
    y = Math.floor(t.centerY - halfHeight) - 1;
  const w = Math.ceil(t.centerX + halfWidth) + 1 - x,
    h = Math.ceil(t.centerY + halfHeight) + 1 - y;
  const pixelsPerUnit = Math.min(
    1,
    maxElementEdge / w,
    maxElementEdge / h,
    Math.sqrt(maxElementPixels / (w * h)),
  );
  return {
    origin: { x, y },
    pixelsPerUnit,
    width: Math.ceil(w * pixelsPerUnit),
    height: Math.ceil(h * pixelsPerUnit),
  };
}

/** Canonical preview-pixel exports, independent of the interactive renderer and its camera. */
export async function renderProjectFiles(
  content: ProjectContent,
  emit?: (message: string) => void,
  signal?: AbortSignal,
): Promise<Map<string, Blob>> {
  signal?.throwIfAborted();
  // Five side images plus design, manifest, registration and checksum documents.
  const resources = requiredResources(content);
  const vector = content.project.garment.registration === vectorRegistration;
  let entries = 9 + resources.length + content.originals.size + (vector ? 4 : 0);
  let hasVectorDefinitions = false;
  for (const side of sides)
    for (const object of Object.values(content.project.sides[side].objectsById)) {
      entries += object.seamWrap ? 4 : 2;
      if (object.kind === "shape" || object.kind === "sticker") hasVectorDefinitions = true;
    }
  if (entries + Number(hasVectorDefinitions) > archiveLimits.entries) throw new OxError("budget");
  const paint = new ProjectPaint(content, signal);
  const files = new Map<string, Blob>();
  let byteLength = Array.from(content.originals.values()).reduce(
    (sum, original) => sum + original.blob.size,
    resources.reduce((sum, path) => sum + (content.resources.get(path)?.size ?? 0), 0),
  );
  function store(path: string, blob: Blob) {
    signal?.throwIfAborted();
    byteLength += blob.size;
    if (byteLength > archiveLimits.bytes || blob.size > archiveLimits.entryBytes)
      throw new OxError("budget");
    files.set(path, blob);
    emit?.(path);
  }
  try {
    await canvas(2 * thumbnailWidth, thumbnailWidth / 2, async (thumbnail) => {
      for (const [index, side] of sides.entries()) {
        await canvas(registeredWidth, registeredHeight, async (ctx) => {
          if (vector) {
            ctx.drawImage(await paint.garment(side, false), 0, 0);
            store("garment/base/" + side + ".png", await encode(ctx));
            ctx.clearRect(0, 0, registeredWidth, registeredHeight);
            ctx.fillStyle = "white";
            ctx.fill(garmentPartClip(side));
            store("garment/masks/" + side + ".png", await encode(ctx));
            ctx.clearRect(0, 0, registeredWidth, registeredHeight);
          }
          await paint.side(ctx, side);
          store("artwork/" + side + ".png", await encode(ctx));
          await addHoodie(paint, ctx, side);
          store("previews/" + side + ".png", await encode(ctx));
          thumbnail.drawImage(
            ctx.canvas,
            index * thumbnailWidth,
            0,
            thumbnailWidth,
            thumbnailWidth / 2,
          );
        });
      }
      store("previews/thumbnail.png", await encode(thumbnail));
    });
    for (const side of sides) {
      const doc = content.project.sides[side];
      for (const [layerIndex, id] of doc.layerOrder.entries()) {
        signal?.throwIfAborted();
        const object = doc.objectsById[id]!;
        const directory = elementDirectory(id),
          frame = elementFrame(object);
        const source = { path: directory + "/rendered.png", ...frame };
        const isolated = await canvas(frame.width, frame.height, async (ctx) => {
          ctx.scale(frame.pixelsPerUnit, frame.pixelsPerUnit);
          ctx.translate(-frame.origin.x, -frame.origin.y);
          (await paint.painter(object))(ctx);
          return encode(ctx);
        });
        store(source.path, isolated);
        const contributions = object.seamWrap
          ? { front: directory + "/front.png", back: directory + "/back.png" }
          : null;
        if (contributions) {
          for (const target of sides) {
            const contribution = await canvas(registeredWidth, registeredHeight, async (ctx) => {
              await paint.side(ctx, target, id);
              return encode(ctx);
            });
            store(contributions[target], contribution);
          }
        }
        store(
          directory + "/element.json",
          new Blob([JSON.stringify({ object, side, layerIndex, source, contributions })], {
            type: "application/json",
          }),
        );
      }
    }
    return files;
  } finally {
    paint.dispose();
  }
}
