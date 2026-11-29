// A shared pixel budget for objects that must flatten multiple paint passes before applying opacity.
const sources = new Map<string, HTMLCanvasElement>();
let retainedPixels = 0;
export function drawIsolated(
  ctx: CanvasRenderingContext2D,
  identity: string,
  width: number,
  height: number,
  paint: (isolated: CanvasRenderingContext2D) => void,
  shadow?: { color: string; blur: number; offsetX: number; offsetY: number },
) {
  const m = ctx.getTransform();
  const requested = Math.max(
    0.25,
    Math.ceil(Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)) * 4) / 4,
  );
  const density = Math.min(
    requested,
    4096 / width,
    4096 / height,
    Math.sqrt((shadow ? 1_500_000 : 2_000_000) / (width * height)),
  );
  const w = Math.max(1, Math.floor(width * density)),
    h = Math.max(1, Math.floor(height * density));
  const key = JSON.stringify([identity, w, h]);
  let source = sources.get(key);
  if (!source) {
    // A new shadow uses its painted source as an alpha mask while constructing its replacement.
    const buildingPixels = w * h * (shadow ? 2 : 1);
    while ((retainedPixels + buildingPixels > 3_000_000 || sources.size >= 32) && sources.size) {
      const [oldKey, old] = sources.entries().next().value!;
      retainedPixels -= old.width * old.height;
      sources.delete(oldKey);
      old.width = old.height = 0;
    }
    source = document.createElement("canvas");
    source.width = w;
    source.height = h;
    const isolated = source.getContext("2d");
    if (!isolated) return;
    isolated.scale(w / width, h / height);
    paint(isolated);
    if (shadow) {
      const merged = document.createElement("canvas");
      merged.width = w;
      merged.height = h;
      const target = merged.getContext("2d");
      if (!target) return;
      target.shadowColor = shadow.color;
      target.shadowBlur = Math.min(256, shadow.blur * Math.min(w / width, h / height));
      target.shadowOffsetX = (shadow.offsetX * w) / width;
      target.shadowOffsetY = (shadow.offsetY * h) / height;
      target.drawImage(source, 0, 0);
      source.width = source.height = 0;
      source = merged;
    }
    sources.set(key, source);
    retainedPixels += w * h;
  }
  ctx.drawImage(source, 0, 0, width, height);
}
