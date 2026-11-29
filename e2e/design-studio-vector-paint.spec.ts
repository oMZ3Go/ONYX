import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { test, expect } from "./browser-test";
import type { sampleVectorRendering } from "./fixtures/vector-rendering-samples";
declare global {
  interface Window {
    VectorSamples: { sampleVectorRendering: typeof sampleVectorRendering };
  }
}

let bundle: string;
test.beforeAll(async () => {
  const { build } = await import("vite");
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    build: {
      write: false,
      lib: {
        entry: resolve("e2e/fixtures/vector-rendering-samples.ts"),
        formats: ["iife"],
        name: "VectorSamples",
      },
    },
  });
  const chunk = (Array.isArray(result) ? result : [result])
    .flatMap((r) => ("output" in r ? r.output : []))
    .find((item) => item.type === "chunk" && item.isEntry);
  if (chunk?.type !== "chunk") throw new Error("Vector samples could not be built");
  bundle = chunk.code;
});
for (const dpr of [1, 2]) {
  test.describe(`vector sampling at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr });
    test(`DPR ${dpr} retains colored vector geometry, a ring cutout and one-pass shadow alpha`, async ({
      page,
    }, info) => {
      await page.route("**/__e2e/vector-samples", (r) =>
        r.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">',
        }),
      );
      await page.goto("/__e2e/vector-samples");
      await page.addScriptTag({ content: bundle });
      expect(await page.evaluate(() => devicePixelRatio)).toBe(dpr);
      const sample = await page.evaluate(() =>
        window.VectorSamples.sampleVectorRendering(devicePixelRatio),
      );
      expect(sample.pixels.ringHole).toBe(0);
      expect(sample.pixels.ringRim).toBe(255);
      for (const v of [sample.pixels.primary, sample.pixels.accent, sample.pixels.shadow])
        expect(v).toBeGreaterThan(32 * dpr * dpr);
      expect(sample.pixels.maxAlpha).toBeGreaterThanOrEqual(127);
      expect(sample.pixels.maxAlpha).toBeLessThanOrEqual(128);
      expect(sample.mixed.warmAllocations).toBe(0);
      expect(sample.stress.peakPixels).toBeLessThanOrEqual(3_000_000);
      expect(sample.stress.maxEntryPixels).toBeLessThanOrEqual(2_000_000);
      expect(sample.stress.retainedPixels).toBeLessThanOrEqual(3_000_000);
      const path = info.outputPath(`vector-rendering-dpr-${dpr}.json`);
      await writeFile(path, JSON.stringify(sample, null, 2) + "\n");
      await info.attach("vector-rendering", { contentType: "application/json", path });
    });
  });
}
