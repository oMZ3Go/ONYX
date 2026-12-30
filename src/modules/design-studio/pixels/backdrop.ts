import type { Raster } from "./png";
export type GridTone = "light" | "dark" | "neutral";
export type GridPreference = "auto" | "dark" | "light";
const key = "onyx-transparency-preview-v1";
export function gridChoice(): GridPreference {
  try {
    const mode = localStorage.getItem(key);
    if (mode === "light" || mode === "dark") return mode;
  } catch {
    /* Storage is optional in private windows. */
  }
  return "auto";
}
export function rememberGrid(choice: GridPreference) {
  try {
    localStorage.setItem(key, choice);
  } catch {
    /* Storage is optional in private windows. */
  }
}
const linear = Array.from({ length: 256 }, (_, i) =>
  i < 11 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
// Stratified foreground samples weight coverage, not the transparent margins.
export function contrastTone(image: Raster, prior: GridTone = "neutral"): GridTone {
  const { width: w, height: h, data } = image;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 16000)));
  let margin = 0,
    weight = 0;
  function sample(i: number) {
    const a = data[i + 3]! / 255;
    if (!a) return;
    const luminance =
      0.2126 * linear[data[i]!]! + 0.7152 * linear[data[i + 1]!]! + 0.0722 * linear[data[i + 2]!]!;
    const contrast = (v: number) =>
      Math.log((Math.max(luminance, v) + 0.05) / (Math.min(luminance, v) + 0.05));
    margin += a * (contrast(0.018) - contrast(0.735));
    weight += a;
  }
  for (let y = 0; y < h; y += step)
    for (let x = (y / step) % step; x < w; x += step) sample(4 * (y * w + x));
  // Sparse marks can fall entirely between the samples. Scan alpha only in
  // that case, stopping once we have a small representative foreground set.
  if (!weight && step > 1)
    for (let i = 0; i < data.length && weight < 256; i += 4) if (data[i + 3]) sample(i);
  if (!weight) return "neutral";
  const score = margin / weight;
  if (score > 0.45) return "dark";
  if (score < -0.45) return "light";
  return Math.abs(score) < 0.18 ? "neutral" : prior;
}
export function previewGrid(el: HTMLElement) {
  const img = el.querySelector("canvas,img");
  const mode = gridChoice();
  if (mode !== "auto") {
    el.dataset.check = mode;
    return;
  }
  if (!(img instanceof HTMLImageElement || img instanceof HTMLCanvasElement)) return;
  const canvas = document.createElement("canvas");
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width,
    h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  if (!w || !h) return;
  const ratio = Math.min(1, 256 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * ratio));
  canvas.height = Math.max(1, Math.round(h * ratio));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  try {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    el.dataset.check = contrastTone(ctx.getImageData(0, 0, canvas.width, canvas.height));
  } catch {
    el.dataset.check = "neutral";
  }
}
