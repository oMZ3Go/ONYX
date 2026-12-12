import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { TextEffects, TextEmphasis, TypeNumber } from "./text-format-controls";
import { Ink } from "./ink-control";
import { TextFontPicker, fontChange } from "./text-font-picker";

export function TextInspector({
  object,
  editor,
  copy,
  opacity,
}: {
  object: Extract<DesignObject, { kind: "text" }>;
  editor: Editor;
  copy: StudioCopy;
  opacity: ReactNode;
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
      <details className="ds-type-details" open>
        <summary>
          <StudioIcon className="ds-label-icon" name="fill" />
          {labels.appearance}
        </summary>
        <div className="ds-type-section">
          {opacity}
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
          <TextEffects
            settings={s}
            copy={copy}
            update={update}
            preview={(effect, ink) =>
              controller.previewTextAppearance(object.id, {
                [effect === "stroke" ? "strokeInk" : "shadowInk"]: ink,
              })
            }
          />
        </div>
      </details>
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
      <TextEmphasis
        settings={s}
        labels={labels}
        update={update}
        changeStyle={(style) => void font(s.fontId, style)}
        strike
      />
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
