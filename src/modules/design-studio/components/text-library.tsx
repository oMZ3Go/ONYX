import { useEffect, useRef, useState, type ReactNode } from "react";
import { SideTarget } from "../editor/editor-controls";
import {
  defaultTextSettings,
  supportsLetterSpacing,
  textLimits,
  type TextSettings,
} from "../editor/text-model";
import { loadPresetFont, loadTextFont, textFontFamily } from "../editor/text-fonts";
import type { Editor } from "../editor/use-editor";
import type { LocalizedStudioProps } from "../types";
import { StudioIcon } from "./studio-icon";
import { contrastingInk, Ink } from "./ink-control";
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
function presetFace(key: Preset, arabic: boolean, draft: TextSettings) {
  const families = {
    heading: arabic ? "noto-sans-arabic" : "space-grotesk",
    body: arabic ? "noto-sans-arabic" : "inter",
    display: arabic ? "alexandria" : "oswald",
    arabic: "amiri",
    editorial: arabic ? "amiri" : "playfair-display",
    technical: arabic ? "reem-kufi" : "ibm-plex-mono",
    lettered: arabic ? "aref-ruqaa" : "caveat",
  };
  return fontChange(families[key], {
    ...draft,
    weight: key === "body" || key === "arabic" || key === "lettered" ? 400 : 700,
    style: key === "editorial" ? "italic" : "normal",
  });
}

function PresetSample({
  face,
  arabic,
  active,
}: {
  face: ReturnType<typeof fontChange>;
  arabic: boolean;
  active: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const sample = arabic ? "خط" : "Aa";
  const { fontId, style, weight } = face;
  useEffect(() => {
    if (!active) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadPresetFont(fontId, style, arabic ? "ar" : "en", weight).catch(() => {});
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [active, fontId, style, arabic, weight]);
  return (
    <span
      aria-hidden="true"
      ref={ref}
      style={{ fontFamily: textFontFamily(fontId), fontWeight: weight, fontStyle: style }}
    >
      {sample}
    </span>
  );
}

function DraftComposer({
  draft,
  copy,
  busy,
  change,
  children,
}: {
  draft: TextSettings;
  copy: LocalizedStudioProps["copy"];
  busy: boolean;
  change: (patch: Partial<TextSettings>) => void;
  children: ReactNode;
}) {
  const labels = copy.textTools;
  const [inkPreview, setInkPreview] = useState<string | null>(null);
  const ink = inkPreview ?? draft.fill;
  return (
    <>
      <label className="ds-type-field ds-draft-field">
        <span className="ds-accessible-help">{copy.textEditing.content}</span>
        <textarea
          className="ds-draft-specimen"
          aria-busy={busy}
          style={{
            fontFamily: textFontFamily(draft.fontId),
            fontWeight: draft.weight,
            fontStyle: draft.style,
            fontSize: Math.min(24, Math.max(17, draft.fontSize * 0.28)),
            lineHeight: draft.lineHeight,
            color: ink,
            backgroundColor: contrastingInk(ink),
          }}
          dir="auto"
          rows={2}
          maxLength={textLimits.length}
          placeholder={labels.placeholder}
          value={draft.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </label>
      {children}
      <Ink
        label={labels.customColor}
        copy={copy}
        value={draft.fill}
        change={(fill) => {
          change({ fill });
          setInkPreview(null);
        }}
        preview={setInkPreview}
        creationPalette={labels.creationPalette}
      />
    </>
  );
}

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
  const entry = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<TextSettings>(() => ({
    ...defaultTextSettings(locale),
    text: labels.initial,
  }));
  const [preset, setPreset] = useState<Preset | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; ok: boolean } | null>(null);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    const composer = entry.current;
    const sheet = composer?.closest<HTMLDialogElement>(".ds-panel-dialog");
    const viewport = window.visualViewport;
    if (!active || !composer || !sheet || !viewport || !matchMedia("(pointer: coarse)").matches)
      return;

    let fullHeight = window.innerHeight;
    let windowWidth = window.innerWidth;
    const position = {
      "--ds-text-keyboard-top": 0,
      "--ds-text-keyboard-left": 0,
      "--ds-text-keyboard-width": 0,
      "--ds-text-keyboard-height": 0,
    };
    const reset = () => {
      delete sheet.dataset.composingText;
      for (const property of Object.keys(position)) sheet.style.removeProperty(property);
    };
    const fitComposer = () => {
      if (windowWidth !== window.innerWidth) {
        windowWidth = window.innerWidth;
        fullHeight = window.innerHeight;
      }
      fullHeight = Math.max(fullHeight, window.innerHeight);
      if (
        !sheet.open ||
        sheet.inert ||
        viewport.scale > 1.02 ||
        fullHeight - viewport.height < 100
      ) {
        reset();
        return;
      }
      // Keep the action in place through pointer-up when tapping it dismisses the keyboard.
      if (!composer.contains(document.activeElement) && !sheet.dataset.composingText) return;
      const fullscreen = sheet.dataset.fullscreen === "true";
      const margin = fullscreen ? 0 : 8;
      const height = fullscreen ? viewport.height : Math.min(340, viewport.height - margin * 2);
      const width = fullscreen ? viewport.width : Math.min(540, viewport.width - margin * 2);
      const entering = !sheet.dataset.composingText;
      sheet.dataset.composingText = height < 240 ? "short" : "true";
      position["--ds-text-keyboard-top"] = viewport.offsetTop + viewport.height - height - margin;
      position["--ds-text-keyboard-left"] = viewport.offsetLeft + (viewport.width - width) / 2;
      position["--ds-text-keyboard-width"] = width;
      position["--ds-text-keyboard-height"] = height;
      for (const [property, value] of Object.entries(position)) {
        sheet.style.setProperty(property, `${value}px`);
      }
      if (entering) {
        const scroll = composer.closest<HTMLElement>(".ds-library-tools");
        if (scroll) scroll.scrollTop = 0;
      }
    };
    viewport.addEventListener("resize", fitComposer);
    viewport.addEventListener("scroll", fitComposer);
    composer.addEventListener("focusin", fitComposer);
    return () => {
      viewport.removeEventListener("resize", fitComposer);
      viewport.removeEventListener("scroll", fitComposer);
      composer.removeEventListener("focusin", fitComposer);
      reset();
    };
  }, [active]);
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
  const quickPresets: Preset[] = [
    "body",
    "heading",
    "lettered",
    locale === "ar" ? "arabic" : "display",
    "editorial",
  ];
  const change = (patch: Partial<TextSettings>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setFeedback("");
  };
  const arabic = locale === "ar" || /\p{Script=Arabic}/u.test(draft.text);
  const choosePreset = (next: Preset) => {
    change({
      ...presetFace(next, arabic, draft),
      fontSize: next === "body" ? 38 : next === "display" ? 96 : 68,
      lineHeight: next === "arabic" ? 1.6 : 1.25,
    });
    setPreset(next);
  };
  const presetButton = (key: Preset) => {
    const name =
      key === "technical" || key === "editorial" || key === "lettered"
        ? copy.creativeTools[key]
        : labels[key];
    return (
      <button
        type="button"
        key={key}
        aria-label={name}
        title={name}
        aria-pressed={preset === key}
        onClick={() => choosePreset(key)}
      >
        <PresetSample
          active={active}
          arabic={arabic || key === "arabic"}
          face={presetFace(key, arabic, draft)}
        />
        <small>{name}</small>
      </button>
    );
  };
  return (
    <div className="ds-text-library" ref={entry}>
      <DraftComposer draft={draft} copy={copy} busy={!ready && !failed} change={change}>
        {failed && (
          <div role="alert">
            {copy.textEditing.fontError}
            <button type="button" onClick={() => setAttempt((i) => i + 1)}>
              {copy.textEditing.retry}
            </button>
          </div>
        )}
        {editor.state.view === "both" && (
          <SideTarget editor={editor} copy={copy} locale={locale} label={labels.target} />
        )}
      </DraftComposer>
      <div className="ds-text-creation-styles">
        <span className="ds-type-label">{labels.presets}</span>
        <div className="ds-text-presets" role="group" aria-label={labels.presets}>
          {quickPresets.map(presetButton)}
        </div>
        <details className="ds-text-disclosure">
          <summary>{labels.morePresets}</summary>
          <div className="ds-text-presets">
            {presets.filter((key) => !quickPresets.includes(key)).map(presetButton)}
          </div>
        </details>
      </div>
      <TextFontPicker
        value={draft.fontId}
        copy={copy}
        creation
        onChange={(id) => {
          change(fontChange(id, draft));
          setPreset(null);
        }}
      />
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
        <span className="ds-accessible-help">{copy.workspace[editor.state.activeSide]}</span>
      </button>
      <p
        role="status"
        className={feedback === copy.textEditing.invalid ? "ds-type-error" : "ds-accessible-help"}
      >
        {feedback}
      </p>
    </div>
  );
}
