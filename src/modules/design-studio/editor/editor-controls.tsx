import Image from "next/image";
import { useState, type ComponentProps, type MouseEventHandler } from "react";
import { StudioIcon } from "../components/studio-icon";
import { TextInspector } from "../components/text-inspector";
import { VectorInspector } from "../components/vector-inspector";
import { VectorPreview } from "./vector-preview";
import { vectorName } from "./vector-catalog";
import { SeamWrapControl } from "./seam-controls";
import { GarmentPartControl } from "../components/garment-part-control";
import { ImageEditor, EditedThumbnail } from "../components/image-editor";
import { originalDraft } from "./image-model";
import { vectorRegistration } from "./garment-parts";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "./use-editor";
import { selectionFrame } from "./resize";
import { GarmentActions, garmentLabels } from "./garment-actions";
import { hasSeamRegistration } from "./seam-mapping";

type IconName = ComponentProps<typeof StudioIcon>["name"];
type NumericField = "centerX" | "centerY" | "width" | "height" | "rotationDeg";

function Numeric({
  label,
  value,
  unit,
  visibleLabel = label,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  unit: string;
  visibleLabel?: string;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const displayValue = String(Number(value.toFixed(3)));
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim()) {
      const n = Number(draft);
      if (Number.isFinite(n) && n !== Number(displayValue)) onCommit(n);
    }
    setDraft(null);
  };
  return (
    <label className="ds-coordinate-field">
      <span>{visibleLabel}</span>
      <span className="ds-coordinate-input" dir="ltr">
        <input
          aria-label={label}
          title={label}
          type="number"
          dir="ltr"
          step="any"
          disabled={disabled}
          value={draft ?? displayValue}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
            if (event.key === "Escape") {
              event.stopPropagation();
              setDraft(null);
            }
          }}
        />
        <span aria-hidden="true">{unit}</span>
      </span>
    </label>
  );
}

function Action({
  label,
  icon,
  iconOnly,
  disabled,
  pressed,
  danger,
  onClick,
}: {
  label: string;
  icon: IconName;
  iconOnly?: boolean;
  disabled?: boolean;
  pressed?: boolean;
  danger?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <button
      type="button"
      className="ds-element-action"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      data-danger={danger || undefined}
      onClick={onClick}
    >
      <StudioIcon name={icon} />
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}

const alignIcons = {
  left: "alignLeft",
  center: "centerX",
  right: "alignRight",
  top: "alignTop",
  middle: "centerY",
  bottom: "alignBottom",
} as const;

export function TransformControls({
  editor,
  copy,
  locale,
}: { editor: Editor } & LocalizedStudioProps) {
  const { state, controller, catalog } = editor;
  const side = state.activeSide;
  const doc = state.project.sides[side];
  const selected = state.selection[side].map((id) => doc.objectsById[id]!).filter(Boolean);
  const object = selected.length === 1 ? selected[0] : undefined;
  const liveTransform = object && (state.transient[object.id] ?? object.transform);
  const artwork =
    object?.kind === "artwork"
      ? catalog.artworks.find((entry) => entry.id === object.artwork.id)
      : undefined;
  const editable = selected.every((o) => o.visible && !o.locked);
  const visible = selected.every((o) => o.visible);
  const locked = selected.every((o) => o.locked);
  const [error, setError] = useState(false);
  const [editingImage, setEditingImage] = useState(false);
  const [placementOpen, setPlacementOpen] = useState(false);
  const linkedSize = state.linkDimensions;
  const labels = copy.elementPanel;
  const run = (fn: () => void) => {
    try {
      fn();
      setError(false);
    } catch {
      setError(true);
    }
  };
  const field = (key: NumericField) =>
    object &&
    liveTransform && (
      <Numeric
        key={object.id + key}
        label={copy.editor[key]}
        value={liveTransform[key]}
        visibleLabel={key === "rotationDeg" ? labels.angle : copy.editor[key]}
        unit={key === "rotationDeg" ? "°" : "px"}
        disabled={!editable}
        onCommit={(n) => {
          if ((key === "width" || key === "height") && n < 1) setError(true);
          else run(() => controller.numeric(key, n, linkedSize));
        }}
      />
    );
  const opacity = object && (
    <Numeric
      key={object.id + "-opacity"}
      label={labels.opacity}
      value={object.opacity * 100}
      unit="%"
      disabled={!editable}
      onCommit={(n) => {
        if (n < 0 || n > 100) setError(true);
        else run(() => controller.setOpacity(n / 100));
      }}
    />
  );
  const vector = object?.kind === "shape" || object?.kind === "sticker" ? object : undefined;
  const name = vector
    ? vectorName(vector, locale)
    : (artwork?.name[locale] ?? object?.name ?? labels.selection);
  const uploaded =
    object?.kind === "image" ? editor.controller.uploads.resolve(object.assetId) : undefined;
  const edited =
    object?.kind === "image" && object.imageEdit
      ? { crop: object.crop, imageEdit: object.imageEdit }
      : undefined;
  const objectType =
    object?.kind === "text"
      ? copy.tools.text
      : object?.kind === "image"
        ? copy.uploads.type
        : vector
          ? copy.vectors[vector.kind]
          : copy.tools.artwork;
  const count = new Intl.NumberFormat(locale).format(selected.length);
  const placementAction = hasSeamRegistration(state.project) && (
    <button
      type="button"
      className="ds-element-action"
      aria-haspopup="dialog"
      disabled={!editable}
      onClick={() => setPlacementOpen(true)}
    >
      <StudioIcon name="garmentOutline" />
      {garmentLabels[locale].title}
    </button>
  );
  return (
    <section className="ds-transform-controls" aria-label={copy.editor.transform}>
      <header className="ds-element-summary" tabIndex={-1} aria-label={name}>
        <div className="ds-selection-thumbnail" aria-hidden="true">
          {vector ? (
            <VectorPreview object={vector} className="ds-vector-thumb" title={objectType} />
          ) : uploaded && edited ? (
            <EditedThumbnail
              source={{ ...uploaded.record.pixels, src: uploaded.thumbnail }}
              draft={edited}
              title={name}
            />
          ) : uploaded ? (
            <Image unoptimized src={uploaded.thumbnail} width={50} height={50} alt="" />
          ) : artwork ? (
            <Image
              src={artwork.thumbnail.src}
              width={artwork.thumbnail.width}
              height={artwork.thumbnail.height}
              alt=""
              sizes="50px"
            />
          ) : (
            <StudioIcon name={object?.kind === "text" ? "typeText" : object ? "file" : "layers"} />
          )}
        </div>
        <div>
          <p>
            {object ? objectType : copy.layers.title} <span aria-hidden="true">·</span>{" "}
            {copy.workspace[side]}
          </p>
          <h3 dir="auto">{name}</h3>
          {uploaded && (
            <small dir="ltr">
              {uploaded.record.pixels.width} × {uploaded.record.pixels.height} px
            </small>
          )}
          <p role="status">
            {copy.editor.selected}
            {object && (
              <>
                {" "}
                · {object.locked ? labels.locked : labels.unlocked} ·{" "}
                {object.visible ? labels.visible : labels.hidden}
              </>
            )}
            {!object && <> · {count}</>}
          </p>
        </div>
      </header>
      {object?.kind === "image" && uploaded && (
        <>
          <button
            type="button"
            className="ds-image-edit"
            aria-haspopup="dialog"
            disabled={!editable}
            onClick={() => setEditingImage(true)}
          >
            <StudioIcon name="cropImage" />
            {copy.imageEditing.title}
          </button>
          {editingImage && (
            <ImageEditor
              key={object.id}
              copy={copy}
              source={{ ...uploaded.record.pixels, src: uploaded.url }}
              initial={edited ?? originalDraft(uploaded.record.pixels, object.crop)}
              onClose={() => setEditingImage(false)}
              onApply={(draft) => run(() => controller.editImage(object.id, draft))}
            />
          )}
        </>
      )}
      {object && editor.state.project.garment.registration === vectorRegistration ? (
        <GarmentPartControl
          key={"part-" + object.id}
          editor={editor}
          object={object}
          locale={locale}
          copy={copy}
        >
          {placementAction}
        </GarmentPartControl>
      ) : (
        placementAction
      )}
      {object?.kind === "text" && (
        <TextInspector
          key={object.id}
          object={object}
          editor={editor}
          copy={copy}
          opacity={opacity}
        />
      )}
      {vector && (
        <VectorInspector
          key={vector.id}
          object={vector}
          editor={editor}
          copy={copy}
          locale={locale}
        />
      )}
      {!object && !editable && <p className="ds-subtle">{labels.mixedHint}</p>}
      {selected.length > 1 &&
        editable &&
        !selectionFrame(selected.map((item) => item.transform)).independent && (
          <p className="ds-subtle">{labels.mixedAxes}</p>
        )}
      {object && (
        <fieldset className="ds-element-group">
          <legend>
            <StudioIcon name="move" />
            {labels.position}
            <span className="ds-preview-unit">{labels.previewUnits}</span>
          </legend>
          <div className="ds-element-pair">
            {field("centerX")}
            {field("centerY")}
          </div>
        </fieldset>
      )}
      <fieldset className="ds-element-group">
        <legend>
          <StudioIcon name="centerX" />
          {copy.editor.align}
        </legend>
        <div className="ds-align-actions" dir="ltr">
          {(["left", "center", "right", "top", "middle", "bottom"] as const).map((edge) => (
            <Action
              key={edge}
              label={copy.editor[edge]}
              icon={alignIcons[edge]}
              iconOnly
              disabled={!editable}
              onClick={() => run(() => controller.align(edge))}
            />
          ))}
        </div>
      </fieldset>
      {placementOpen && (
        <GarmentActions
          editor={editor}
          copy={copy}
          locale={locale}
          onClose={() => setPlacementOpen(false)}
        />
      )}
      {object && liveTransform && (
        <>
          <fieldset className="ds-element-group">
            <legend>
              <StudioIcon name="expand" />
              {labels.size}
            </legend>
            <div className="ds-element-pair">
              {field("width")}
              {field("height")}
            </div>
            <button
              type="button"
              className="ds-aspect-note ds-element-action"
              aria-label={labels.proportional}
              aria-pressed={linkedSize}
              title={labels.resizeHint}
              disabled={!editable}
              onClick={() => controller.setLinkDimensions(!linkedSize)}
            >
              <StudioIcon name={linkedSize ? "linked" : "unlinked"} />
              {labels.proportional}
              <bdi dir="ltr">
                {new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(
                  liveTransform.width / liveTransform.height,
                )}{" "}
                ∶ 1
              </bdi>
            </button>
          </fieldset>
          <fieldset className="ds-element-group">
            <legend>
              <StudioIcon name="rotation" />
              {labels.rotation}
            </legend>
            <div className="ds-element-rotation">
              {field("rotationDeg")}
              <Action
                label={labels.resetRotation}
                icon="reset"
                iconOnly
                disabled={!editable || object.transform.rotationDeg === 0}
                onClick={() => run(() => controller.numeric("rotationDeg", 0))}
              />
            </div>
          </fieldset>
          <fieldset className="ds-element-group">
            <legend>
              <StudioIcon name="flipX" />
              {labels.mirror}
            </legend>
            <div className="ds-element-switches">
              {(["x", "y"] as const).map((axis) => {
                const key = axis === "x" ? "flipX" : "flipY";
                return (
                  <Action
                    key={key}
                    label={labels[key]}
                    icon={key}
                    disabled={!editable}
                    pressed={object.transform[key]}
                    onClick={() => run(() => controller.flip(axis))}
                  />
                );
              })}
            </div>
          </fieldset>
        </>
      )}
      {object && (
        <fieldset className="ds-element-group">
          <legend>
            <StudioIcon name="eye" />
            {labels.appearance}
          </legend>
          <div className="ds-element-appearance">
            {object.kind !== "text" && opacity}
            <Action
              label={object.visible ? copy.editor.hide : copy.editor.show}
              icon={object.visible ? "eye" : "eyeOff"}
              disabled={object.locked}
              onClick={() => run(() => controller.flag(object.id, "visible"))}
            />
          </div>
        </fieldset>
      )}
      <fieldset className="ds-element-group">
        <legend>
          <StudioIcon name="layers" />
          {copy.layers.order}
        </legend>
        <div className="ds-element-actions">
          <Action
            label={copy.editor.bringFront}
            icon="toFront"
            disabled={!controller.canStepOrder("forward")}
            onClick={() => run(() => controller.order("front"))}
          />
          <Action
            label={copy.editor.sendBack}
            icon="toBack"
            disabled={!controller.canStepOrder("backward")}
            onClick={() => run(() => controller.order("back"))}
          />
        </div>
      </fieldset>
      <fieldset className="ds-element-group">
        <legend>
          <StudioIcon name="duplicate" />
          {labels.actions}
        </legend>
        <div className="ds-element-actions">
          <Action
            label={locked ? copy.editor.unlock : copy.editor.lock}
            icon={locked ? "unlock" : "lock"}
            disabled={!visible}
            pressed={locked}
            onClick={() => run(() => controller.lockSelection())}
          />
          <Action
            label={copy.editor.duplicate}
            icon="duplicate"
            disabled={!editable}
            onClick={() => run(() => controller.duplicate())}
          />
          <Action
            label={copy.editor.delete}
            icon="delete"
            disabled={!editable}
            danger
            onClick={(event) => {
              event.currentTarget
                .closest(".ds-properties")
                ?.querySelector<HTMLButtonElement>(".ds-property-tabs button")
                ?.focus({ preventScroll: true });
              run(() => controller.remove());
            }}
          />
        </div>
      </fieldset>
      <SeamWrapControl editor={editor} copy={copy} locale={locale} object={object} />
      {error && (
        <p role="alert" className="ds-subtle">
          {copy.editor.invalid}
        </p>
      )}
    </section>
  );
}
