import { studioFont, textFonts, type StudioFont } from "../editor/text-fonts";
import type { StudioCopy } from "../types";

// The catalogue keeps the original family names for project portability.
// Accept common Arabic names and transliterations without renaming a family.
const alternateNames: Record<string, string> = {
  "noto-sans-arabic": "نوتو سانس عربي",
  "reem-kufi": "ريم كوفي",
  "aref-ruqaa": "عارف رقعة",
  alexandria: "الإسكندرية ألكساندريا",
  amiri: "أميري",
  cairo: "القاهرة كايرو",
  changa: "تشانغا تشانجا",
  lemonada: "ليمونادة ليمونادا",
  lalezar: "لاله زار لاليزار",
  "el-messiri": "المسيري",
  "noto-kufi-arabic": "نوتو كوفي عربي",
  "noto-naskh-arabic": "نوتو نسخ عربي",
};
function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\p{M}\sـ-]/gu, "");
}
const names = new Map(
  textFonts.map((font) => [font.id, [font.name, alternateNames[font.id] ?? ""].map(normalize)]),
);

export type FontScript = "all" | "ar" | "en";
export function matchingFonts(
  query: string,
  script: FontScript,
  category: string,
  recent: string[],
) {
  const needle = normalize(query);
  const pool = category === "recent" ? recent.map(studioFont) : textFonts;
  return pool.filter(
    (font) =>
      (script === "all" || font.languages.includes(script)) &&
      (category === "all" || category === "recent" || font.category === category) &&
      names.get(font.id)?.some((name) => name.includes(needle)),
  );
}

export function specimen(
  font: StudioFont,
  text: string,
  script: FontScript,
  words: StudioCopy["creativeTools"],
) {
  const arabic = /\p{Script_Extensions=Arabic}/u.test(text);
  const latin = /\p{Script=Latin}/u.test(text);
  // Mixed drafts use the renderer’s script fallback. A specimen in the family's
  // own script is more useful than a whole line of identical fallback glyphs.
  if (
    text.trim() &&
    ((latin && font.languages.includes("en")) ||
      (arabic && font.languages.includes("ar")) ||
      (!arabic && !latin))
  )
    return text;
  return font.languages.includes("ar") && (script !== "en" || !font.languages.includes("en"))
    ? words.specimenArabic
    : words.specimenEnglish;
}

const recentKey = "onyx:studio:recent-fonts:v1";
const maxRecent = 6;
let session: string[] = [];
export function recentFonts(): string[] {
  try {
    const raw = localStorage.getItem(recentKey);
    if (!raw || raw.length > 1024) return [];
    const stored: unknown = JSON.parse(raw);
    if (!Array.isArray(stored)) return [];
    const known = stored.filter((id): id is string => names.has(id));
    return [...new Set(known)].slice(0, maxRecent);
  } catch {
    return session;
  }
}
export function rememberFont(id: string) {
  if (typeof document !== "undefined" && document.querySelector(".ds-page[data-practice]"))
    return recentFonts();
  session = [id, ...recentFonts().filter((other) => other !== id)].slice(0, maxRecent);
  try {
    localStorage.setItem(recentKey, JSON.stringify(session));
  } catch {
    // Private sessions may disallow preference storage.
  }
  return session;
}
