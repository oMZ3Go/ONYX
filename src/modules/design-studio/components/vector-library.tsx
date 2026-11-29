import { useState } from "react";
import {
  shapeCatalog,
  stickerCatalog,
  type ShapeType,
  type StickerCategory,
} from "../editor/vector-catalog";
import { VectorPreview } from "../editor/vector-preview";
import type { Transform } from "../editor/document";
import type { Editor } from "../editor/use-editor";
import { SideTarget } from "../editor/editor-controls";
import type { LocalizedStudioProps } from "../types";
import { ImagePreview } from "./image-preview";
import { StudioIcon } from "./studio-icon";
import "./vector-tools.css";

const categories = [...new Set(stickerCatalog.map((entry) => entry.category))];
const shapeGroups = {
  basicShapes: ["rectangle", "rounded-rectangle", "square", "circle", "ellipse"],
  polygons: ["triangle", "diamond", "pentagon", "hexagon", "polygon"],
  graphicShapes: ["star", "heart", "line", "arrow", "ring"],
} satisfies Record<string, ShapeType[]>;
export type VectorInspection = { kind: "shape"; type: ShapeType } | { kind: "sticker"; id: string };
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
  onInspectVector?: (selection: VectorInspection) => void;
}) {
  const labels = copy.vectors;
  const [kind, setKind] = useState<"sticker" | "shape">("sticker");
  const [category, setCategory] = useState<StickerCategory | "all">("all");
  const [stickerId, setStickerId] = useState(stickerCatalog[0]!.id);
  const [shapeType, setShapeType] = useState<ShapeType>("rectangle");
  const [group, setGroup] = useState<keyof typeof shapeGroups | "all">("all");
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState("");
  if (!active) return null;
  const side = editor.state.activeSide;
  const stickers = stickerCatalog.filter(
    (item) => category === "all" || item.category === category,
  );
  const sticker = stickers.find((item) => item.id === stickerId) ?? stickers[0]!;
  const shapes = shapeCatalog.filter(
    (entry) => group === "all" || (shapeGroups[group] as ShapeType[]).includes(entry.type),
  );
  const shape = shapes.find((item) => item.type === shapeType) ?? shapes[0]!;
  const name = (kind === "shape" ? shape : sticker).name[locale];
  const selectedId = kind === "shape" ? shape.type : sticker.id;
  const place = () => {
    const object =
      kind === "shape"
        ? editor.controller.addShape(side, shape.type)
        : editor.controller.addSticker(side, sticker.id);
    onPlaced(object.transform);
    setStatus(copy.library.added + " · " + name + " · " + copy.workspace[side]);
  };
  const card = (
    id: string,
    title: string,
    graphic: React.ReactNode,
    choose: () => void,
    palette?: readonly string[],
  ) => (
    <button
      key={id}
      type="button"
      className="ds-vector-card"
      data-vector-id={id}
      aria-pressed={id === selectedId}
      aria-label={title}
      title={title}
      onClick={() => {
        choose();
        onInspectVector?.(kind === "shape" ? { kind, type: id as ShapeType } : { kind, id });
        setStatus("");
      }}
    >
      <span className="ds-vector-swatch">
        {graphic}
        {palette && (
          <span className="ds-vector-palette" aria-hidden="true">
            {palette.map((color, i) => (
              <i key={i} style={{ backgroundColor: color }} />
            ))}
          </span>
        )}
      </span>
      <span>{title}</span>
    </button>
  );
  return (
    <div className="ds-vector-library">
      <div className="ds-vector-modes" role="group" aria-label={copy.library.shapes}>
        {(["sticker", "shape"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={kind === mode}
            onClick={() => {
              setKind(mode);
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
          {labels.category}
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as typeof category);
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
      {kind === "shape" && (
        <label className="ds-type-field">
          {labels.shapeCategory}
          <select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value as typeof group);
              setStatus("");
            }}
          >
            <option value="all">{labels.allShapes}</option>
            {(Object.keys(shapeGroups) as (keyof typeof shapeGroups)[]).map((id) => (
              <option key={id} value={id}>
                {labels[id]}
              </option>
            ))}
          </select>
        </label>
      )}
      {editor.state.view === "both" && (
        <SideTarget editor={editor} copy={copy} locale={locale} label={copy.editor.placementSide} />
      )}
      <div className="ds-vector-placement">
        <div className="ds-vector-choice" aria-label={labels.selected}>
          <div>
            <strong dir="auto">{name}</strong>
            {kind === "sticker" && (
              <small className="ds-vector-palette-label">{labels[sticker.mode]}</small>
            )}
          </div>
          <button
            type="button"
            className="ds-vector-preview"
            aria-label={labels.inspect + " · " + name}
            title={labels.inspect}
            onClick={() => setPreview(true)}
          >
            <StudioIcon name="previewImage" />
          </button>
        </div>
        <button
          type="button"
          className="ds-add-reference ds-vector-add"
          onClick={() => {
            try {
              place();
            } catch {
              setStatus(copy.editor.invalid);
            }
          }}
        >
          <StudioIcon name="plus" />
          {copy.properties.add} · {copy.workspace[side]}
        </button>
      </div>
      <div
        className="ds-vector-grid"
        role="group"
        aria-label={kind === "sticker" ? labels.stickers : labels.shapes}
      >
        {kind === "shape"
          ? shapes.map((item) =>
              card(
                item.type,
                item.name[locale],
                <VectorPreview kind="shape" type={item.type} />,
                () => setShapeType(item.type),
              ),
            )
          : stickers.map((item) =>
              card(
                item.id,
                item.name[locale],
                <VectorPreview kind="sticker" id={item.id} />,
                () => setStickerId(item.id),
                item.mode === "fixed" ? undefined : item.palette,
              ),
            )}
      </div>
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
          image={{
            id: selectedId,
            name,
            width: kind === "shape" ? shape.size[0] : sticker.viewBox[2],
            height: kind === "shape" ? shape.size[1] : sticker.viewBox[3],
            unit: "viewBox",
          }}
          graphic={
            kind === "shape" ? (
              <VectorPreview kind="shape" type={shape.type} />
            ) : (
              <VectorPreview kind="sticker" id={sticker.id} />
            )
          }
          onClose={() => setPreview(false)}
          onAdd={() => {
            place();
            setPreview(false);
          }}
        />
      )}
    </div>
  );
}
