import { destination } from "../rabbit/guide";
import { focusDialogButton } from "../components/use-studio-dialog";
import { lazy, Suspense } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import { useRef, useState, type ComponentProps, type MouseEventHandler } from "react";
import { MobileMenu, type MobileMenuItem } from "../components/mobile-menu";
import { StudioIcon } from "../components/studio-icon";
import { TextInspector } from "../components/text-inspector";
import { VectorInspector } from "../components/vector-inspector";
import { VectorPreview } from "./vector-preview";
import { vectorName } from "./vector-catalog";
import { SeamWrapControl } from "./seam-controls";
import { GarmentPartControl } from "../components/garment-part-control";
import { ImageEditor, EditedThumbnail } from "../components/image-editor";
import { rasterLayer } from "./raster-source";
import { vectorRegistration } from "./garment-parts";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "./use-editor";
import { selectionFrame } from "./resize";
import { GarmentActions, garmentLabels } from "./garment-actions";
import { hasSeamRegistration } from "./seam-mapping";

const PixelEditor = lazy(() =>
  import("../pixels/pixel-editor").then((m) => ({ default: m.PixelEditor })),
);
type IconName = ComponentProps<typeof StudioIcon>["name"];
type NumericField = "centerX" | "centerY" | "width" | "height" | "rotationDeg";

function Numeric({
  label,
  value,
  unit,
  visibleLabel = label,
  exercise,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  unit: string;
  visibleLabel?: string;
  exercise?: string;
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
          data-exercise={exercise}
          aria-label={label}
          data-tooltip={label}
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
      data-tooltip={label}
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
  actionDock,
}: { editor: Editor; actionDock: HTMLDivElement | null } & LocalizedStudioProps) {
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
  const [editingPixels, setEditingPixels] = useState<boolean | "auto">(false);
  const [editingImage, setEditingImage] = useState(false);
  const [placementOpen, setPlacementOpen] = useState<false | "area" | "position">(false);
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
      exercise="opacity"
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
  const name = object?.customName
    ? object.name
    : vector
      ? vectorName(vector, locale)
      : (artwork?.name[locale] ?? object?.name ?? labels.selection);
  const uploaded =
    object?.kind === "image" ? editor.controller.uploads.resolve(object.assetId) : undefined;
  const raster = rasterLayer(editor, object);
  const objectType =
    object?.kind === "text"
      ? copy.tools.text
      : object?.kind === "image"
        ? copy.uploads.type
        : vector
          ? copy.vectors[vector.kind]
          : copy.tools.artwork;
  const count = new Intl.NumberFormat(locale).format(selected.length);
  const canPlace = hasSeamRegistration(state.project);
  const more: MobileMenuItem[] = [
    ...(canPlace
      ? [
          {
            id: "placement",
            label: garmentLabels[locale].position,
            icon: <StudioIcon name="hoodieMirrorX" />,
            disabled: !editable,
            onSelect: () => setPlacementOpen("position"),
          },
        ]
      : []),
    ...(["forward", "backward", "bringFront", "sendBack"] as const).map((cmd) => ({
      id: cmd,
      label: copy.editor[cmd],
      icon: (
        <StudioIcon name={cmd === "bringFront" ? "toFront" : cmd === "sendBack" ? "toBack" : cmd} />
      ),
      disabled: !controller.canStepOrder(
        cmd === "forward" || cmd === "bringFront" ? "forward" : "backward",
      ),
      separatorBefore: canPlace && cmd === "forward",
      onSelect: () =>
        run(() =>
          cmd === "forward" || cmd === "backward"
            ? controller.stepOrder(cmd)
            : controller.order(cmd === "bringFront" ? "front" : "back"),
        ),
    })),
  ];
  const placementAction = canPlace && (
    <button
      type="button"
      className="ds-element-action"
      aria-haspopup="dialog"
      disabled={!editable}
      ref={raster ? destination("placement") : undefined}
      aria-expanded={!!placementOpen}
      onClickCapture={focusDialogButton}
      onClick={() => setPlacementOpen("area")}
    >
      <StudioIcon name={raster ? "placementMark" : "garmentOutline"} />
      {raster ? copy.pixels.placement : garmentLabels[locale].title}
    </button>
  );
  return (
    <section className="ds-transform-controls" aria-label={copy.editor.transform}>
      <header className="ds-element-summary" tabIndex={-1} aria-label={name}>
        <div className="ds-selection-thumbnail" aria-hidden="true">
          {vector ? (
            <VectorPreview object={vector} className="ds-vector-thumb" title={objectType} />
          ) : raster?.edited ? (
            <EditedThumbnail source={raster.source} draft={raster.draft} title={name} />
          ) : uploaded ? (
            <Image
              draggable={false}
              unoptimized
              src={uploaded.thumbnail}
              width={50}
              height={50}
              alt=""
            />
          ) : artwork ? (
            <Image
              draggable={false}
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
          {object ? (
            <LayerName
              key={object.id}
              name={name}
              ar={locale === "ar"}
              save={(value) => controller.renameLayer(object.id, value)}
            />
          ) : (
            <h3 dir="auto">{name}</h3>
          )}
          {uploaded && (
            <small dir="ltr">
              {uploaded.record.pixels.width} × {uploaded.record.pixels.height} px
            </small>
          )}
          <p role="status" className={editable && object ? "ds-accessible-help" : undefined}>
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
      {object && raster && (
        <>
          <div className="ds-raster-actions" role="group" aria-label={copy.pixels.editTools}>
            <div className="ds-raster-primary">
              <button
                type="button"
                className="ds-image-edit"
                ref={destination("crop")}
                onClickCapture={focusDialogButton}
                aria-expanded={editingImage}
                aria-haspopup="dialog"
                disabled={!editable}
                onClick={() => setEditingImage(true)}
              >
                <StudioIcon name="cropImage" />
                {copy.imageEditing.title}
              </button>
              <button
                type="button"
                className="ds-open-pixels"
                aria-expanded={editingPixels === true}
                ref={destination("pixels")}
                onClickCapture={focusDialogButton}
                aria-haspopup="dialog"
                disabled={!editable}
                onClick={() => setEditingPixels(true)}
              >
                <StudioIcon name="workspaceTools" />
                {copy.pixels.title}
              </button>
            </div>
            <button
              type="button"
              className="ds-remove-background"
              aria-expanded={editingPixels === "auto"}
              ref={destination("background")}
              onClickCapture={focusDialogButton}
              aria-haspopup="dialog"
              disabled={!editable}
              onClick={() => setEditingPixels("auto")}
            >
              <StudioIcon name="lasso" />
              {copy.pixels.auto}
            </button>
          </div>
          {editingPixels && (
            <Suspense fallback={<span role="status">{copy.pixels.loading}</span>}>
              <PixelEditor
                auto={editingPixels === "auto"}
                key={object.id}
                controller={controller}
                t={copy.pixels}
                id={object.id}
                dimensions={raster.source}
                draft={raster.draft}
                close={() => setEditingPixels(false)}
              />
            </Suspense>
          )}
          {editingImage && (
            <ImageEditor
              key={object.id}
              copy={copy}
              source={raster.source}
              initial={raster.draft}
              onClose={() => setEditingImage(false)}
              onApply={(draft) => controller.editImage(object.id, draft)}
            />
          )}
        </>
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
          startPosition={placementOpen === "position"}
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
              data-tooltip={labels.resizeHint}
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
      <SeamWrapControl editor={editor} copy={copy} locale={locale} object={object} />
      {error && (
        <p role="alert" className="ds-subtle">
          {copy.editor.invalid}
        </p>
      )}
      {actionDock &&
        createPortal(
          <div className="ds-element-actions" role="group" aria-label={labels.actions}>
            <Action
              iconOnly
              label={copy.editor.duplicate}
              icon="duplicate"
              disabled={!editable}
              onClick={() => run(() => controller.duplicate())}
            />
            {object &&
              (["x", "y"] as const).map((axis) => {
                const key = axis === "x" ? "flipX" : "flipY";
                return (
                  <Action
                    key={key}
                    iconOnly
                    label={labels[key]}
                    icon={key}
                    disabled={!editable}
                    pressed={object.transform[key]}
                    onClick={() => run(() => controller.flip(axis))}
                  />
                );
              })}
            <Action
              iconOnly
              label={locked ? copy.editor.unlock : copy.editor.lock}
              icon={locked ? "unlock" : "lock"}
              disabled={!visible}
              pressed={locked}
              onClick={() => run(() => controller.lockSelection())}
            />
            <MobileMenu
              id="ds-element-more"
              label={labels.actions}
              trigger={<StudioIcon name="more" />}
              className="ds-element-action"
              align="end"
              items={more}
            />
            <Action
              iconOnly
              label={copy.editor.delete}
              icon="delete"
              danger
              disabled={!editable}
              onClick={(event) => {
                const owner = event.currentTarget.closest<HTMLElement>(
                  ".ds-panel-host,.ds-panel-dialog",
                );
                run(() => controller.remove());
                requestAnimationFrame(() =>
                  owner
                    ?.querySelector<HTMLElement>(
                      ".ds-layer-name,.ds-editor-side button[aria-pressed=true],[data-hoodie-color][aria-pressed=true]",
                    )
                    ?.focus({ preventScroll: true }),
                );
              }}
            />
          </div>,
          actionDock,
        )}
    </section>
  );
}

function LayerName({
  name,
  ar,
  save,
}: {
  name: string;
  ar: boolean;
  save: (value: string) => boolean;
}) {
  const [draft, setDraft] = useState<string>();
  const pencil = useRef<HTMLButtonElement>(null);
  const label = ar ? "إعادة تسمية الطبقة" : "Rename layer";
  function finish(commit: boolean) {
    if (commit && draft?.trim() !== name && !save(draft ?? "")) return;
    setDraft(undefined);
    requestAnimationFrame(() => pencil.current?.focus({ preventScroll: true }));
  }
  return (
    <div className="ds-layer-title">
      {draft === undefined ? (
        <>
          <h3 dir="auto">{name}</h3>
          <button
            type="button"
            ref={pencil}
            aria-label={label}
            data-tooltip={label}
            onClick={() => setDraft(name)}
          >
            <StudioIcon name="pencil" />
          </button>
        </>
      ) : (
        <>
          <input
            autoFocus
            dir="auto"
            maxLength={256}
            aria-label={label}
            aria-invalid={!draft.trim()}
            value={draft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape" || e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                finish(e.key === "Enter");
              }
            }}
          />
          <button
            type="button"
            aria-label={ar ? "حفظ الاسم" : "Save name"}
            disabled={!draft.trim()}
            onClick={() => finish(true)}
          >
            <StudioIcon name="check" />
          </button>
          <button type="button" aria-label={ar ? "إلغاء" : "Cancel"} onClick={() => finish(false)}>
            <StudioIcon name="closePreview" />
          </button>
        </>
      )}
    </div>
  );
}
