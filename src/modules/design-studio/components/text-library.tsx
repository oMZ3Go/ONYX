import { useEffect, useState } from "react";
import { SideTarget } from "../editor/editor-controls";
import {
  defaultTextSettings,
  supportsLetterSpacing,
  textLimits,
  type TextSettings,
} from "../editor/text-model";
import { loadTextFont, textFontFamily } from "../editor/text-fonts";
import type { Editor } from "../editor/use-editor";
import type { LocalizedStudioProps } from "../types";
import { StudioIcon } from "./studio-icon";
import { TextFontPicker, fontChange } from "./text-font-picker";
import "./text-tools.css";

const presets = [
  "heading",
  "body",
  "display",
  "arabic",
  "editorial",
  "technical",
  "lettered",
] as const;
type Preset = (typeof presets)[number];

export function TextLibrary({
  copy,
  locale,
  editor,
  active,
  onPlace,
}: LocalizedStudioProps & {
  editor: Editor;
  active: boolean;
  onPlace: (settings: TextSettings) => void;
}) {
  const labels = copy.textTools;
  const [draft, setDraft] = useState<TextSettings>(() => ({
    ...defaultTextSettings(locale),
    text: labels.initial,
  }));
  const [preset, setPreset] = useState<Preset | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; ok: boolean } | null>(null);
  const [feedback, setFeedback] = useState("");
  // The loader picks script subsets. Changing wording within the same scripts reuses the face.
  const scriptSample = supportsLetterSpacing(draft.text) ? "ONYX" : "ONYX مرحبا";
  const faceKey = [draft.fontId, draft.style, scriptSample, attempt].join("/");
  useEffect(() => {
    if (!active) return;
    let current = true;
    void loadTextFont(draft.fontId, draft.style, scriptSample).then(
      () => {
        if (current) setLoaded({ key: faceKey, ok: true });
      },
      () => {
        if (current) setLoaded({ key: faceKey, ok: false });
      },
    );
    return () => {
      current = false;
    };
  }, [active, draft.fontId, draft.style, faceKey, scriptSample]);
  const ready = loaded?.key === faceKey && loaded.ok;
  const failed = loaded?.key === faceKey && !loaded.ok;
  const change = (patch: Partial<TextSettings>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setFeedback("");
  };
  const choosePreset = (next: Preset) => {
    const arabic = locale === "ar" || /\p{Script=Arabic}/u.test(draft.text);
    const families = {
      heading: arabic ? "noto-sans-arabic" : "space-grotesk",
      body: arabic ? "noto-sans-arabic" : "inter",
      display: arabic ? "alexandria" : "oswald",
      arabic: "amiri",
      editorial: arabic ? "amiri" : "playfair-display",
      technical: arabic ? "reem-kufi" : "ibm-plex-mono",
      lettered: arabic ? "aref-ruqaa" : "caveat",
    };
    const weight = next === "body" || next === "arabic" || next === "lettered" ? 400 : 700;
    change({
      ...fontChange(families[next], {
        ...draft,
        weight,
        style: next === "editorial" ? "italic" : "normal",
      }),
      fontSize: next === "body" ? 38 : next === "display" ? 96 : 68,
      lineHeight: next === "arabic" ? 1.6 : 1.25,
    });
    setPreset(next);
  };
  return (
    <div className="ds-text-library">
      <h3 className="ds-type-heading">
        <StudioIcon name="typeText" />
        {copy.creativeTools.createText}
      </h3>
      <label className="ds-type-field">
        <span>{copy.textEditing.content}</span>
        <textarea
          dir="auto"
          rows={2}
          maxLength={textLimits.length}
          placeholder={labels.placeholder}
          value={draft.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </label>
      {editor.state.view === "both" ? (
        <SideTarget editor={editor} copy={copy} locale={locale} label={labels.target} />
      ) : null}
      <button
        type="button"
        className="ds-text-add ds-add-reference"
        disabled={!draft.text.trim() || !ready}
        onClick={() => {
          try {
            onPlace(draft);
            setFeedback(labels.added);
          } catch {
            setFeedback(copy.textEditing.invalid);
          }
        }}
      >
        <StudioIcon name="plus" />
        {labels.add}
        <span>{copy.workspace[editor.state.activeSide]}</span>
      </button>
      <span className="ds-type-label">{labels.presets}</span>
      <div className="ds-text-presets" role="group" aria-label={labels.presets}>
        {presets.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={preset === key}
            onClick={() => choosePreset(key)}
          >
            {key === "technical" || key === "editorial" || key === "lettered"
              ? copy.creativeTools[key]
              : labels[key]}
          </button>
        ))}
      </div>
      <TextFontPicker
        value={draft.fontId}
        copy={copy}
        filter
        onChange={(id) => {
          change(fontChange(id, draft));
          setPreset(null);
        }}
      />
      <div className="ds-font-specimen" aria-label={labels.specimen} aria-busy={!ready && !failed}>
        {ready ? (
          <span
            dir="auto"
            style={{
              fontFamily: textFontFamily(draft.fontId),
              fontWeight: draft.weight,
              fontStyle: draft.style,
              fontSize: Math.min(36, Math.max(19, draft.fontSize * 0.45)),
              lineHeight: draft.lineHeight,
            }}
          >
            {draft.text || labels.placeholder}
          </span>
        ) : (
          <span role="status">
            {failed ? copy.textEditing.fontError : copy.textEditing.loading}
          </span>
        )}
        {failed && (
          <button type="button" onClick={() => setAttempt((i) => i + 1)}>
            {copy.textEditing.retry}
          </button>
        )}
      </div>
      <p
        role="status"
        className={feedback === copy.textEditing.invalid ? "ds-type-error" : "ds-accessible-help"}
      >
        {feedback}
      </p>
    </div>
  );
}
