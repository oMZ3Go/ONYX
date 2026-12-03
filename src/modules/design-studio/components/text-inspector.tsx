import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { StudioCopy } from "../types";
import type { Editor } from "../editor/use-editor";
import type { DesignObject } from "../editor/document";
import { loadTextFont, textFonts } from "../editor/text-fonts";
import {
  supportsLetterSpacing,
  textLimits,
  textSettings,
  type TextSettings,
} from "../editor/text-model";
import { StudioIcon } from "./studio-icon";
import { Ink } from "./ink-control";
import { TextFontPicker, fontChange } from "./text-font-picker";

function TypeNumber({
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
  const n = Number(draft);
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
        type="number"
        dir="ltr"
        aria-label={label}
        step="any"
        min={range.min}
        max={range.max}
        disabled={disabled}
        value={draft ?? Number(value.toFixed(3))}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? message : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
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
        <small id={message}>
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
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TextInspector({
  object,
  editor,
  copy,
}: {
  object: Extract<DesignObject, { kind: "text" }>;
  editor: Editor;
  copy: StudioCopy;
}) {
  const s = textSettings(object),
    labels = copy.textTools,
    controller = editor.controller;
  const face = textFonts.find((font) => font.id === s.fontId);
  const [feedback, setFeedback] = useState("");
  const [pendingFont, setPendingFont] = useState<{
    id: string;
    style: TextSettings["style"];
  } | null>(null);
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
      controller.clearTextAppearance();
    },
    [controller],
  );
  const update = (patch: Partial<TextSettings>) => {
    try {
      controller.updateText(object.id, patch);
      setFeedback("");
    } catch {
      setFeedback(copy.textEditing.invalid);
    }
  };
  const font = async (id: string, style = s.style) => {
    const ticket = ++request.current;
    const revision = controller.getSnapshot().project.revision;
    const patch = fontChange(id, { ...s, style });
    setPendingFont({ id, style });
    setFeedback(copy.textEditing.loading);
    try {
      await loadTextFont(id, patch.style, s.text);
      if (ticket === request.current) {
        if (controller.getSnapshot().project.revision === revision) update(patch);
        else setFeedback("");
        setPendingFont(null);
      }
    } catch {
      if (ticket === request.current) setFeedback(copy.textEditing.fontError);
    }
  };
  const numeric = (
    key: "fontSize" | "letterSpacing" | "lineHeight" | "layoutWidth",
    label: string,
    disabled = false,
  ) => (
    <TypeNumber
      label={label}
      value={s[key]}
      range={textLimits[key]}
      disabled={disabled}
      error={labels.invalidNumber}
      commit={(n) => update({ [key]: n })}
    />
  );
  const blankShadow = { color: "#102e40", opacity: 0.6, offsetX: 2, offsetY: 3, blur: 3 };
  const bold = face?.weights.find((weight) => weight >= 700);
  const regular = face?.weights.find((weight) => weight >= 400) ?? face?.weights[0];
  return (
    <fieldset
      className="ds-text-inspector ds-element-group ds-type-section"
      disabled={object.locked || !object.visible}
    >
      <legend>
        <StudioIcon name="typeText" />
        {labels.typography}
      </legend>
      <button
        type="button"
        className="ds-text-edit"
        aria-label={copy.textEditing.edit}
        onClick={() => controller.beginTextEdit(object.id)}
      >
        <StudioIcon name="editText" />
        {copy.textEditing.edit}
      </button>
      <p className="ds-content-excerpt" dir="auto">
        {s.text}
      </p>
      <TextFontPicker
        value={pendingFont?.id ?? s.fontId}
        copy={copy}
        onChange={(id) => void font(id)}
      />
      <div className="ds-type-grid">
        {numeric("fontSize", labels.size)}
        <label className="ds-type-field">
          <span>{labels.weight}</span>
          <select value={s.weight} onChange={(e) => update({ weight: Number(e.target.value) })}>
            {(face?.weights ?? [s.weight]).map((weight) => (
              <option key={weight} value={weight}>
                {weight}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="ds-text-emphasis" dir="ltr">
        <Emphasis
          label={labels.bold}
          pressed={s.weight >= 700}
          disabled={!bold || !regular}
          onClick={() => update({ weight: s.weight >= 700 ? regular : bold })}
        >
          <b aria-hidden="true">B</b>
        </Emphasis>
        <Emphasis
          label={labels.italic}
          pressed={s.style === "italic"}
          disabled={!face?.italic}
          onClick={() => void font(s.fontId, s.style === "italic" ? "normal" : "italic")}
        >
          <i aria-hidden="true">I</i>
        </Emphasis>
        <Emphasis
          label={labels.underline}
          pressed={s.underline}
          onClick={() => update({ underline: !s.underline })}
        >
          <u aria-hidden="true">U</u>
        </Emphasis>
        <Emphasis
          label={labels.strike}
          pressed={s.strike}
          onClick={() => update({ strike: !s.strike })}
        >
          <s aria-hidden="true">S</s>
        </Emphasis>
      </div>
      <h4 className="ds-type-heading">
        <StudioIcon name="alignLeft" />
        {copy.creativeTools.layout}
      </h4>
      <div className="ds-type-grid">
        <label className="ds-type-field">
          <span>{labels.align}</span>
          <select
            value={s.align}
            onChange={(e) => update({ align: e.target.value as TextSettings["align"] })}
          >
            {(["left", "center", "right"] as const).map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="ds-type-field">
          <span>{labels.direction}</span>
          <select
            value={s.direction}
            onChange={(e) => update({ direction: e.target.value as TextSettings["direction"] })}
          >
            {(["auto", "ltr", "rtl"] as const).map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
          </select>
        </label>
        {numeric("lineHeight", labels.lineHeight)}
        {numeric("letterSpacing", labels.tracking, !supportsLetterSpacing(s.text))}
      </div>
      {!supportsLetterSpacing(s.text) && (
        <small className="ds-subtle">{labels.arabicTracking}</small>
      )}
      {numeric("layoutWidth", labels.boxWidth)}
      <details className="ds-type-details">
        <summary>
          <StudioIcon className="ds-label-icon" name="fill" />
          {labels.appearance}
        </summary>
        <div className="ds-type-section">
          <Ink
            label={labels.ink}
            value={s.fill}
            swatches
            copy={copy}
            preview={(fill) => controller.previewTextAppearance(object.id, { fill })}
            change={(fill) => {
              controller.clearTextAppearance();
              if (fill.toLowerCase() !== s.fill.toLowerCase()) update({ fill });
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={!!s.stroke}
              onChange={(e) =>
                update({ stroke: e.target.checked ? { color: "#102e40", width: 2 } : null })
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
                preview={(strokeInk) => controller.previewTextAppearance(object.id, { strokeInk })}
                change={(color) => update({ stroke: { ...s.stroke!, color } })}
              />
              <TypeNumber
                label={labels.strokeWidth}
                value={s.stroke.width}
                range={textLimits.strokeWidth}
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
                preview={(shadowInk) => controller.previewTextAppearance(object.id, { shadowInk })}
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
        </div>
      </details>
      {feedback && (
        <p role="status" className="ds-subtle">
          {feedback}{" "}
          {feedback === copy.textEditing.fontError && pendingFont && (
            <button type="button" onClick={() => void font(pendingFont.id, pendingFont.style)}>
              {copy.textEditing.retry}
            </button>
          )}
        </p>
      )}
    </fieldset>
  );
}
