"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { StudioIcon } from "./studio-icon";
import type { PreviewImage } from "./image-preview";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "../editor/use-editor";
import { displayFileName, ImageImportError, uploadPolicy } from "../editor/upload-policy";
import "./upload-library.css";

export function UploadLibrary({
  editor,
  copy,
  locale,
  onPlace,
  onPreview,
  onInspect,
}: LocalizedStudioProps & {
  editor: Editor;
  onPlace: (assetId: string) => void;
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
  const [dragOver, setDragOver] = useState(false);
  const [processing, setProcessing] = useState("");
  const [feedback, setFeedback] = useState<string[]>([]);
  const labels = copy.uploads;
  const fmt = (value: number) => new Intl.NumberFormat(locale).format(value);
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
      setFeedback([labels.batch.replace("{count}", fmt(uploadPolicy.batch))]);
      return;
    }
    const current = new AbortController();
    operation.current = current;
    const batch = Array.from(files);
    const results: string[] = [];
    setFeedback([]);
    for (const file of batch) {
      const name = displayFileName(file.name);
      setProcessing(name);
      try {
        const status = await repository.importFile(file, current.signal);
        results.push(labels[status] + " · " + name);
      } catch (error) {
        const reason = error instanceof ImageImportError ? error.reason : "decode";
        results.push(labels[reason] + " · " + name);
      }
      if (operation.current !== current) return;
      setFeedback([...results]);
      if (current.signal.aborted) break;
    }
    operation.current = null;
    setProcessing("");
  }
  const side = state.activeSide;
  return (
    <section className="ds-upload-library" aria-label={labels.title}>
      <div
        className="ds-upload-drop"
        data-dragging={dragOver}
        onDragEnter={(event) => {
          if (event.dataTransfer.types.includes("Files")) {
            event.preventDefault();
            dropDepth.current++;
            setDragOver(true);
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
          if (!dropDepth.current) setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dropDepth.current = 0;
          setDragOver(false);
          void processFiles(event.dataTransfer.files);
        }}
      >
        <StudioIcon name="upload" />
        <h3>{labels.title}</h3>
        <p>{labels.hint}</p>
        <input
          type="file"
          hidden
          ref={input}
          aria-label={labels.choose}
          multiple
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          onChange={(event) => {
            const el = event.currentTarget;
            if (el.files) void processFiles(el.files);
            el.value = "";
          }}
        />
        <button
          type="button"
          className="ds-import-button"
          disabled={!!processing}
          onClick={() => input.current?.click()}
        >
          {labels.choose}
        </button>
        <small>
          {labels.limits
            .replace("{size}", fmt(uploadPolicy.fileBytes / 1024 ** 2))
            .replace("{pixels}", fmt(uploadPolicy.pixels / 1e6))
            .replace("{edge}", fmt(uploadPolicy.edge))}
        </small>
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
      <div role="status" aria-live="polite" className="ds-upload-feedback">
        {processing && (
          <p>
            {labels.processing} · <bdi>{processing}</bdi>
          </p>
        )}
        {feedback.map((line, index) => (
          <p key={index}>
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
                onClick={() =>
                  onPreview({
                    id: asset.record.id,
                    name: asset.name,
                    src: asset.url,
                    width: asset.record.pixels.width,
                    height: asset.record.pixels.height,
                    file: { type: asset.original.type, bytes: asset.original.size },
                  })
                }
              >
                <Image unoptimized src={asset.thumbnail} width={48} height={48} alt="" />
                <StudioIcon name="previewImage" />
              </button>
              <div>
                <button
                  type="button"
                  className="ds-upload-inspect-name"
                  aria-label={copy.creativeTools.inspectItem + " · " + asset.name}
                  onClick={() => onInspect(asset.record.id)}
                >
                  <strong dir="auto">{asset.name}</strong>
                </button>
                <small dir="ltr">
                  {fmt(asset.record.pixels.width)} × {fmt(asset.record.pixels.height)} px
                </small>
              </div>
              <button
                className="ds-upload-remove"
                type="button"
                aria-label={labels.remove + " · " + asset.name}
                title={labels.remove}
                onClick={() => {
                  repository.remove(asset.record.id);
                  setFeedback([labels.removed]);
                }}
              >
                <StudioIcon name="delete" />
              </button>
              <button
                className="ds-upload-add"
                type="button"
                aria-label={labels.add + " · " + asset.name + " · " + copy.workspace[side]}
                onClick={() => {
                  try {
                    onPlace(asset.record.id);
                    setFeedback([
                      copy.library.added + " · " + asset.name + " · " + copy.workspace[side],
                    ]);
                  } catch {
                    setFeedback([copy.editor.invalid]);
                  }
                }}
              >
                {labels.add}
              </button>
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
