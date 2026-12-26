import type { DesignObject } from "./document";
import type { Editor } from "./use-editor";
import { embeddedURL } from "../projects/active-resources";
import { resolveCatalogSource } from "./catalog-assets";
import { originalDraft } from "./image-model";

/** A layer references an immutable original, even after an offline import. */
export function rasterLayer(editor: Editor, object?: DesignObject) {
  if (!object || (object.kind !== "image" && object.kind !== "artwork")) return;
  const asset = editor.state.project.assets[object.assetId];
  if (!asset?.pixels) return;
  const path =
    asset.source.kind === "catalog"
      ? resolveCatalogSource(asset)
      : editor.controller.uploads.resolve(asset.id)?.url;
  if (!path) return;
  const source = { ...asset.pixels, src: embeddedURL(path) ?? path };
  const base = originalDraft(source, object.crop);
  const draft = object.imageEdit ? { crop: base.crop, imageEdit: object.imageEdit } : base;
  return {
    source,
    draft,
    edited:
      !!object.sourceAssetId ||
      !!object.imageEdit ||
      draft.crop.width !== source.width ||
      draft.crop.height !== source.height,
  };
}
