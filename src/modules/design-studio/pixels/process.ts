import type { Raster } from "./png";
import {
  applySubject,
  feather,
  paintMask,
  removeColors,
  unit,
  type Masks,
  type Matte,
} from "./mask";

export const adjustments = {
  exposure: [-3, 3, 0.05],
  contrast: [-100, 100, 1],
  saturation: [-100, 100, 1],
  hue: [-180, 180, 1],
  warmth: [-100, 100, 1],
  grayscale: [0, 100, 1],
  invert: [0, 100, 1],
  blur: [0, 12, 0.1],
  sharpness: [0, 150, 1],
} as const;
export type Adjustment = keyof typeof adjustments;
export const keys = Object.keys(adjustments) as Adjustment[];
export const neutral = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  warmth: 0,
  grayscale: 0,
  invert: 0,
  blur: 0,
  sharpness: 0,
};
export const presets = {
  punch: { contrast: 18, saturation: 16, sharpness: 32 },
  film: { warmth: 24, saturation: -18, contrast: 6 },
  mono: { grayscale: 100, contrast: 24 },
  cool: { warmth: -32, exposure: 0.15 },
};
import { screenPrint, type Screen } from "./halftone";
export type Settings = Masks & {
  steps?: Omit<Settings, "steps">[];
  screen?: Screen;
  adjust: typeof neutral;
  fade: number;
  softness: number;
  contour: boolean;
};
export const initial: Settings = {
  adjust: neutral,
  fade: 0,
  softness: 75,
  contour: false,
  subject: false,
  strokes: [],
};
export function changed(s: Settings) {
  return !!(
    s.steps?.length ||
    keys.some((k) => s.adjust[k]) ||
    s.key ||
    s.paper ||
    s.screen ||
    s.grid ||
    s.flat ||
    s.subject ||
    s.fade ||
    s.strokes.length
  );
}

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const table = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));

// Separable Gaussian convolution. Float32, linear-light, premultiplied until
// the last pass. One reusable scanline, no seams at tile boundaries.
function gaussian(pixels: Float32Array, w: number, h: number, sigma: number) {
  if (sigma < 0.01) return;
  const r = Math.ceil(3 * sigma);
  const kernel = Float64Array.from({ length: r * 2 + 1 }, (_, i) =>
    Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)),
  );
  const sum = kernel.reduce((a, b) => a + b, 0);
  for (let i = 0; i < kernel.length; i++) kernel[i] = kernel[i]! / sum;
  const line = new Float32Array((Math.max(w, h) + r * 2) * 4);
  for (const vertical of [false, true]) {
    const n = vertical ? h : w,
      lines = vertical ? w : h,
      step = vertical ? w * 4 : 4;
    for (let l = 0; l < lines; l++) {
      const first = l * (vertical ? 4 : w * 4);
      for (let j = -r; j < n + r; j++) {
        const a = first + Math.min(n - 1, Math.max(0, j)) * step,
          b = (j + r) * 4;
        line[b] = pixels[a]!;
        line[b + 1] = pixels[a + 1]!;
        line[b + 2] = pixels[a + 2]!;
        line[b + 3] = pixels[a + 3]!;
      }
      for (let i = 0; i < n; i++) {
        let red = 0,
          green = 0,
          blue = 0,
          alpha = 0;
        for (let k = 0; k < kernel.length; k++) {
          const v = kernel[k]!,
            a = (i + k) * 4;
          red += line[a]! * v;
          green += line[a + 1]! * v;
          blue += line[a + 2]! * v;
          alpha += line[a + 3]! * v;
        }
        const dest = first + i * step;
        pixels[dest] = red;
        pixels[dest + 1] = green;
        pixels[dest + 2] = blue;
        pixels[dest + 3] = alpha;
      }
    }
  }
}

function adjust(image: Raster, a: typeof neutral, scale: number) {
  if (keys.every((k) => !a[k])) return;
  const { data: d, width, height } = image;
  const exp = 2 ** a.exposure,
    contrast = 2 ** (a.contrast / 50),
    warm = a.warmth * 0.003,
    sat = 1 + a.saturation / 100,
    angle = (a.hue * Math.PI) / 180,
    cos = Math.cos(angle) * sat,
    sin = Math.sin(angle) * sat;
  const mono = a.grayscale / 100,
    inv = a.invert / 100;
  const spatial = a.blur || a.sharpness ? new Float32Array(d.length) : null;
  const transform = (x: number, l: number) =>
    unit((x + (l - x) * mono - 0.5) * (1 - 2 * inv) + 0.5);
  // Channel curves are constant for an entire frame.
  const curve = (factor: number) =>
    Float64Array.from(table, (x) => (gamma(x * exp * factor) - 0.5) * contrast + 0.5);
  const greens = curve(1),
    reds = warm ? curve(1 + warm) : greens,
    blues = warm ? curve(1 - warm) : greens;
  for (let i = 0; i < d.length; i += 4) {
    const r = reds[d[i]!]!,
      g = greens[d[i + 1]!]!,
      b = blues[d[i + 2]!]!;
    // Rotation about the neutral axis. Exact cyclic permutation at +120 degrees.
    const mean = (r + g + b) / 3;
    const R = mean + (r - mean) * cos + ((b - g) * sin) / Math.sqrt(3);
    const G = mean + (g - mean) * cos + ((r - b) * sin) / Math.sqrt(3);
    const B = mean + (b - mean) * cos + ((g - r) * sin) / Math.sqrt(3);
    const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    const red = transform(R, l),
      green = transform(G, l),
      blue = transform(B, l);
    if (spatial) {
      const alpha = d[i + 3]! / 255;
      spatial[i] = linear(red) * alpha;
      spatial[i + 1] = linear(green) * alpha;
      spatial[i + 2] = linear(blue) * alpha;
      spatial[i + 3] = alpha;
    } else {
      d[i] = 255 * red;
      d[i + 1] = 255 * green;
      d[i + 2] = 255 * blue;
    }
  }
  if (!spatial) return;
  gaussian(spatial, width, height, a.blur * scale);
  // Alpha-weighted local unsharp mask. Read the unmodified high precision
  // neighbours, clamping the gain near full contrast to avoid halo overshoot.
  for (let i = 0; i < d.length; i += 4) {
    const alpha = spatial[i + 3]!;
    d[i + 3] = alpha * 255;
    if (!d[i + 3]) continue;
    const x = (i / 4) % width;
    const stride = width * 4;
    const prev = x ? i - 4 : i,
      next = x + 1 < width ? i + 4 : i,
      up = i >= stride ? i - stride : i,
      down = i + stride < d.length ? i + stride : i;
    const mass = spatial[prev + 3]! + spatial[next + 3]! + spatial[up + 3]! + spatial[down + 3]!;
    for (let c = 0; c < 3; c++) {
      let v = spatial[i + c]! / alpha;
      if (a.sharpness && mass) {
        const avg =
          (spatial[prev + c]! + spatial[next + c]! + spatial[up + c]! + spatial[down + c]!) / mass;
        v += Math.max(-0.12, Math.min(0.12, v - avg)) * a.sharpness * 0.01 * scale;
      }
      d[i + c] = gamma(unit(v)) * 255;
    }
  }
}

export function processImage(
  source: Raster,
  s: Settings,
  scale = 1,
  matte?: Matte,
  selection = false,
  mattes?: ReadonlyMap<number, Matte>,
): Raster {
  const image: Raster & { missingContour?: boolean } = { ...source, data: source.data.slice() };
  for (const step of s.steps ?? []) run(step, false);
  run(s, selection);
  return image;

  // One scratch image for the ordered draft. Only manual repair may need a
  // second buffer to read the position before the current mask was applied.
  function run(s: Settings, selection: boolean) {
    const before = s.strokes.some((x) => x.restore)
      ? { ...image, data: image.data.slice() }
      : source;
    if (s.subject) {
      const mask = s.modelId ? (mattes?.get(s.modelId) ?? matte) : matte;
      if (!mask) throw Error("Missing subject mask");
      applySubject(image, mask);
    }
    removeColors(image, { ...s, key: undefined }, scale);
    paintMask(image, before, s.strokes, scale);
    if (s.key) removeColors(image, { key: s.key, strokes: [], subject: false }, scale, selection);
    if (selection) return;
    adjust(image, s.adjust, scale);
    if (s.screen && screenPrint(image, s.screen, scale) === false) image.missingContour = true;
    feather(image, s.fade * scale, s.softness, s.contour);
  }
}
