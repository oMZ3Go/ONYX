import { textFontFamily } from "./text-fonts";
import { drawIsolated } from "./composite-cache";
import {
  paragraphDirection,
  supportsLetterSpacing,
  textLimits,
  type TextSettings,
} from "./text-model";

type Direction = "rtl" | "ltr";
interface Row {
  text: string;
  width: number;
  x: number;
  baseline: number;
  direction: Direction;
}
export interface TextLayout {
  width: number;
  height: number;
  rows: Row[];
  left: number;
  top: number;
}
let measure: CanvasRenderingContext2D | undefined;
const cache = new Map<string, TextLayout | null>();
function remember(key: string, layout: TextLayout | null) {
  cache.set(key, layout);
  if (cache.size > 96) cache.delete(cache.keys().next().value!);
}
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export function configureText(ctx: CanvasRenderingContext2D, s: TextSettings) {
  ctx.font = `${s.style} ${s.weight} ${s.fontSize}px ${textFontFamily(s.fontId)}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = (supportsLetterSpacing(s.text) ? s.letterSpacing : 0) + "px";
}
function wrapLine(paragraph: string, width: number, measureLine: (s: string) => number) {
  const result: string[] = [];
  let current = "";
  for (const token of paragraph.match(/[^\s]+|[^\S\n]+/gu) ?? []) {
    if (measureLine(current + token) <= width) {
      current += token;
      continue;
    }
    if (current.trim().length) {
      result.push(current.trimEnd());
      current = "";
    }
    if (!token.trim()) continue;
    if (measureLine(token) <= width) {
      current = token;
      continue;
    }
    // Only an overlong word is split, always at extended grapheme boundaries.
    // The complete resulting line is still shaped by the browser in one call.
    for (const { segment } of graphemes.segment(token)) {
      if (current && measureLine(current + segment) > width) {
        result.push(current);
        current = "";
      }
      current += segment;
    }
  }
  result.push(current);
  return result;
}
export function layoutText(s: TextSettings): TextLayout {
  const key = JSON.stringify([
    s.text,
    s.fontId,
    s.weight,
    s.fontSize,
    s.style,
    s.direction,
    s.align,
    s.layoutWidth,
    s.lineHeight,
    s.letterSpacing,
    s.stroke?.width,
    s.stroke?.alignment,
    s.shadow?.offsetX,
    s.shadow?.offsetY,
    s.shadow?.blur,
    s.underline,
    s.strike,
  ]);
  const previous = cache.get(key);
  if (previous === null) throw new Error("Text layout exceeds height budget");
  if (previous) return previous;
  measure ??= document.createElement("canvas").getContext("2d") ?? undefined;
  if (!measure) throw new Error("Text measurement unavailable");
  const ctx = measure;
  configureText(ctx, s);
  const stroke =
      (s.stroke?.width ?? 0) *
      (s.stroke?.alignment === "inner" ? 0 : s.stroke?.alignment === "outer" ? 1 : 0.5),
    blur = (s.shadow?.blur ?? 0) * 2,
    dx = s.shadow?.offsetX ?? 0,
    dy = s.shadow?.offsetY ?? 0;
  const padding = 2 + stroke,
    left = padding + Math.max(0, blur - dx),
    right = padding + Math.max(0, blur + dx);
  const top = padding + Math.max(0, blur - dy),
    bottom = padding + Math.max(0, blur + dy);
  const rows: Row[] = [];
  let minY = 0,
    maxY = 0,
    inkLeft = 0,
    inkRight = 0,
    longest = 0;
  for (const paragraph of s.text.split("\n")) {
    const direction = paragraphDirection(paragraph, s.direction);
    ctx.direction = direction;
    const lines = wrapLine(
      paragraph,
      Math.max(1, s.layoutWidth - left - right),
      (text) => ctx.measureText(text).width,
    );
    for (const text of lines) {
      const m = ctx.measureText(text),
        baseline = rows.length * s.fontSize * s.lineHeight;
      const ascent = m.actualBoundingBoxAscent ?? s.fontSize,
        descent = m.actualBoundingBoxDescent ?? s.fontSize * 0.2;
      minY = Math.min(minY, baseline - Math.max(s.fontSize * 0.8, ascent));
      maxY = Math.max(maxY, baseline + Math.max(s.fontSize * 0.2, descent));
      inkLeft = Math.max(inkLeft, m.actualBoundingBoxLeft || 0);
      inkRight = Math.max(inkRight, (m.actualBoundingBoxRight || 0) - m.width);
      longest = Math.max(longest, m.width);
      rows.push({ text, width: m.width, x: 0, baseline, direction });
      if (maxY - minY + top + bottom > textLimits.layoutHeight) {
        remember(key, null);
        throw new Error("Text layout exceeds height budget");
      }
    }
  }
  const width = Math.max(s.layoutWidth, left + right + inkLeft + inkRight + longest),
    height = top + bottom + maxY - minY;
  for (const row of rows) {
    const free = width - left - right - inkLeft - inkRight - row.width;
    row.x = left + inkLeft + (s.align === "right" ? free : s.align === "center" ? free / 2 : 0);
    row.baseline += top - minY;
  }
  const layout = { width, height, rows, left: left + inkLeft, top };
  remember(key, layout);
  return layout;
}
/** A previously authored frame can exceed this browser's measured ink-height budget. */
export function availableTextLayout(settings: TextSettings) {
  try {
    return layoutText(settings);
  } catch {
    return null;
  }
}
function paintGlyphs(ctx: CanvasRenderingContext2D, s: TextSettings, layout: TextLayout) {
  ctx.save();
  configureText(ctx, s);
  ctx.fillStyle = s.noFill && s.stroke ? s.stroke.color : s.fill;
  ctx.lineJoin = "round";
  const m = ctx.getTransform();
  for (const row of layout.rows) {
    ctx.direction = row.direction;
    if (s.shadow && s.shadow.opacity > 0) {
      // Canvas shadow parameters use device pixels even when the glyph has a transform.
      ctx.shadowColor =
        s.shadow.color +
        Math.round(255 * s.shadow.opacity)
          .toString(16)
          .padStart(2, "0");
      ctx.shadowBlur = Math.min(192, s.shadow.blur * Math.hypot(m.a, m.b));
      ctx.shadowOffsetX = m.a * s.shadow.offsetX + m.c * s.shadow.offsetY;
      ctx.shadowOffsetY = m.b * s.shadow.offsetX + m.d * s.shadow.offsetY;
    }
    // A legacy stroke was centered under an opaque fill, leaving half its width visible.
    const placement = s.stroke?.alignment;
    const fillFirst = placement === "center" || placement === "inner";
    if (!s.noFill && fillFirst) ctx.fillText(row.text, row.x, row.baseline);
    if (s.stroke?.width) {
      if (!s.noFill && placement === "inner") ctx.globalCompositeOperation = "source-atop";
      ctx.lineWidth = s.stroke.width * (placement === "outer" || placement === "inner" ? 2 : 1);
      ctx.strokeStyle = s.stroke.color;
      ctx.strokeText(row.text, row.x, row.baseline);
      ctx.shadowColor = "transparent";
    }
    if (placement === "inner") ctx.globalCompositeOperation = "source-over";
    if (!s.noFill && !fillFirst) ctx.fillText(row.text, row.x, row.baseline);
    ctx.shadowColor = "transparent";
  }
  if (s.noFill && s.stroke && s.stroke.alignment !== "center") {
    // Composite the full shaped paragraph, so an inner stroke on one line
    // cannot erase a previous line. Work only on this text's isolated plane.
    ctx.globalCompositeOperation =
      s.stroke.alignment === "inner" ? "destination-in" : "destination-out";
    drawIsolated(ctx, JSON.stringify(["glyphs", s]), layout.width, layout.height, (mask) => {
      configureText(mask, s);
      for (const row of layout.rows) {
        mask.direction = row.direction;
        mask.fillText(row.text, row.x, row.baseline);
      }
    });
  }
  if (s.underline || s.strike) {
    ctx.globalCompositeOperation = "source-over";
    const thickness = Math.max(0.7, s.fontSize / 18);
    for (const row of layout.rows) {
      if (s.underline) ctx.fillRect(row.x, row.baseline + s.fontSize * 0.11, row.width, thickness);
      if (s.strike) ctx.fillRect(row.x, row.baseline - s.fontSize * 0.29, row.width, thickness);
    }
  }
  ctx.restore();
}

let nativeStrokeShadow: boolean | undefined;
function supportsStrokedTextShadow() {
  if (nativeStrokeShadow !== undefined) return nativeStrokeShadow;
  const sample = document.createElement("canvas");
  sample.width = 64;
  sample.height = 24;
  const ctx = sample.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Text sampling unavailable");
  ctx.font = "18px sans-serif";
  ctx.shadowColor = "#000";
  ctx.shadowOffsetX = 32;
  ctx.strokeText("I", 3, 18);
  nativeStrokeShadow = ctx.getImageData(32, 0, 32, 24).data.some((v, i) => i % 4 === 3 && v !== 0);
  sample.width = sample.height = 0;
  return nativeStrokeShadow;
}

// Apply partial opacity once to the complete glyph/stroke/shadow composition.
export function drawText(ctx: CanvasRenderingContext2D, s: TextSettings, layout: TextLayout) {
  // Canvas shadow blur is specified in device pixels. Stretch it together with
  // the glyphs using the same bounded composition as multi-pass opacity.
  const stretchShadow = s.scaleX !== s.scaleY && s.shadow && s.shadow.opacity > 0 && s.shadow.blur;
  const identity = (kind: string) =>
    JSON.stringify([kind, { ...s, scaleX: undefined, scaleY: undefined }]);
  // Some Canvas2D implementations render the stroke but omit its shadow.
  // In those engines cast the shadow from the complete painted text bitmap.
  if (
    s.stroke?.width &&
    s.shadow &&
    s.shadow.opacity > 0 &&
    (s.noFill || s.stroke.alignment || !supportsStrokedTextShadow())
  ) {
    const shadow = s.shadow;
    drawIsolated(
      ctx,
      identity("text-shadow"),
      layout.width,
      layout.height,
      (isolated) => paintGlyphs(isolated, { ...s, shadow: null }, layout),
      {
        color:
          shadow.color +
          Math.round(255 * shadow.opacity)
            .toString(16)
            .padStart(2, "0"),
        offsetX: shadow.offsetX,
        offsetY: shadow.offsetY,
        blur: shadow.blur,
      },
    );
    return;
  }
  if (
    !s.noFill &&
    s.stroke?.alignment !== "inner" &&
    !stretchShadow &&
    (ctx.globalAlpha === 1 ||
      !(s.stroke?.width || s.shadow || s.strike || s.underline || layout.rows.length > 1))
  ) {
    paintGlyphs(ctx, s, layout);
    return;
  }
  drawIsolated(ctx, identity("text"), layout.width, layout.height, (isolated) =>
    paintGlyphs(isolated, s, layout),
  );
}
