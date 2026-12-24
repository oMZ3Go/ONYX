import type { TextObject, Transform } from "./document";
import { textFields, textLimits, textSettings, type TextSettings } from "./text-model";

type Size = Pick<Transform, "width" | "height">;
type Scales = Pick<TextSettings, "scaleX" | "scaleY">;

// Shape and wrap at the authored layout width. Only the result is stretched.
export function stretchedSize(layout: Size, s: Scales) {
  return { width: layout.width * (s.scaleX / 100), height: layout.height * (s.scaleY / 100) };
}

/** Keep uniform frame fit (including legacy short frames) separate from glyph proportions. */
export function textPaintScale(layout: Size, s: Scales, frame: Size) {
  const size = stretchedSize(layout, s);
  const fit = Math.min(frame.width / size.width, frame.height / size.height);
  return { x: fit * (s.scaleX / 100), y: fit * (s.scaleY / 100) };
}

/** Each preview starts from the captured object, never the preceding preview. */
export function stretchTextEdge(o: TextObject, next: Transform): TextObject {
  const before = o.transform;
  const horizontal = next.width !== before.width;
  // Corners keep the existing proportional resize. Moves and rotations do not change typography.
  if (horizontal === (next.height !== before.height)) return { ...o, transform: next };
  const s = textSettings(o);
  const dimension = horizontal ? "width" : "height";
  const axis = horizontal ? "scaleX" : "scaleY";
  const requested = s[axis] * (next[dimension] / before[dimension]);
  const scale = Math.max(textLimits.scale.min, Math.min(textLimits.scale.max, requested));
  if (scale === s[axis]) return o;
  // If the percentage hits its limit, shorten the local edge delta and its rotated
  // center displacement by the same factor. The opposite edge stays stationary.
  const length = scale === requested ? next[dimension] : before[dimension] * (scale / s[axis]);
  const fraction = (length - before[dimension]) / (next[dimension] - before[dimension]);
  return {
    ...o,
    typography: textFields({ ...s, [axis]: scale }).typography,
    transform: {
      ...next,
      [dimension]: length,
      centerX: before.centerX + (next.centerX - before.centerX) * fraction,
      centerY: before.centerY + (next.centerY - before.centerY) * fraction,
    },
  };
}
