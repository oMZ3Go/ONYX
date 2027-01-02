"use client";

import { destination } from "../rabbit/guide";
import { AddButton } from "./add-button";
import Image from "next/image";
import type { PlaceDraft } from "./placement-draft";
import { notifyStudio } from "./studio-toast";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { StudioIcon } from "./studio-icon";
import type { PreviewImage } from "./image-preview";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "../editor/use-editor";
import { displayFileName, ImageImportError, uploadPolicy } from "../editor/upload-policy";
import type { UploadedAsset } from "../editor/upload-repository";
import "./upload-library.css";

function previewOf(asset: UploadedAsset): PreviewImage {
  return {
    id: asset.record.id,
    name: asset.name,
    src: asset.url,
    width: asset.record.pixels.width,
    height: asset.record.pixels.height,
    file: { type: asset.original.type, bytes: asset.original.size },
  };
}

// Browsers may hide MIME types during drag. These are hints only. Every dropped
// file still goes through the same byte, dimension and budget checks as a picker import.
function dragHint(transfer: DataTransfer): "ready" | "unsupported" | "batch" {
  const files = Array.from(transfer.items).filter((item) => item.kind === "file");
  if (files.length > uploadPolicy.batch) return "batch";
  return files.length &&
    files.every(
      (item) =>
        item.type &&
        !["image/png", "image/jpeg", "image/webp", "application/octet-stream"].includes(item.type),
    )
    ? "unsupported"
    : "ready";
}

export function UploadLibrary({
  editor,
  copy,
  locale,
  compact,
  onPlace,
  onPreview,
  onInspect,
}: LocalizedStudioProps & {
  editor: Editor;
  compact: boolean;
  onPlace: PlaceDraft;
  onPreview: (image: PreviewImage) => void;
  onInspect: (id: string) => void;
}) {
  const { controller, state } = editor;
  const repository = controller.uploads;
  const assets = useSyncExternalStore(
    repository.subscribe,
    repository.getSnapshot,
    repository.getSnapshot,
  );
  const input = useRef<HTMLInputElement>(null);
  const operation = useRef<AbortController | null>(null);
  const dropDepth = useRef(0);
  const border = useRef<SVGRectElement>(null);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    const field = input.current!;
    const cancel = () => setChoosing(false);
    field.addEventListener("cancel", cancel);
    const edge = border.current!;
    const observer = new IntersectionObserver(([entry]) => {
      edge.toggleAttribute("data-in-view", !!entry?.isIntersecting);
    });
    observer.observe(edge);
    return () => {
      observer.disconnect();
      field.removeEventListener("cancel", cancel);
    };
  }, []);
  const [drag, setDrag] = useState<ReturnType<typeof dragHint> | null>(null);
  const [phase, setPhase] = useState<"idle" | "validating" | "decoding" | "success" | "error">(
    "idle",
  );
  const [processing, setProcessing] = useState("");
  const [feedback, setFeedback] = useState<{ line: string; announce?: boolean }[]>([]);
  const labels = copy.uploads;
  const fmt = (value: number) => new Intl.NumberFormat(locale).format(value);
  function clearDrag() {
    dropDepth.current = 0;
    setDrag(null);
  }
  useEffect(() => {
    if (!drag) return;
    // An interrupted drag may never deliver the matching dragleave to this node.
    window.addEventListener("drop", clearDrag);
    window.addEventListener("dragend", clearDrag);
    window.addEventListener("blur", clearDrag);
    return () => {
      window.removeEventListener("drop", clearDrag);
      window.removeEventListener("dragend", clearDrag);
      window.removeEventListener("blur", clearDrag);
    };
  }, [drag]);
  useEffect(
    () => () => {
      operation.current?.abort();
      operation.current = null;
    },
    [],
  );
  async function processFiles(files: FileList) {
    if (!files.length || operation.current) return;
    if (files.length > uploadPolicy.batch) {
      const reason = labels.batch.replace("{count}", fmt(uploadPolicy.batch));
      setPhase("error");
      setFeedback([{ line: reason }]);
      notifyStudio({ tone: "error", text: reason });
      return;
    }
    const current = new AbortController();
    operation.current = current;
    const batch = Array.from(files);
    const results: typeof feedback = [];
    const previewed = new Set<string>();
    setFeedback([]);
    for (const file of batch) {
      const name = displayFileName(file.name);
      setProcessing(name);
      setPhase("validating");
      try {
        const { status, asset } = await repository.importFile(file, current.signal, () => {
          if (operation.current === current && !current.signal.aborted) setPhase("decoding");
        });
        if (operation.current !== current) return;
        if (current.signal.aborted) break;
        if (!previewed.has(asset.record.id)) {
          if (!compact || previewed.size === 0) onPreview(previewOf(asset));
          previewed.add(asset.record.id);
        }
        const message = labels[status] + " · " + name;
        results.push({ line: message, announce: true });
      } catch (error) {
        const reason = error instanceof ImageImportError ? error.reason : "decode";
        const message = labels[reason] + " · " + name;
        results.push({ line: message });
        if (operation.current === current)
          notifyStudio({
            key: "upload:" + name,
            tone: reason === "cancelled" ? "warning" : "error",
            text: message,
          });
      }
      if (operation.current !== current) return;
      setFeedback([...results]);
      if (current.signal.aborted) break;
    }
    operation.current = null;
    setProcessing("");
    setPhase(results.some((item) => !item.announce) ? "error" : "success");
  }
  const side = state.activeSide;
  const busy = phase === "validating" || phase === "decoding";
  const speed = busy ? 7 : drag === "ready" ? 5 : choosing ? 3 : 1;
  useEffect(() => {
    // Change the rate on the live track so the dashes keep their phase.
    const edge = border.current!;
    const sync = () => {
      for (const track of edge.getAnimations()) {
        if (track instanceof CSSAnimation && track.animationName === "ds-travel-dash")
          track.updatePlaybackRate(speed);
      }
    };
    sync();
    edge.addEventListener("animationstart", sync);
    return () => edge.removeEventListener("animationstart", sync);
  }, [speed]);
  const hint =
    drag === "ready"
      ? labels.dropReady
      : drag === "batch"
        ? labels.batch.replace("{count}", fmt(uploadPolicy.batch))
        : drag === "unsupported"
          ? labels.unsupported
          : busy
            ? labels[phase]
            : labels.hint;
  return (
    <section className="ds-upload-library" aria-label={labels.title}>
      <div
        className="ds-upload-drop"
        data-dragging={!!drag}
        data-state={drag ?? (choosing ? "choosing" : phase)}
        aria-busy={busy}
        onDragEnter={(event) => {
          if (event.dataTransfer.types.includes("Files")) {
            event.preventDefault();
            if (!operation.current && dropDepth.current++ === 0)
              setDrag(dragHint(event.dataTransfer));
          }
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = operation.current ? "none" : "copy";
          }
        }}
        onDragLeave={() => {
          dropDepth.current = Math.max(0, dropDepth.current - 1);
          if (!dropDepth.current) setDrag(null);
        }}
        onDrop={(event) => {
          event.preventDefault();
          clearDrag();
          setChoosing(false);
          void processFiles(event.dataTransfer.files);
        }}
      >
        <input
          type="file"
          hidden
          ref={input}
          aria-label={labels.choose}
          multiple
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          onChange={(event) => {
            setChoosing(false);
            const el = event.currentTarget;
            if (el.files) void processFiles(el.files);
            el.value = "";
          }}
        />
        <button
          type="button"
          className="ds-import-button"
          ref={destination("upload")}
          disabled={busy}
          aria-label={labels.choose}
          aria-describedby="ds-import-hint ds-import-limits"
          onClick={() => {
            if (!operation.current) {
              setChoosing(true);
              input.current?.click();
            }
          }}
        >
          <svg className="ds-drop-border" aria-hidden="true" focusable="false">
            <rect
              ref={border}
              className="ds-drop-light"
              width="100%"
              height="100%"
              rx="10"
              fill="none"
            />
          </svg>
          <StudioIcon name={phase === "success" && !drag ? "check" : "upload"} />
          <span id="ds-import-hint" aria-live="polite">
            {hint}
          </span>
          <span className="ds-choose-label">{labels.choose}</span>
          <small id="ds-import-limits">
            {labels.limits
              .replace("{size}", fmt(uploadPolicy.fileBytes / 1024 ** 2))
              .replace("{pixels}", fmt(uploadPolicy.pixels / 1e6))
              .replace("{edge}", fmt(uploadPolicy.edge))}
          </small>
        </button>
      </div>
      <p className="ds-upload-privacy">{labels.privacy}</p>
      <details className="ds-import-limits">
        <summary>{labels.moreLimits}</summary>
        <p>
          {labels.sessionLimits
            .replace("{batch}", fmt(uploadPolicy.batch))
            .replace("{assets}", fmt(uploadPolicy.assets))
            .replace("{budget}", fmt(uploadPolicy.projectBytes / 1024 ** 2))}
        </p>
      </details>
      <div className="ds-upload-feedback">
        {processing && (
          <p role="status">
            {labels.processing} · <bdi>{processing}</bdi>
          </p>
        )}
        {feedback.map(({ line, announce }, index) => (
          <p key={index} role={announce ? "status" : undefined}>
            <bdi>{line}</bdi>
          </p>
        ))}
      </div>
      {processing && (
        <button type="button" onClick={() => operation.current?.abort()}>
          {labels.cancel}
        </button>
      )}
      {!!assets.length && (
        <section aria-label={labels.collection} className="ds-upload-collection">
          <header>
            <h3>{labels.collection}</h3>
            <small>
              {labels.target} · {copy.workspace[side]}
            </small>
          </header>
          {assets.map((asset) => (
            <article className="ds-upload-card" key={asset.record.id}>
              <button
                className="ds-upload-preview"
                type="button"
                aria-haspopup="dialog"
                aria-label={`${copy.imagePreview.open} · ${asset.name}`}
                onClick={() => onPreview(previewOf(asset))}
              >
                <Image
                  draggable={false}
                  unoptimized
                  src={asset.thumbnail}
                  width={48}
                  height={48}
                  alt=""
                />
                <StudioIcon name="previewImage" />
              </button>
              <div>
                <button
                  type="button"
                  className="ds-upload-inspect-name"
                  aria-label={
                    (compact ? copy.imagePreview.open : copy.creativeTools.inspectItem) +
                    " · " +
                    asset.name
                  }
                  aria-haspopup={compact ? "dialog" : undefined}
                  onClick={() =>
                    compact ? onPreview(previewOf(asset)) : onInspect(asset.record.id)
                  }
                >
                  <strong dir="auto">{asset.name}</strong>
                </button>
                <small>
                  {copy.pixels.original} ·{" "}
                  <bdi dir="ltr">
                    {fmt(asset.record.pixels.width)} × {fmt(asset.record.pixels.height)} px
                  </bdi>
                </small>
              </div>
              <button
                className="ds-upload-remove"
                type="button"
                aria-label={labels.remove + " · " + asset.name}
                data-tooltip={labels.remove}
                onClick={() => {
                  repository.remove(asset.record.id);
                  if (!operation.current) setPhase("idle");
                  setFeedback([{ line: labels.removed, announce: true }]);
                }}
              >
                <StudioIcon name="delete" />
              </button>
              <AddButton
                className="ds-upload-add"

                aria-label={labels.add + " · " + asset.name + " · " + copy.workspace[side]}
                onClick={(event) => onPlace({ kind: "upload", id: asset.record.id }, side, event)}
              >
                {labels.add}
              </AddButton>
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
