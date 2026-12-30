import type { Raster } from "./png";
import { fineLine, silhouette } from "./distance";
import { unit } from "./mask";

export type Screen = {
  mode: "full" | "artwork" | "fades";
  holes: boolean;
  band: number;
  falloff: number;
  strength: number;
  spacing: number;
  angle: number;
  density: number;
  coverage: number;
  inverse: boolean;
  original: boolean;
  ink: string;
  gaps: boolean;
  shape: "round" | "diamond" | "line";
};
const base: Screen = {
  mode: "full",
  holes: false,
  band: 40,
  falloff: 100,
  strength: 100,
  spacing: 6,
  angle: 22,
  density: 110,
  coverage: 100,
  inverse: false,
  original: true,
  ink: "#1d3448",
  gaps: true,
  shape: "round",
};
export const screens = {
  fine: base,
  bold: { ...base, spacing: 12, band: 72 },
  poster: {
    ...base,
    spacing: 14,
    angle: 45,
    density: 165,
    original: false,
    shape: "diamond",
    coverage: 118,
    ink: "#ba5633",
  },
  faded: {
    ...base,
    spacing: 10,
    angle: 15,
    density: 80,
    coverage: 65,
    original: false,
    ink: "#759ba9",
  },
} satisfies Record<string, Screen>;

// A continuous screen in upright pixel coordinates. Vary local dot area,
// never the lattice. Sub-pixel coverage integrates a one-pixel transition.
export function screenPrint({ data, width, height }: Raster, s: Screen, scale: number) {
  const edges = s.mode === "artwork",
    fade = s.mode === "fades";
  const field = edges ? silhouette({ data, width, height }, s.holes) : undefined;
  if (field && !field.contour) return false;
  const band = Math.max(1, s.band * scale),
    power = s.falloff / 100;
  const theta = (s.angle * Math.PI) / 180,
    pitch = s.spacing * scale,
    a = Math.cos(theta) / pitch,
    b = Math.sin(theta) / pitch;
  const rgb = parseInt(s.ink.slice(1), 16),
    ink = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (!data[i + 3]) continue;
      const alpha = data[i + 3]!;
      if (fade && alpha === 255) continue;
      let area: number;
      if (field) {
        const d2 = field.squared[i >> 2]!;
        if (d2 >= band * band || (d2 <= 4 && fineLine(field, x, y))) continue;
        const t = unit((Math.sqrt(d2) - 0.5) / band);
        const ramp = Math.pow(t * t * (3 - 2 * t), power);
        const coverage = unit(((0.035 + 0.965 * (s.inverse ? 1 - ramp : ramp)) * s.coverage) / 100);
        area = 1 - ((1 - coverage) * s.strength) / 100;
      } else if (fade) {
        const t = Math.pow(alpha / 255, power);
        area = unit(((s.inverse ? 1 - t : t) * s.coverage) / 100);
      } else {
        const l = (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255;
        const tone = unit(0.5 + ((0.5 - l) * (s.inverse ? -1 : 1) * s.density) / 100);
        area = unit(((0.065 + 0.935 * tone) * s.coverage) / 100);
      }
      const u = (x + 0.5) * a + (y + 0.5) * b,
        v = (y + 0.5) * a - (x + 0.5) * b;
      const dx = Math.abs(u - Math.round(u)),
        dy = Math.abs(v - Math.round(v));
      const r =
        s.shape === "line"
          ? area * 0.5 - dx
          : s.shape === "diamond"
            ? (area < 0.5 ? Math.sqrt(area / 2) : 1 - Math.sqrt((1 - area) / 2)) - dx - dy
            : Math.sqrt(area / Math.PI) + 0.14 * Math.pow(area, 8) - Math.sqrt(dx * dx + dy * dy);
      const f = area === 0 ? 0 : area === 1 ? 1 : unit(0.5 + r * pitch);
      // Alpha becomes area in Fades, never multiplied a second time.
      const mix = edges || fade ? Number(f >= 0.5) : f * f * (3 - 2 * f);
      if (s.gaps)
        data[i + 3] = fade ? alpha + ((255 * mix - alpha) * s.strength) / 100 : alpha * mix;
      for (let n = 0; n < 3; n++) {
        const dye = s.original ? data[i + n]! : ink[n]!;
        data[i + n] = s.gaps ? dye : dye * mix + 255 * (1 - mix);
      }
    }
}
