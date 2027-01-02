import { StrokePosition } from "./stroke-alignment";
import { useId, useState, type ReactNode } from "react";
import type { StudioCopy } from "../types";
import { textLimits, type TextSettings } from "../editor/text-model";
import { StudioIcon } from "./studio-icon";
import { Ink } from "./ink-control";
import { studioFont } from "../editor/text-fonts";

export function TypeNumber({
  label,
  value,
  range,
  disabled,
  error,
  commit,
}: {
  label: string;
  value: number;
  range: { min: number; max: number };
  disabled?: boolean;
  error: string;
  commit: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const message = useId();
  const normalized =
    draft
      ?.trim()
      .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
      .replace("−", "-")
      .replace(/[٫,]/, ".") ?? "";
  const n = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ? Number(normalized) : NaN;
  const invalid =
    draft !== null && (!draft.trim() || !Number.isFinite(n) || n < range.min || n > range.max);
  const finish = () => {
    if (invalid) return;
    if (draft !== null && n !== Number(value.toFixed(3))) commit(n);
    setDraft(null);
  };
  return (
    <label className="ds-type-field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        role="spinbutton"
        aria-valuemin={range.min}
        aria-valuemax={range.max}
        aria-valuenow={invalid || draft === null ? value : n}
        dir="ltr"
        aria-label={label}
        min={range.min}
        max={range.max}
        disabled={disabled}
        value={draft ?? Number(value.toFixed(3))}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? message : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            setDraft(
              String(
                Math.max(
                  range.min,
                  Math.min(
                    range.max,
                    (invalid || draft === null ? value : n) + (e.key === "ArrowUp" ? 1 : -1),
                  ),
                ),
              ),
            );
          }
          if (e.key === "Enter") {
            e.preventDefault();
            finish();
          }
          if (e.key === "Escape") {
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
      {invalid && (
        <small role="alert" id={message}>
          {error}{" "}
          <bdi>
            {range.min}–{range.max}
          </bdi>
        </small>
      )}
    </label>
  );
}

function Emphasis({
  label,
  pressed,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-tooltip={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TextEmphasis({
  settings,
  labels,
  update,
  changeStyle,
  strike = false,
}: {
  settings: TextSettings;
  labels: StudioCopy["textTools"];
  update: (patch: Partial<TextSettings>) => void;
  changeStyle: (style: TextSettings["style"]) => void;
  strike?: boolean;
}) {
  const face = studioFont(settings.fontId);
  const bold = face.weights.find((weight) => weight >= 700);
  const regular =
    face.weights.find((weight) => weight >= 400 && weight < 700) ??
    face.weights.find((weight) => weight < 700);
  return (
    <div className="ds-text-emphasis" dir="ltr">
      <Emphasis
        label={labels.bold}
        pressed={settings.weight >= 700}
        disabled={!bold || !regular}
        onClick={() => update({ weight: settings.weight >= 700 ? regular : bold })}
      >
        <b aria-hidden="true">B</b>
      </Emphasis>
      <Emphasis
        label={labels.italic}
        pressed={settings.style === "italic"}
        disabled={!face.italic}
        onClick={() => changeStyle(settings.style === "italic" ? "normal" : "italic")}
      >
        <i aria-hidden="true">I</i>
      </Emphasis>
      <Emphasis
        label={labels.underline}
        pressed={settings.underline}
        onClick={() => update({ underline: !settings.underline })}
      >
        <u aria-hidden="true">U</u>
      </Emphasis>
      {strike && (
        <Emphasis
          label={labels.strike}
          pressed={settings.strike}
          onClick={() => update({ strike: !settings.strike })}
        >
          <s aria-hidden="true">S</s>
        </Emphasis>
      )}
    </div>
  );
}

export function TextEffects({
  settings: s,
  copy,
  update,
  preview,
}: {
  settings: TextSettings;
  copy: StudioCopy;
  update: (patch: Partial<TextSettings>) => void;
  preview: (effect: "stroke" | "shadow", ink: string) => void;
}) {
  const labels = copy.textTools;
  const blankShadow = { color: "#102e40", opacity: 0.6, offsetX: 2, offsetY: 3, blur: 3 };
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={!!s.stroke}
          onChange={(e) =>
            update({
              stroke: e.target.checked ? { color: "#102e40", width: 2 } : null,
              ...(!e.target.checked && { noFill: false }),
            })
          }
        />{" "}
        <StudioIcon className="ds-label-icon" name="stroke" />
        {labels.stroke}
      </label>
      {s.stroke && (
        <>
          <Ink
            label={labels.strokeColor}
            value={s.stroke.color}
            copy={copy}
            preview={(ink) => preview("stroke", ink)}
            change={(color) => update({ stroke: { ...s.stroke!, color } })}
          />
          <StrokePosition
            copy={copy}
            value={s.stroke.alignment ?? "outer"}
            change={(alignment) => update({ stroke: { ...s.stroke!, alignment } })}
          />
          <TypeNumber
            label={labels.strokeWidth}
            value={s.stroke.width}
            range={s.noFill ? { ...textLimits.strokeWidth, min: 0.5 } : textLimits.strokeWidth}
            error={labels.invalidNumber}
            commit={(width) => update({ stroke: { ...s.stroke!, width } })}
          />
        </>
      )}
      <label>
        <input
          type="checkbox"
          checked={!!s.shadow}
          onChange={(e) => update({ shadow: e.target.checked ? blankShadow : null })}
        />{" "}
        <StudioIcon className="ds-label-icon" name="shadow" />
        {labels.shadow}
      </label>
      {s.shadow && (
        <>
          <Ink
            label={labels.shadowColor}
            value={s.shadow.color}
            copy={copy}
            preview={(ink) => preview("shadow", ink)}
            change={(color) => update({ shadow: { ...s.shadow!, color } })}
          />
          <div className="ds-type-grid">
            {(["opacity", "offsetX", "offsetY", "blur"] as const).map((key) => (
              <TypeNumber
                key={key}
                label={key === "opacity" ? labels.shadowOpacity : labels[key]}
                value={s.shadow![key]}
                range={
                  key === "opacity"
                    ? { min: 0, max: 1 }
                    : key === "blur"
                      ? textLimits.shadowBlur
                      : textLimits.shadowOffset
                }
                error={labels.invalidNumber}
                commit={(value) => update({ shadow: { ...s.shadow!, [key]: value } })}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
