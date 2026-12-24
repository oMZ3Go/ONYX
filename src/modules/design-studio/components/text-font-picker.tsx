import { useEffect, useRef, useState } from "react";
import type { StudioCopy } from "../types";
import {
  closestWeight,
  loadPresetFont,
  studioFont,
  textFontFamily,
  textFonts,
  type StudioFont,
} from "../editor/text-fonts";
import { StudioIcon } from "./studio-icon";
import type { TextSettings } from "../editor/text-model";

import { matchingFonts, recentFonts, rememberFont, specimen, type FontScript } from "./font-choice";
import "./font-browser.css";

export function fontChange(
  fontId: string,
  current: TextSettings,
): Pick<TextSettings, "fontId" | "weight" | "style"> {
  const font = studioFont(fontId);
  return {
    fontId,
    weight: closestWeight(font, current.weight),
    style: font.italic ? current.style : "normal",
  };
}

function FontSample({
  font,
  copy,
  settings,
  script,
}: {
  font: StudioFont;
  copy: StudioCopy;
  settings: TextSettings;
  script: FontScript;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<"waiting" | "ready" | "failed">("waiting");
  const sample = specimen(font, settings.text, script, copy.creativeTools);
  const { weight, style } = fontChange(font.id, settings);
  const arabic = /\p{Script_Extensions=Arabic}/u.test(sample);
  const latin = !arabic || /[\p{Script=Latin}0-9]/u.test(sample);
  useEffect(() => {
    let live = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void Promise.all([
        latin && loadPresetFont(font.id, style, "en", weight),
        arabic && loadPresetFont(font.id, style, "ar", weight),
      ]).then(
        () => live && setStatus("ready"),
        () => live && setStatus("failed"),
      );
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [font.id, arabic, latin, style, weight]);
  return (
    <span
      ref={ref}
      className="ds-font-example"
      data-loaded={status}
      dir="auto"
      style={
        status === "ready"
          ? { fontFamily: textFontFamily(font.id), fontWeight: weight, fontStyle: style }
          : undefined
      }
    >
      {status === "ready"
        ? sample
        : status === "failed"
          ? copy.textEditing.fontError
          : copy.textEditing.loading}
    </span>
  );
}

export function TextFontPicker({
  value,
  settings,
  onChange,
  copy,
}: {
  value: string;
  settings: TextSettings;
  onChange: (fontId: string) => void;
  copy: StudioCopy;
}) {
  const [script, setScript] = useState<FontScript>("all");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [recent, setRecent] = useState<string[]>([]);
  function select(id: string) {
    setRecent(rememberFont(id));
    onChange(id);
  }
  const words = copy.creativeTools;
  const labels = copy.textTools;
  const fonts = textFonts.filter(
    (font) =>
      font.id === value ||
      script === "all" ||
      font.languages.some((language) => language === script),
  );
  const matches = matchingFonts(query, script, category, recent);
  const family = (
    <label className="ds-type-field">
      <span>{labels.family}</span>
      <select data-font="" value={value} onChange={(e) => select(e.target.value)}>
        {!fonts.some((font) => font.id === value) && (
          <option value={value} disabled>
            {labels.fallback}
          </option>
        )}
        {fonts.map((font) => (
          <option key={font.id} value={font.id}>
            {font.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="ds-font-picker">
      {family}
      <details
        className="ds-font-browser"
        open={open}
        onToggle={(event) => {
          if (event.currentTarget.open) setRecent(recentFonts());
          setOpen(event.currentTarget.open);
        }}
      >
        <summary>
          <StudioIcon name="typeText" />
          {words.fontBrowser}
          <StudioIcon name="chevron" />
        </summary>
        {open && (
          <div className="ds-font-browser-content">
            <div className="ds-font-filters">
              <div className="ds-text-segments" role="group" aria-label={labels.language}>
                {(["all", "en", "ar"] as const).map((language) => (
                  <button
                    type="button"
                    key={language}
                    aria-pressed={script === language}
                    onClick={() => setScript(language)}
                  >
                    {labels[language]}
                  </button>
                ))}
              </div>
              <label className="ds-type-field">
                <input
                  type="search"
                  dir="auto"
                  aria-label={words.fontSearch}
                  placeholder={words.fontSearch}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <label className="ds-type-field">
                <select
                  aria-label={words.classification}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="all">{words.allStyles}</option>
                  {recent.length > 0 && <option value="recent">{words.recentFonts}</option>}
                  {(["sans", "display", "mono", "serif", "hand"] as const).map((key) => (
                    <option key={key} value={key}>
                      {key === "display" ? words.displayType : words[key]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="ds-font-results" role="group" aria-label={words.fontBrowser}>
              {matches.length ? (
                matches.map((font) => (
                  <button
                    type="button"
                    key={font.id}
                    aria-pressed={value === font.id}
                    aria-label={font.name}
                    onClick={() => select(font.id)}
                  >
                    <strong>
                      <bdi>{font.name}</bdi>
                      {value === font.id && <StudioIcon name="check" />}
                    </strong>
                    <small>
                      <bdi>
                        {font.weights.length === 1
                          ? font.weights[0]
                          : font.weights[0] + "–" + font.weights.at(-1)}
                      </bdi>{" "}
                      · {font.languages.map((l) => labels[l]).join(" / ")}
                      {font.italic ? " · " + labels.italic : ""}
                    </small>
                    <FontSample font={font} copy={copy} settings={settings} script={script} />
                  </button>
                ))
              ) : (
                <p role="status">{words.noFonts}</p>
              )}
            </div>
          </div>
        )}
      </details>
    </div>
  );
}
