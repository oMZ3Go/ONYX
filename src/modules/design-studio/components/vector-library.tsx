import { useId, useRef, useState } from "react";
import {
  shapeCatalog,
  stickerCatalog,
  type ShapeType,
  type StickerCategory,
} from "../editor/vector-catalog";
import { VectorPreview } from "../editor/vector-preview";
import type { ShapeCreationPaint } from "../editor/vector-model";
import type { Transform } from "../editor/document";
import type { Editor } from "../editor/use-editor";
import { SideTarget } from "../editor/editor-controls";
import type { LocalizedStudioProps } from "../types";
import { ImagePreview, type PreviewImage } from "./image-preview";
import { StudioIcon } from "./studio-icon";
import { Ink } from "./ink-control";
import "./vector-tools.css";

const categories = [...new Set(stickerCatalog.map((entry) => entry.category))];
export type VectorInspection =
  | ({ kind: "shape"; type: ShapeType } & ShapeCreationPaint)
  | { kind: "sticker"; id: string; colors?: readonly string[] };
export function VectorLibrary({
  editor,
  copy,
  locale,
  active,
  onPlaced,
  onInspectVector,
}: LocalizedStudioProps & {
  editor: Editor;
  active: boolean;
  onPlaced: (transform: Transform) => void;
  onInspectVector?: (selection: VectorInspection, updateDraft?: boolean) => void;
}) {
  const labels = copy.vectors;
  const [kind, setKind] = useState<"shape" | "sticker">("shape");
  const [category, setCategory] = useState<StickerCategory | "all">("all");
  const [stickerId, setStickerId] = useState<string | null>(null);
  const [shapeType, setShapeType] = useState<ShapeType | null>(null);
  const [outline, setOutline] = useState(false);
  const [shapeInk, setShapeInk] = useState("#a8d2e6");
  const [liveInk, setLiveInk] = useState<string | null>(null);
  const [configuring, setConfiguring] = useState(false);
  const [region, setRegion] = useState(0);
  const [stickerInks, setStickerInks] = useState<Record<string, readonly string[]>>({});
  const placement = useRef<HTMLDivElement>(null);
  const selectedCard = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const [preview, setPreview] = useState<{
    selection: VectorInspection;
    image: PreviewImage;
  } | null>(null);
  const [status, setStatus] = useState("");
  if (!active) return null;
  const side = editor.state.activeSide;
  const stickers = stickerCatalog.filter(
    (item) => category === "all" || item.category === category,
  );
  const sticker = stickers.find((item) => item.id === stickerId) ?? stickers[0]!;
  const shape = shapeCatalog.find((item) => item.type === shapeType) ?? shapeCatalog[0];
  const shapeSelection = { kind: "shape", type: shape.type, ink: shapeInk, outline } as const;
  const colors = stickerInks[sticker.id] ?? sticker.palette;
  const stickerSelection = {
    kind: "sticker",
    id: sticker.id,
    colors: stickerInks[sticker.id],
  } as const;
  const selection = kind === "shape" ? shapeSelection : stickerSelection;
  const name = kind === "shape" ? shape.name[locale] : sticker.name[locale];
  const regionLabel = sticker.colorLabels[region]?.[locale];
  const displayedColors = liveInk ? colors.map((ink, i) => (i === region ? liveInk : ink)) : colors;
  const paintLabel = shapeType === "line" || outline ? labels.strokeColor : labels.fillColor;

  const configure = (item: VectorInspection) => {
    if (item.kind === "shape") setShapeType(item.type);
    else {
      setStickerId(item.id);
      setRegion(0);
    }
    setConfiguring(true);
    setLiveInk(null);
    setStatus("");
    onInspectVector?.(item);
    // The configuration precedes the gallery. Preserve the user's place for the return trip.
    requestAnimationFrame(() => {
      placement.current?.focus({ preventScroll: true });
      placement.current?.scrollIntoView({ block: "start" });
    });
  };
  const browse = () => {
    setConfiguring(false);
    setLiveInk(null);
    requestAnimationFrame(() => {
      selectedCard.current?.focus({ preventScroll: true });
      selectedCard.current?.scrollIntoView({ block: "nearest" });
    });
  };
  const previewVector = (item: VectorInspection, title: string, width: number, height: number) => {
    setPreview({
      selection: item,
      image: {
        id: item.kind === "shape" ? item.type : item.id,
        name: title,
        width,
        height,
        unit: "viewBox",
      },
    });
  };

  const place = (selection: VectorInspection, name: string) => {
    try {
      const object =
        selection.kind === "shape"
          ? editor.controller.addShape(side, selection.type, selection)
          : editor.controller.addSticker(side, selection.id, selection.colors);
      onPlaced(object.transform);
      setStatus(`${copy.library.added} · ${name} · ${copy.workspace[side]}`);
      setPreview(null);
    } catch {
      setStatus(copy.editor.invalid);
    }
  };
  return (
    <div className="ds-vector-library">
      <div className="ds-vector-navigation">
        <div className="ds-vector-modes" role="group" aria-label={copy.library.shapes}>
          {(["shape", "sticker"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={kind === mode}
              onClick={() => {
                if (kind === mode) return;
                setKind(mode);
                setConfiguring(false);
                setLiveInk(null);
                setStatus("");
              }}
            >
              <StudioIcon name={mode === "sticker" ? "sticker" : "shapes"} />
              {mode === "sticker" ? labels.stickers : labels.shapes}
            </button>
          ))}
        </div>
        {kind === "sticker" && (
          <label className="ds-type-field">
            <span className="ds-accessible-help">{labels.category}</span>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as typeof category);
                setConfiguring(false);
                setRegion(0);
                setLiveInk(null);
                setStatus("");
              }}
            >
              <option value="all">{labels.all}</option>
              {categories.map((id) => (
                <option key={id} value={id}>
                  {labels[id]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {editor.state.view === "both" && (
        <SideTarget editor={editor} copy={copy} locale={locale} label={copy.editor.placementSide} />
      )}
      {configuring && (
        <div
          className="ds-vector-placement"
          role="region"
          aria-labelledby={headingId}
          ref={placement}
          tabIndex={-1}
        >
          <div className="ds-vector-choice">
            <span className="ds-vector-choice-sample">
              {kind === "shape" ? (
                <VectorPreview {...shapeSelection} ink={liveInk ?? shapeInk} />
              ) : (
                <VectorPreview {...stickerSelection} colors={displayedColors} />
              )}
            </span>
            <strong id={headingId} dir="auto">
              {name}
            </strong>
            <button type="button" className="ds-vector-browse" onClick={browse}>
              <StudioIcon name="chevron" />
              {labels.browse}
            </button>
          </div>
          {kind === "shape" ? (
            <>
              {shapeType !== "line" && (
                <div className="ds-vector-modes" role="group" aria-label={labels.appearance}>
                  {[false, true].map((stroke) => (
                    <button
                      key={String(stroke)}
                      type="button"
                      aria-pressed={outline === stroke}
                      onClick={() => {
                        setOutline(stroke);
                        onInspectVector?.({ ...shapeSelection, outline: stroke }, true);
                      }}
                    >
                      {stroke ? labels.stroke : labels.fill}
                    </button>
                  ))}
                </div>
              )}
              <Ink
                copy={copy}
                label={paintLabel}
                creationPalette={paintLabel}
                value={shapeInk}
                preview={setLiveInk}
                change={(ink) => {
                  setShapeInk(ink);
                  setLiveInk(null);
                  onInspectVector?.({ ...shapeSelection, ink }, true);
                }}
              />
            </>
          ) : sticker.mode !== "fixed" && regionLabel ? (
            <div className="ds-sticker-ink" role="group" aria-label={labels.colors}>
              {sticker.colorLabels.length > 1 && (
                <div className="ds-sticker-regions">
                  {sticker.colorLabels.map((role, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={i === region}
                      onClick={() => {
                        setRegion(i);
                        setLiveInk(null);
                      }}
                    >
                      <i style={{ backgroundColor: displayedColors[i] }} />
                      {role[locale]}
                    </button>
                  ))}
                </div>
              )}
              <Ink
                key={sticker.id + region}
                copy={copy}
                label={regionLabel}
                creationPalette={regionLabel}
                value={colors[region]!}
                preview={setLiveInk}
                change={(value) => {
                  const next = colors.map((ink, i) => (i === region ? value : ink));
                  setStickerInks({ ...stickerInks, [sticker.id]: next });
                  setLiveInk(null);
                  onInspectVector?.({ ...stickerSelection, colors: next }, true);
                }}
              />
            </div>
          ) : (
            <span className="ds-vector-fixed">{labels.fixed}</span>
          )}
          <div className="ds-vector-actions">
            <button
              type="button"
              className="ds-vector-preview"
              aria-haspopup="dialog"
              aria-label={labels.inspect + " · " + name}
              onClick={() =>
                previewVector(
                  selection,
                  name,
                  kind === "shape" ? shape.size[0] : sticker.viewBox[2],
                  kind === "shape" ? shape.size[1] : sticker.viewBox[3],
                )
              }
            >
              <StudioIcon name="previewImage" />
              {labels.inspect}
            </button>
            <button
              type="button"
              className="ds-add-reference ds-vector-add"
              aria-label={`${copy.properties.add} · ${name} · ${copy.workspace[side]}`}
              onClick={() => place(selection, name)}
            >
              <StudioIcon name="plus" />
              {copy.properties.add}
            </button>
          </div>
        </div>
      )}
      {kind === "shape" ? (
        <div className="ds-vector-grid" role="group" aria-label={labels.shapes}>
          {shapeCatalog.map((item) => (
            <button
              key={item.type}
              type="button"
              className="ds-vector-card"
              data-vector-id={item.type}
              aria-pressed={item.type === shapeType}
              ref={item.type === shapeType ? selectedCard : undefined}
              title={item.name[locale]}
              onClick={() => configure({ ...shapeSelection, type: item.type })}
            >
              <span className="ds-vector-swatch">
                <VectorPreview
                  kind="shape"
                  type={item.type}
                  outline={item.type === shapeType && outline}
                  ink={item.type === shapeType ? (liveInk ?? shapeInk) : undefined}
                />
              </span>
              <span>{item.name[locale]}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="ds-sticker-grid" role="group" aria-label={labels.stickers}>
          {stickers.map((item) => {
            const name = item.name[locale];
            const inspected = item.id === stickerId;
            const colors = stickerInks[item.id];
            const displayed = inspected && configuring ? displayedColors : (colors ?? item.palette);
            const selection = { kind: "sticker", id: item.id, colors } as const;
            const previewLabel = `${copy.imagePreview.open} · ${name}`;
            const addLabel = `${copy.properties.add} · ${name} · ${copy.workspace[side]}`;
            return (
              <article
                key={item.id}
                className="ds-library-card ds-sticker-card"
                data-inspected={inspected}
              >
                <button
                  type="button"
                  className="ds-artwork ds-vector-card"
                  data-vector-id={item.id}
                  aria-label={name}
                  aria-description={labels[item.mode]}
                  title={`${copy.library.inspect}: ${name} · ${labels[item.mode]}`}
                  aria-pressed={inspected}
                  ref={inspected ? selectedCard : undefined}
                  onClick={() => configure(selection)}
                >
                  <span className="ds-artwork-image">
                    <VectorPreview {...selection} colors={displayed} />
                    {inspected && (
                      <span className="ds-library-inspected">
                        <StudioIcon name="eye" />
                      </span>
                    )}
                    {item.mode !== "fixed" && (
                      <span className="ds-vector-palette" aria-hidden="true">
                        {displayed.map((color, index) => (
                          <i key={index} style={{ backgroundColor: color }} />
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="ds-library-artwork-name">{name}</span>
                </button>
                <button
                  type="button"
                  className="ds-library-preview"
                  aria-label={previewLabel}
                  title={previewLabel}
                  aria-haspopup="dialog"
                  onClick={() => previewVector(selection, name, item.viewBox[2], item.viewBox[3])}
                >
                  <StudioIcon name="previewImage" />
                  <span>{labels.inspect}</span>
                </button>
                <button
                  type="button"
                  className="ds-library-add"
                  aria-label={addLabel}
                  title={addLabel}
                  onClick={() => place(selection, name)}
                >
                  <StudioIcon name="plus" />
                  <span>{copy.library.addShort}</span>
                </button>
              </article>
            );
          })}
        </div>
      )}
      <span
        role="status"
        className={status === copy.editor.invalid ? "ds-library-feedback" : "ds-accessible-help"}
      >
        {status}
      </span>
      {preview && (
        <ImagePreview
          copy={copy}
          locale={locale}
          side={side}
          image={preview.image}
          graphic={<VectorPreview {...preview.selection} />}
          caption={preview.selection.kind === "shape" ? labels.shapes : labels.stickers}
          icon={preview.selection.kind === "shape" ? "shapes" : "sticker"}
          onClose={() => setPreview(null)}
          onAdd={() => place(preview.selection, preview.image.name)}
        />
      )}
    </div>
  );
}
