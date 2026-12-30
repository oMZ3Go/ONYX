import type { Raster } from "./png";

// One cached field per worker, checked against every binary alpha sample.
// Empty internal counters are filled for the transform only, never for output.
type Field = {
  width: number;
  height: number;
  holes: boolean;
  mask: Uint8Array;
  squared: Float32Array;
  contour: boolean;
};
let previous: Field | undefined;
export function silhouette({ data, width: w, height: h }: Raster, holes: boolean): Field {
  const n = w * h;
  if (previous && previous.width === w && previous.height === h && previous.holes === holes) {
    let i = 0;
    while (i < n && data[4 * i + 3]! >= 16 === (previous.mask[i] === 1)) i++;
    if (i === n) return previous;
  }
  const reuse = previous?.mask.length === n ? previous : undefined;
  const mask = reuse?.mask ?? new Uint8Array(n);
  const squared = reuse?.squared ?? new Float32Array(n);
  const queue = new Uint32Array(squared.buffer);
  for (let i = 0; i < n; i++) mask[i] = Number(data[4 * i + 3]! >= 16);
  let head = 0,
    end = 0;
  function seed(i: number) {
    if (mask[i] !== 0) return;
    mask[i] = 2;
    queue[end++] = i;
  }
  if (holes) {
    for (let i = 0; i < n; i++) seed(i);
  } else {
    for (let i = 0; i < w; i++) {
      seed(i);
      seed(n - w + i);
    }
    for (let i = 0; i < n; i += w) {
      seed(i);
      seed(i + w - 1);
    }
    while (head < end) {
      const i = queue[head++]!;
      if (i % w) seed(i - 1);
      if (i % w < w - 1) seed(i + 1);
      if (i >= w) seed(i - w);
      if (i < n - w) seed(i + w);
    }
  }
  previous = { width: w, height: h, holes, mask, squared, contour: end > 0 && end < n };
  if (!previous.contour) {
    squared.fill(Infinity);
    return previous;
  }
  // Horizontal squared distance followed by the lower envelope of vertical
  // parabolas. Linear time and one 5-byte field per pixel, no tile halos.
  for (let row = 0; row < n; row += w) {
    let last = -Infinity;
    for (let x = 0; x < w; x++) {
      if (mask[row + x] === 2) last = x;
      squared[row + x] = (x - last) ** 2;
    }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (mask[row + x] === 2) last = x;
      squared[row + x] = Math.min(squared[row + x]!, (x - last) ** 2);
    }
  }
  const sites = new Int32Array(h),
    costs = new Float64Array(h),
    breaks = new Float64Array(h);
  for (let x = 0; x < w; x++) {
    let top = -1;
    for (let y = 0; y < h; y++) {
      const cost = squared[y * w + x]!;
      if (!Number.isFinite(cost)) continue;
      let intersect = -Infinity;
      while (top >= 0) {
        const p = sites[top]!;
        intersect = (cost + y * y - costs[top]! - p * p) / (2 * (y - p));
        if (intersect > breaks[top]!) break;
        top--;
      }
      ++top;
      sites[top] = y;
      costs[top] = cost;
      breaks[top] = top ? intersect : -Infinity;
    }
    let k = 0;
    for (let y = 0; y < h; y++) {
      while (k < top && breaks[k + 1]! < y) k++;
      squared[y * w + x] = costs[k]! + (y - sites[k]!) ** 2;
    }
  }
  return previous;
}

export function fineLine({ mask, width: w, height: h }: Field, x: number, y: number) {
  const i = y * w + x;
  // Preserve one- to three-pixel whiskers, including diagonals.
  if (x >= 2 && x < w - 2 && mask[i - 2] !== 1 && mask[i + 2] !== 1) return true;
  if (y >= 2 && y < h - 2 && mask[i - 2 * w] !== 1 && mask[i + 2 * w] !== 1) return true;
  return (
    x > 0 &&
    x < w - 1 &&
    y > 0 &&
    y < h - 1 &&
    ((mask[i - w - 1] !== 1 && mask[i + w + 1] !== 1) ||
      (mask[i - w + 1] !== 1 && mask[i + w - 1] !== 1))
  );
}
