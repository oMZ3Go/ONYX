import type { ColorKey } from "./mask";

export type RangeLimits = {
  hueLow: number;
  hueHigh: number;
  satLow: number;
  satHigh: number;
  lightLow: number;
  lightHigh: number;
};
function hsl(r: number, g: number, b: number) {
  const high = Math.max(r, g, b),
    low = Math.min(r, g, b),
    delta = high - low,
    sum = high + low;
  const h =
    delta < 6
      ? -1
      : (360 +
          60 *
            (high === r
              ? (g - b) / delta
              : high === g
                ? 2 + (b - r) / delta
                : 4 + (r - g) / delta)) %
        360;
  return { h, s: delta ? (delta * 100) / (255 - Math.abs(sum - 255)) : 0, l: (sum * 100) / 510 };
}
function color(hex: string) {
  const v = parseInt(hex.slice(1), 16);
  return hsl(v >> 16, (v >> 8) & 255, v & 255);
}
export function rangeFor(hex: string): RangeLimits {
  const { h, l } = color(hex);
  return {
    hueLow: h < 0 ? 0 : Math.round((h + 349) % 360),
    hueHigh: h < 0 ? 360 : Math.round((h + 11) % 360),
    satLow: h < 0 ? 0 : 18,
    satHigh: h < 0 ? 12 : 100,
    lightLow: h < 0 ? Math.max(0, Math.round(l) - 7) : 0,
    lightHigh: h < 0 ? Math.min(100, Math.round(l) + 7) : 100,
  };
}
const arc = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
export function matcher(key: ColorKey) {
  const plus = (key.include ?? []).map(color),
    minus = (key.exclude ?? []).map(color);
  const range = key.range;
  const neutral = color(key.color).h < 0;
  const weight = (d: number, margin: number) =>
    d <= margin ? 1 : !key.softness ? 0 : Math.max(0, 1 - (d - margin) / key.softness);
  return (r: number, g: number, b: number, initial: number) => {
    const p = hsl(r, g, b);
    let amount = initial;
    if (range) {
      const { hueLow: a, hueHigh: b, satLow, satHigh, lightLow, lightHigh } = range;
      const inside = a <= b ? p.h >= a && p.h <= b : p.h >= a || p.h <= b;
      const dh = neutral ? 0 : p.h < 0 ? Infinity : inside ? 0 : Math.min(arc(p.h, a), arc(p.h, b));
      amount = weight(
        Math.max(
          dh * 4,
          4 * (satLow - p.s),
          4 * (p.s - satHigh),
          4 * (lightLow - p.l),
          4 * (p.l - lightHigh),
        ),
        key.tolerance * 0.35,
      );
      if (neutral && p.h >= 0 && p.s > satHigh + 3) amount = 0;
    }
    function sample(c: ReturnType<typeof color>) {
      if (c.h < 0 !== p.h < 0) return 0;
      const diff = c.h < 0 ? 0 : arc(p.h, c.h);
      return weight(
        Math.max(4 * diff, Math.abs(c.s - p.s), Math.abs(c.l - p.l) * 1.8),
        key.tolerance,
      );
    }
    for (const c of plus) amount = Math.max(amount, sample(c));
    for (const c of minus) amount = Math.min(amount, 1 - sample(c));
    return amount;
  };
}
