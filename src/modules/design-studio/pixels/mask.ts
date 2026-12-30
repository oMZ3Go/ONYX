import { coloredGrid, gridDistance } from "./checker";
import { matcher, type RangeLimits } from "./range";
import type { Raster } from "./png";
export type Point = { x: number; y: number };
export type ColorKey = Point & {
  range?: RangeLimits;
  include?: string[];
  exclude?: string[];
  color: string;
  connected: boolean;
  seeds?: Point[];
  tolerance: number;
  softness: number;
  spill: number;
  strength?: number;
  replace?: string;
  solid?: boolean;
};
export type Stroke = {
  points: Point[];
  diameter: number;
  softness: number;
  restore: boolean;
  guard?: Paper;
  region?: boolean;
};
export type Grid = {
  low: number;
  high: number;
  colors?: number[][];
  tileY?: number;
  tolerance?: number;
  tile: number;
  x: number;
  y: number;
  phase: number;
  confidence: number;
};
export type Matte = { size: number; values: Float32Array; guide: Uint8ClampedArray };
export type Ink = { paper: number[]; ink: number[] };
export type Masks = {
  flat?: Ink;
  paper?: Paper;
  modelId?: number;
  key?: ColorKey;
  grid?: Grid;
  strokes: Stroke[];
  subject: boolean;
};
export const unit = (x: number) => Math.max(0, Math.min(x, 1));
const smooth = (t: number) => t * t * (3 - 2 * t);
const tone = (d: Raster["data"], i: number) => (d[i]! + d[i + 1]! + d[i + 2]!) / 3;

// Offer flat-art recovery only when an opaque, solid rim and a second
// dominant ink explain the actual interior. Never infer a matte from the UI.
export function detectInk({ data: d, width: w, height: h }: Raster): Ink | null {
  if (Math.min(w, h) < 8) return null;
  const colors = new Map<number, number>();
  const vote = (p: number) => {
    const i = p * 4;
    if (d[i + 3] !== 255) return;
    const key = (d[i]! << 16) + (d[i + 1]! << 8) + d[i + 2]!;
    colors.set(key, (colors.get(key) ?? 0) + 1);
  };
  const winner = () => {
    let best = 0,
      n = 0;
    for (const [color, count] of colors)
      if (count > n) {
        best = color;
        n = count;
      }
    return { rgb: [best >> 16, (best >> 8) & 255, best & 255], n };
  };
  for (let x = 0; x < w; x++) {
    vote(x);
    vote((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    vote(y * w);
    vote(y * w + w - 1);
  }
  const { rgb: paper, n } = winner();
  if (n < 1.88 * (w + h)) return null;
  colors.clear();
  const step = Math.max(1, Math.floor((w * h) / 65521));
  let samples = 0,
    background = 0;
  for (let p = 0; p < w * h; p += step) {
    const i = p * 4;
    samples++;
    if (d[i + 3] !== 255) return null;
    if (d[i] === paper[0] && d[i + 1] === paper[1] && d[i + 2] === paper[2]) background++;
    else vote(p);
  }
  const { rgb: ink, n: count } = winner();
  if (
    count < samples * 0.004 ||
    background + count < samples * 0.92 ||
    ink.every((v, i) => Math.abs(v - paper[i]!) < 5)
  )
    return null;
  return { paper, ink };
}
// Project antialiased mixtures onto the two sampled endpoint colors.
// Off-axis pixels can be other inks. Retain them as-is.
function recoverInk({ data: d }: Raster, { paper, ink }: Ink) {
  const delta = ink.map((v, i) => v - paper[i]!);
  const len = delta.reduce((sum, v) => sum + v * v, 0);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]! - paper[0]!,
      g = d[i + 1]! - paper[1]!,
      b = d[i + 2]! - paper[2]!;
    const coverage = unit((r * delta[0]! + g * delta[1]! + b * delta[2]!) / len);
    if (
      (r - coverage * delta[0]!) ** 2 +
        (g - coverage * delta[1]!) ** 2 +
        (b - coverage * delta[2]!) ** 2 >
      12
    )
      continue;
    d[i] = ink[0]!;
    d[i + 1] = ink[1]!;
    d[i + 2] = ink[2]!;
    d[i + 3] = d[i + 3]! * coverage;
  }
}

// Detect the two modes and their phase along all four outer edges. Requiring
// agreement across both axes rejects stripes, local textures and partial tiles.
export function detectGrid(image: Raster): Grid | null {
  return neutralGrid(image) ?? coloredGrid(image);
}
function neutralGrid({ width: w, height: h, data: d }: Raster): Grid | null {
  if (Math.min(w, h) < 24) return null;
  const colors: number[] = [];
  const rim = (visit: (x: number, y: number) => void) => {
    for (let i = 0; i < 3; i++) {
      for (let x = 0; x < w; x++) {
        visit(x, i);
        visit(x, h - 1 - i);
      }
      for (let y = 0; y < h; y++) {
        visit(i, y);
        visit(w - 1 - i, y);
      }
    }
  };
  rim((x, y) => {
    const i = 4 * (y * w + x);
    if (
      d[i + 3]! > 249 &&
      Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!) < 12
    )
      colors.push(tone(d, i));
  });
  if (colors.length < 4.8 * (w + h)) return null;
  colors.sort((a, b) => a - b);
  const low = colors[Math.floor(colors.length * 0.25)]!,
    high = colors[Math.floor(colors.length * 0.75)]!;
  if (low < 120 || high - low < 9 || high - low > 102) return null;
  const threshold = (high + low) / 2;
  const transitions = (n: number, step: number) => {
    const edges: number[] = [];
    let last = tone(d, 0) > threshold;
    for (let i = 1; i < n; i++) {
      const state = tone(d, i * step) > threshold;
      if (state !== last) {
        edges.push(i);
        last = state;
      }
    }
    return edges;
  };
  const ex = transitions(w, 4),
    ey = transitions(h, w * 4);
  if (Math.min(ex.length, ey.length) < 3) return null;
  const periods = [
    ...ex.slice(1).map((v, i) => v - ex[i]!),
    ...ey.slice(1).map((v, i) => v - ey[i]!),
  ].sort((a, b) => a - b);
  const tile = periods[Math.floor(periods.length / 2)]!;
  if (tile < 3 || tile > 256) return null;
  const phaseOf = (list: number[]) => {
    const counts = new Uint32Array(tile);
    for (const n of list) counts[n % tile]!++;
    return counts.indexOf(Math.max(...counts));
  };
  const grid = { low, high, tile, x: phaseOf(ex), y: phaseOf(ey), phase: 0, confidence: 0 };
  let agree = 0,
    inverse = 0,
    total = 0;
  rim((x, y) => {
    const v = tone(d, 4 * (y * w + x));
    total++;
    const hi = parity(x, y, grid);
    const tol = Math.min(13, (high - low) * 0.42);
    if (Math.abs(v - (hi ? high : low)) <= tol) agree++;
    if (Math.abs(v - (hi ? low : high)) <= tol) inverse++;
  });
  grid.phase = Number(inverse > agree);
  grid.confidence = Math.max(agree, inverse) / total;
  if (grid.confidence < 0.86) return null;
  let ink = 0;
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2)
      if (Math.abs(tone(d, 4 * (y * w + x)) - (parity(x, y, grid) ? high : low)) > 24) ink++;
  // A wallpaper with no distinct subject needs a manual decision.
  return ink * 4 < w * h * 0.004 ? null : grid;
}
function parity(x: number, y: number, g: Grid) {
  return (Math.floor((x - g.x) / g.tile) + Math.floor((y - g.y) / g.tile) + g.phase) & 1;
}

// Flood only through eligible samples, never through an existing transparent hole.
function connect(
  mask: Uint8Array,
  w: number,
  h: number,
  start?: number | number[],
  pattern?: { grid: Grid; scale: number },
) {
  const queue = new Uint32Array(mask.length),
    visited = new Uint8Array(mask.length);
  let head = 0,
    end = 0;
  const visit = (i: number) => {
    if (!visited[i] && mask[i]) {
      queue[end++] = i;
      visited[i] = 1;
    }
  };
  if (Array.isArray(start)) start.forEach(visit);
  else if (start !== undefined) visit(start);
  else {
    for (let x = 0; x < w; x++) {
      visit(x);
      visit((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      visit(y * w);
      visit(y * w + w - 1);
    }
  }
  if (pattern) {
    // Counters need their own seed. Require all four quadrants of a
    // phase-locked crossing. A single uniform highlight cannot qualify.
    const { grid, scale } = pattern;
    const step = grid.tile * scale;
    if (step >= 3) {
      const offset = Math.max(1, Math.floor(step * 0.25));
      for (let v = grid.y * scale; v < h - offset; v += (grid.tileY ?? grid.tile) * scale) {
        const y = Math.round(v);
        if (y < offset || y + offset >= h) continue;
        for (let u = grid.x * scale; u < w - offset; u += step) {
          const x = Math.round(u);
          if (x < offset || x + offset >= w) continue;
          const i = y * w + x;
          const corners = [
            i - offset * w - offset,
            i - offset * w + offset,
            i + offset * w - offset,
            i + offset * w + offset,
          ];
          if (corners.every((p) => mask[p]! >= 246)) for (const p of corners) visit(p);
        }
      }
    }
  }
  while (head < end) {
    const i = queue[head++]!;
    if (i % w) visit(i - 1);
    if (i % w !== w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < mask.length) visit(i + w);
  }
  for (let i = 0; i < visited.length; i++) if (!visited[i]) mask[i] = 0;
}
// Reduce compression noise and grey fringes on dark lettering. Work only
// adjacent to verified background. Use the local dark ink and the expected
// tile value to reconstruct coverage. Preserve color and white highlights.
function refineGridInk(
  { width: w, height: h, data: d }: Raster,
  amount: Uint8Array,
  grid: Grid,
  scale: number,
) {
  const original = amount.slice();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x,
        i = p * 4;
      if (
        original[p] === 255 ||
        !d[i + 3] ||
        Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!) > 7
      )
        continue;
      const shade = parity((x + 0.5) / scale, (y + 0.5) / scale, grid) ? grid.high : grid.low;
      const delta = shade - tone(d, i);
      if (delta < 0 || delta > shade - 8) continue;
      let adjacent = 0,
        dark = 255;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = p + dy * w + dx;
          if (original[j]! > 220) adjacent++;
          else if (d[j * 4 + 3] === 255) dark = Math.min(dark, tone(d, j * 4));
        }
      if (!adjacent) continue;
      if (adjacent >= 6 && delta < Math.min(32, (grid.high - grid.low) * 0.5)) {
        amount[p] = 255;
        continue;
      }
      if (dark > grid.low * 0.45 || delta >= shade - dark - 5) continue;
      // Do not change pixels that could belong to the other checker tone.
      if (Math.abs(tone(d, i) - (shade === grid.high ? grid.low : grid.high)) < 8) continue;
      const alpha = unit((delta - 5) / (shade - dark - 5));
      amount[p] = Math.round(255 * (1 - alpha));
      d[i] = d[i + 1] = d[i + 2] = dark;
    }
}
export type Paper = { rgb: number[]; tolerance: number; shadow: number };
export function classify(source: Raster) {
  const { data: d, width: w, height: h } = source;
  for (let i = 3; i < d.length; i += 4)
    if (d[i] !== 255) return { alpha: true, grid: coloredGrid(source), ink: null, paper: null };
  const grid = detectGrid(source),
    ink = grid ? null : detectInk(source);
  const empty = { alpha: false, grid, ink, paper: null };
  if (grid || Math.min(w, h) < 4) return empty;
  const rim: number[] = [];
  for (let x = 0; x < w; x++) rim.push(x * 4, 4 * ((h - 1) * w + x));
  for (let y = 1; y < h - 1; y++) rim.push(y * w * 4, 4 * ((y + 1) * w - 1));
  const rgb = [0, 1, 2].map(
    (n) => rim.map((i) => d[i + n]!).sort((a, b) => a - b)[rim.length >> 1]!,
  );
  const distance = (i: number) =>
    Math.max(
      Math.abs(d[i]! - rgb[0]!),
      Math.abs(d[i + 1]! - rgb[1]!),
      Math.abs(d[i + 2]! - rgb[2]!),
    );
  const deviation = rim.map(distance).sort((a, b) => a - b)[Math.floor(0.84 * rim.length)]!;
  if (deviation > 15) return empty;
  let different = 0;
  for (let i = 0; i < d.length; i += 4) if (distance(i) > Math.max(28, deviation * 4)) different++;
  if (different < Math.max(3, 0.0001 * w * h)) return empty;
  return { ...empty, paper: { rgb, tolerance: Math.max(7, deviation + 5), shadow: 0 } };
}
export type Profile = ReturnType<typeof classify>;

// Treat all border-connected paper as exterior. Do not rank components by
// saliency or size. Neutral darkening can be retained as a soft shadow.
function exterior({ width: w, height: h, data: d }: Raster, { rgb, tolerance, shadow }: Paper) {
  const result = new Uint8Array(w * h);
  for (let i = 0; i < result.length; i++) {
    const j = i * 4;
    if (!d[j + 3]) continue;
    const dr = rgb[0]! - d[j]!,
      dg = rgb[1]! - d[j + 1]!,
      db = rgb[2]! - d[j + 2]!;
    const delta = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));
    const shade = Math.min(dr, dg, db) > 0 && Math.max(dr, dg, db) - Math.min(dr, dg, db) < 18;
    // A narrow dark ridge is evidence of an outline around a highlight,
    // even if its own average tone is close to a broad drop shadow.
    if (
      shade &&
      delta > tolerance + 4 &&
      i % w > 1 &&
      i % w < w - 2 &&
      i >= 2 * w &&
      i < (h - 2) * w
    ) {
      const center = tone(d, j);
      const ridge = (step: number) =>
        Math.min(tone(d, j - step), tone(d, j + step)) - center > Math.max(tolerance, 10);
      if (ridge(4) || ridge(4 * w) || ridge(8) || ridge(8 * w)) continue;
    }
    const inner = tolerance + (shade ? 45 * (1 - shadow / 100) : 5);
    result[i] = Math.round(255 * smooth(unit(1 - (delta - inner) / (shade ? 34 : 24))));
  }
  connect(result, w, h);
  // Bridge short highlight runs between two strong edges. Require a real
  // color change within the run to avoid filling background between stems.
  const span = Math.min(14, Math.max(4, Math.round(Math.min(w, h) * 0.032)));
  for (const stride of [1, w]) {
    const len = stride === 1 ? w : h;
    for (let start = 0; start < (stride === 1 ? h : w); start++) {
      let last = -span - 2;
      for (let x = 0; x < len; x++) {
        const p = stride === 1 ? start * w + x : start + x * w;
        if (result[p]! > 40) continue;
        if (x > last + 1 && x - last <= span) {
          let variation = 0;
          for (let k = 1; k < x - last; k++) {
            const offset = (p - k * stride) * 4;
            if (
              Math.max(
                Math.abs(d[offset]! - rgb[0]!),
                Math.abs(d[offset + 1]! - rgb[1]!),
                Math.abs(d[offset + 2]! - rgb[2]!),
              ) >
              tolerance * 0.7
            )
              variation++;
          }
          if (variation >= (x - last - 1) * 0.5)
            for (let k = 1; k < x - last; k++) result[p - k * stride] = 0;
        }
        last = x;
      }
    }
  }
  return result;
}

export function removeColors(image: Raster, masks: Masks, scale: number, selection = false) {
  if (masks.paper) {
    const mask = exterior(image, masks.paper),
      d = image.data;
    for (let i = 0; i < mask.length; i++) {
      const a = 1 - mask[i]! / 255;
      if (a === 1) continue;
      const j = 4 * i;
      if (a > 0)
        for (let n = 0; n < 3; n++)
          d[j + n] = d[j + n]! + ((d[j + n]! - masks.paper.rgb[n]!) * (1 - a)) / Math.max(0.15, a);
      d[j + 3] = d[j + 3]! * a;
    }
  }
  if (masks.flat) recoverInk(image, masks.flat);
  const { width: w, height: h, data: d } = image;
  for (const grid of [true, false]) {
    const g = masks.grid,
      k = masks.key;
    if (grid ? !g : !k) continue;
    const amount = new Uint8Array(w * h),
      rgb = parseInt(k?.color.slice(1) ?? "0", 16);
    const a = rgb >> 16,
      b = (rgb >> 8) & 255,
      c = rgb & 255;
    const u = 2 * a - b - c,
      v = Math.sqrt(3) * (b - c),
      chroma = Math.sqrt(u * u + v * v);
    const match =
      !grid && k && (k.range || k.include?.length || k.exclude?.length) ? matcher(k) : undefined;
    const target = parseInt(k?.replace?.slice(1) ?? "0", 16);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x,
          i = p * 4;
        if (!d[i + 3]) continue;
        if (grid && g?.colors) {
          const dist = gridDistance(d, i, g, (x + 0.5) / scale, (y + 0.5) / scale);
          const inner = g.tolerance ?? Math.min(26, g.high * 0.36);
          const soft = Math.max(2, Math.min(18, g.high * 0.35));
          amount[p] = Math.round(255 * smooth(unit(1 - (dist - inner) / soft)));
          continue;
        }
        const shade = grid
          ? parity((x + 0.5) / scale, (y + 0.5) / scale, g!)
            ? g!.high
            : g!.low
          : 0;
        const r = d[i]! - (grid ? shade : a),
          s = d[i + 1]! - (grid ? shade : b),
          t = d[i + 2]! - (grid ? shade : c);
        // Red-mean weighted RGB distance in approximate 8-bit channel units.
        const m = (d[i]! + (grid ? shade : a)) / 512;
        let dist = Math.sqrt(((2 + m) * r * r + 4 * s * s + (3 - m) * t * t) / 9);
        if (!grid && chroma >= 65 && dist > 0) {
          // For chromatic samples compare hue on a continuous opponent
          // circle. Reject neutral shadows and allow related lighter petals.
          const X = u + 2 * r - s - t,
            Y = v + Math.sqrt(3) * (s - t),
            length = Math.sqrt(X * X + Y * Y);
          const hue = Math.sqrt(
            Math.max(0, 2 - (2 * (u * X + v * Y)) / (chroma * Math.max(1, length))),
          );
          dist = Math.max(
            dist * 0.34,
            hue * 275,
            Math.max(0, Math.min(96, chroma * 0.65) - length) * 2,
          );
        }
        const inner = grid
          ? (g!.tolerance ?? Math.min(8, (g!.high - g!.low) * 0.29))
          : k!.tolerance;
        const soft = grid ? Math.min(12, (g!.high - g!.low) * 0.55) : k!.softness;
        amount[p] =
          dist <= inner
            ? 255
            : soft
              ? Math.round(255 * smooth(unit(1 - (dist - inner) / soft)))
              : 0;
        if (match)
          amount[p] = Math.round(255 * match(d[i]!, d[i + 1]!, d[i + 2]!, amount[p]! / 255));
      }
    if (grid) {
      connect(amount, w, h, undefined, { grid: g!, scale });
      if (!g!.colors) refineGridInk(image, amount, g!, scale);
    } else if (k!.connected)
      connect(
        amount,
        w,
        h,
        [k!, ...(k!.seeds ?? [])].map(
          (p) => Math.min(h - 1, Math.floor(p.y * h)) * w + Math.min(w - 1, Math.floor(p.x * w)),
        ),
      );
    for (let i = 0; i < amount.length; i++) {
      const f = (amount[i]! / 255) * (grid ? 1 : (k!.strength ?? 100) / 100);
      if (!grid && selection) {
        d[4 * i + 3] = d[4 * i + 3]! * f;
        continue;
      }
      if (!f) continue;
      const j = i * 4;
      if (!grid && k!.replace) {
        // Keep local lightness variation around the sampled color.
        const delta = k!.solid
          ? 0
          : 0.2126 * (d[j]! - a) + 0.7152 * (d[j + 1]! - b) + 0.0722 * (d[j + 2]! - c);
        for (let n = 0; n < 3; n++) {
          const dye = ((target >> (16 - 8 * n)) & 255) + delta;
          d[j + n] = d[j + n]! * (1 - f) + Math.max(0, Math.min(255, dye)) * f;
        }
        continue;
      }
      if (!grid && k!.spill && f < 1) {
        const spill = (k!.spill * 0.01 * f) / Math.max(0.09, 1 - f);
        for (let n = 0; n < 3; n++) d[j + n] = d[j + n]! + (d[j + n]! - [a, b, c][n]!) * spill;
      }
      d[j + 3] = d[j + 3]! * (1 - f);
    }
  }
}

// Joint bilateral upsampling near uncertain transitions. The model supplies
// coverage only. Use full-grid RGB as the range guide and multiply existing alpha.
export function applySubject({ data: d, width: w, height: h }: Raster, matte: Matte) {
  const { size: n, values, guide } = matte;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!d[i + 3]) continue;
      const u = ((x + 0.5) * n) / w - 0.5,
        v = ((y + 0.5) * n) / h - 0.5,
        X = Math.round(u),
        Y = Math.round(v);
      let weight = 0,
        total = 0;
      for (let b = Math.max(0, Y - 1); b <= Math.min(Y + 1, n - 1); b++)
        for (let a = Math.max(0, X - 1); a <= Math.min(X + 1, n - 1); a++) {
          const p = b * n + a,
            j = 4 * p;
          const diff =
            (guide[j]! - d[i]!) ** 2 +
            (guide[j + 1]! - d[i + 1]!) ** 2 +
            (guide[j + 2]! - d[i + 2]!) ** 2;
          const k = 1 / ((1 + diff / 1800) * (1 + 3 * ((u - a) ** 2 + (v - b) ** 2)) ** 2);
          weight += k;
          total += k * values[p]!;
        }
      d[i + 3] = d[i + 3]! * unit(total / weight);
    }
}

export function paintMask(image: Raster, source: Raster, strokes: Stroke[], scale: number) {
  const { width: w, height: h, data: d } = image;
  if (!strokes.length) return;
  const coverage = new Uint8Array(w * h);
  const guards = new Map<Paper, Uint8Array>();
  for (const stroke of strokes) {
    let edge;
    if (stroke.guard) {
      edge = guards.get(stroke.guard) ?? exterior(source, stroke.guard);
      guards.set(stroke.guard, edge);
    }
    const seed = stroke.points[0];
    if (stroke.region && edge && seed) {
      for (let i = 0; i < coverage.length; i++) coverage[i] = edge[i]! < 128 ? 255 : 0;
      connect(
        coverage,
        w,
        h,
        Math.min(h - 1, Math.floor(seed.y * h)) * w + Math.min(w - 1, Math.floor(seed.x * w)),
      );
    }
    const radius = Math.max(0.5, stroke.diameter * scale * 0.5);
    let minX = w,
      maxX = 0,
      minY = h,
      maxY = 0;
    if (stroke.region && edge) {
      minX = minY = 0;
      maxX = w;
      maxY = h;
    } else
      for (let i = 0; i < stroke.points.length; i++) {
        const from = stroke.points[Math.max(0, i - 1)]!,
          to = stroke.points[i]!;
        const x0 = from.x * w,
          y0 = from.y * h,
          dx = to.x * w - x0,
          dy = to.y * h - y0;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, radius * 0.35)));
        for (let s = 0; s <= steps; s++) {
          const x = x0 + (dx * s) / steps,
            y = y0 + (dy * s) / steps;
          const left = Math.max(0, Math.floor(x - radius)),
            right = Math.min(w, Math.ceil(x + radius)),
            top = Math.max(0, Math.floor(y - radius)),
            bottom = Math.min(h, Math.ceil(y + radius));
          minX = Math.min(minX, left);
          maxX = Math.max(maxX, right);
          minY = Math.min(minY, top);
          maxY = Math.max(maxY, bottom);
          for (let b = top; b < bottom; b++)
            for (let a = left; a < right; a++) {
              const delta = radius - Math.sqrt((x - a - 0.5) ** 2 + (y - b - 0.5) ** 2);
              const f = unit((delta + 0.5) / Math.max(1, radius * stroke.softness * 0.01));
              const p = b * w + a;
              coverage[p] = Math.max(coverage[p]!, Math.round(f * 255));
            }
        }
      }
    for (let y = minY; y < maxY; y++)
      for (let x = minX; x < maxX; x++) {
        const p = y * w + x,
          f = coverage[p]! / 255;
        if (!f) continue;
        coverage[p] = 0;
        const j = p * 4;
        if (stroke.restore && edge && edge[p]! >= 128) continue;
        if (stroke.restore) {
          for (let c = 0; c < 4; c++) d[j + c] = d[j + c]! * (1 - f) + source.data[j + c]! * f;
        } else d[j + 3] = d[j + 3]! * (1 - f);
      }
  }
}

// Two-pass Euclidean chamfer approximation in upright source pixels. The
// exterior is transparent, as are counters and isolated interior holes.
export function feather(image: Raster, width: number, softness: number, subject: boolean) {
  if (!width) return;
  const { data, width: w, height: h } = image;
  const distance = subject ? new Float32Array(w * h) : null;
  if (distance) {
    for (let i = 0; i < distance.length; i++)
      distance[i] = data[i * 4 + 3]! / 255 <= 0.01 ? 0 : Math.min(width, 1e4);
    for (const step of [1, -1]) {
      for (let i = step === 1 ? 0 : w * h - 1; i >= 0 && i < w * h; i += step) {
        const above = i - step * w,
          x = i % w,
          prev = step === 1 ? x > 0 : x < w - 1,
          next = step === 1 ? x < w - 1 : x > 0;
        let v = distance[i]!;
        if (prev) v = Math.min(v, distance[i - step]! + 1);
        if (above >= 0 && above < w * h) {
          v = Math.min(v, distance[above]! + 1);
          if (prev) v = Math.min(v, distance[above - step]! + Math.SQRT2);
          if (next) v = Math.min(v, distance[above + step]! + Math.SQRT2);
        }
        distance[i] = v;
      }
    }
  }
  const a = softness / 100;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x,
        i = 4 * p + 3;
      const f = unit(
        Math.min(x + 0.5, y + 0.5, w - x - 0.5, h - y - 0.5, distance?.[p] ?? width) / width,
      );
      data[i] = data[i]! * (a * smooth(f) + (1 - a) * f);
    }
}
