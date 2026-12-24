import { AddButton } from "./add-button";
import { embeddedURL } from "../projects/active-resources";
import Image from "next/image";
import { Icon } from "@/components/icon";
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { LocalizedStudioProps, Side } from "../types";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { StudioIcon } from "./studio-icon";
import { StudioOverlayHeading } from "./studio-overlay-heading";
import type { Editor } from "../editor/use-editor";
import type { GarmentPart } from "../editor/garment-parts";
import { DraftPlacement, PartPickerContent, usePartDraft } from "./garment-part-control";
import { EditedThumbnail, ImageEditor } from "./image-editor";
import type { ImageDraft } from "../editor/image-model";

export interface PreviewImage {
  id: string;
  name: string;
  src?: string;
  unit?: "viewBox";
  width: number;
  height: number;
  file?: { type: string; bytes: number };
}

export function ImagePreview({
  image,
  graphic,
  children,
  editor,
  part,
  caption,
  icon,
  side,
  locale,
  copy,
  onAdd,
  onClose,
}: LocalizedStudioProps & {
  image: PreviewImage;
  graphic?: ReactNode;
  children?: ReactNode;
  editor: Editor;
  part?: GarmentPart;
  caption?: string;
  icon?: ComponentProps<typeof StudioIcon>["name"];
  side: Side;
  onAdd: (side: Side, part?: GarmentPart, edit?: ImageDraft) => string | null;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [target, setTarget] = useState(side);
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState<ImageDraft>();
  const source =
    !graphic && image.src && image.unit !== "viewBox"
      ? { ...image, src: embeddedURL(image.src) ?? image.src }
      : undefined;
  const placement = usePartDraft(editor, target, part);
  const [picking, setPicking] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [placementError, setPlacementError] = useState<string | null>(null);
  const shouldAdd = useRef(false);
  const ref = useStudioDialog(open, () => {
    if (!shouldAdd.current) {
      onClose();
      return;
    }
    shouldAdd.current = false;
    const reason = onAdd(target, placement.value, edit);
    if (reason) {
      setPlacementError(reason);
      setOpen(true);
    } else {
      onClose();
    }
  });
  useLayoutEffect(() => {
    if (open && placementError) {
      ref.current
        ?.querySelector<HTMLButtonElement>(".ds-overlay-close")
        ?.focus({ preventScroll: true });
    }
  }, [open, placementError, ref]);
  useLayoutEffect(() => {
    if (picking)
      ref.current
        ?.querySelector<HTMLButtonElement>(".ds-placement-cancel")
        ?.focus({ preventScroll: true });
    else if (opener.current) {
      opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [picking, ref]);
  const dismiss = () => (picking ? setPicking(false) : setOpen(false));
  const format = new Intl.NumberFormat(locale);
  const size =
    image.file &&
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit: image.file.bytes < 1024 * 1024 ? "kilobyte" : "megabyte",
      maximumFractionDigits: 1,
    }).format(image.file.bytes / (image.file.bytes < 1024 * 1024 ? 1024 : 1024 * 1024));
  return (
    <>
      <dialog
        ref={ref}
        className="ds-overlay ds-image-preview"
        data-picking={picking}
        data-open={open}
        inert={!open}
        aria-labelledby={picking ? "ds-pick-title" : "ds-preview-name"}
        aria-describedby={picking ? undefined : "ds-preview-title"}
        onCancel={(event) => {
          event.stopPropagation();
          event.preventDefault();
          dismiss();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            dismiss();
          }
        }}
        onClick={(event) => {
          if (clickedBackdrop(event)) dismiss();
        }}
      >
        <StudioOverlayHeading
          id="ds-preview-title"
          title={
            image.file
              ? copy.imagePreview.title
              : icon === "sticker"
                ? copy.imagePreview.sticker
                : icon === "shapes"
                  ? copy.imagePreview.shape
                  : copy.imagePreview.artwork
          }
          closeLabel={copy.imagePreview.close}
          closeClassName="ds-preview-close"
          onClose={dismiss}
        />
        <div className="ds-overlay-body ds-preview-body">
          <div className="ds-preview-image">
            {edit && source ? (
              <EditedThumbnail source={source} draft={edit} title={image.name} />
            ) : (
              (graphic ??
              (image.src && (
                <Image
                  draggable={false}
                  unoptimized
                  loading="eager"
                  alt={image.name}
                  src={source?.src ?? image.src}
                  width={image.width}
                  height={image.height}
                />
              )))
            )}
          </div>
          <div className="ds-preview-metadata">
            <strong id="ds-preview-name" dir="auto" title={caption}>
              {image.name}
            </strong>
            <bdi dir="ltr">
              {format.format(image.width)} × {format.format(image.height)}{" "}
              {image.unit === "viewBox" ? "SVG" : "px"}
            </bdi>
            {image.file && (
              <small>
                <bdi>{image.file.type.replace("image/", "").toUpperCase()}</bdi> · {size}
              </small>
            )}
            {source && (
              <button
                type="button"
                className="ds-image-edit"
                aria-haspopup="dialog"
                onClick={() => setEditing(true)}
              >
                <StudioIcon name="cropImage" />
                {copy.imageEditing.title}
              </button>
            )}
          </div>
          <div className="ds-preview-options">
            {children}
            <DraftPlacement
              editor={editor}
              copy={copy}
              locale={locale}
              side={target}
              placement={placement}
              onSide={setTarget}
              onPick={(button) => {
                opener.current = button;
                setPicking(true);
              }}
            />
            {placementError && <p className="ds-preview-error">{placementError}</p>}
          </div>
        </div>
        <footer className="ds-overlay-footer">
          <button type="button" className="ds-preview-back" onClick={dismiss}>
            <Icon name="arrow" />
            {copy.imagePreview.back}
          </button>
          <AddButton
            className="ds-preview-add ds-overlay-primary"
            aria-label={`${copy.properties.add} · ${copy.workspace[target]}`}
            onClick={() => {
              if (shouldAdd.current || !open) return;
              shouldAdd.current = true;
              dismiss();
            }}
          >
            {copy.properties.add}
          </AddButton>
        </footer>
        {picking && (
          <PartPickerContent
            title="ds-pick-title"
            editor={editor}
            copy={copy}
            locale={locale}
            side={target}
            value={placement.value}
            onClose={dismiss}
            onChange={placement.change}
          />
        )}
      </dialog>
      {editing && source && (
        <ImageEditor
          source={source}
          initial={edit}
          copy={copy}
          onApply={setEdit}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
