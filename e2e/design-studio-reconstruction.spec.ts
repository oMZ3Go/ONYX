import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import en from "../messages/en.json";
import { expect, test, type Page } from "./browser-test";
import manifest from "../src/modules/design-studio/catalog/artwork-manifest.json";
import { parseEditorProject } from "../src/modules/design-studio/editor/validation";

let bundle: string;

// Playwright serves the fixture itself. It mounts the shipping surface without adding a Studio
// route, persistence API or test-only data injection hook to the application.
test.beforeAll(async () => {
  const { build } = await import("vite");
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      lib: {
        entry: resolve("e2e/fixtures/reconstructed-surface.tsx"),
        formats: ["iife"],
        name: "ReconstructedSurface",
      },
    },
  });
  const chunk = (Array.isArray(result) ? result : [result])
    .flatMap((r) => ("output" in r ? r.output : []))
    .find((entry) => entry.type === "chunk" && entry.isEntry);
  if (chunk?.type !== "chunk") throw new Error("Missing reconstruction fixture bundle");
  bundle = chunk.code;
});

async function renderedProject(page: Page) {
  const original = page.waitForResponse((response) => response.url().endsWith(manifest.crown.src));
  await page.goto("/__e2e/reconstructed-surface");
  const source = await (await original).body();
  const serialized = await page.locator("#result").textContent();
  const project = parseEditorProject(JSON.parse(serialized!));
  const side = project.sides.back;
  const object = side.objectsById[side.layerOrder[0]!]!;
  if (object.kind !== "artwork") throw new Error("Expected a reconstructed catalog artwork");
  expect(object.transform.width).toBe(162.5);
  expect(object.transform.rotationDeg).toBe(17);
  const asset = project.assets[object.assetId]!;
  const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  const metadata = await sharp(source).metadata();
  expect(asset).toMatchObject({
    sha256: digest(source),
    byteLength: source.length,
    pixels: { width: metadata.width, height: metadata.height },
    source: { kind: "catalog", ref: { id: "crown", revision: project.catalogRevision } },
  });
  await expect(page.locator("[data-object-id]")).toHaveAttribute(
    "data-transform",
    JSON.stringify(object.transform),
  );
  const canvas = page.locator("canvas");
  await expect
    .poll(() =>
      canvas.evaluate((c: HTMLCanvasElement) => {
        const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        return pixels.some((value, index) => index % 4 === 3 && value > 0);
      }),
    )
    .toBe(true);
  const dataURL = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const png = Buffer.from(dataURL.split(",")[1]!, "base64");
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(data.some((value, index) => index % 4 === 3 && value > 0 && value < 255)).toBe(true);
  return {
    serialized: serialized!,
    asset,
    transform: object.transform,
    png,
    rgba: digest(data),
    width: info.width,
    height: info.height,
  };
}

test("mixed text layout and grouped effect painting retain bounded cache surfaces", async ({
  page,
}, info) => {
  await page.route("**/__e2e/surface.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: bundle }),
  );
  await page.route("**/__e2e/reconstructed-surface?text-benchmark", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><div id="seed"></div><output id="result"></output><script src="/__e2e/surface.js"></script>',
    }),
  );
  await page.goto("/__e2e/reconstructed-surface?text-benchmark");
  await expect(page.locator("#result")).toContainText("peakRetainedPixels");
  const result = JSON.parse((await page.locator("#result").textContent())!);
  expect(result.compositeCache.peakRetainedPixels).toBeGreaterThan(1_000_000);
  expect(result.compositeCache.peakRetainedPixels).toBeLessThanOrEqual(3_000_000);
  expect(result.compositeCache.largestEntryPixels).toBeLessThanOrEqual(2_000_000);
  expect(result.compositeCache.maxLiveEntries).toBeLessThanOrEqual(32);
  const path = info.outputPath("typography-rendering-measurements.json");
  await writeFile(path, JSON.stringify(result, null, 2) + "\n");
  await info.attach("typography-rendering-measurements", { contentType: "application/json", path });
});

test("a fresh text controller restores shaped pixels, effects, transform and editable Unicode", async ({
  page,
}, info) => {
  let seed = "";
  await page.route("**/__e2e/surface.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: bundle }),
  );
  await page.route("**/__e2e/reconstructed-surface?text", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>.ds-editor-surface{width:640px;height:320px}</style><div id="root"></div><script type="application/json" id="seed">${seed.replaceAll("<", "\\u003c")}</script><script type="application/json" id="result"></script><script src="/__e2e/surface.js"></script>`,
    }),
  );
  async function snapshot() {
    await page.goto("/__e2e/reconstructed-surface?text");
    const canvas = page.locator("canvas");
    await expect
      .poll(() =>
        canvas.evaluate((c: HTMLCanvasElement) =>
          c
            .getContext("2d")!
            .getImageData(0, 0, c.width, c.height)
            .data.some((v, i) => i % 4 === 3 && v > 0),
        ),
      )
      .toBe(true);
    const png = Buffer.from(
      (await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).split(",")[1]!,
      "base64",
    );
    return {
      raw: await sharp(png).raw().toBuffer(),
      project: (await page.locator("#result").textContent())!,
    };
  }
  const before = await snapshot();
  seed = before.project;
  const after = await snapshot();
  expect(after.project).toBe(before.project);
  const digest = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  expect(digest(after.raw)).toBe(digest(before.raw));
  let peak = 0;
  for (let i = 3; i < after.raw.length; i += 4) peak = Math.max(peak, after.raw[i]!);
  expect(peak).toBeGreaterThan(60);
  expect(peak).toBeLessThanOrEqual(108);
  await info.attach("restored-text-rgba", { contentType: "text/plain", body: digest(after.raw) });
  const data = parseEditorProject(JSON.parse(after.project));
  expect(Object.values(data.sides.back.objectsById)[0]).toMatchObject({
    kind: "text",
    transform: { flipX: true, rotationDeg: 16 },
  });
  await page.getByRole("button", { name: "Edit restored text" }).click();
  const field = page.locator(".ds-native-text-input");
  await expect(field).toHaveValue("مُحَمَّد لا ONYX ١٢٣\nطبعة 2026");
  await field.fill("بقي النص قابلاً للتحرير");
  await field.press("Control+Enter");
  await expect
    .poll(() => page.locator("#result").textContent())
    .toContain("بقي النص قابلاً للتحرير");
});

for (const defect of ["unavailable face", "excessive layout height"] as const) {
  test(`a restored layer with ${defect} preserves sibling pixels, layer order and edit access`, async ({
    page,
  }) => {
    let seed = "";
    await page.route("**/__e2e/surface.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: bundle }),
    );
    await page.route("**/__e2e/reconstructed-surface?text", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>.ds-editor-surface{width:640px;height:320px}</style><div id="root"></div><script type="application/json" id="seed">${seed.replaceAll("<", "\\u003c")}</script><script type="application/json" id="result"></script><script src="/__e2e/surface.js"></script>`,
      }),
    );
    const url = "/__e2e/reconstructed-surface?text";
    await page.goto(url);
    const canvas = page.locator("canvas");
    async function hasInk() {
      return canvas.evaluate((c: HTMLCanvasElement) =>
        c
          .getContext("2d")!
          .getImageData(0, 0, c.width, c.height)
          .data.some((value, i) => i % 4 === 3 && value > 0),
      );
    }
    const png = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
    await expect.poll(hasInk).toBe(true);
    const validPng = await png();
    const project = parseEditorProject(JSON.parse((await page.locator("#result").textContent())!));
    const doc = project.sides.back;
    const original = doc.objectsById[doc.layerOrder[0]!]!;
    if (original.kind !== "text" || !original.typography)
      throw new Error("Missing test typography");
    const sibling = { ...original, id: "healthy-sibling" };
    // Noto Sans Arabic supplies upright. Both cases have structurally valid v2 fields.
    const bad =
      defect === "unavailable face"
        ? { ...original, style: "italic" }
        : {
            ...original,
            fontSize: 180,
            typography: { ...original.typography, layoutWidth: 24 },
            text: "WW".repeat(100),
          };
    const back = {
      ...doc,
      layerOrder: [bad.id, sibling.id],
      objectsById: { [bad.id]: bad, [sibling.id]: sibling },
    };
    seed = JSON.stringify(parseEditorProject({ ...project, sides: { ...project.sides, back } }));
    await page.goto(url);
    const copy = en.designStudio.textEditing;
    await expect(page.getByRole("alert")).toContainText(
      defect === "unavailable face" ? copy.fontError : copy.layoutError,
    );
    await expect.poll(png).toBe(validPng);
    await expect(page.locator(".ds-object-hit")).toHaveCount(2);
    expect(
      JSON.parse((await page.locator("#result").textContent())!).sides.back.layerOrder,
    ).toEqual([bad.id, sibling.id]);
    await page.getByRole("button", { name: "Edit restored text" }).click();
    const field = page.locator(".ds-native-text-input");
    await expect(field).toHaveValue(bad.text);
    if (defect === "unavailable face") {
      await field.press("Escape");
      await expect(field).toHaveCount(0);
    } else {
      await field.fill("X");
      await field.press("Control+Enter");
      await expect(field).toHaveCount(0);
      await expect(page.getByRole("alert")).toHaveCount(0);
      const fixed = JSON.parse((await page.locator("#result").textContent())!).sides.back;
      expect(fixed.objectsById[bad.id].text).toBe("X");
      expect(fixed.objectsById[sibling.id]).toEqual(sibling);
    }
  });
}

for (const dpr of [1, 2]) {
  test.describe(`serialized v2 at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr });
    test("fresh controller and fresh decoder reproduce the resized original pixel for pixel", async ({
      page,
    }, info) => {
      let seed = "";
      await page.route("**/__e2e/surface.js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: bundle,
        }),
      );
      await page.route("**/__e2e/reconstructed-surface", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
          <style>.ds-editor-surface{width:640px;height:320px}</style><div id="root"></div>
          <script type="application/json" id="seed">${seed.replaceAll("<", "\\u003c")}</script>
          <script type="application/json" id="result"></script><script src="/__e2e/surface.js"></script>`,
        }),
      );
      const before = await renderedProject(page);
      seed = before.serialized;
      const after = await renderedProject(page);
      expect(after.serialized).toBe(before.serialized);
      expect(after.asset).toEqual(before.asset);
      expect(after.transform).toEqual(before.transform);
      expect([before.width, before.height]).toEqual([640 * dpr, 320 * dpr]);
      expect([after.width, after.height, after.rgba]).toEqual([
        before.width,
        before.height,
        before.rgba,
      ]);
      await info.attach("reconstruction-measurements", {
        contentType: "application/json",
        body: JSON.stringify(
          {
            dpr,
            canvas: [after.width, after.height],
            rgbaSha256Before: before.rgba,
            rgbaSha256After: after.rgba,
            asset: after.asset,
            transform: after.transform,
          },
          null,
          2,
        ),
      });
      for (const [label, result] of Object.entries({ before, after })) {
        await info.attach(`${label}-reconstruction`, {
          body: result.png,
          contentType: "image/png",
        });
      }
    });
  });
}
