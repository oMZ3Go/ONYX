import type { PlaceDraft } from "./placement-draft";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  defaultTextSettings,
  supportsLetterSpacing,
  textLimits,
  type TextSettings,
} from "../editor/text-model";
import { loadPresetFont, loadTextFont, textFontFamily } from "../editor/text-fonts";
import { availableTextLayout, drawText } from "../editor/text-layout";
import type { Editor } from "../editor/use-editor";
import type { LocalizedStudioProps } from "../types";
import { StudioIcon } from "./studio-icon";
import { DraftPlacement, usePartDraft } from "./garment-part-control";
import { contrastingInk, Ink } from "./ink-control";
import { TextFontPicker, fontChange } from "./text-font-picker";
import { TextEffects, TextEmphasis, TypeNumber } from "./text-format-controls";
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

function DraftProof({ settings, label }: { settings: TextSettings; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const layout = availableTextLayout(settings);
    if (!layout) {
      canvas.width = canvas.height = 0;
      return;
    }
    // Paint the canonical lines and decorations into a bounded preview bitmap.
    const scale = Math.min(1, 720 / layout.width, 320 / layout.height);
    canvas.width = Math.ceil(layout.width * scale);
    canvas.height = Math.ceil(layout.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(scale, scale);
    drawText(ctx, settings, layout);
  }, [settings]);
  return (
    <canvas
      data-ink={settings.fill}
      data-font={settings.fontId}
      ref={ref}
      className="ds-draft-proof"
      role="img"
      aria-label={label}
      style={{ backgroundColor: contrastingInk(settings.fill) }}
    />
  );
}

function DraftComposer({
  draft,
  copy,
  busy,
  ready,
  change,
  children,
}: {
  draft: TextSettings;
  copy: LocalizedStudioProps["copy"];
  busy: boolean;
  ready: boolean;
  change: (patch: Partial<TextSettings>) => void;
  children: ReactNode;
}) {
  const labels = copy.textTools;
  const [effectInk, setEffectInk] = useState<{ effect: "stroke" | "shadow"; ink: string } | null>(
    null,
  );
  const [inkPreview, setInkPreview] = useState<string | null>(null);
  const [formatOpen, setFormatOpen] = useState(false);
  const formatId = useId();
  const ink = inkPreview ?? draft.fill;
  let proof = ink === draft.fill ? draft : { ...draft, fill: ink };
  if (effectInk?.effect === "stroke" && draft.stroke)
    proof = { ...proof, stroke: { ...draft.stroke, color: effectInk.ink } };
  if (effectInk?.effect === "shadow" && draft.shadow)
    proof = { ...proof, shadow: { ...draft.shadow, color: effectInk.ink } };
  return (
    <>
      <label className="ds-type-field ds-draft-field">
        <span className="ds-accessible-help">{copy.textEditing.content}</span>
        <textarea
          className="ds-draft-specimen"
          aria-busy={busy}
          dir={draft.direction}
          rows={2}
          maxLength={textLimits.length}
          placeholder={labels.placeholder}
          value={draft.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </label>
      {ready && draft.text.trim() && <DraftProof label={labels.specimen} settings={proof} />}
      {children}
      <div className="ds-type-grid">
        {" "}
        <TypeNumber
          label={labels.size}
          value={draft.fontSize}
          range={textLimits.fontSize}
          error={labels.invalidNumber}
          commit={(fontSize) => change({ fontSize })}
        />
        <label className="ds-type-field">
          <span>{labels.align}</span>
          <select
            value={draft.align}
            onChange={(e) => change({ align: e.target.value as TextSettings["align"] })}
          >
            {(["left", "center", "right"] as const).map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="ds-draft-format">
        <TextEmphasis
          strike
          settings={draft}
          labels={labels}
          update={change}
          changeStyle={(style) => change({ style })}
        />
        <button
          type="button"
          className="ds-draft-layout"
          aria-expanded={formatOpen}
          aria-controls={formatId}
          onClick={() => setFormatOpen(!formatOpen)}
        >
          {copy.creativeTools.layout} <StudioIcon name="chevron" />
        </button>
        <div id={formatId} hidden={!formatOpen} className="ds-draft-layout-fields">
          <div className="ds-type-grid">
            <TypeNumber
              label={labels.lineHeight}
              value={draft.lineHeight}
              range={textLimits.lineHeight}
              error={labels.invalidNumber}
              commit={(lineHeight) => change({ lineHeight })}
            />
            <label className="ds-type-field">
              <span>{labels.direction}</span>
              <select
                value={draft.direction}
                onChange={(e) => change({ direction: e.target.value as TextSettings["direction"] })}
              >
                {(["auto", "ltr", "rtl"] as const).map((key) => (
                  <option key={key} value={key}>
                    {labels[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
      <Ink
        label={labels.customColor}
        copy={copy}
        value={draft.fill}
        change={(fill) => {
          change({ fill });
          setInkPreview(null);
        }}
        preview={setInkPreview}
        textInk
        creationPalette={labels.ink}
      />
      <details className="ds-type-details ds-draft-effects">
        <summary>{labels.appearance}</summary>
        <div className="ds-type-section">
          <TextEffects
            settings={draft}
            copy={copy}
            update={(patch) => {
              setEffectInk(null);
              change(patch);
            }}
            preview={(effect, ink) => setEffectInk({ effect, ink })}
          />
        </div>
      </details>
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
  onPlace: PlaceDraft;
}) {
  const labels = copy.textTools;
  const entry = useRef<HTMLDivElement>(null);
  const placement = usePartDraft(editor);
  const [draft, setDraft] = useState<TextSettings>(() => ({
    ...defaultTextSettings(locale),
    text: labels.initial,
  }));
  const [preset, setPreset] = useState<Preset | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; ok: boolean } | null>(null);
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
      <DraftComposer
        draft={draft}
        copy={copy}
        busy={!ready && !failed}
        ready={active && ready}
        change={change}
      >
        <TextFontPicker
          value={draft.fontId}
          copy={copy}
          creation
          onChange={(id) => {
            change(fontChange(id, draft));
            setPreset(null);
          }}
        />
        {failed && (
          <div role="alert">
            {copy.textEditing.fontError}
            <button type="button" onClick={() => setAttempt((i) => i + 1)}>
              {copy.textEditing.retry}
            </button>
          </div>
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

      <DraftPlacement
        sideLabel={labels.target}
        editor={editor}
        locale={locale}
        copy={copy}
        placement={placement}
      />
      <button
        type="button"
        className="ds-text-add ds-add-reference"
        disabled={!draft.text.trim() || !ready}
        onClick={(event) =>
          onPlace(
            { kind: "text", settings: draft, garmentPart: placement.value },
            editor.state.activeSide,
            event,
          )
        }
      >
        <StudioIcon name="plus" />
        {labels.add}
        <span className="ds-accessible-help">{copy.workspace[editor.state.activeSide]}</span>
      </button>
    </div>
  );
}
