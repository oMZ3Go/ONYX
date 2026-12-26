import { StrokePosition } from "./stroke-alignment";
import { useId, useRef, useState } from "react";
import type { Editor } from "../editor/use-editor";
import type { LocalizedStudioProps } from "../types";
import { stickerDefinition } from "../editor/vector-catalog";
import {
  defaultStroke,
  cornerRadii,
  roundCorner,
  vectorLimits,
  type ShapeGeometry,
  type ShapeObject,
  type ShapePatch,
  type StickerObject,
  type VectorStroke,
} from "../editor/vector-model";
import { Ink } from "./ink-control";
import { StudioIcon } from "./studio-icon";

interface RangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  locale: string;
  percent?: boolean;
  preview: (n: number) => void;
  commit: (n: number) => void;
  cancel: () => void;
  revision: number;
}
function RangeEdit({
  label,
  value,
  min,
  max,
  step = 1,
  locale,
  percent = false,
  preview,
  commit,
  cancel,
  revision,
}: RangeProps) {
  const id = useId();
  const [draft, setDraft] = useState<number | null>(null);
  const startRevision = useRef<number | null>(null);
  const current = draft ?? value;
  const discard = () => {
    startRevision.current = null;
    setDraft(null);
    cancel();
  };
  const finish = () => {
    if (startRevision.current === null) return;
    if (revision !== startRevision.current || draft === null || draft === value) {
      discard();
      return;
    }
    startRevision.current = null;
    commit(draft);
    setDraft(null);
  };
  return (
    <label className="ds-vector-range">
      <span>{label}</span>
      <output htmlFor={id}>
        {new Intl.NumberFormat(locale, {
          style: percent ? "percent" : "decimal",
          maximumFractionDigits: 2,
        }).format(current)}
      </output>
      <input
        id={id}
        type="range"
        dir="ltr"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => {
          const n = e.currentTarget.valueAsNumber;
          if (startRevision.current === null) startRevision.current = revision;
          setDraft(n);
          preview(n);
        }}
        onPointerUp={finish}
        onPointerCancel={discard}
        onBlur={finish}
        onKeyUp={finish}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            discard();
          }
        }}
      />
    </label>
  );
}

export function VectorInspector({
  object,
  editor,
  copy,
  locale,
}: LocalizedStudioProps & { object: ShapeObject | StickerObject; editor: Editor }) {
  const { controller, state } = editor;
  const labels = copy.vectors;
  const [error, setError] = useState(false);
  const attempt = (fn: () => void) => {
    try {
      fn();
      setError(false);
    } catch {
      controller.clearVectorPreview();
      setError(true);
    }
  };
  const shared = {
    revision: state.project.revision,
    locale,
    cancel: () => controller.clearVectorPreview(),
  };
  const locked = object.locked || !object.visible;
  const feedback = error && (
    <p role="alert" className="ds-library-feedback">
      {copy.editor.invalid}
    </p>
  );
  if (object.kind === "sticker") {
    const entry = stickerDefinition(object.sticker.id);
    const color = (index: number, next: string, preview: boolean) => {
      const colors = object.colors.map((original, i) => (i === index ? next : original));
      attempt(() =>
        preview
          ? controller.previewSticker(object.id, colors)
          : controller.updateSticker(object.id, colors),
      );
    };
    return (
      <fieldset className="ds-element-group ds-vector-inspector" disabled={locked}>
        <legend>
          <StudioIcon name="sticker" />
          {labels.colors}
        </legend>
        {entry.mode === "fixed" ? (
          <small className="ds-subtle">{labels.fixed}</small>
        ) : (
          entry.colorLabels.map((role, i) => (
            <Ink
              key={i}
              copy={copy}
              label={role[locale]}
              value={object.colors[i]!}
              creationPalette={role[locale]}
              preview={(value) => color(i, value, true)}
              change={(value) => color(i, value, false)}
            />
          ))
        )}
        {feedback}
      </fieldset>
    );
  }
  const shape = object;
  const { fill, stroke, shadow } = shape;
  const geometry =
    controller.getGesture()?.shapeId === shape.id && state.vectorPreview?.kind === "shape"
      ? state.vectorPreview.geometry
      : shape.geometry;
  const change = (patch: ShapePatch) => attempt(() => controller.updateShape(shape.id, patch));
  const preview = (patch: ShapePatch) => attempt(() => controller.previewShape(shape.id, patch));
  const measure = (
    label: string,
    value: number,
    range: readonly [number, number],
    step: number,
    patch: (n: number) => ShapePatch,
    percent = false,
  ) => (
    <RangeEdit
      {...shared}
      label={label}
      value={value}
      min={range[0]}
      max={range[1]}
      step={step}
      percent={percent}
      preview={(n) => preview(patch(n))}
      commit={(n) => change(patch(n))}
    />
  );
  const parameter = (
    label: string,
    value: number,
    range: readonly [number, number],
    patch: (n: number) => ShapeGeometry,
    percent = false,
  ) => measure(label, value, range, percent ? 0.01 : 1, (n) => ({ geometry: patch(n) }), percent);
  const geometryFields = () => {
    switch (geometry.type) {
      case "rectangle":
      case "square":
      case "rounded-rectangle": {
        const radii = cornerRadii(geometry);
        return (
          <>
            <label className="ds-vector-toggle">
              <input
                type="checkbox"
                checked={!geometry.corners}
                onChange={(e) =>
                  change({
                    geometry: e.target.checked
                      ? { type: geometry.type, radius: radii[0] }
                      : { type: geometry.type, corners: radii },
                  })
                }
              />
              {labels.linkCorners}
            </label>
            {(geometry.corners ? radii : [radii[0]]).map((r, i) => (
              <div key={i}>
                {parameter(
                  geometry.corners ? labels.cornerNames[i]! : labels.radius,
                  r,
                  vectorLimits.radius,
                  (n) => roundCorner(geometry, i, n),
                )}
              </div>
            ))}
          </>
        );
      }
      case "polygon":
        return parameter(labels.sides, geometry.sides, vectorLimits.sides, (n) => ({
          ...geometry,
          sides: n,
        }));
      case "star":
        return (
          <>
            {parameter(labels.points, geometry.points, vectorLimits.points, (n) => ({
              ...geometry,
              points: n,
            }))}
            {parameter(
              labels.innerRadius,
              geometry.innerRadius,
              vectorLimits.innerRadius,
              (n) => ({ ...geometry, innerRadius: n }),
              true,
            )}
          </>
        );
      case "ring":
        return parameter(
          labels.thickness,
          geometry.thickness,
          vectorLimits.thickness,
          (n) => ({ ...geometry, thickness: n }),
          true,
        );
      case "arrow":
        return (
          <>
            {parameter(
              labels.headLength,
              geometry.headLength,
              vectorLimits.headLength,
              (n) => ({ ...geometry, headLength: n }),
              true,
            )}
            {parameter(
              labels.shaftWidth,
              geometry.shaftWidth,
              vectorLimits.shaftWidth,
              (n) => ({ ...geometry, shaftWidth: n }),
              true,
            )}
          </>
        );
      default:
        return null;
    }
  };
  const option = <K extends "style" | "cap" | "join">(
    key: K,
    options: readonly VectorStroke[K][],
  ) =>
    stroke && (
      <label className="ds-type-field">
        {labels[key]}
        <select
          value={stroke[key]}
          onChange={(e) => change({ stroke: { ...stroke, [key]: e.target.value } })}
        >
          {options.map((s) => (
            <option key={s} value={s}>
              {labels[s]}
            </option>
          ))}
        </select>
      </label>
    );
  const geometryControls = geometryFields();
  return (
    <fieldset className="ds-element-group ds-vector-inspector" disabled={locked}>
      <legend>
        <StudioIcon name="shapes" />
        {labels.appearance}
      </legend>
      {geometryControls && (
        <div className="ds-vector-fields" role="group" aria-label={labels.geometry}>
          {geometryControls}
        </div>
      )}
      {geometry.type !== "line" && (
        <>
          <label className="ds-vector-toggle">
            <input
              type="checkbox"
              checked={!!fill}
              onChange={(e) =>
                change({ fill: e.target.checked ? { color: "#a8d2e6", opacity: 1 } : null })
              }
            />
            {labels.fill}
          </label>
          {fill && (
            <>
              <Ink
                copy={copy}
                label={labels.fillColor}
                value={fill.color}
                creationPalette={labels.fillColor}
                change={(color) => change({ fill: { ...fill, color } })}
                preview={(color) => preview({ fill: { ...fill, color } })}
              />
              {measure(
                labels.fillOpacity,
                fill.opacity,
                [0, 1],
                0.01,
                (n) => ({ fill: { ...fill, opacity: n } }),
                true,
              )}
            </>
          )}
        </>
      )}
      <label className="ds-vector-toggle">
        <input
          type="checkbox"
          checked={!!stroke}
          onChange={(e) => change({ stroke: e.target.checked ? defaultStroke : null })}
        />
        {labels.stroke}
      </label>
      {geometry.type === "line" && !stroke && (
        <small role="status" className="ds-subtle">
          {labels.outlineRequired}
        </small>
      )}
      {stroke && (
        <>
          <Ink
            copy={copy}
            label={labels.strokeColor}
            creationPalette={labels.strokeColor}
            value={stroke.color}
            change={(color) => change({ stroke: { ...stroke, color } })}
            preview={(color) => preview({ stroke: { ...stroke, color } })}
          />
          {geometry.type !== "line" && (
            <StrokePosition
              copy={copy}
              value={stroke.alignment ?? "center"}
              change={(alignment) => change({ stroke: { ...stroke, alignment } })}
            />
          )}
          {measure(labels.strokeWidth, stroke.width, [0, vectorLimits.strokeWidth], 0.25, (n) => ({
            stroke: { ...stroke, width: n },
          }))}
          <details>
            <summary>
              <StudioIcon className="ds-label-icon" name="stroke" />
              {labels.style}
            </summary>
            <div>
              {measure(
                labels.strokeOpacity,
                stroke.opacity,
                [0, 1],
                0.01,
                (n) => ({ stroke: { ...stroke, opacity: n } }),
                true,
              )}
              {option("style", ["solid", "dash", "dot"])}
              {(stroke.style === "dash" ||
                (geometry.type === "line" && stroke.style === "solid")) &&
                option("cap", ["round", "butt", "square"])}
              {!(["circle", "ellipse", "ring", "line"] as string[]).includes(geometry.type) &&
                option("join", ["round", "bevel", "miter"])}
            </div>
          </details>
        </>
      )}
      <label className="ds-vector-toggle">
        <input
          type="checkbox"
          checked={!!shadow}
          onChange={(e) =>
            change({
              shadow: e.target.checked
                ? { color: "#102e40", opacity: 0.6, blur: 3, offsetX: 2, offsetY: 3 }
                : null,
            })
          }
        />
        <StudioIcon className="ds-label-icon" name="shadow" />
        {copy.textTools.shadow}
      </label>
      {shadow && (
        <>
          <Ink
            copy={copy}
            label={copy.textTools.shadowColor}
            value={shadow.color}
            change={(color) => change({ shadow: { ...shadow, color } })}
            preview={(color) => preview({ shadow: { ...shadow, color } })}
          />
          {measure(
            copy.textTools.shadowOpacity,
            shadow.opacity,
            [0, 1],
            0.01,
            (opacity) => ({ shadow: { ...shadow, opacity } }),
            true,
          )}
          {measure(copy.textTools.blur, shadow.blur, [0, vectorLimits.shadowBlur], 1, (blur) => ({
            shadow: { ...shadow, blur },
          }))}
          {(["offsetX", "offsetY"] as const).map((key) => (
            <div key={key}>
              {measure(
                copy.textTools[key],
                shadow[key],
                [-vectorLimits.shadowOffset, vectorLimits.shadowOffset],
                1,
                (n) => ({ shadow: { ...shadow, [key]: n } }),
              )}
            </div>
          ))}
        </>
      )}
      {feedback}
    </fieldset>
  );
}
