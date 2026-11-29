import artwork from "../../src/modules/design-studio/catalog/artwork-manifest.json";
import { loadTextFont } from "../../src/modules/design-studio/editor/text-fonts";
import { drawText, layoutText } from "../../src/modules/design-studio/editor/text-layout";
import { defaultTextSettings } from "../../src/modules/design-studio/editor/text-model";
import {
  shapeCatalog,
  stickerCatalog,
} from "../../src/modules/design-studio/editor/vector-catalog";
import {
  defaultShape,
  defaultSticker,
  defaultStroke,
  type ShapeSpec,
  type StickerSpec,
} from "../../src/modules/design-studio/editor/vector-model";
import { vectorDrawing } from "../../src/modules/design-studio/editor/vector-paths";
import { drawVector } from "../../src/modules/design-studio/editor/vector-render";

function prepared(spec: ShapeSpec | StickerSpec) {
  const drawing = vectorDrawing(spec);
  return { drawing, identity: JSON.stringify(["vector", drawing]) };
}
function samplePixels(
  ctx: CanvasRenderingContext2D,
  spec: ShapeSpec | StickerSpec,
  size: number,
  alpha = 1,
) {
  const { drawing, identity } = prepared(spec);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.globalAlpha = alpha;
  drawVector(ctx, drawing, identity, size, size);
  ctx.restore();
  return ctx.getImageData(0, 0, size, size).data;
}
export async function sampleVectorRendering(dpr: number) {
  const canvas = document.createElement("canvas");
  const width = dpr === 1 ? 1200 : 720,
    height = dpr === 1 ? 720 : 960;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const size = 96 * dpr;
  const ring = samplePixels(ctx, defaultShape("ring"), size);
  const alpha = (data: Uint8ClampedArray, x: number, y: number) => data[(y * size + x) * 4 + 3]!;
  const recolored = { ...defaultSticker("afterburn"), colors: ["#fd347a", "#4479ee"] };
  const sticker = samplePixels(ctx, recolored, size);
  const shadowed = {
    ...defaultShape("ring"),
    fill: { color: "#ff0033", opacity: 1 },
    stroke: { ...defaultStroke, color: "#3300ff", width: 9 },
    shadow: { color: "#00ff99", opacity: 1, offsetX: 13, offsetY: 10, blur: 3 },
  };
  const effect = samplePixels(ctx, shadowed, size, 0.5);
  let main = 0,
    accent = 0,
    shadow = 0,
    maxAlpha = 0;
  for (let i = 0; i < effect.length; i += 4) {
    if (sticker[i] === 253 && sticker[i + 1] === 52 && sticker[i + 2] === 122) main++;
    if (sticker[i] === 68 && sticker[i + 1] === 121 && sticker[i + 2] === 238) accent++;
    if (effect[i + 1]! > 150 && effect[i]! < 40 && effect[i + 3]! > 24) shadow++;
    maxAlpha = Math.max(maxAlpha, effect[i + 3]!);
  }
  const original = new Image();
  original.src = artwork.crown.src;
  await original.decode();
  const setting = {
    ...defaultTextSettings("ar"),
    text: "مُحَمَّد · ONYX 42",
    fontSize: 34,
    layoutWidth: 270,
  };
  await loadTextFont(setting.fontId, setting.style, setting.text);
  const layout = layoutText(setting);
  const stickerSet = stickerCatalog.slice(0, 8).map((s) => prepared(defaultSticker(s.id)));
  const shapeSet = shapeCatalog.slice(5, 13).map((s, i) =>
    prepared({
      ...defaultShape(s.type),
      stroke: defaultStroke,
      ...(i === 3 ? { shadow: shadowed.shadow } : {}),
    }),
  );
  let peak = 0,
    allocations = 0,
    maxEntry = 0,
    largestLiveCount = 0;
  const allocated = new Set<HTMLCanvasElement>();
  const proto = HTMLCanvasElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "getContext")!;
  Object.defineProperty(proto, "getContext", {
    ...descriptor,
    value: function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (this !== canvas && !allocated.has(this)) {
        allocated.add(this);
        allocations++;
        const sizes = [...allocated].map((c) => c.width * c.height);
        peak = Math.max(
          peak,
          sizes.reduce((sum, v) => sum + v, 0),
        );
        maxEntry = Math.max(maxEntry, ...sizes);
        largestLiveCount = Math.max(largestLiveCount, sizes.filter(Boolean).length);
      }
      return Reflect.apply(descriptor.value, this, args);
    },
  });
  function frame() {
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < 24; i++) {
      ctx.save();
      ctx.translate((((i % 6) + 0.5) * width) / 6, ((Math.floor(i / 6) + 0.5) * height) / 4);
      ctx.rotate(((i % 3) - 1) * 0.24);
      ctx.scale(dpr, dpr);
      ctx.globalAlpha = i % 4 === 0 ? 0.55 : 1;
      if (i < 4) ctx.drawImage(original, -45, -48, 90, 96);
      else if (i < 8) {
        ctx.translate(-60, -24);
        ctx.scale(0.45, 0.45);
        drawText(ctx, setting, layout);
      } else {
        const obj = (i < 16 ? stickerSet : shapeSet)[i % 8]!;
        ctx.translate(-54, -44);
        drawVector(ctx, obj.drawing, obj.identity, 108, 88);
      }
      ctx.restore();
    }
    ctx.getImageData(0, 0, 1, 1);
  }
  try {
    const start = performance.now();
    frame();
    const cold = performance.now() - start,
      coldAllocations = allocations;
    const durations = Array.from({ length: 24 }, () => {
      const timestamp = performance.now();
      frame();
      return performance.now() - timestamp;
    }).sort((a, b) => a - b);
    const warmAllocations = allocations;
    for (let i = 0; i < 72; i++) {
      const spec = {
        ...shadowed,
        fill: { color: "#" + (0x467700 + i).toString(16), opacity: 0.8 },
      };
      const item = prepared(spec);
      drawVector(ctx, item.drawing, item.identity, 280, 210);
    }
    const entries = [...allocated].filter((c) => c.width * c.height > 0);
    return {
      browser: navigator.userAgent,
      dpr,
      output: [width, height],
      pixels: {
        ringHole: alpha(ring, size / 2, size / 2),
        ringRim: alpha(ring, size / 2, Math.round(size * 0.08)),
        primary: main,
        accent,
        shadow,
        maxAlpha,
      },
      mixed: {
        images: 4,
        text: 4,
        stickers: 8,
        shapes: 8,
        frames: durations.length,
        coldMs: cold,
        p50Ms: durations[11],
        p95Ms: durations[22],
        coldAllocations,
        warmAllocations: warmAllocations - coldAllocations,
      },
      stress: {
        changedStyles: 72,
        allocations,
        peakPixels: peak,
        peakRgbaBytes: peak * 4,
        maxEntryPixels: maxEntry,
        largestLiveCount,
        retainedPixels: entries.reduce((sum, c) => sum + c.width * c.height, 0),
      },
    };
  } finally {
    Object.defineProperty(proto, "getContext", descriptor);
  }
}
