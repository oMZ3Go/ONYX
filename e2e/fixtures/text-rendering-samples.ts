import {
  defaultTextSettings,
  type TextSettings,
} from "../../src/modules/design-studio/editor/text-model";
import { drawText, layoutText } from "../../src/modules/design-studio/editor/text-layout";
import { loadTextFont } from "../../src/modules/design-studio/editor/text-fonts";

export async function sampleTextRendering() {
  const count = 60,
    objectsPerFrame = 12;
  const samples = Array.from({ length: count }, (_, i): TextSettings => ({
    ...defaultTextSettings(i % 2 ? "ar" : "en"),
    text: (i % 2 ? "مُحَمَّد لا ONYX ١٢٣ · سورية" : "ONYX edition / Atelier 2026") + "\n" + i,
    fontSize: 36,
    layoutWidth: 280,
    lineHeight: 1.25,
    stroke: { color: "#002233", width: 2 },
    shadow: { color: "#112233", opacity: 0.6, offsetX: 2, offsetY: 3, blur: 3 },
  }));
  await Promise.all([
    loadTextFont("inter", "normal", "ONYX"),
    loadTextFont("noto-sans-arabic", "normal", "ع"),
  ]);
  const target = document.createElement("canvas");
  target.width = 1280;
  target.height = 720;
  const ctx = target.getContext("2d", { willReadFrequently: true })!;
  function timed(fn: () => void) {
    const start = performance.now();
    fn();
    return performance.now() - start;
  }
  function distribution(values: number[]) {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      samples: values.length,
      meanMs: values.reduce((a, b) => a + b, 0) / values.length,
      p50Ms: sorted[Math.floor(sorted.length * 0.5)],
      p95Ms: sorted[Math.floor(sorted.length * 0.95)],
    };
  }
  const cold = timed(() => samples.forEach((s) => layoutText(s)));
  const warm = timed(() => {
    for (let repeat = 0; repeat < 20; repeat++) samples.forEach((s) => layoutText(s));
  });
  const allocated = new Set<HTMLCanvasElement>();
  const prototype = HTMLCanvasElement.prototype,
    descriptor = Object.getOwnPropertyDescriptor(prototype, "getContext")!;
  Object.defineProperty(prototype, "getContext", {
    ...descriptor,
    value: function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (this !== target) allocated.add(this);
      return Reflect.apply(descriptor.value, this, args);
    },
  });
  let peak = 0,
    largest = 0,
    retainedCount = 0;
  const memory = () => {
    const sizes = [...allocated].map((c) => c.width * c.height);
    peak = Math.max(
      peak,
      sizes.reduce((a, b) => a + b, 0),
    );
    largest = Math.max(largest, ...sizes);
    retainedCount = Math.max(retainedCount, sizes.filter(Boolean).length);
  };
  function frame(alpha: number) {
    ctx.clearRect(0, 0, target.width, target.height);
    for (let index = 0; index < objectsPerFrame; index++) {
      const s = samples[index]!;
      ctx.save();
      ctx.translate((index % 4) * 315, Math.floor(index / 4) * 180);
      ctx.scale(0.9, 0.9);
      ctx.globalAlpha = alpha;
      drawText(ctx, s, layoutText(s));
      ctx.restore();
    }
    ctx.getImageData(0, 0, 1, 1);
  }
  try {
    const opaque = Array.from({ length: 18 }, () => timed(() => frame(1)));
    const coldComposite = timed(() => frame(0.65));
    const composite = Array.from({ length: 18 }, () => timed(() => frame(0.65)));
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i]!;
      ctx.save();
      ctx.scale(2, 2);
      ctx.globalAlpha = 0.65;
      drawText(ctx, s, layoutText(s));
      ctx.restore();
      memory();
    }
    return {
      browser: navigator.userAgent,
      output: [target.width, target.height],
      objectsPerFrame,
      layout: { coldCount: count, coldMs: cold, warmCount: count * 20, warmMs: warm },
      opaqueFrames: distribution(opaque),
      coldCompositeFrameMs: coldComposite,
      compositeFrames: distribution(composite),
      compositeCache: {
        peakRetainedPixels: peak,
        peakRgbaBytes: peak * 4,
        largestEntryPixels: largest,
        maxLiveEntries: retainedCount,
        totalCanvasAllocations: allocated.size,
      },
    };
  } finally {
    Object.defineProperty(prototype, "getContext", descriptor);
  }
}
