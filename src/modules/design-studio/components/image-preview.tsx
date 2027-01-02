import { previewGrid } from "../pixels/backdrop";
import { AddButton } from "./add-button";
import { embeddedURL } from "../projects/active-resources";
import Image from "next/image";
import { Icon } from "@/components/icon";
import {
  lazy,
  Suspense,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { LocalizedStudioProps, Side } from "../types";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { StudioIcon } from "./studio-icon";
import { StudioOverlayHeading } from "./studio-overlay-heading";
import type { Editor } from "../editor/use-editor";
import type { GarmentPart } from "../editor/garment-parts";
import { DraftPlacement, PartPickerContent, usePartDraft } from "./garment-part-control";
import { EditedThumbnail, ImageEditor } from "./image-editor";
import { originalDraft, type ImageDraft } from "../editor/image-model";

import type { PreparedImage } from "./placement-draft";
const PixelEditor = lazy(() =>
  import("../pixels/pixel-editor").then((m) => ({ default: m.PixelEditor })),
);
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
  onAdd: (
    side: Side,
    part?: GarmentPart,
    edit?: ImageDraft,
    prepared?: PreparedImage,
  ) => string | null;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [target, setTarget] = useState(side);
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState<ImageDraft>();
  const [cut, setCut] = useState<false | "edit" | "auto">(false);
  const [pending, setPending] = useState<{ blob?: Blob; url?: string }>({});
  const [saving, setSaving] = useState(false);
  const task = useRef<AbortController | null>(null);
  const prepared = useRef<PreparedImage | undefined>(undefined);
  useLayoutEffect(
    () => () => {
      task.current?.abort();
      if (pending.url) URL.revokeObjectURL(pending.url);
    },
    [pending],
  );
  const source =
    !graphic && image.src && image.unit !== "viewBox"
      ? { ...image, src: pending.url ?? embeddedURL(image.src) ?? image.src }
      : undefined;
  const imageHost = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = imageHost.current;
    if (!el || cut || !source?.src) return;
    const frame = requestAnimationFrame(() => previewGrid(el));
    return () => cancelAnimationFrame(frame);
  }, [cut, edit, source?.src]);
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
    const reason = onAdd(target, placement.value, edit, prepared.current);
    prepared.current = undefined;
    editor.controller.uploads.collect();
    setSaving(false);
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
  const dismiss = () => {
    task.current?.abort();
    if (picking) setPicking(false);
    else setOpen(false);
  };
  async function add() {
    if (shouldAdd.current || task.current || !open) return;
    const { controller } = editor;
    if (pending.blob) {
      const abort = new AbortController();
      task.current = abort;
      const base = controller.getSnapshot().project;
      setSaving(true);
      try {
        const { preflight } = await import("../pixels/session");
        const { asset } = await controller.uploads.stageMaster(pending.blob, abort.signal);
        const plan = controller.prepareImage(
          target,
          image.id,
          placement.value,
          edit,
          asset.record.id,
        );
        await preflight(controller, plan.project, abort.signal);
        if (base !== controller.getSnapshot().project) throw Error("stale");
        prepared.current = plan;
      } catch (e) {
        controller.uploads.collect();
        if (!abort.signal.aborted) {
          const code =
            e instanceof Error ? ("code" in e ? e.code : "reason" in e ? e.reason : e.message) : "";
          setPlacementError(
            code === "quota"
              ? copy.pixels.quota
              : String(code).includes("budget")
                ? copy.pixels.budget
                : copy.pixels.error,
          );
          setSaving(false);
        }
        return;
      } finally {
        task.current = null;
      }
    }
    shouldAdd.current = true;
    setOpen(false);
  }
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
        <div className="ds-overlay-body ds-preview-body" inert={saving}>
          <div
            ref={imageHost}
            className="ds-preview-image"
            onLoadCapture={(e) => previewGrid(e.currentTarget)}
          >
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
            <strong id="ds-preview-name" dir="auto" data-tooltip={caption}>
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
              <div className="ds-preview-edit-actions">
                <button
                  type="button"
                  className="ds-image-edit"
                  aria-haspopup="dialog"
                  onClick={() => setEditing(true)}
                >
                  <StudioIcon name="cropImage" />
                  {copy.imageEditing.title}
                </button>
                <button
                  type="button"
                  className="ds-open-pixels"
                  aria-haspopup="dialog"
                  onClick={() => setCut("edit")}
                >
                  <StudioIcon name="workspaceTools" />
                  {copy.pixels.title}
                </button>
                <button
                  type="button"
                  className="ds-remove-background"
                  aria-haspopup="dialog"
                  onClick={() => setCut("auto")}
                >
                  <StudioIcon name="lasso" />
                  {copy.pixels.auto}
                </button>
              </div>
            )}
            {pending.blob && (
              <button type="button" className="ds-image-original" onClick={() => setPending({})}>
                {copy.pixels.reset}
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
            disabled={saving}
            onClick={add}
          >
            {saving ? copy.pixels.busy : copy.properties.add}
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
      {cut && source && (
        <Suspense fallback={<span role="status">{copy.pixels.loading}</span>}>
          <PixelEditor
            t={copy.pixels}
            id={image.id}
            controller={editor.controller}
            dimensions={source}
            draft={edit ?? originalDraft(source)}
            auto={cut === "auto"}
            pending={pending}
            onDraft={(blob) => setPending({ blob, url: URL.createObjectURL(blob) })}
            close={() => setCut(false)}
          />
        </Suspense>
      )}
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
