/** Per artwork surface: at most 4 Mi pixels (16 MiB RGBA), and 4096 pixels per edge.
 * The CSS camera still owns geometry; this only allocates enough backing pixels.
 */
export const MAX_SURFACE_PIXELS = 4 * 1024 * 1024;
export function renderPixelRatio(width: number, height: number, dpr: number, zoom: number) {
  if (![width, height, dpr, zoom].every((n) => Number.isFinite(n) && n > 0)) return 1;
  return Math.min(
    (dpr * zoom) / 100,
    Math.sqrt(MAX_SURFACE_PIXELS / (width * height)),
    4096 / width,
    4096 / height,
  );
}

/** Reserve the same physical hit area for a horizontal or a vertical rail.
 * Only the gaps change at narrow widths. A tiny host falls back to two rows. */
export function toolbarLayout(length: number, count: number) {
  const target = 44;
  const available = Math.floor(length);
  const border = 1;
  const extra = available - count * target - 2 * border;
  // Keep every hit target full size. A single row needs at least 2px of
  // padding on each side plus 1px between neighbors.
  const oneRow = extra >= 4 + (count - 1);
  const gap = oneRow ? Math.min(3, Math.floor((extra - 4) / (count - 1))) : 4;
  const padding = oneRow ? Math.min(3, Math.floor((extra - (count - 1) * gap) / 2)) : 6;
  const inset = 2 * (padding + border);
  const capacity = Math.max(1, Math.floor((available - inset + gap) / (target + gap)));
  const rows = Math.ceil(count / capacity);
  // Balance two rows as four plus three instead of leaving Delete on its own.
  const columns = Math.ceil(count / rows);
  return { target, columns, rows, gap, padding };
}
