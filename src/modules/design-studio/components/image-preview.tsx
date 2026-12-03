import Image from "next/image";
import { Icon } from "@/components/icon";
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { LocalizedStudioProps, Side } from "../types";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { StudioIcon } from "./studio-icon";
import { StudioOverlayHeading } from "./studio-overlay-heading";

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
  caption?: string;
  icon?: ComponentProps<typeof StudioIcon>["name"];
  side: Side;
  onAdd: () => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [placementError, setPlacementError] = useState(false);
  const shouldAdd = useRef(false);
  const ref = useStudioDialog(open, () => {
    if (!shouldAdd.current) {
      onClose();
      return;
    }
    try {
      onAdd();
    } catch {
      shouldAdd.current = false;
      setPlacementError(true);
      setOpen(true);
    }
  });
  useLayoutEffect(() => {
    if (open && placementError) {
      ref.current
        ?.querySelector<HTMLButtonElement>(".ds-overlay-close")
        ?.focus({ preventScroll: true });
    }
  }, [open, placementError, ref]);
  const dismiss = () => setOpen(false);
  const format = new Intl.NumberFormat(locale);
  const size =
    image.file &&
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit: image.file.bytes < 1024 * 1024 ? "kilobyte" : "megabyte",
      maximumFractionDigits: 1,
    }).format(image.file.bytes / (image.file.bytes < 1024 * 1024 ? 1024 : 1024 * 1024));
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-image-preview"
      data-open={open}
      inert={!open}
      aria-labelledby="ds-preview-name"
      aria-describedby="ds-preview-title"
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
          {graphic ??
            (image.src && (
              <Image
                unoptimized
                loading="eager"
                alt={image.name}
                src={image.src}
                width={image.width}
                height={image.height}
              />
            ))}
        </div>
        <div className="ds-preview-metadata">
          <strong id="ds-preview-name" dir="auto" title={caption}>
            {image.name}
          </strong>
          <bdi dir="ltr">
            {format.format(image.width)} × {format.format(image.height)}{" "}
            {image.unit === "viewBox" ? "SVG" : "px"}
          </bdi>
          <span className="ds-preview-target">
            <StudioIcon name={side} /> {copy.workspace[side]}
          </span>
          {image.file && (
            <small>
              <bdi>{image.file.type.replace("image/", "").toUpperCase()}</bdi> · {size}
            </small>
          )}
        </div>
        {placementError && (
          <p className="ds-preview-error" role="alert">
            {copy.editor.invalid}
          </p>
        )}
      </div>
      <footer className="ds-overlay-footer">
        <button type="button" className="ds-preview-back" onClick={dismiss}>
          <Icon name="arrow" />
          {copy.imagePreview.back}
        </button>
        <button
          type="button"
          className="ds-preview-add ds-overlay-primary"
          aria-label={`${copy.properties.add} · ${copy.workspace[side]}`}
          onClick={() => {
            shouldAdd.current = true;
            dismiss();
          }}
        >
          <StudioIcon name="plus" />
          {copy.properties.add}
        </button>
      </footer>
    </dialog>
  );
}
