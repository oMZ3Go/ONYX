import { decodePng, isMaster, masterLimits } from "../pixels/png";
import type { Side, StudioCatalog } from "../types";
import { catalogAsset, resolvePlacementProduct } from "../editor/catalog-assets";
import type { EditorController } from "../editor/controller";
import type { AssetRecord, EditorProject, FontRecord } from "../editor/document";
import { hasSeamRegistration } from "../editor/seam-mapping";
import { fontManifest, verifiedTextFont } from "../editor/text-fonts";
import { checkedText, textSettings } from "../editor/text-model";
import { displayFileName, inspectRaster, uploadPolicy } from "../editor/upload-policy";
import { parseEditorProject } from "../editor/validation";

export interface ProjectContent {
  project: EditorProject;
  originals: ReadonlyMap<string, { name: string; blob: Blob; listed?: boolean }>;
  /** Verified resources keyed by the matching installed, same-origin asset pathname. */
  resources: ReadonlyMap<string, Blob>;
}

export interface ProjectSummary {
  id: string;
  name: string;
  version: number;
  modified: string;
  previewRecipe?: number;
  previews: Record<Side, Blob>;
}

export function captureProject(
  controller: EditorController,
  resources: ReadonlyMap<string, Blob>,
  project = controller.getSnapshot().project,
): ProjectContent {
  const originals = new Map<string, { name: string; blob: Blob; listed?: boolean }>();
  const assets: Record<string, AssetRecord> = {};
  const fonts: Record<string, FontRecord> = {};
  const listed = new Set(controller.uploads.getSnapshot().map((a) => a.record.id));
  const uploads = new Set(listed);
  for (const side of Object.values(project.sides)) {
    for (const object of Object.values(side.objectsById)) {
      if (object.kind === "image" || object.kind === "artwork") {
        const source = object.sourceAssetId ?? object.assetId;
        if (object.kind === "image") uploads.add(source);
        else assets[source] = project.assets[source]!;
        if (object.sourceAssetId) uploads.add(object.assetId);
      }
      if (object.kind === "text" && !fonts[object.fontId]) {
        fonts[object.fontId] = project.fonts[object.fontId]!;
        for (const key of Object.keys(fontManifest(object.fontId).assets))
          assets[key] = project.assets[key]!;
      }
    }
  }
  for (const id of uploads) {
    const upload = controller.uploads.resolve(id);
    if (!upload) throw new Error("Missing upload original");
    originals.set(id, {
      name: upload.name,
      blob: upload.original,
      ...(!listed.has(id) && { listed: false }),
    });
    assets[id] = upload.record;
  }
  return { project: { ...project, fonts, assets }, originals, resources };
}

export async function validateProjectContent(content: ProjectContent, catalog: StudioCatalog) {
  const project = parseEditorProject(content.project);
  resolvePlacementProduct(project, catalog);
  if (!hasSeamRegistration(project) || project.productionSpecRef !== null)
    throw new Error("Unsupported registration");
  const expected = new Map<string, AssetRecord>();
  for (const side of Object.values(project.sides)) {
    for (const o of Object.values(side.objectsById)) {
      if (o.kind === "artwork") {
        const { asset, artwork } = catalogAsset(project, catalog, o.artwork.id);
        if (
          asset.id !== (o.sourceAssetId ?? o.assetId) ||
          o.artwork.revision !== project.catalogRevision
        )
          throw new Error("Catalog mismatch");
        expected.set(asset.id, asset);
        if (
          o.rights.commercialUse !== artwork.rights.commercialUse ||
          o.rights.status !== artwork.rights.status ||
          o.rights.attribution !== artwork.rights.attribution
        )
          throw new Error("Artwork rights snapshot mismatch");
      }
      if (o.kind === "text") checkedText(textSettings(o));
      if (o.kind === "image" && project.assets[o.assetId]?.source.kind !== "local")
        throw new Error("Invalid image reference");
    }
  }
  for (const id of Object.keys(project.fonts)) {
    if (!verifiedTextFont(project, id)) throw new Error("Unresolved font");
    const manifest = fontManifest(id);
    const font = project.fonts[id]!;
    if (
      font.family !== manifest.record.family ||
      font.license !== manifest.record.license ||
      font.redistributable !== manifest.record.redistributable
    )
      throw new Error("Font identity mismatch");
    for (const asset of Object.values(manifest.assets)) expected.set(asset.id, asset);
  }
  let bytes = 0;
  let originals = 0,
    masters = 0;
  for (const asset of Object.values(project.assets)) {
    if (asset.source.kind === "catalog") {
      const known = expected.get(asset.id);
      if (
        !known ||
        known.source.kind !== "catalog" ||
        known.sha256 !== asset.sha256 ||
        known.byteLength !== asset.byteLength ||
        known.mime !== asset.mime ||
        known.source.ref.id !== asset.source.ref.id ||
        known.source.ref.revision !== asset.source.ref.revision ||
        known.pixels?.width !== asset.pixels?.width ||
        known.pixels?.height !== asset.pixels?.height
      )
        throw new Error("Bundled asset identity mismatch");
      continue;
    }
    const original = content.originals.get(asset.id);
    const master = isMaster(asset.id);
    if (
      !original ||
      displayFileName(original.name) !== original.name ||
      !asset.pixels ||
      original.blob.size !== asset.byteLength ||
      asset.byteLength > (master ? masterLimits.fileBytes : uploadPolicy.fileBytes) ||
      (master ? original.listed !== false : asset.id !== "local-" + asset.sha256)
    )
      throw new Error("Missing or invalid original");
    if (master) masters++;
    else {
      originals++;
      bytes += original.blob.size + 4 * asset.pixels.width * asset.pixels.height;
    }
    if (originals > uploadPolicy.assets || bytes > uploadPolicy.projectBytes)
      throw new Error("Originals exceed budget");
    const raw = await original.blob.arrayBuffer();
    const info = master ? (await decodePng(raw, true))! : inspectRaster(raw);
    if (
      ("mime" in info ? info.mime : "image/png") !== asset.mime ||
      (master && info.width !== asset.pixels.width) ||
      !(
        (info.width === asset.pixels.width && info.height === asset.pixels.height) ||
        (info.width === asset.pixels.height && info.height === asset.pixels.width)
      )
    )
      throw new Error("Original dimensions mismatch");
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", raw)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    if (digest !== asset.sha256) throw new Error("Original integrity mismatch");
  }
  if (content.originals.size !== originals + masters) throw new Error("Unexpected original");
}
