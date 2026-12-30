import { hoodLift } from "./editor/hood-view";
import type { Camera } from "./camera";
import type { ImageAsset } from "./types";

/** Preview-only geometry. All dimensions are CSS pixels, never print measurements. */
export function fitViewport(
  width: number,
  height: number,
  images: readonly Pick<ImageAsset, "width" | "height" | "originalHeight">[],
  options: {
    unfolded?: boolean;
    captions?: boolean;
    stacked?: boolean;
    focus?: boolean;
    compact?: boolean;
  } = {},
) {
  const ratios = images.map((image) => image.width / image.height);
  const totalRatio = ratios.reduce((sum, ratio) => sum + ratio, 0);
  let gap = images.length > 1 ? 20 : 0;
  const caption = options.captions === false ? 0 : 30;
  // Fit is a camera reference, independent of the clipped inspection zoom range.
  // Compact workspaces reserve a small edge inset around the fitted garment.
  // A continuous margin prevents a jump when a panel resize crosses 700px.
  const gutter = options.compact
    ? 4
    : Math.min(20, Math.max(options.focus ? 16 : 8, width * 0.016));
  const stacked = options.stacked && images.length > 1;
  const extra = options.unfolded ? hoodLift / 887 : 0;
  const imageHeight = Math.max(
    1,
    Math.min(
      stacked
        ? (width - 2 * gutter) / Math.max(...ratios)
        : (width - 2 * gutter - gap) / totalRatio,
      stacked
        ? (height - 2 * gutter - gap - caption * images.length) / (images.length + extra)
        : (height - 2 * gutter - caption) / (1 + 2 * extra),
      ...images.map((image) => image.height),
    ),
  );
  if (stacked) gap += extra * imageHeight;
  const fittedWidth = stacked ? imageHeight * Math.max(...ratios) : imageHeight * totalRatio + gap;
  const fittedHeight = stacked
    ? (imageHeight + caption) * images.length + gap
    : imageHeight + caption;
  // Permit detail inspection; cap magnification according to source pixels and
  // fitted image height, with a useful 300% floor and a 600% navigation ceiling.
  const maximum = Math.max(
    300,
    Math.min(
      600,
      Math.floor(
        ((Math.min(...images.map((image) => image.originalHeight ?? image.height)) / imageHeight) *
          200) /
          25,
      ) * 25,
    ),
  );
  const minimum = 25;
  let rowX = 0;
  const mockups = ratios.map((ratio, index) => {
    const imageWidth = imageHeight * ratio;
    const x = stacked ? (fittedWidth - imageWidth) / 2 : rowX;
    rowX += imageWidth + gap;
    return { x, y: stacked ? index * (imageHeight + caption + gap) : 0, width: imageWidth };
  });
  return { gap, width: fittedWidth, height: fittedHeight, imageHeight, minimum, maximum, mockups };
}

export type PaintViewport = {
  width: number;
  height: number;
  paintLeft?: number;
  paintRight?: number;
  paintTop?: number;
  paintBottom?: number;
};
/** Extend painting into visible panel gutters without moving the camera's interaction origin. */
export function artworkViewport(
  viewport: PaintViewport,
  fit: ReturnType<typeof fitViewport>,
  index: number,
  camera: Camera,
) {
  const mockup = fit.mockups[index]!;
  const scale = camera.zoom / 100;
  return {
    width: viewport.width + (viewport.paintLeft ?? 0) + (viewport.paintRight ?? 0),
    height: viewport.height + (viewport.paintTop ?? 0) + (viewport.paintBottom ?? 0),
    originX:
      (viewport.paintLeft ?? 0) +
      viewport.width / 2 +
      camera.x +
      (mockup.x - fit.width / 2) * scale,
    originY:
      (viewport.paintTop ?? 0) +
      viewport.height / 2 +
      camera.y +
      (mockup.y - fit.height / 2) * scale,
  };
}
export function clampZoom(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}
