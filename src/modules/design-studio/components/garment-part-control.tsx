import { hoodTarget, hoodViewFor } from "../editor/hood-view";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { LocalizedStudioProps, Side } from "../types";
import type { DesignObject } from "../editor/document";
import type { Editor } from "../editor/use-editor";
import {
  hasPartOnSide,
  logicalRegion,
  partsForSide,
  vectorRegistration,
  type GarmentPart,
} from "../editor/garment-parts";
import { garmentPartClip, garmentPartPath } from "../editor/vector-hoodie";
import { garmentMaterialSrc } from "../editor/garment-material";
import { garmentLabels } from "../editor/garment-actions";
import { embeddedURL } from "../projects/active-resources";
import { StudioIcon } from "./studio-icon";
import { SideTarget } from "./side-target";
import { StudioOverlayHeading } from "./studio-overlay-heading";
import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { garmentPartCopy } from "./garment-part-copy";
import "./garment-part-control.css";

type Common = LocalizedStudioProps & { editor: Editor };
type PartValue = {
  side: Side;
  value?: GarmentPart;
  onChange: (part?: GarmentPart) => void;
};
type PickerProps = Common & PartValue;
type StartPicking = (button: HTMLButtonElement) => void;

function PartSelect({
  value,
  side,
  onChange,
  locale,
  label,
}: PartValue & { locale: Common["locale"]; label: string }) {
  const labels = garmentPartCopy[locale];
  const parts = partsForSide(side);
  return (
    <select
      className="ds-placement-select"
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(parts.find((key) => key === event.target.value))}
    >
      {value && value !== logicalRegion(value) && (
        <option value={value} disabled>
          {labels.parts[logicalRegion(value)]} · {labels.original}
        </option>
      )}
      <option value="">{labels.entire}</option>
      {parts.map((key) => (
        <option key={key} value={key}>
          {side === "back" && key === "torso-full"
            ? locale === "ar"
              ? "الباقي"
              : "Rest"
            : labels.parts[key]}
        </option>
      ))}
    </select>
  );
}

// Copy the visible artwork once when opening. Use the actual canvas bounds to
// account for extended planes and camera zoom. No handles, readback or export.
function PickerArtwork({ side }: { side: Side }) {
  const layer = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const source = layer.current
      ?.closest(".ds-page")
      ?.querySelector<HTMLElement>('.ds-garments [data-editor-side="' + side + '"]');
    const plane = source?.querySelector<HTMLCanvasElement>(".ds-artwork-render canvas");
    const context = layer.current?.getContext("2d");
    if (!source || !plane || !context || !plane.width || !plane.height) return;
    const frame = source.getBoundingClientRect();
    const art = plane.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    const x = 1774 / frame.width,
      y = 887 / frame.height;
    context.clearRect(0, 0, 1774, 887);
    context.save();
    context.clip(garmentPartClip(side));
    context.drawImage(
      plane,
      (art.x - frame.x) * x,
      (art.y - frame.y) * y,
      art.width * x,
      art.height * y,
    );
    context.restore();
  }, [side]);
  return <canvas aria-hidden="true" ref={layer} width={1774} height={887} />;
}

export function PartPickerContent({
  editor,
  value,
  locale,
  copy,
  side,
  title,
  onClose,
  onChange,
}: PickerProps & { title: string; onClose: () => void }) {
  const [part, setPart] = useState(value);
  const [hovered, setHovered] = useState<GarmentPart>();
  const pointer = useRef<{ id: number; x: number; y: number; part: GarmentPart } | null>(null);
  const labels = garmentPartCopy[locale];
  const src = garmentMaterialSrc(side, editor.state.project.garment);
  const current = hovered ?? part;
  return (
    <div className="ds-pick-content">
      <StudioOverlayHeading
        id={title}
        title={labels.pick}
        icon="pickPart"
        closeLabel={labels.close}
        onClose={onClose}
      />
      <div className="ds-part-dialog-body">
        <div className="ds-part-stage">
          <svg aria-hidden="true" viewBox="0 0 1774 887">
            <image width="1774" height="887" href={embeddedURL(src) ?? src} />
          </svg>
          <PickerArtwork side={side} />
          <svg
            viewBox="0 0 1774 887"
            className="ds-part-map"
            role="img"
            aria-label={copy.workspace[side]}
            onPointerLeave={() => setHovered(undefined)}
            onPointerCancel={() => {
              pointer.current = null;
              setHovered(undefined);
            }}
            onPointerMove={(event) => {
              const press = pointer.current;
              if (
                press?.id === event.pointerId &&
                Math.hypot(event.clientX - press.x, event.clientY - press.y) > 7
              ) {
                pointer.current = null;
                setHovered(undefined);
              }
            }}
          >
            {partsForSide(side).map((target) => (
              <path
                key={target}
                d={garmentPartPath(side, target)}
                data-pick-part={target}
                data-active={target === current}
                vectorEffect="non-scaling-stroke"
                onPointerEnter={(event) => {
                  if (!event.buttons && event.pointerType !== "touch") setHovered(target);
                }}
                onPointerLeave={() => setHovered(undefined)}
                onPointerDown={(event) => {
                  if (event.button !== 0 || !event.isPrimary) {
                    pointer.current = null;
                    return;
                  }
                  pointer.current = {
                    id: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    part: target,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setHovered(target);
                }}
                onPointerUp={(event) => {
                  const press = pointer.current;
                  if (
                    press?.id === event.pointerId &&
                    Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 7
                  )
                    setPart(press.part);
                  pointer.current = null;
                  setHovered(undefined);
                }}
              />
            ))}
            {current && current !== logicalRegion(current) && (
              <path
                data-active="true"
                className="ds-original-cut"
                data-pick-part={logicalRegion(current)}
                vectorEffect="non-scaling-stroke"
                d={garmentPartPath(side, current)}
              />
            )}
          </svg>
        </div>
        <div className="ds-part-field">
          <div className="ds-part-feedback">
            <span>
              {copy.workspace[side]} · {labels.show}
            </span>
            <strong aria-live="polite">
              {side === "back" && current === "torso-full"
                ? locale === "ar"
                  ? "الباقي"
                  : "Rest"
                : current
                  ? labels.parts[logicalRegion(current)]
                  : labels.entire}
            </strong>
          </div>
          <PartSelect
            side={side}
            locale={locale}
            label={labels.show}
            value={part}
            onChange={(key) => {
              setHovered(undefined);
              setPart(key);
            }}
          />
        </div>
      </div>
      <footer className="ds-overlay-footer ds-part-dialog-actions">
        <button type="button" className="ds-placement-cancel" onClick={onClose}>
          <StudioIcon name="closePreview" />
          {labels.cancel}
        </button>
        <button
          type="button"
          className="ds-overlay-primary ds-placement-apply"
          onClick={() => {
            onChange(part);
            onClose();
          }}
        >
          <StudioIcon name="check" />
          {labels.apply}
        </button>
      </footer>
    </div>
  );
}

function PartPicker({ onClosed, ...props }: PickerProps & { onClosed: () => void }) {
  const [open, setOpen] = useState(true);
  const ref = useStudioDialog(open, onClosed);
  const title = useId();
  const close = () => setOpen(false);
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-part-dialog"
      aria-labelledby={title}
      data-open={open}
      inert={!open}
      dir={props.locale === "ar" ? "rtl" : "ltr"}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (clickedBackdrop(event)) close();
      }}
    >
      <PartPickerContent {...props} title={title} onClose={close} />
    </dialog>
  );
}

export function PartField({
  onPick,
  draft,
  ...props
}: PickerProps & { onPick?: StartPicking; draft?: boolean }) {
  const { locale, value, side } = props;
  const [open, setOpen] = useState(false);
  const labels = garmentPartCopy[locale];
  return (
    <div className="ds-part-field">
      <span className="ds-part-label">
        {labels.show}
        <svg viewBox="0 0 1774 887" className="ds-part-swatch" aria-hidden="true">
          <path d={garmentPartPath(side)} opacity=".22" />
          <path d={garmentPartPath(side, value)} />
        </svg>
      </span>
      <div className="ds-part-choice">
        <PartSelect
          {...props}
          label={draft ? labels.show + " · " + garmentLabels[locale].title : labels.show}
        />
        <button
          type="button"
          className="ds-part-pick"
          aria-haspopup={onPick ? undefined : "dialog"}
          aria-expanded={onPick ? undefined : open}
          onClick={(event) => (onPick ? onPick(event.currentTarget) : setOpen(true))}
        >
          <StudioIcon name="pickPart" />
          {labels.pick}
        </button>
      </div>
      {open && <PartPicker {...props} onClosed={() => setOpen(false)} />}
    </div>
  );
}

export function usePartDraft(
  editor: Editor,
  side = editor.state.activeSide,
  initial?: GarmentPart,
) {
  const project = editor.state.project;
  const mode = hoodViewFor(editor.state, side);
  const key = project.id + "-" + side + "-" + mode;
  const [draft, setDraft] = useState<{ key: string; part?: GarmentPart }>();
  const part = draft?.key === key ? draft.part : (initial ?? hoodTarget(side, project));
  return {
    value:
      project.garment.registration === vectorRegistration && hasPartOnSide(part, side)
        ? part
        : undefined,
    change: (part?: GarmentPart) => setDraft({ key, part }),
  };
}

export function DraftPlacement({
  editor,
  copy,
  locale,
  placement,
  side = editor.state.activeSide,
  sideLabel = copy.editor.placementSide,
  onSide,
  onPick,
}: Common & {
  placement: ReturnType<typeof usePartDraft>;
  side?: Side;
  sideLabel?: string;
  onSide?: (side: Side) => void;
  onPick?: StartPicking;
}) {
  const title = garmentLabels[locale].title;
  return (
    <div className="ds-placement-controls">
      <div className="ds-placement-fields">
        {onSide ? (
          <label className="ds-preview-target">
            {title}
            <select
              className="ds-placement-select"
              value={side}
              onChange={(event) => onSide(event.currentTarget.value as Side)}
            >
              {(["front", "back"] as const).map((id) => (
                <option key={id} value={id}>
                  {copy.workspace[id]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <SideTarget editor={editor} copy={copy} locale={locale} label={sideLabel} title={title} />
        )}
        {editor.state.project.garment.registration === vectorRegistration && (
          <PartField
            draft
            editor={editor}
            side={side}
            copy={copy}
            locale={locale}
            value={placement.value}
            onChange={placement.change}
            onPick={onPick}
          />
        )}
      </div>
    </div>
  );
}

export function GarmentPartControl({
  editor,
  object,
  children,
  ...localized
}: Common & { object: DesignObject; children: ReactNode }) {
  const part = object.garmentPart;
  return (
    <fieldset
      className="ds-element-group ds-part-control ds-placement-controls"
      disabled={!object.visible || object.locked}
    >
      <div className="ds-placement-fields">
        {children}
        <PartField
          {...localized}
          editor={editor}
          side={editor.state.activeSide}
          value={part}
          onChange={(value) => {
            editor.controller.setGarmentPart(value);
          }}
        />
      </div>
      {part && (
        <button
          className="ds-element-action ds-move-into-part"
          type="button"
          onClick={() => editor.controller.recoverSelection()}
        >
          <StudioIcon name="move" />
          {garmentPartCopy[localized.locale].recover}
        </button>
      )}
    </fieldset>
  );
}
