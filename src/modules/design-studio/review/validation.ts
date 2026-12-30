import { catalogAsset, resolvePlacementProduct } from "../editor/catalog-assets";
import type { DesignObject, SideDocument } from "../editor/document";
import { hasPartOnSide, vectorRegistration } from "../editor/garment-parts";
import { validImageEdit } from "../editor/image-model";
import { hasSeamRegistration, otherSide } from "../editor/seam-mapping";
import { verifiedTextFont } from "../editor/text-fonts";
import { uploadPolicy } from "../editor/upload-policy";
import { documentLimits, parseEditorProject } from "../editor/validation";
import { isMaster, masterLimits } from "../pixels/png";
import { ProjectPaint, registeredHeight, registeredWidth } from "../projects/project-paint";
import { elementFrame } from "../projects/project-render";
import type { ProjectContent } from "../projects/project-types";
import type { Side, StudioCatalog } from "../types";

export interface ReviewIssue {
  level: "warning" | "error";
  code: "asset" | "font" | "part" | "mask" | "reference" | "clipped";
  side?: Side;
  id?: string;
}

function visibleSide(doc: SideDocument) {
  if (doc.layerOrder.length > documentLimits.objectsPerSide) throw new Error("Too many layers");
  const hidden = new Set(
    Object.entries(doc.objectsById)
      .filter(([, o]) => o.visible === false || o.opacity === 0)
      .map(([id]) => id),
  );
  if (!hidden.size) return doc;
  return {
    space: doc.space,
    objectsById: Object.fromEntries(
      Object.entries(doc.objectsById).filter(([id]) => !hidden.has(id)),
    ),
    layerOrder: doc.layerOrder.filter((id) => !hidden.has(id)),
  };
}

function layerIssue(
  { project, originals }: ProjectContent,
  catalog: StudioCatalog,
  side: Side,
  object: DesignObject,
): ReviewIssue["code"] | undefined {
  if (
    object.garmentPart !== undefined &&
    (project.garment.registration !== vectorRegistration ||
      !hasPartOnSide(object.garmentPart, side) ||
      (object.seamWrap && !hasPartOnSide(object.garmentPart, otherSide(side))))
  )
    return "part";
  if (object.kind === "text" && !verifiedTextFont(project, object.fontId)) return "font";
  if ((object.kind === "image" || object.kind === "artwork") && object.sourceAssetId) {
    const master = project.assets[object.assetId];
    const stored = originals.get(object.assetId);
    if (
      !master?.pixels ||
      master.source.kind !== "local" ||
      master.mime !== "image/png" ||
      object.assetId !== "master-" + master.sha256 ||
      master.byteLength > masterLimits.fileBytes ||
      stored?.listed !== false ||
      stored.blob.size !== master.byteLength
    )
      return "asset";
  }
  if (object.kind === "image") {
    const source = object.sourceAssetId ?? object.assetId;
    const asset = project.assets[source];
    if (
      !asset?.pixels ||
      asset.source.kind !== "local" ||
      source !== "local-" + asset.sha256 ||
      asset.byteLength > uploadPolicy.fileBytes ||
      originals.get(source)?.blob.size !== asset.byteLength
    )
      return "asset";
    if (
      object.imageEdit !== undefined &&
      !validImageEdit(object.imageEdit, object.crop, asset.pixels)
    )
      return "mask";
  }
  if (object.kind === "artwork") {
    try {
      const { asset } = catalogAsset(project, catalog, object.artwork.id);
      const source = object.sourceAssetId ?? object.assetId;
      const actual = project.assets[source];
      if (
        object.imageEdit &&
        (!object.crop ||
          !asset.pixels ||
          !validImageEdit(object.imageEdit, object.crop, asset.pixels))
      )
        return "mask";
      if (
        object.artwork.revision !== project.catalogRevision ||
        source !== asset.id ||
        actual?.source.kind !== "catalog" ||
        actual.source.ref.id !== object.artwork.id ||
        actual.source.ref.revision !== project.catalogRevision ||
        actual.sha256 !== asset.sha256
      )
        return "reference";
    } catch {
      return "reference";
    }
  }
}

// Test isolated paint after all garment, part, image and seam clips. The native
// frame includes text shadows and strokes. A transferred patch can land anywhere.
function hasInk(ctx: CanvasRenderingContext2D, native?: DesignObject) {
  const frame = native && elementFrame(native);
  const x = frame ? Math.max(0, frame.origin.x) : 0;
  const y = frame ? Math.max(0, frame.origin.y) : 0;
  const endX = frame
    ? Math.min(registeredWidth, frame.origin.x + frame.width / frame.pixelsPerUnit)
    : registeredWidth;
  const endY = frame
    ? Math.min(registeredHeight, frame.origin.y + frame.height / frame.pixelsPerUnit)
    : registeredHeight;
  if (x >= endX || y >= endY) return false;
  // A single surviving pixel is enough. Never allocate a full readback per layer.
  for (let row = y; row < endY; row += 32) {
    const { data } = ctx.getImageData(
      x,
      row,
      Math.ceil(endX - x),
      Math.min(32, Math.ceil(endY - row)),
    );
    for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
  }
  return false;
}

export async function validateReview(
  content: ProjectContent,
  catalog: StudioCatalog,
  signal: AbortSignal,
  paint?: ProjectPaint,
  onInk?: (face: Side, incoming: boolean, part?: DesignObject["garmentPart"]) => void,
): Promise<ReviewIssue[]> {
  signal.throwIfAborted();
  const { project } = content;
  const issues: ReviewIssue[] = [];
  const layers: { side: Side; object: DesignObject }[] = [];
  try {
    resolvePlacementProduct(project, catalog);
    if (!hasSeamRegistration(project)) return [{ level: "error", code: "reference" }];
    const sides = {
      front: visibleSide(project.sides.front),
      back: visibleSide(project.sides.back),
    };
    for (const side of ["front", "back"] as const) {
      const doc = sides[side];
      for (const id of doc.layerOrder) {
        const object = doc.objectsById[id];
        const code =
          object && object.id === id ? layerIssue(content, catalog, side, object) : "reference";
        if (code) issues.push({ level: "error", code, side, id });
        else if (object) layers.push({ side, object });
      }
    }
    if (issues.length) return issues;
    // A hidden layer can be the sole owner of a master. Prune its reference
    // only in the visible proof, without changing the saved document.
    const visible = new Set(
      layers.flatMap(({ object }) =>
        object.kind === "image" || object.kind === "artwork" ? [object.assetId] : [],
      ),
    );
    const assets = Object.fromEntries(
      Object.entries(project.assets).filter(([id]) => !isMaster(id) || visible.has(id)),
    );
    parseEditorProject({ ...project, sides, assets });
  } catch {
    return [{ level: "error", code: "reference" }];
  }
  if (!layers.length) return issues;
  const canvas = document.createElement("canvas");
  canvas.width = registeredWidth;
  canvas.height = registeredHeight;
  const renderer = paint ?? new ProjectPaint(content, signal);
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [{ level: "error", code: "reference" }];
    let started = performance.now();
    for (const { side, object } of layers) {
      if (performance.now() - started > 20) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        started = performance.now();
      }
      signal.throwIfAborted();
      const { id } = object;
      try {
        ctx.clearRect(0, 0, registeredWidth, registeredHeight);
        // Count ink on the full material even when the resting hood conceals it.
        await renderer.side(ctx, side, id, "coverage");
        signal.throwIfAborted();
        const native = hasInk(ctx, object);
        if (native) onInk?.(side, false, object.garmentPart);
        const target = otherSide(side);
        if (object.seamWrap && (!native || onInk)) {
          ctx.clearRect(0, 0, registeredWidth, registeredHeight);
          await renderer.side(ctx, target, id, "coverage");
          signal.throwIfAborted();
          if (hasInk(ctx)) {
            onInk?.(target, true, object.garmentPart);
            continue;
          }
        }
        if (!native) issues.push({ level: "warning", code: "clipped", side, id });
      } catch {
        signal.throwIfAborted();
        // A failed draw can leave an outstanding context save or clip.
        canvas.width = registeredWidth;
        const code =
          object.kind === "text"
            ? "font"
            : object.kind === "image" || object.kind === "artwork"
              ? "asset"
              : "reference";
        issues.push({ level: "error", code, side, id });
      }
    }
    return issues;
  } finally {
    canvas.width = canvas.height = 0;
    if (!paint) renderer.dispose();
  }
}
