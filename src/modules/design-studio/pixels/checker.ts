import type { Raster } from "./png";
import type { Grid } from "./mask";

// Learn a pair of robust RGB centers, then fit a common lattice to independent
// scan lines. A matching color alone is never permission to erase a pixel.
export function coloredGrid({ data: d, width: w, height: h }: Raster): Grid | null {
  if (Math.min(w, h) < 24) return null;
  const rim: number[] = [];
  for (let n = 0; n < 3; n++) {
    for (let x = 0; x < w; x++) rim.push(x + n * w, x + (h - 1 - n) * w);
    for (let y = 0; y < h; y++) rim.push(y * w + n, y * w + w - 1 - n);
  }
  const opaque = rim.filter((i) => d[4 * i + 3]! > 249);
  if (opaque.length < rim.length * 0.8) return null;
  const quantile = (pixels: number[], c: number, p: number) => {
    const counts = new Uint32Array(256);
    for (const i of pixels) counts[d[i * 4 + c]!]!++;
    let count = pixels.length * p;
    for (let i = 0; i < 256; i++) if ((count -= counts[i]!) < 0) return i;
    return 255;
  };
  const channels = [0, 1, 2],
    spread = channels.map((c) => quantile(opaque, c, 0.75) - quantile(opaque, c, 0.25));
  const axis = spread.indexOf(Math.max(...spread));
  if (spread[axis]! < 6) return null;
  const midpoint = (quantile(opaque, axis, 0.75) + quantile(opaque, axis, 0.25)) / 2;
  const colors = [false, true].map((high) => {
    const group = opaque.filter((i) => d[4 * i + axis]! > midpoint === high);
    return channels.map((c) => quantile(group, c, 0.5));
  });
  const a = colors[0]!,
    b = colors[1]!;
  const delta = a.map((v, i) => b[i]! - v);
  const energy = delta.reduce((sum, v) => sum + v * v, 0);
  if (energy < 36) return null;
  function projection(i: number) {
    const j = i * 4;
    return (
      ((d[j]! - a[0]!) * delta[0]! +
        (d[j + 1]! - a[1]!) * delta[1]! +
        (d[j + 2]! - a[2]!) * delta[2]!) /
      energy
    );
  }
  function runs(first: number, count: number, step: number) {
    const edges: number[] = [];
    let high = projection(first) > 0.5;
    for (let x = 1; x < count; x++) {
      const v = projection(first + x * step);
      if (high ? v < 0.42 : v > 0.58) {
        edges.push(x);
        high = !high;
      }
    }
    return edges;
  }
  const tracks = (horizontal: boolean) => {
    const count = horizontal ? w : h,
      step = horizontal ? 1 : w;
    const tracks = [0, 1, 2, 4, 7].flatMap((n) => [
      runs(horizontal ? n * w : n, count, step),
      runs(horizontal ? (h - 1 - n) * w : w - 1 - n, count, step),
    ]);
    const fits = tracks.flatMap((edges) => {
      if (edges.length < 3) return [];
      const period = (edges.at(-1)! - edges[0]!) / (edges.length - 1);
      const n = edges.length,
        mid = (n - 1) / 2;
      if (period < 2.8 || period > 256) return [];
      let sum = 0,
        slope = 0;
      for (let i = 0; i < n; i++) {
        sum += edges[i]!;
        slope += (i - mid) * edges[i]!;
      }
      let pitch = (12 * slope) / (n * (n * n - 1));
      if (Math.abs(pitch - Math.round(pitch)) * n < 0.6) pitch = Math.round(pitch);
      if (pitch < 2.8) return [];
      const offset = sum / n - mid * pitch;
      const err = edges.reduce((s, x, i) => s + Math.abs(x - offset - i * pitch), 0) / n;
      return err < 0.65 ? [{ pitch, offset: ((offset % pitch) + pitch) % pitch, err }] : [];
    });
    return fits.sort((a, b) => a.err - b.err)[0];
  };
  const x = tracks(true),
    y = tracks(false);
  if (!x || !y || Math.abs(x.pitch - y.pitch) > 0.1 * Math.max(x.pitch, y.pitch)) return null;
  const grid: Grid = {
    low: 0,
    high: Math.sqrt(energy / 3),
    tile: x.pitch,
    tileY: y.pitch,
    x: x.offset,
    y: y.offset,
    phase: 0,
    confidence: 0,
    colors,
  };
  let pos = 0,
    neg = 0;
  const parity = (i: number) =>
    (Math.floor(((i % w) + 0.5 - grid.x) / grid.tile) +
      Math.floor((Math.floor(i / w) + 0.5 - grid.y) / y.pitch)) &
    1;
  for (const i of opaque) {
    const phase = parity(i);
    const v = projection(i);
    if (Math.abs(v - phase) < 0.49) pos++;
    if (Math.abs(1 - v - phase) < 0.49) neg++;
  }
  grid.phase = Number(neg > pos);
  grid.confidence = Math.max(pos, neg) / opaque.length;
  if (grid.confidence < 0.86) return null;
  let ink = 0;
  for (let row = 0; row < h; row += 2)
    for (let col = 0; col < w; col += 2) {
      const i = row * w + col;
      if (d[4 * i + 3] && gridDistance(d, i * 4, grid, col + 0.5, row + 0.5) > 35) ink++;
    }
  return ink * 4 < w * h * 0.004 ? null : grid;
}

// At JPEG/resampled tile edges, chroma is blurred. Permit a local mixture of
// the two centers only near a predicted transition, never across the subject.
export function gridDistance(d: Uint8ClampedArray, i: number, g: Grid, x: number, y: number) {
  const u = (x - g.x) / g.tile,
    v = (y - g.y) / (g.tileY ?? g.tile);
  const phase = (Math.floor(u) + Math.floor(v) + g.phase) & 1;
  const a = g.colors![phase]!,
    b = g.colors![1 - phase]!;
  const r = d[i]! - a[0]!,
    s = d[i + 1]! - a[1]!,
    t = d[i + 2]! - a[2]!;
  const edge = Math.min(Math.abs(u - Math.round(u)), Math.abs(v - Math.round(v))) * g.tile;
  if (edge > 2) return Math.sqrt((r * r + s * s + t * t) / 3);
  const dr = b[0]! - a[0]!,
    ds = b[1]! - a[1]!,
    dt = b[2]! - a[2]!;
  const mix = Math.min(
    edge < 1 ? 0.65 : 0.28,
    Math.max(0, (dr * r + ds * s + dt * t) / (dr * dr + ds * ds + dt * dt)),
  );
  return Math.sqrt(((r - mix * dr) ** 2 + (s - mix * ds) ** 2 + (t - mix * dt) ** 2) / 3);
}
