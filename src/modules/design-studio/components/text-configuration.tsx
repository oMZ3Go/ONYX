import { useId, useState, type ReactNode } from "react";
import type { StudioCopy } from "../types";
import { studioFont } from "../editor/text-fonts";
import {
  outlineOnly,
  supportsLetterSpacing,
  textLimits,
  type TextSettings,
} from "../editor/text-model";
import { StudioIcon } from "./studio-icon";
import { TextEffects, TextEmphasis, TypeNumber } from "./text-format-controls";
import { TextFontPicker } from "./text-font-picker";
import { Ink } from "./ink-control";
import type { Editor } from "../editor/use-editor";
import { TextStretch } from "./text-stretch";

// The callers own loading, transient previews and transactions. Both modes
// expose the same typography, layout, ink and effect controls in this order.
export function TextConfiguration({
  editor,
  settings: s,
  copy,
  update,
  creation = false,
  opacity,
  activeFont,
  selectFont,
  changeStyle,
  previewInk,
  commitInk,
  previewEffect,
  children,
}: {
  editor: Editor;
  settings: TextSettings;
  copy: StudioCopy;
  update: (patch: Partial<TextSettings>) => void;
  creation?: boolean;
  opacity?: ReactNode;
  activeFont?: string;
  selectFont: (id: string) => void;
  changeStyle: (style: TextSettings["style"]) => void;
  previewInk: (ink: string) => void;
  commitInk: (ink: string) => void;
  previewEffect: (effect: "stroke" | "shadow", ink: string) => void;
  children?: ReactNode;
}) {
  const labels = copy.textTools;
  const face = studioFont(s.fontId);
  const [formatOpen, setFormatOpen] = useState(!creation);
  const formatId = useId();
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
    <>
      <TextFontPicker
        value={activeFont ?? s.fontId}
        settings={s}
        copy={copy}
        onChange={selectFont}
      />
      {children}
      <div className="ds-type-grid">
        {numeric("fontSize", labels.size)}
        <label className="ds-type-field">
          <span>{labels.weight}</span>
          <select value={s.weight} onChange={(e) => update({ weight: Number(e.target.value) })}>
            {face.weights.map((weight) => (
              <option key={weight} value={weight}>
                {weight}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="ds-draft-format">
        <TextEmphasis
          strike
          settings={s}
          labels={labels}
          update={update}
          changeStyle={changeStyle}
        />
        <button
          type="button"
          className="ds-draft-layout"
          aria-expanded={formatOpen}
          aria-controls={formatId}
          onClick={() => setFormatOpen(!formatOpen)}
        >
          {copy.creativeTools.layout}
          <StudioIcon name="chevron" />
        </button>
      </div>
      <div id={formatId} hidden={!formatOpen} className="ds-draft-layout-fields">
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
      </div>
      <TextStretch settings={s} editor={editor} labels={labels} update={update} />
      <label className="ds-no-fill">
        <input
          type="checkbox"
          checked={!!s.noFill}
          onChange={(event) => update(outlineOnly(s, event.target.checked))}
        />
        {labels.noFill}
      </label>
      {!s.noFill && (
        <Ink
          label={creation ? labels.customColor : labels.ink}
          value={s.fill}
          textInk
          copy={copy}
          creationPalette={labels.ink}
          preview={previewInk}
          change={commitInk}
        />
      )}
      <details className="ds-type-details ds-draft-effects" open={!creation}>
        <summary>{labels.appearance}</summary>
        <div className="ds-type-section">
          {opacity}
          <TextEffects settings={s} copy={copy} update={update} preview={previewEffect} />
        </div>
      </details>
    </>
  );
}
