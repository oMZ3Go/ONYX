import Image from "next/image";
import { useRef, useState, type ReactNode } from "react";
import type { LocalizedStudioProps, Side } from "../types";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { StudioIcon } from "./studio-icon";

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
  side,
  locale,
  copy,
  onAdd,
  onClose,
}: LocalizedStudioProps & {
  image: PreviewImage;
  graphic?: ReactNode;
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
      aria-labelledby="ds-preview-title"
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
      <header className="ds-overlay-heading">
        <span className="ds-overlay-mark">
          <StudioIcon name="previewImage" />
        </span>
        <div>
          <p>{copy.imagePreview.title}</p>
          <h2 id="ds-preview-title" dir="auto">
            {image.name}
          </h2>
        </div>
        <button
          className="ds-overlay-close ds-preview-close"
          type="button"
          onClick={dismiss}
          aria-label={copy.imagePreview.close}
        >
          <StudioIcon name="closePreview" />
        </button>
      </header>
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
      <footer>
        <div>
          {image.unit !== "viewBox" && (
            <bdi dir="ltr">
              {format.format(image.width)} × {format.format(image.height)} px
            </bdi>
          )}
          {image.file && (
            <small>
              <bdi>{image.file.type.replace("image/", "").toUpperCase()}</bdi> · {size}
            </small>
          )}
        </div>
        <button
          type="button"
          className="ds-preview-add"
          onClick={() => {
            shouldAdd.current = true;
            dismiss();
          }}
        >
          <StudioIcon name="plus" />
          {copy.properties.add} · {copy.workspace[side]}
        </button>
      </footer>
      {placementError && <p role="alert">{copy.editor.invalid}</p>}
    </dialog>
  );
}
