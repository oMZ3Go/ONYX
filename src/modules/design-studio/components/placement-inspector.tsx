import { AddButton } from "./add-button";
import Image from "next/image";
import { useState } from "react";
import type { CatalogArtwork, LocalizedStudioProps } from "../types";
import type { Editor } from "../editor/use-editor";
import type { PlaceDraft, VectorInspection } from "./placement-draft";
import type { UploadedAsset } from "../editor/upload-repository";
import { shapeCatalog, stickerDefinition } from "../editor/vector-catalog";
import { VectorPreview } from "../editor/vector-preview";
import { DraftPlacement, usePartDraft } from "./garment-part-control";
import { ImagePreview, type PreviewImage } from "./image-preview";
import { StudioIcon } from "./studio-icon";
import "./placement-inspector.css";

export type LibraryInspection = VectorInspection | { kind: "upload"; id: string };
type Item =
  | VectorInspection
  | { kind: "artwork"; artwork: CatalogArtwork; category?: string }
  | { kind: "upload"; upload: UploadedAsset };

function describe(item: Item, { copy, locale }: LocalizedStudioProps) {
  if (item.kind === "artwork") {
    const a = item.artwork;
    const rights =
      a.rights.status === "provisional"
        ? copy.properties.provisional
        : a.rights.status === "approved" && a.rights.commercialUse
          ? copy.properties.approved
          : copy.properties.unverified;
    return {
      id: a.id,
      name: a.name[locale],
      src: a.source.src,
      thumbnail: a.thumbnail.src,
      width: a.source.width,
      height: a.source.height,
      type: copy.properties.catalogPreview,
      category: item.category,
      rights,
      attribution: a.rights.attribution,
      graphic: null,
    };
  }
  if (item.kind === "upload") {
    const a = item.upload;
    return {
      id: a.record.id,
      name: a.name,
      src: a.url,
      thumbnail: a.thumbnail,
      width: a.record.pixels.width,
      height: a.record.pixels.height,
      type: copy.uploads.type,
      category: copy.creativeTools.localImage,
      file: { type: a.original.type, bytes: a.original.size },
      graphic: null,
    };
  }
  if (item.kind === "sticker") {
    const a = stickerDefinition(item.id);
    return {
      id: a.id,
      name: a.name[locale],
      width: a.viewBox[2],
      height: a.viewBox[3],
      type: copy.vectors.sticker,
      category: copy.vectors[a.category],
      provenance: copy.creativeTools.originalVector,
      unit: "viewBox" as const,
      graphic: <VectorPreview {...item} />,
    };
  }
  const shape = shapeCatalog.find((s) => s.type === item.type)!;
  return {
    id: shape.type,
    name: shape.name[locale],
    width: shape.size[0],
    height: shape.size[1],
    type: copy.vectors.shape,
    unit: "viewBox" as const,
    graphic: <VectorPreview {...item} />,
  };
}

export function PlacementInspector({
  item,
  editor,
  copy,
  locale,
  onPlace,
}: LocalizedStudioProps & { item: Item; editor: Editor; compact: boolean; onPlace: PlaceDraft }) {
  const [preview, setPreview] = useState(false);
  const placement = usePartDraft(editor);

  const asset = describe(item, { copy, locale });
  const image: PreviewImage =
    item.kind === "artwork"
      ? {
          ...asset,
          src: item.artwork.source.originalSrc,
          width: item.artwork.source.originalWidth ?? asset.width,
          height: item.artwork.source.originalHeight ?? asset.height,
        }
      : asset;
  const side = editor.state.activeSide;
  const draft =
    item.kind === "artwork"
      ? ({ kind: item.kind, id: item.artwork.id } as const)
      : item.kind === "upload"
        ? ({ kind: item.kind, id: item.upload.record.id } as const)
        : item;
  return (
    <div className="ds-artwork-detail ds-placement" data-inspection-kind={item.kind}>
      <div className="ds-artwork-summary ds-placement-title">
        <div>
          <small>
            {asset.type}
            {asset.category && " · " + asset.category}
          </small>
          <h3 dir="auto">{asset.name}</h3>
        </div>
      </div>
      <button
        className="ds-placement-proof"
        type="button"
        aria-haspopup="dialog"
        aria-label={copy.imagePreview.open + " · " + asset.name}
        onClick={() => setPreview(true)}
      >
        {asset.graphic ??
          (asset.thumbnail && (
            <Image
              draggable={false}
              src={asset.thumbnail}
              width={asset.width}
              height={asset.height}
              unoptimized={item.kind === "upload"}
              sizes="300px"
              alt=""
            />
          ))}
        <span>
          <StudioIcon name="previewImage" />
        </span>
      </button>
      <div className="ds-placement-actions">
        <DraftPlacement editor={editor} copy={copy} locale={locale} placement={placement} />
        <AddButton
          className="ds-add-reference"
          onClick={(event) => onPlace({ ...draft, garmentPart: placement.value }, side, event)}
        >
          {copy.properties.add}
          <span className="ds-placement-side-name" aria-hidden="true">
            {copy.workspace[side]}
          </span>
        </AddButton>
      </div>
      {asset.unit !== "viewBox" && (
        <dl>
          <div>
            <dt>{copy.properties.sourceSize}</dt>
            <dd>
              <bdi>
                {asset.width} × {asset.height} px
              </bdi>
            </dd>
          </div>
          {asset.rights && (
            <div>
              <dt>{copy.properties.rights}</dt>
              <dd>{asset.rights}</dd>
            </div>
          )}
          {asset.file && (
            <div>
              <dt>{copy.uploads.type}</dt>
              <dd>
                <bdi>
                  {asset.file.type.slice(6).toUpperCase()} ·{" "}
                  {new Intl.NumberFormat(locale, {
                    style: "unit",
                    unit: "kilobyte",
                    maximumFractionDigits: 1,
                  }).format(asset.file.bytes / 1024)}
                </bdi>
              </dd>
            </div>
          )}
        </dl>
      )}
      {asset.rights && (
        <p className="ds-subtle">
          {copy.editor.rightsNote}
          {asset.attribution && " · " + asset.attribution}
        </p>
      )}
      {asset.provenance && <p className="ds-subtle">{asset.provenance}</p>}
      {preview && (
        <ImagePreview
          image={image}
          graphic={asset.graphic}
          caption={asset.category ? `${asset.type} · ${asset.category}` : asset.type}
          icon={item.kind === "sticker" ? "sticker" : item.kind === "shape" ? "shapes" : undefined}
          copy={copy}
          locale={locale}
          side={side}
          onClose={() => setPreview(false)}
          editor={editor}
          part={placement.value}
          onAdd={(target, garmentPart, edit, prepared) =>
            onPlace(
              draft.kind === "upload" || draft.kind === "artwork"
                ? { ...draft, garmentPart, edit, prepared }
                : { ...draft, garmentPart },
              target,
            )
          }
        />
      )}
    </div>
  );
}
