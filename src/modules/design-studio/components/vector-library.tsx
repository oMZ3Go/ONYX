import { destination } from "../rabbit/guide";
import { StrokePosition } from "./stroke-alignment";
import { AddButton } from "./add-button";
import { useId, useRef, useState } from "react";
import {
  shapeCatalog,
  stickerCatalog,
  type ShapeType,
  type StickerCategory,
} from "../editor/vector-catalog";
import { VectorPreview } from "../editor/vector-preview";
import { stickerDefinition } from "../editor/vector-catalog";
import type { PlaceDraft, VectorInspection } from "./placement-draft";
import type { Editor } from "../editor/use-editor";
import { SideTarget } from "./side-target";
import { DraftPlacement, usePartDraft } from "./garment-part-control";
import type { GarmentPart } from "../editor/garment-parts";
import type { LocalizedStudioProps } from "../types";
import { ImagePreview, type PreviewImage } from "./image-preview";
import { StudioIcon } from "./studio-icon";
import { Ink } from "./ink-control";
import "./vector-tools.css";

const categories = [...new Set(stickerCatalog.map((entry) => entry.category))];
function VectorDraftPreview({
  part,
  selection: initial,
  image,
  copy,
  locale,
  editor,
  compact,
  onClose,
  onPlace,
}: LocalizedStudioProps & {
  selection: VectorInspection;
  part?: GarmentPart;
  image: PreviewImage;
  editor: Editor;
  compact: boolean;
  onClose: () => void;
  onPlace: PlaceDraft;
}) {
  const [draft, setDraft] = useState(initial);
  const [sample, setSample] = useState<string | null>(null);
  const [region, setRegion] = useState(0);
  const labels = copy.vectors;
  const sticker = draft.kind === "sticker" ? stickerDefinition(draft.id) : null;
  const palette = draft.kind === "sticker" ? (draft.colors ?? sticker!.palette) : [];
  const paint = draft.kind === "shape" ? (draft.ink ?? "#a8d2e6") : palette[region];
  const editable = draft.kind === "shape" || sticker?.mode !== "fixed";
  const label =
    draft.kind === "shape"
      ? draft.type === "line" || draft.outline
        ? labels.strokeColor
        : labels.fillColor
      : sticker!.colorLabels[region]?.[locale];
  const withInk = (value: string): VectorInspection =>
    draft.kind === "shape"
      ? { ...draft, ink: value }
      : { ...draft, colors: palette.map((ink, i) => (i === region ? value : ink)) };
  return (
    <ImagePreview
      copy={copy}
      locale={locale}
      side={editor.state.activeSide}
      editor={editor}
      part={part}
      image={image}
      graphic={<VectorPreview {...(sample ? withInk(sample) : draft)} />}
      caption={draft.kind === "shape" ? labels.shapes : labels.stickers}
      icon={draft.kind === "shape" ? "shapes" : "sticker"}
      onClose={onClose}
      onAdd={(side, garmentPart) => onPlace({ ...draft, garmentPart }, side)}
    >
      {compact && editable && label && paint && (
        <div className="ds-preview-paint">
          {draft.kind === "shape" && draft.type !== "line" && (
            <div className="ds-vector-modes" role="group" aria-label={labels.appearance}>
              {[false, true].map((outline) => (
                <button
                  key={String(outline)}
                  type="button"
                  aria-pressed={!!draft.outline === outline}
                  onClick={() => setDraft({ ...draft, outline })}
                >
                  {outline ? labels.stroke : labels.fill}
                </button>
              ))}
            </div>
          )}
          {draft.kind === "shape" && draft.type !== "line" && draft.outline && (
            <StrokePosition
              copy={copy}
              value={draft.alignment ?? "center"}
              change={(alignment) => setDraft({ ...draft, alignment })}
            />
          )}
          {sticker && sticker.colorLabels.length > 1 && (
            <div className="ds-sticker-regions" role="group" aria-label={labels.colors}>
              {sticker.colorLabels.map((role, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={region === i}
                  onClick={() => {
                    setRegion(i);
                    setSample(null);
                  }}
                >
                  <i style={{ backgroundColor: i === region ? (sample ?? paint) : palette[i] }} />
                  {role[locale]}
                </button>
              ))}
            </div>
          )}
          <Ink
            key={region}
            copy={copy}
            label={label}
            creationPalette={label}
            value={paint}
            preview={setSample}
            change={(value) => {
              setDraft(withInk(value));
              setSample(null);
            }}
          />
        </div>
      )}
    </ImagePreview>
  );
}
export function VectorLibrary({
  editor,
  copy,
  locale,
  active,
  compact,
  onPlace,
}: LocalizedStudioProps & {
  editor: Editor;
  active: boolean;
  compact: boolean;
  onPlace: PlaceDraft;
}) {
  const labels = copy.vectors;
  const [kind, setKind] = useState<"shape" | "sticker">("shape");
  const [category, setCategory] = useState<StickerCategory | "all">("all");
  const [stickerId, setStickerId] = useState<string | null>(null);
  const [shapeType, setShapeType] = useState<ShapeType | null>(null);
  const [alignment, setAlignment] = useState<import("../editor/stroke").StrokeAlignment>("center");
  const [outline, setOutline] = useState(false);
  const [shapeInk, setShapeInk] = useState("#a8d2e6");
  const [liveInk, setLiveInk] = useState<string | null>(null);
  const [configuring, setConfiguring] = useState(false);
  const [region, setRegion] = useState(0);
  const [stickerInks, setStickerInks] = useState<Record<string, readonly string[]>>({});
  const placement = useRef<HTMLDivElement>(null);
  const draftPlacement = usePartDraft(editor);
  const selectedCard = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const [preview, setPreview] = useState<{
    selection: VectorInspection;
    image: PreviewImage;
  } | null>(null);
  if (!active) return null;
  const side = editor.state.activeSide;
  const stickers = stickerCatalog.filter(
    (item) => category === "all" || item.category === category,
  );
  const sticker = stickers.find((item) => item.id === stickerId) ?? stickers[0]!;
  const shape = shapeCatalog.find((item) => item.type === shapeType) ?? shapeCatalog[0];
  const shapeSelection = {
    kind: "shape",
    type: shape.type,
    ink: shapeInk,
    outline,
    alignment,
  } as const;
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
    const opener = document.activeElement;
    // The configuration precedes the gallery. Preserve the user's place for the return trip.
    requestAnimationFrame(() => {
      // A user can already be typing in a placement input before this frame.
      // Stealing focus here commits pending HEX ink on blur.
      if (document.activeElement !== opener && document.activeElement !== document.body) return;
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

  return (
    <div className="ds-vector-library" data-configuring={configuring}>
      <div className="ds-vector-navigation">
        <div className="ds-vector-modes" role="group" aria-label={copy.library.shapes}>
          {(["shape", "sticker"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              data-vector-category={mode}
              aria-pressed={kind === mode}
              onClick={() => {
                if (kind === mode) return;
                setKind(mode);
                setConfiguring(false);
                setLiveInk(null);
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
      {editor.state.view === "both" && !configuring && (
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
                      }}
                    >
                      {stroke ? labels.stroke : labels.fill}
                    </button>
                  ))}
                </div>
              )}
              {shapeType !== "line" && outline && (
                <StrokePosition copy={copy} value={alignment} change={setAlignment} />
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
                }}
              />
            </div>
          ) : (
            <span className="ds-vector-fixed">{labels.fixed}</span>
          )}
          <DraftPlacement editor={editor} copy={copy} locale={locale} placement={draftPlacement} />
        </div>
      )}
      {kind === "shape" ? (
        <div
          className="ds-vector-grid"
          ref={destination("shapes")}
          tabIndex={-1}
          role="group"
          aria-label={labels.shapes}
        >
          {shapeCatalog.map((item) => (
            <button
              key={item.type}
              type="button"
              className="ds-vector-card"
              data-vector-id={item.type}
              aria-pressed={item.type === shapeType}
              ref={item.type === shapeType ? selectedCard : undefined}
              data-tooltip={item.name[locale]}
              aria-haspopup={compact ? "dialog" : undefined}
              onClick={() =>
                compact
                  ? previewVector(
                      { ...shapeSelection, type: item.type },
                      item.name[locale],
                      item.size[0],
                      item.size[1],
                    )
                  : configure({ ...shapeSelection, type: item.type })
              }
            >
              <span className="ds-vector-swatch">
                <VectorPreview
                  kind="shape"
                  type={item.type}
                  alignment={alignment}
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
                className="ds-library-card ds-gallery-card ds-sticker-card"
                data-inspected={inspected}
              >
                <button
                  type="button"
                  className="ds-artwork ds-vector-card"
                  data-vector-id={item.id}
                  aria-label={name}
                  aria-description={labels[item.mode]}
                  data-tooltip={`${copy.library.inspect}: ${name} · ${labels[item.mode]}`}
                  aria-pressed={inspected}
                  ref={inspected ? selectedCard : undefined}
                  aria-haspopup={compact ? "dialog" : undefined}
                  onClick={() =>
                    compact
                      ? previewVector(selection, name, item.viewBox[2], item.viewBox[3])
                      : configure(selection)
                  }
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
                  data-tooltip={previewLabel}
                  aria-haspopup="dialog"
                  onClick={() => previewVector(selection, name, item.viewBox[2], item.viewBox[3])}
                >
                  <StudioIcon name="previewImage" />
                  <span>{labels.inspect}</span>
                </button>
                <AddButton
                  compact
                  className="ds-library-add"
                  aria-label={addLabel}
                  data-tooltip={addLabel}
                  onClick={(event) => onPlace(selection, side, event)}
                >
                  <span>{copy.library.addShort}</span>
                </AddButton>
              </article>
            );
          })}
        </div>
      )}
      {configuring && (
        <div className="ds-vector-actions ds-creation-bar">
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
          <AddButton
            className="ds-add-reference ds-vector-add"
            aria-label={`${copy.properties.add} · ${name} · ${copy.workspace[side]}`}
            onClick={(event) =>
              onPlace({ ...selection, garmentPart: draftPlacement.value }, side, event)
            }
          >
            {copy.properties.add}
          </AddButton>
        </div>
      )}
      {preview && (
        <VectorDraftPreview
          {...preview}
          part={draftPlacement.value}
          editor={editor}
          compact={compact}
          copy={copy}
          locale={locale}
          onClose={() => setPreview(null)}
          onPlace={onPlace}
        />
      )}
    </div>
  );
}
