import { hoodOffset, isHood, projectedParts, type HoodView } from "../editor/hood-view";
import { vectorRegistration } from "../editor/garment-parts";
import { garmentPartClip } from "../editor/vector-hoodie";
import { cottonMaterial, garmentMaterialSrc } from "../editor/garment-material";
import type { DesignObject } from "../editor/document";
import { resolveCatalogSource } from "../editor/catalog-assets";
import { registeredClip, sourceRemainderClip } from "../editor/seam-clips";
import { hasSeamRegistration, seamScene } from "../editor/seam-mapping";
import { loadTextFont, verifiedTextFont } from "../editor/text-fonts";
import { layoutText, drawText } from "../editor/text-layout";
import { textSettings } from "../editor/text-model";
import { textPaintScale } from "../editor/text-stretch";
import { vectorDrawing } from "../editor/vector-paths";
import { drawVector } from "../editor/vector-render";
import { drawEditedImage } from "../editor/image-render";
import type { Side } from "../types";
import { getProjectResource } from "./project-resources";
import type { ProjectContent } from "./project-types";
import fleeceResources from "./fleece-resources.json";
import cottonResources from "./cotton-resources.json";

type Context = CanvasRenderingContext2D;
type Painter = (ctx: Context) => void;
const maximumDecodedPixels = 12_000_000;
export const registeredWidth = 1774,
  registeredHeight = 887;

// Only the twelve immutable, installed cotton faces can enter this cache. Shared
// thumbnails occupy at most 12 × 384 × 192 × 4 bytes, no project artwork or blobs.
const installedThumbs = new Map<string, Promise<ImageBitmap>>();
function cottonThumbnail(content: ProjectContent, path: string) {
  const cached = installedThumbs.get(path);
  if (cached) return cached;
  const pending = getProjectResource(content, path)
    .then(async (file) => {
      if (file.type === "image/svg+xml") {
        const url = URL.createObjectURL(file);
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          if (img.naturalWidth !== registeredWidth || img.naturalHeight !== registeredHeight)
            throw new Error("Unregistered garment");
          const canvas = document.createElement("canvas");
          canvas.width = 384;
          canvas.height = 192;
          try {
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas unavailable");
            ctx.drawImage(img, 0, 0, 384, 192);
            return await createImageBitmap(canvas);
          } finally {
            canvas.width = canvas.height = 0;
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      const source = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      try {
        if (source.width !== registeredWidth || source.height !== registeredHeight)
          throw new Error("Unregistered cotton image");
        canvas.width = 384;
        canvas.height = 192;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas rendering unavailable");
        // Use the same image smoothing and scale as the registered thumbnail painter.
        ctx.scale(canvas.width / registeredWidth, canvas.height / registeredHeight);
        ctx.drawImage(source, 0, 0, registeredWidth, registeredHeight);
        return await createImageBitmap(canvas);
      } finally {
        source.close();
        canvas.width = canvas.height = 0;
      }
    })
    .catch((error: unknown) => {
      installedThumbs.delete(path);
      throw error;
    });
  installedThumbs.set(path, pending);
  return pending;
}

/** One export owns its decoded images. Eviction and disposal release native bitmap memory. */
export class ProjectPaint {
  private decoded = new Map<string, ImageBitmap>();
  private pixels = 0;
  constructor(
    private content: ProjectContent,
    private readonly signal?: AbortSignal,
    private readonly preview?: { id: string; canvas: HTMLCanvasElement },
  ) {
    if (!hasSeamRegistration(content.project)) throw new Error("Unsupported hoodie registration");
  }
  /** Reuse immutable decoded assets between frames of the same view. */
  update(content: ProjectContent) {
    if (!hasSeamRegistration(content.project)) throw new Error("Unsupported hoodie registration");
    if (
      content.project.id !== this.content.project.id ||
      content.resources !== this.content.resources ||
      [...this.decoded.keys()].some(
        (id) => this.content.originals.get(id)?.blob !== content.originals.get(id)?.blob,
      )
    )
      this.dispose();
    this.content = content;
  }
  dispose() {
    for (const image of this.decoded.values()) image.close();
    this.decoded.clear();
    this.pixels = 0;
  }
  private async bitmap(key: string, width: number, height: number, read: () => Promise<Blob>) {
    this.signal?.throwIfAborted();
    const cached = this.decoded.get(key);
    if (cached) {
      this.decoded.delete(key);
      this.decoded.set(key, cached);
      return cached;
    }
    const count = width * height;
    if (count > maximumDecodedPixels) throw new Error("Original exceeds image budget");
    while (this.decoded.size && this.pixels + count > maximumDecodedPixels) {
      const [oldKey, old] = this.decoded.entries().next().value!;
      this.pixels -= old.width * old.height;
      this.decoded.delete(oldKey);
      old.close();
    }
    const file = await read();
    let image: ImageBitmap;
    if (file.type === "image/svg+xml") {
      const url = URL.createObjectURL(file);
      try {
        const source = new Image();
        source.src = url;
        await source.decode();
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        try {
          const ctx = canvas.getContext("2d");
          if (
            !ctx ||
            source.naturalWidth !== registeredWidth ||
            source.naturalHeight !== registeredHeight
          )
            throw new Error("Invalid garment image");
          ctx.drawImage(source, 0, 0, width, height);
          image = await createImageBitmap(canvas);
        } finally {
          canvas.width = canvas.height = 0;
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    } else image = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (image.width !== width || image.height !== height || this.signal?.aborted) {
      image.close();
      this.signal?.throwIfAborted();
      throw new Error("Original image dimensions do not match the document");
    }
    this.decoded.set(key, image);
    this.pixels += count;
    return image;
  }
  async garment(side: Side, mask: boolean, width = registeredWidth, height = registeredHeight) {
    if (this.content.project.garment.registration === vectorRegistration && !mask) {
      const { garment } = this.content.project;
      const path = garmentMaterialSrc(side, garment);
      if (
        width === 384 &&
        height === 192 &&
        !this.content.resources.size &&
        (Object.hasOwn(cottonResources, path) || Object.hasOwn(fleeceResources, path))
      ) {
        this.signal?.throwIfAborted();
        // A cancelled save must not abort another snapshot waiting on the same dye.
        const preview = await cottonThumbnail(this.content, path);
        this.signal?.throwIfAborted();
        return preview;
      }
      if (garment.material === cottonMaterial)
        return this.bitmap(path, registeredWidth, registeredHeight, () =>
          getProjectResource(this.content, path, this.signal),
        );
      return this.bitmap(path + "@" + width + "x" + height, width, height, () =>
        getProjectResource(this.content, path, this.signal),
      );
    }
    const path =
      "/images/design-studio/hoodies/" +
      (mask ? "surfaces/" : "") +
      "hoodie-black-" +
      side +
      ".png";
    return this.bitmap(path, registeredWidth, registeredHeight, () =>
      getProjectResource(this.content, path, this.signal),
    );
  }
  private async localPainter(object: DesignObject): Promise<Painter> {
    const t = object.transform;
    if (object.kind === "text") {
      if (!verifiedTextFont(this.content.project, object.fontId))
        throw new Error("Unresolved document font");
      await loadTextFont(object.fontId, object.style, object.text, this.content.resources);
      const settings = textSettings(object),
        layout = layoutText(settings);
      const scale = textPaintScale(layout, settings, t);
      return (ctx) => {
        ctx.scale(scale.x, scale.y);
        ctx.translate(-layout.width / 2, -t.height / (2 * scale.y));
        drawText(ctx, settings, layout);
      };
    }
    if (object.kind === "shape" || object.kind === "sticker") {
      const drawing = vectorDrawing(object),
        key = JSON.stringify(["vector", drawing]);
      return (ctx) => {
        ctx.translate(-t.width / 2, -t.height / 2);
        drawVector(ctx, drawing, key, t.width, t.height);
      };
    }
    const asset = this.content.project.assets[object.assetId];
    if (!asset?.pixels) throw new Error("Missing image record");
    if (this.preview?.id === object.id) {
      const image = this.preview.canvas;
      const sx = image.width / asset.pixels.width,
        sy = image.height / asset.pixels.height;
      const crop = object.crop;
      const area = crop
        ? { x: crop.x * sx, y: crop.y * sy, width: crop.width * sx, height: crop.height * sy }
        : { x: 0, y: 0, width: image.width, height: image.height };
      const edit = object.imageEdit;
      return (ctx) => {
        ctx.translate(-t.width / 2, -t.height / 2);
        if (edit) drawEditedImage(ctx, image, { crop: area, imageEdit: edit }, t.width, t.height);
        else ctx.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, t.width, t.height);
      };
    }
    const image = await this.bitmap(asset.id, asset.pixels.width, asset.pixels.height, async () => {
      if (asset.source.kind === "catalog")
        return getProjectResource(this.content, resolveCatalogSource(asset), this.signal);
      const original = this.content.originals.get(asset.id);
      if (!original || original.blob.size !== asset.byteLength)
        throw new Error("Missing uploaded original");
      return original.blob;
    });
    if (object.crop && object.imageEdit) {
      const draft = { crop: object.crop, imageEdit: object.imageEdit };
      return (ctx) => {
        ctx.translate(-t.width / 2, -t.height / 2);
        drawEditedImage(ctx, image, draft, t.width, t.height);
      };
    }
    const crop = object.crop ?? { x: 0, y: 0, width: image.width, height: image.height };
    return (ctx) =>
      ctx.drawImage(
        image,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        -t.width / 2,
        -t.height / 2,
        t.width,
        t.height,
      );
  }
  async painter(object: DesignObject): Promise<Painter> {
    this.signal?.throwIfAborted();
    const paint = await this.localPainter(object),
      t = object.transform;
    this.signal?.throwIfAborted();
    return (ctx) => {
      ctx.save();
      ctx.translate(t.centerX, t.centerY);
      ctx.rotate((t.rotationDeg * Math.PI) / 180);
      ctx.scale(t.flipX ? -1 : 1, t.flipY ? -1 : 1);
      ctx.globalAlpha = object.opacity;
      paint(ctx);
      ctx.restore();
    };
  }
  /** Same bottom-to-top policy as the editable surface: transferred paint, then native layers. */
  async side(ctx: Context, side: Side, only?: string, mode: HoodView | "coverage" = "natural") {
    const project = this.content.project,
      doc = project.sides[side];
    const vector = project.garment.registration === vectorRegistration;
    ctx.save();
    const exposed = vector && side === "back" && mode !== "natural";
    const restrict = (part: DesignObject["garmentPart"]) => {
      if (!vector) return;
      if (exposed && mode !== "coverage") ctx.translate(0, hoodOffset(mode, part));
      if (part || exposed)
        ctx.clip(garmentPartClip(side, part, exposed && (mode !== "coverage" || !!part)));
    };
    if (vector && !exposed) ctx.clip(garmentPartClip(side));
    const { incoming, outgoing } = seamScene(project, side);
    for (const part of incoming) {
      if (only && part.object.id !== only) continue;
      if (exposed && mode === "hidden" && isHood(part.object.garmentPart)) continue;
      const draw = await this.painter(part.object);
      for (const patch of part.patches) {
        ctx.save();
        restrict(part.object.garmentPart);
        ctx.clip(registeredClip(ctx, patch));
        ctx.translate(patch.x, patch.y);
        if (patch.rotation) ctx.rotate((patch.rotation * Math.PI) / 180);
        ctx.transform(1, patch.skewY, patch.skewX, 1, 0, 0);
        draw(ctx);
        ctx.restore();
      }
    }
    for (const id of only ? [only] : doc.layerOrder) {
      const object = doc.objectsById[id];
      if (!object?.visible || (exposed && mode === "hidden" && isHood(object.garmentPart)))
        continue;
      const draw = await this.painter(object),
        parts = outgoing.get(id);
      const cuts =
        exposed && mode !== "coverage"
          ? projectedParts(mode, object.garmentPart, object.transform)
          : [object.garmentPart];
      for (const cut of cuts) {
        ctx.save();
        restrict(cut);
        if (parts) ctx.clip(sourceRemainderClip(parts), "evenodd");
        draw(ctx);
        ctx.restore();
      }
    }
    ctx.restore();
    if (vector) return;
    const mask = await this.garment(side, true);
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
    ctx.restore();
  }
}
