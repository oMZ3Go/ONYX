import { useId, useState } from "react";
import type { StudioCopy } from "../types";
import {
  fitRatio,
  finishPolygon,
  maxPoints,
  imageMasks,
  maxImageZoom,
  originalDraft,
  reframe,
  sourceBox,
  type ImageDraft,
  type ImageMask,
  type MaskType,
} from "../editor/image-model";
import type { Point } from "../editor/coordinates";
import { maskPath } from "../editor/image-render";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { StudioOverlayHeading } from "./studio-overlay-heading";
import { StudioIcon } from "./studio-icon";
import { ImageStage, type EditSource, type ImageTool } from "./image-stage";
import "./image-editor.css";

const ratios = ["free", "original", "1:1", "4:3", "3:4", "16:9", "9:16"] as const;
type Ratio = (typeof ratios)[number];
const tools = { crop: "cropImage", mask: "shapes", lasso: "lasso", polygon: "polygon" } as const;

export function EditedThumbnail({
  source,
  draft,
  title,
}: {
  source: EditSource;
  draft: ImageDraft;
  title: string;
}) {
  const id = useId();
  const box = sourceBox(draft, source);
  return (
    <svg viewBox={"0 0 " + box.width + " " + box.height} role="img" aria-label={title}>
      <defs>
        <clipPath id={id}>
          <path
            d={maskPath(draft.imageEdit.mask)}
            transform={"scale(" + box.width / 100 + " " + box.height / 100 + ")"}
            clipRule="evenodd"
          />
        </clipPath>
      </defs>
      <g clipPath={"url(#" + id + ")"}>
        <image
          href={source.src}
          preserveAspectRatio="none"
          x={-box.x}
          y={-box.y}
          width={source.width}
          height={source.height}
        />
      </g>
    </svg>
  );
}

export function ImageEditor({
  source,
  initial,
  copy,
  onApply,
  onClose,
}: {
  source: EditSource;
  initial?: ImageDraft;
  copy: StudioCopy;
  onApply: (draft: ImageDraft) => boolean | void;
  onClose: () => void;
}) {
  const t = copy.imageEditing;
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState(() => initial ?? originalDraft(source));
  const mask = draft.imageEdit.mask;
  const [tool, setTool] = useState<ImageTool>(() =>
    mask.type === "custom"
      ? mask.polygon
        ? "polygon"
        : "lasso"
      : mask.type === "rectangle"
        ? "crop"
        : "mask",
  );
  const [ratio, setRatio] = useState<Ratio>(() => (mask.type === "circle" ? "1:1" : "free"));
  const [corners, setCorners] = useState<readonly Point[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [previous, setPrevious] = useState<ImageMask>();
  const [invalid, setInvalid] = useState(false);
  const [dirtyStroke, setDirtyStroke] = useState(false);
  const ref = useStudioDialog(open, onClose);
  const dismiss = () => setOpen(false);
  const lock =
    ratio === "free"
      ? null
      : ratio === "original"
        ? source.width / source.height
        : Number(ratio.split(":")[0]) / Number(ratio.split(":")[1]);
  const changeTool = (next: ImageTool) => {
    setTool(next);
    setCorners([]);
    setInvalid(false);
    setDirtyStroke(false);
    setDrawing(
      next === "polygon"
        ? !(mask.type === "custom" && mask.polygon)
        : next === "lasso" && mask.type !== "custom",
    );
  };
  const changeRatio = (next: Ratio) => {
    setRatio(next);
    if (next === "free") return;
    const value =
      next === "original"
        ? source.width / source.height
        : Number(next.split(":")[0]) / Number(next.split(":")[1]);
    setDraft(
      reframe(
        draft,
        source,
        mask.type === "circle" && value !== 1 ? { mask: { type: "ellipse" } } : {},
        fitRatio(source, value),
      ),
    );
  };
  const changeShape = (type: MaskType) => {
    if (type === "circle") setRatio("1:1");
    const crop = draft.crop;
    const square = type === "circle" && crop.width !== crop.height;
    const fit = square ? fitRatio(crop, 1) : null;
    setDraft(
      reframe(
        draft,
        source,
        { mask: { type } },
        fit ? { ...fit, x: crop.x + fit.x, y: crop.y + fit.y } : crop,
      ),
    );
    setPrevious(undefined);
  };
  const draw = (next: ImageMask | null) => {
    setDirtyStroke(false);
    if (!next) {
      setInvalid(true);
      return;
    }
    setPrevious(mask);
    setDrawing(false);
    setInvalid(false);
    setDraft(reframe(draft, source, { mask: next }));
  };
  const reset = (all: boolean) => {
    const original = originalDraft(source);
    const keepCircle = !all && mask.type === "circle";
    setDraft(
      all
        ? original
        : reframe(original, source, { mask }, keepCircle ? fitRatio(source, 1) : original.crop),
    );
    setPrevious(undefined);
    setRatio(keepCircle ? "1:1" : "free");
    changeTool("crop");
  };
  const polygon = tool === "polygon";
  const pending = polygon && drawing;
  const closeShape = () => {
    const next = finishPolygon(corners);
    if (next) {
      draw(next);
      setCorners([]);
    } else setInvalid(true);
  };
  const cancelStroke = () => {
    if (!drawing && !dirtyStroke && !invalid) return dismiss();
    setDrawing(false);
    setCorners([]);
    setDirtyStroke(false);
    setInvalid(false);
  };
  const hint = invalid
    ? t.invalid
    : pending
      ? t.markCorners
      : drawing
        ? t.draw
        : tool === "crop"
          ? t.hint
          : t.move;
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-image-editor"
      data-open={open}
      inert={!open}
      aria-labelledby="ds-edit-photo-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancelStroke();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.key === "Enter" &&
          pending &&
          corners.length >= 3 &&
          !(e.target instanceof HTMLButtonElement)
        ) {
          e.preventDefault();
          closeShape();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          cancelStroke();
        }
      }}
      onClick={(e) => {
        if (clickedBackdrop(e)) dismiss();
      }}
    >
      <StudioOverlayHeading
        id="ds-edit-photo-title"
        title={t.title}
        closeLabel={t.cancel}
        onClose={dismiss}
      />
      <div className="ds-image-workbench">
        <ImageStage
          source={source}
          draft={draft}
          labels={t}
          ratio={lock}
          tool={tool}
          drawing={drawing}
          corners={corners}
          onPoint={(point, close) => {
            if (close) {
              closeShape();
              return;
            }
            if (
              corners.length >= maxPoints ||
              corners.some((p) => p.x === point.x && p.y === point.y)
            ) {
              setInvalid(true);
              return;
            }
            setInvalid(false);
            setCorners([...corners, point]);
          }}
          onChange={(next) => {
            if (
              tool === "crop" &&
              next.imageEdit.mask.type === "circle" &&
              next.crop.width !== next.crop.height
            )
              setDraft(reframe(next, source, { mask: { type: "ellipse" } }));
            else setDraft(next);
          }}
          onDraw={draw}
          onGesture={setDirtyStroke}
        />
        <div className="ds-edit-tools">
          <p role="status" data-invalid={invalid || failed}>
            {failed ? copy.editor.invalid : hint}
          </p>
          <div className="ds-edit-tabs">
            {(Object.keys(tools) as ImageTool[]).map((id) => (
              <button
                type="button"
                key={id}
                data-tool={id}
                aria-pressed={tool === id}
                onClick={() => changeTool(id)}
              >
                <StudioIcon name={tools[id]} />
                {t[id]}
              </button>
            ))}
          </div>
          {tool === "crop" && (
            <div className="ds-edit-choices" role="group" aria-label={t.ratio}>
              {ratios.map((id) => (
                <button
                  type="button"
                  key={id}
                  data-ratio={id}
                  aria-pressed={ratio === id}
                  onClick={() => changeRatio(id)}
                >
                  <bdi>{id === "free" || id === "original" ? t[id] : id}</bdi>
                </button>
              ))}
              <button
                type="button"
                aria-label={t.resetCrop}
                data-tooltip={t.resetCrop}
                onClick={() => reset(false)}
              >
                <StudioIcon name="reset" />
              </button>
            </div>
          )}
          {tool === "mask" && (
            <div className="ds-edit-choices" role="group" aria-label={t.mask}>
              {imageMasks.map((type) => (
                <button
                  type="button"
                  key={type}
                  data-mask={type}
                  data-tooltip={t[type]}
                  aria-label={t[type]}
                  aria-pressed={mask.type === type}
                  onClick={() => changeShape(type)}
                >
                  <svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">
                    <path
                      d={maskPath({ type })}
                      transform={
                        type === "ellipse" || type === "rectangle"
                          ? "translate(0 16) scale(1 .68)"
                          : undefined
                      }
                    />
                  </svg>
                </button>
              ))}
            </div>
          )}
          {polygon && (
            <div className="ds-edit-polygon">
              {pending ? (
                <button
                  type="button"
                  className="ds-close-shape"
                  disabled={corners.length < 3}
                  onClick={closeShape}
                >
                  <StudioIcon name="check" />
                  {t.closeShape}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCorners(mask.type === "custom" ? mask.points : []);
                    setDrawing(true);
                    setInvalid(false);
                  }}
                >
                  <StudioIcon name="polygon" />
                  {t.editPoints}
                </button>
              )}
              <button
                type="button"
                disabled={!pending || !corners.length}
                aria-label={t.undoPoint}
                data-tooltip={t.undoPoint}
                onClick={() => {
                  setCorners(corners.slice(0, -1));
                  setInvalid(false);
                }}
              >
                <StudioIcon name="undo" />
              </button>
              <button
                type="button"
                disabled={!corners.length && mask.type !== "custom"}
                aria-label={t.clearSelection}
                data-tooltip={t.clearSelection}
                onClick={() => {
                  setCorners([]);
                  draw({ type: "rectangle" });
                  setDrawing(true);
                }}
              >
                <StudioIcon name="reset" />
              </button>
            </div>
          )}
          {tool === "lasso" && (
            <div className="ds-edit-draw">
              <button
                type="button"
                aria-pressed={drawing}
                onClick={() => {
                  setDrawing(!drawing);
                  setInvalid(false);
                }}
              >
                <StudioIcon name={drawing ? "move" : "lasso"} />
                {drawing ? t.pan : t.redraw}
              </button>
              <button
                type="button"
                disabled={!previous}
                aria-label={t.undo}
                data-tooltip={t.undo}
                onClick={() => {
                  if (previous) {
                    draw(previous);
                    setPrevious(undefined);
                    setDrawing(previous.type !== "custom");
                  }
                }}
              >
                <StudioIcon name="undo" />
              </button>
              <button
                type="button"
                disabled={mask.type !== "custom"}
                onClick={() => {
                  draw({ type: "rectangle" });
                  setDrawing(true);
                }}
              >
                {t.clear}
              </button>
            </div>
          )}
          <label className="ds-edit-zoom">
            <StudioIcon name="minus" />
            <input
              type="range"
              dir="ltr"
              min={1}
              max={maxImageZoom}
              step={0.01}
              aria-label={t.zoom}
              value={draft.imageEdit.zoom}
              onChange={(event) =>
                setDraft(reframe(draft, source, { zoom: event.currentTarget.valueAsNumber }))
              }
            />
            <StudioIcon name="plus" />
            <bdi>{Math.round(draft.imageEdit.zoom * 100)}%</bdi>
          </label>
        </div>
      </div>
      <footer className="ds-overlay-footer">
        <button
          type="button"
          className="ds-edit-reset"
          data-tooltip={t.reset}
          aria-label={t.reset}
          onClick={() => reset(true)}
        >
          <StudioIcon name="reset" />
          <span>{t.reset}</span>
        </button>
        <button type="button" className="ds-placement-cancel" onClick={dismiss}>
          <StudioIcon name="closePreview" />
          {t.cancel}
        </button>
        <button
          type="button"
          className="ds-edit-apply ds-overlay-primary ds-placement-apply"
          disabled={dirtyStroke || invalid || pending}
          onClick={() => {
            if (!open) return;
            try {
              if (onApply(draft) === false) {
                setFailed(true);
                return;
              }
              dismiss();
            } catch {
              setFailed(true);
            }
          }}
        >
          <StudioIcon name="check" />
          {t.apply}
        </button>
      </footer>
    </dialog>
  );
}
