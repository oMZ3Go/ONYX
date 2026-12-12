import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { renderFixture } from "./fixtures/project-render-samples";
import { expect, test, type Page } from "./browser-test";

declare global {
  interface Window {
    ProjectRenderTest: { renderFixture: typeof renderFixture };
  }
}

test("cold renders reconstruct the composite and retain registered wrap, alpha, hidden originals and text effects at both DPRs", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(110_000);
  const { build } = await import("vite");
  const built = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    build: {
      write: false,
      lib: {
        entry: resolve("e2e/fixtures/project-render-samples.ts"),
        name: "ProjectRenderTest",
        formats: ["iife"],
      },
    },
  });
  const script = (Array.isArray(built) ? built : [built])
    .flatMap((r) => ("output" in r ? r.output : []))
    .find((f) => f.type === "chunk" && f.isEntry);
  if (script?.type !== "chunk") throw new Error("Missing browser renderer fixture");
  const rawFlag = Buffer.alloc(8 * 4 * 4);
  for (let pixel = 0; pixel < 32; pixel++)
    rawFlag.set(pixel % 8 < 4 ? [254, 56, 48, 255] : [0, 210, 255, 128], pixel * 4);
  const encodedFlag = (
    await sharp(rawFlag, { raw: { width: 8, height: 4, channels: 4 } })
      .png()
      .toBuffer()
  ).toString("base64");
  const run = async (p: Page) => {
    await p.route("**/__e2e/native-export", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">',
      }),
    );
    await p.goto(new URL("/__e2e/native-export", String(info.project.use.baseURL)).href);
    await p.addScriptTag({ content: script.code });
    return p.evaluate((flag) => window.ProjectRenderTest.renderFixture(flag), encodedFlag);
  };
  const sample = await run(page);
  expect(sample.cold).toBe(true);
  expect(sample.cancelled).toBe(true);
  expect(sample.thumbnails).toEqual(["image/png", "image/png"]);
  const buffer = (key: string) => Buffer.from(sample.encoded[key]!, "base64");
  const read = (key: string) => sharp(buffer(key)).ensureAlpha().raw().toBuffer();
  const pixel = (raw: Buffer, x: number, y: number) => [
    ...raw.subarray(4 * (y * 1774 + x), 4 * (y * 1774 + x) + 4),
  ];
  const files = ".cache/phase032/export";
  await mkdir(files, { recursive: true });
  const measurements = [];
  for (const side of ["front", "back"] as const) {
    const artwork = await read("artwork/" + side + ".png"),
      preview = await read("previews/" + side + ".png");
    expect(await sharp(buffer("artwork/" + side + ".png")).metadata()).toMatchObject({
      width: 1774,
      height: 887,
      hasAlpha: true,
    });
    const hoodie = await sharp("public/images/design-studio/hoodies/hoodie-black-" + side + ".png")
      .ensureAlpha()
      .raw()
      .toBuffer();
    const mask = await sharp(
      "public/images/design-studio/hoodies/surfaces/hoodie-black-" + side + ".png",
    )
      .extractChannel("alpha")
      .raw()
      .toBuffer();
    let outside = 0,
      maxPremultipliedError = 0,
      maxAlphaError = 0;
    for (let i = 0; i < artwork.length; i += 4) {
      const a = artwork[i + 3]! / 255,
        b = hoodie[i + 3]! / 255,
        result = preview[i + 3]! / 255;
      if (a > 0 && mask[i / 4] === 0) outside++;
      maxAlphaError = Math.max(maxAlphaError, 255 * Math.abs(result - (a + b * (1 - a))));
      for (let channel = 0; channel < 3; channel++)
        maxPremultipliedError = Math.max(
          maxPremultipliedError,
          Math.abs(
            preview[i + channel]! * result -
              (artwork[i + channel]! * a + hoodie[i + channel]! * b * (1 - a)),
          ),
        );
    }
    expect(outside).toBe(0);
    expect(maxAlphaError).toBeLessThan(1.01);
    expect(maxPremultipliedError).toBeLessThan(2.1);
    measurements.push({ side, outside, maxAlphaError, maxPremultipliedError });
    await writeFile(files + "/" + side + ".png", buffer("previews/" + side + ".png"));
    await info.attach(side + " registered composite", {
      path: files + "/" + side + ".png",
      contentType: "image/png",
    });
  }
  const front = await read("artwork/front.png"),
    back = await read("artwork/back.png");
  expect(pixel(front, 887, 100)).toEqual([0, 0, 0, 0]);
  const overlap = pixel(front, 887, 480);
  expect(Math.abs(overlap[0]! - 85)).toBeLessThan(2);
  expect(Math.abs(overlap[1]! - 170)).toBeLessThan(2);
  expect(overlap.slice(2)).toEqual([0, 192]);
  // The flipped eight-pixel flag is red on the interior of the Back. Its
  // half-alpha cyan half starts across the left flank, at x < 587. The
  // opposite Front has the companion right torso edge at x=1191, row 650.
  const red = pixel(back, 637, 650),
    cyan = pixel(front, 1141, 650);
  expect(red).toEqual([254, 56, 48, 255]);
  const reference = await read("reference.png"),
    at = 4 * (160 * 40 + 130);
  expect(cyan).toEqual([...reference.subarray(at, at + 4)]);
  expect(cyan[0]).toBe(0);
  expect(cyan[2]).toBe(255);
  expect(cyan[3]).toBe(128);
  expect(pixel(await read("wrap-front.png"), 1141, 650)).toEqual(cyan);
  expect(pixel(await read("wrap-back.png"), 637, 650)).toEqual(red);
  const hidden = sample.metadata.find((e) => !e.object.visible)!;
  expect(hidden.source.origin.x).toBeLessThan(-200);
  const isolated = await read("sample-" + hidden.object.id + ".png");
  expect(isolated.filter((v, i) => i % 4 === 3 && v === 255).length).toBeGreaterThan(2400);
  const text = await read("sample-cold-text.png");
  let stroke = 0,
    shade = 0,
    glyph = 0,
    max = 0;
  for (let i = 0; i < text.length; i += 4) {
    const [r, g, b, a] = text.subarray(i, i + 4);
    max = Math.max(max, a!);
    if (a! < 30) continue;
    if (r! > 200 && g! < 120 && b! < 120) stroke++;
    if (g! > 180 && r! < 100 && b! < 100) shade++;
    if (r! > 200 && g! > 200 && b! > 200) glyph++;
  }
  await info.attach("isolated shaped text", {
    body: buffer("sample-cold-text.png"),
    contentType: "image/png",
  });
  expect(
    Math.min(stroke, shade, glyph),
    JSON.stringify({ stroke, shade, glyph, max }),
  ).toBeGreaterThan(20);
  expect(max).toBeGreaterThanOrEqual(190);
  expect(max).toBeLessThanOrEqual(192);
  const phone = await browser.newContext({
    deviceScaleFactor: 2,
    viewport: { width: 390, height: 844 },
    locale: "ar",
    colorScheme: "light",
    hasTouch: true,
  });
  try {
    const next = await run(await phone.newPage());
    expect(next.cold).toBe(true);
    const report = {
      desktop: sample.timing,
      phone: next.timing,
      pixels: measurements,
      wrapProbe: { red, cyan },
      overlap,
      text: { glyph, stroke, shade, max },
    };
    const reportPath = files + "/measurements.json";
    await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
    await info.attach("native export measurements", {
      path: reportPath,
      contentType: "application/json",
    });
    for (const [path, bytes] of Object.entries(next.encoded)) {
      // Firefox's private PNG encoder chunk varies between contexts even when
      // the IDAT and decoded samples are identical. Compare every RGBA value
      // and both dimensions. Archive checksums still cover the actual bytes.
      const hash = async (s: string) => {
        const { data, info } = await sharp(Buffer.from(s, "base64"))
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        return [info.width, info.height, createHash("sha256").update(data).digest("hex")];
      };
      expect(await hash(bytes), path + " remains independent of viewport, DPR and locale").toEqual(
        await hash(sample.encoded[path]!),
      );
    }
  } finally {
    await phone.close();
  }
});
