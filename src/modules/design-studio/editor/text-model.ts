import { isAlignment } from "./stroke";
import type { TextObject, TextTypography } from "./document";
import { studioFont } from "./text-fonts";

export const textLimits = {
  length: 2048,
  lines: 64,
  objects: 96,
  layoutHeight: 8192,
  fontSize: { min: 4, max: 512 },
  lineHeight: { min: 0.7, max: 3 },
  letterSpacing: { min: -4, max: 24 },
  layoutWidth: { min: 24, max: 4096 },
  scale: { min: 10, max: 1000 },
  strokeWidth: { min: 0, max: 24 },
  shadowBlur: { min: 0, max: 48 },
  shadowOffset: { min: -96, max: 96 },
} as const;
export type TextSettings = Pick<
  TextObject,
  | "text"
  | "fontId"
  | "fontSize"
  | "weight"
  | "style"
  | "fill"
  | "lineHeight"
  | "align"
  | "direction"
> &
  Required<Omit<TextTypography, "noFill">> &
  Pick<TextTypography, "noFill">;
export function defaultTextSettings(locale: "en" | "ar"): TextSettings {
  return {
    text: "",
    fontId: locale === "ar" ? "noto-sans-arabic" : "inter",
    fontSize: 72,
    weight: 700,
    style: "normal",
    fill: "#ffffff",
    lineHeight: 1.25,
    align: "center",
    direction: "auto",
    layoutWidth: 540,
    scaleX: 100,
    scaleY: 100,
    letterSpacing: 0,
    underline: false,
    strike: false,
    stroke: null,
    shadow: null,
  };
}
export function textSettings(o: TextObject): TextSettings {
  return {
    text: o.text,
    fontId: o.fontId,
    fontSize: o.fontSize,
    weight: o.weight,
    style: o.style,
    fill: o.fill,
    lineHeight: o.lineHeight,
    align: o.align,
    direction: o.direction,
    scaleX: 100,
    scaleY: 100,
    ...(o.typography ?? {
      layoutWidth: o.transform.width,
      letterSpacing: 0,
      underline: false,
      strike: false,
      stroke: null,
      shadow: null,
    }),
  };
}
export function supportsLetterSpacing(text: string) {
  return !/\p{Script_Extensions=Arabic}/u.test(text);
}
export function paragraphDirection(
  text: string,
  direction: TextSettings["direction"],
): "rtl" | "ltr" {
  if (direction !== "auto") return direction;
  const first = text.match(/\p{L}/u)?.[0] ?? "";
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(first) ? "rtl" : "ltr";
}
export function textName(content: string) {
  const first = content.trim().replace(/\s+/gu, " ");
  return [...first].slice(0, 64).join("");
}
const hex = (v: string) => /^#[a-f\d]{6}$/iu.test(v);
const inRange = (n: number, r: { min: number; max: number }) =>
  Number.isFinite(n) && n >= r.min && n <= r.max;
export function checkedText(s: TextSettings): TextSettings {
  const font = studioFont(s.fontId);
  if (
    typeof s.text !== "string" ||
    !s.text.trim() ||
    s.text.length > textLimits.length ||
    s.text.split(/\r\n?|\n/u).length > textLimits.lines ||
    !inRange(s.fontSize, textLimits.fontSize) ||
    !inRange(s.lineHeight, textLimits.lineHeight) ||
    !inRange(s.layoutWidth, textLimits.layoutWidth) ||
    !inRange(s.scaleX, textLimits.scale) ||
    !inRange(s.scaleY, textLimits.scale) ||
    !inRange(s.letterSpacing, textLimits.letterSpacing) ||
    !font.weights.includes(s.weight) ||
    !(s.style === "normal" || (s.style === "italic" && font.italic)) ||
    !["auto", "rtl", "ltr"].includes(s.direction) ||
    !["left", "right", "center"].includes(s.align) ||
    !hex(s.fill) ||
    (s.noFill !== undefined && typeof s.noFill !== "boolean") ||
    (s.noFill && !s.stroke?.width) ||
    typeof s.underline !== "boolean" ||
    typeof s.strike !== "boolean"
  )
    throw new Error("Invalid text settings");
  if (
    s.stroke &&
    ((s.stroke.alignment !== undefined && !isAlignment(s.stroke.alignment)) ||
      !hex(s.stroke.color) ||
      !inRange(s.stroke.width, textLimits.strokeWidth))
  )
    throw new Error("Invalid text outline");
  if (
    s.shadow &&
    (!hex(s.shadow.color) ||
      !inRange(s.shadow.opacity, { min: 0, max: 1 }) ||
      !inRange(s.shadow.blur, textLimits.shadowBlur) ||
      !inRange(s.shadow.offsetX, textLimits.shadowOffset) ||
      !inRange(s.shadow.offsetY, textLimits.shadowOffset))
  )
    throw new Error("Invalid text shadow");
  return {
    ...s,
    text: s.text.replace(/\r\n?/gu, "\n"),
    letterSpacing: supportsLetterSpacing(s.text) ? s.letterSpacing : 0,
  };
}
export function textFields(settings: TextSettings) {
  const {
    noFill,
    layoutWidth,
    scaleX,
    scaleY,
    letterSpacing,
    underline,
    strike,
    stroke,
    shadow,
    ...base
  } = settings;
  return {
    ...base,
    name: textName(base.text),
    language: /\p{Script=Arabic}/u.test(base.text) ? "ar" : "en",
    typography: {
      ...(noFill && { noFill: true }),
      layoutWidth,
      ...(scaleX !== 100 && { scaleX }),
      ...(scaleY !== 100 && { scaleY }),
      letterSpacing,
      underline,
      strike,
      stroke,
      shadow,
    },
  };
}
export function outlineOnly(s: TextSettings, enabled: boolean): Partial<TextSettings> {
  return {
    noFill: enabled,
    stroke:
      enabled && !s.stroke?.width
        ? { color: s.stroke?.color ?? s.fill, width: 2, alignment: s.stroke?.alignment ?? "center" }
        : s.stroke,
  };
}
