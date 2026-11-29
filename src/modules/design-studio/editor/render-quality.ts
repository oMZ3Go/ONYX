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

export function toolbarPosition(
  box: { left: number; top: number; right: number; bottom: number },
  viewport: { width: number; height: number },
  count = 7,
) {
  const target = viewport.width < 700 ? 44 : 34;
  const available = Math.floor(viewport.width - 16);
  const border = 1;
  const extra = available - count * target - 2 * border;
  // Keep every hit target full size. A single row needs at least 2px of
  // padding on each side plus 1px between neighbors.
  const oneRow = extra >= 4 + (count - 1);
  const gap = oneRow ? Math.min(4, Math.floor((extra - 4) / (count - 1))) : 4;
  const padding = oneRow ? Math.min(6, Math.floor((extra - (count - 1) * gap) / 2)) : 6;
  const inset = 2 * (padding + border);
  const capacity = Math.max(1, Math.floor((available - inset + gap) / (target + gap)));
  const rows = Math.ceil(count / capacity);
  // Balance two rows as four plus three instead of leaving Delete on its own.
  const columns = Math.ceil(count / rows);
  const width = columns * target + (columns - 1) * gap + inset;
  const height = rows * target + (rows - 1) * gap + inset;
  const below = box.bottom + 18;
  const above = box.top - 20 - height;
  return {
    left: Math.max(8, Math.min(viewport.width - width - 8, (box.left + box.right - width) / 2)),
    top: Math.max(
      8,
      Math.min(viewport.height - height - 8, below + height <= viewport.height - 8 ? below : above),
    ),
    width,
    height,
    target,
    gap,
    padding,
  };
}
