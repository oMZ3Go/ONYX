import { useEffect, useRef, useState } from "react";
import type { StudioCopy } from "../types";
import { loadTextFont, textFontFamily, textFonts, type StudioFont } from "../editor/text-fonts";
import { StudioIcon } from "./studio-icon";
import type { TextSettings } from "../editor/text-model";

export function fontChange(
  fontId: string,
  current: TextSettings,
): Pick<TextSettings, "fontId" | "weight" | "style"> {
  const font = textFonts.find((item) => item.id === fontId)!;
  const weight = font.weights.reduce(
    (closest: number, n: number) =>
      Math.abs(n - current.weight) < Math.abs(closest - current.weight) ? n : closest,
    font.weights[0]!,
  );
  return { fontId, weight, style: font.italic ? current.style : "normal" };
}

function FontSample({ font, copy }: { font: StudioFont; copy: StudioCopy }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<"waiting" | "ready" | "failed">("waiting");
  const sample = font.languages.includes("ar")
    ? copy.creativeTools.specimenArabic
    : copy.creativeTools.specimenEnglish;
  useEffect(() => {
    let live = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadTextFont(font.id, "normal", sample).then(
        () => live && setStatus("ready"),
        () => live && setStatus("failed"),
      );
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [font.id, sample]);
  return (
    <span
      ref={ref}
      className="ds-font-example"
      data-loaded={status}
      dir="auto"
      style={status === "ready" ? { fontFamily: textFontFamily(font.id) } : undefined}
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
  onChange,
  copy,
  creation = false,
}: {
  value: string;
  onChange: (fontId: string) => void;
  copy: StudioCopy;
  creation?: boolean;
}) {
  const [script, setScript] = useState<"all" | "ar" | "en">("all");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const words = copy.creativeTools;
  const labels = copy.textTools;
  const fonts = textFonts.filter(
    (font) =>
      font.id === value ||
      script === "all" ||
      font.languages.some((language) => language === script),
  );
  const matches = textFonts.filter(
    (font) =>
      (!creation || script === "all" || font.languages.some((language) => language === script)) &&
      (category === "all" || font.category === category) &&
      font.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const family = (
    <label className="ds-type-field">
      <span>{labels.family}</span>
      <select data-font="" value={value} onChange={(e) => onChange(e.target.value)}>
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
      {!creation && family}
      <details
        className="ds-font-browser"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>
          <StudioIcon name="typeText" />
          {words.fontBrowser}
          <StudioIcon name="chevron" />
        </summary>
        {open && (
          <div className="ds-font-browser-content">
            {creation && (
              <>
                <div className="ds-type-section">
                  <span className="ds-type-label">{labels.language}</span>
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
                </div>
                {family}
              </>
            )}
            <label className="ds-type-field">
              <span>{words.fontSearch}</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label className="ds-type-field">
              <span>{words.classification}</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="all">{words.allStyles}</option>
                {(["sans", "display", "mono", "serif", "hand"] as const).map((key) => (
                  <option key={key} value={key}>
                    {key === "display" ? words.displayType : words[key]}
                  </option>
                ))}
              </select>
            </label>
            <div className="ds-font-results" aria-label={words.fontBrowser}>
              {matches.length ? (
                matches.map((font) => (
                  <button
                    type="button"
                    key={font.id}
                    aria-pressed={value === font.id}
                    aria-label={font.name}
                    onClick={() => onChange(font.id)}
                  >
                    <strong>{font.name}</strong>
                    <small>
                      <bdi>
                        {font.weights.length === 1
                          ? font.weights[0]
                          : font.weights[0] + "–" + font.weights.at(-1)}
                      </bdi>{" "}
                      · {font.languages.map((l) => labels[l]).join(" / ")}
                      {font.italic ? " · " + labels.italic : ""}
                    </small>
                    <FontSample font={font} copy={copy} />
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
