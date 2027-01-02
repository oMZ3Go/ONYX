import { editSelection, openTool, switchLanguage, showLayers } from "./studio-panels";
import { toggleStudioSetting, selectMobileTab } from "./studio-controls";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import { setStudioTheme, setStudioView } from "./studio-controls";
import type { TestInfo } from "@playwright/test";
async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(name + ".png");
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: "image/png" });
}
const copy = en.designStudio;
const fixture = async (format: "png" | "jpeg" | "webp", oriented = false) => {
  const raw = Buffer.alloc(40 * 24 * 4);
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 40; x++) {
      const i = (y * 40 + x) * 4;
      raw[i] = x < 20 ? 240 : 20;
      raw[i + 1] = y < 12 ? 180 : 40;
      raw[i + 2] = y * 7;
      raw[i + 3] = x < 6 ? 0 : x < 12 ? 130 : 255;
    }
  let image = sharp(raw, { raw: { width: 40, height: 24, channels: 4 } });
  if (oriented) image = image.withMetadata({ orientation: 6 });
  return {
    name: (oriented ? "rotated" : "patch") + "." + format,
    mimeType: "image/" + format,
    buffer: await image.toFormat(format).toBuffer(),
  };
};
async function open(page: Page, lang: "en" | "ar" = "en", mobile = false) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/" + lang + "/design-studio");
  if (mobile) await selectMobileTab(page, "upload");
  else await openTool(page, "upload");
  await expect(page.locator(".ds-upload-drop")).toBeVisible();
}
const chooser = (page: Page) => page.locator(".ds-upload-library:visible input[type=file]");
const cards = (page: Page) => page.locator(".ds-upload-library:visible .ds-upload-card");
const hits = (page: Page) => page.locator(".ds-garments .ds-object-hit");
const canvas = (page: Page) => page.locator(".ds-garments canvas").first();
async function hasInk(page: Page) {
  return canvas(page).evaluate((c: HTMLCanvasElement) =>
    c
      .getContext("2d")!
      .getImageData(0, 0, c.width, c.height)
      .data.some((v, i) => i % 4 === 3 && v > 0),
  );
}
test("placing an upload reveals an offscreen garment position and preserves a visible camera", async ({
  page,
}) => {
  await open(page);
  await chooser(page).setInputFiles(await fixture("png"));
  await page.locator(".ds-image-preview:modal .ds-preview-back").click();
  const add = cards(page).first().locator(".ds-upload-add");
  await expect(add).toBeVisible();
  await setStudioView(page, "both");
  const viewport = page.locator(".ds-viewport");
  const v = (await viewport.boundingBox())!;
  async function pan(dx: number, dy: number) {
    await page.locator(".ds-hand").click();
    const x = v.x + 12;
    const y = v.y + v.height * 0.7;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
    await page.locator(".ds-hand").click();
  }
  const position = () =>
    viewport.evaluate((el) => [el.dataset.panX, el.dataset.panY, el.dataset.zoom]);
  await pan(22, 15);
  await expect.poll(async () => Number((await position())[0])).toBeGreaterThan(10);
  const visibleCamera = await position();
  await add.click();
  const back = page.locator('.ds-garments [data-editor-side="back"] .ds-object-hit');
  await expect(back).toHaveCount(1);
  expect(await position()).toEqual(visibleCamera);
  const original = await back.first().getAttribute("data-transform");

  await pan(v.width - 24, 0);
  await expect
    .poll(async () => (await back.first().boundingBox())!.x)
    .toBeGreaterThan(v.x + v.width);
  const offscreenCamera = await position();
  await openTool(page, "upload");
  await add.click();
  await expect(back).toHaveCount(2);
  await expect
    .poll(async () => {
      const b = (await back.last().boundingBox())!;
      return b.x >= v.x && b.x + b.width <= v.x + v.width;
    })
    .toBe(true);
  expect(await back.last().getAttribute("data-transform")).toBe(original);
  expect((await position()).slice(1)).toEqual(offscreenCamera.slice(1));
  await expect(page.locator('.ds-garments [data-editor-side="front"] .ds-object-hit')).toHaveCount(
    0,
  );
});

test("PNG, oriented JPEG and WebP import locally with independent placement and no byte transmission", async ({
  page,
}, info) => {
  await open(page);
  const outbound: string[] = [];
  page.on("request", (request) => {
    if (
      !request.url().startsWith("blob:") &&
      (request.method() !== "GET" || !request.url().startsWith(new URL(page.url()).origin + "/"))
    )
      outbound.push(request.url());
  });
  const files = await Promise.all([fixture("png"), fixture("jpeg", true), fixture("webp")]);
  await chooser(page).setInputFiles([files[0]!, ...files]);
  const preview = page.locator(".ds-image-preview:modal");
  for (const [index, file] of files.entries()) {
    await expect(preview).toHaveAccessibleName(file.name);
    const original = preview.locator("img");
    await expect(original).toHaveJSProperty("naturalWidth", index === 1 ? 24 : 40);
    await expect(original).toHaveJSProperty("naturalHeight", index === 1 ? 40 : 24);
    await expect(hits(page)).toHaveCount(0);
    await preview.locator(".ds-preview-back").click();
  }
  await expect(preview).toHaveCount(0);
  await expect(cards(page)).toHaveCount(3);
  await expect(hits(page)).toHaveCount(0);
  await expect(cards(page).nth(1)).toContainText("24 × 40");
  const pixels = await cards(page)
    .first()
    .locator("img")
    .evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      const c = document.createElement("canvas");
      c.width = el.naturalWidth;
      c.height = el.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(el, 0, 0);
      return [1, 8, 35].map((x) => ctx.getImageData(x, 5, 1, 1).data[3]);
    });
  expect(pixels).toEqual([0, 130, 255]);
  // EXIF 6 turns the original left/right halves into top/bottom halves.
  const oriented = await cards(page)
    .nth(1)
    .locator("img")
    .evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      const c = document.createElement("canvas");
      c.width = 24;
      c.height = 40;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(el, 0, 0);
      return [14, 35].map((y) => ctx.getImageData(10, y, 1, 1).data[0]);
    });
  expect(oriented[0]!).toBeGreaterThan(oriented[1]! + 100);
  await chooser(page).setInputFiles(files[0]!);
  await expect(preview).toHaveAccessibleName(files[0]!.name);
  await preview.locator(".ds-preview-add").click();
  await expect(hits(page)).toHaveCount(1);
  await openTool(page, "upload");
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator(".ds-upload-feedback:visible")).toContainText(copy.uploads.duplicate);
  await cards(page).first().locator(".ds-upload-add").click();
  await expect(hits(page)).toHaveCount(2);
  await expect.poll(() => hasInk(page)).toBe(true);
  await editSelection(page);
  await expect(page.locator(".ds-element-summary:visible")).toContainText(copy.uploads.type);
  await showLayers(page);
  await expect(page.locator(".ds-layers:visible .ds-layer-thumbnail img")).toHaveCount(2);
  await capture(page, info, "desktop-import-and-inspector");
  await openTool(page, "upload");
  await page.locator(".ds-upload-drop:visible").scrollIntoViewIfNeeded();
  await capture(page, info, "desktop-upload-area");
  await cards(page).first().locator(".ds-upload-remove").click();
  await expect(cards(page)).toHaveCount(2);
  await page.keyboard.press("Control+z");
  await expect(hits(page)).toHaveCount(1);
  await page.keyboard.press("Control+Shift+z");
  await expect(hits(page)).toHaveCount(2);
  await setStudioView(page, "front");
  await expect(hits(page)).toHaveCount(0);
  await cards(page).first().locator(".ds-upload-add").click();
  await expect(hits(page)).toHaveCount(1);
  await setStudioView(page, "both");
  await expect(hits(page)).toHaveCount(3);
  await expect.poll(() => hasInk(page)).toBe(true);
  expect(outbound).toEqual([]);
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toMatch(/patch\.png|blob:|base64,|local-[a-f0-9]{64}/);
  await switchLanguage(page);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-locale", "ar");
  await openTool(page, "upload");
  await expect(cards(page)).toHaveCount(2);
  await setStudioView(page, "both");
  await expect(hits(page)).toHaveCount(3);
});
test("file picker reports per-file failures and preserves accepted work", async ({ page }) => {
  await open(page);
  const good = await fixture("png");
  const bad = [
    { ...good, name: "disguised.jpg" },
    { ...good, mimeType: "image/jpeg" },
    { ...good, buffer: good.buffer.subarray(0, 33) },
    { name: "shape.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") },
  ];
  await chooser(page).setInputFiles([good, ...bad]);
  await page.locator(".ds-image-preview:modal .ds-preview-back").click();
  await expect(cards(page)).toHaveCount(1);
  const result = page.locator(".ds-upload-feedback:visible");
  await expect(result).toContainText("shape.svg");
  await expect(result).toContainText(copy.uploads.invalid);
  await expect(result).toContainText(copy.uploads.unsupported);
  await chooser(page).setInputFiles(Array.from({ length: 9 }, () => good));
  await expect(result).toContainText("8");
  await chooser(page).setInputFiles(bad);
  await expect(result).toContainText("shape.svg");
  await expect(page.locator(".ds-image-preview:modal")).toHaveCount(0);
  await chooser(page).setInputFiles([]);
  await expect(page.locator(".ds-image-preview:modal")).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(hits(page)).toHaveCount(0);
});
test("session ownership survives leaving the editor and releases the unload warning with the last source", async ({
  page,
}) => {
  await open(page);
  const mayLeave = () =>
    page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  expect(await mayLeave()).toBe(true);
  await chooser(page).setInputFiles(await fixture("png"));
  await expect(cards(page)).toHaveCount(1);
  expect(await mayLeave()).toBe(false);
  await page.locator(".ds-image-preview:modal .ds-preview-back").click();
  await page.locator(".ds-home-link").click();
  await expect(page).toHaveURL(/\/en$/);
  expect(await mayLeave()).toBe(false);
  await page.goBack();
  await expect(page.locator(".ds-page")).toBeVisible();
  await openTool(page, "upload");
  await expect(cards(page)).toHaveCount(1);
  await cards(page).first().locator(".ds-upload-remove").click();
  expect(await mayLeave()).toBe(true);
});
test("desktop drop, transforms, history and reconstructed surface preserve original rendering", async ({
  page,
}) => {
  await open(page);
  const f = await fixture("png");
  const transfer = await page.evaluateHandle(
    ({ bytes, name, type }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], name, { type }));
      return dt;
    },
    { bytes: [...f.buffer], name: f.name, type: f.mimeType },
  );
  await page.locator(".ds-upload-drop:visible").dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  await expect.poll(() => hasInk(page)).toBe(true);
  const bitmap = () => canvas(page).evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const original = await bitmap();
  await editSelection(page);
  const width = page
    .locator(".ds-transform-controls:visible")
    .getByRole("spinbutton", { name: copy.editor.width, exact: true });
  await width.fill("320");
  await width.press("Enter");
  await expect.poll(bitmap).not.toBe(original);
  await page.getByRole("button", { name: copy.elementPanel.flipX, exact: true }).first().click();
  await expect(hits(page)).toHaveAttribute("data-transform", /"flipX":true/);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect.poll(bitmap).toBe(original);
  await setStudioView(page, "front");
  await setStudioView(page, "back");
  await expect.poll(bitmap).toBe(original);
});
test("mobile Arabic picker, light theme and panel navigation retain session images", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "ar", true);
  await setStudioTheme(page, "light");
  const file = await fixture("webp");
  await chooser(page).setInputFiles(file);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.locator(".ds-image-preview:modal")).toHaveAccessibleName(file.name);
  await expect(page.locator(".ds-preview-image img")).toBeVisible();
  await page.locator(".ds-preview-close").click();
  await expect(hits(page)).toHaveCount(0);
  await cards(page).first().locator(".ds-upload-add").click();
  await expect(hits(page)).toHaveCount(1);
  await selectMobileTab(page, "properties");
  const width = page.getByRole("spinbutton", { name: ar.designStudio.editor.width, exact: true });
  await width.fill("250");
  await width.press("Enter");
  expect(JSON.parse((await hits(page).first().getAttribute("data-transform"))!).width).toBe(250);
  await capture(page, info, "mobile-ar-upload");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await selectMobileTab(page, "layers");
  await showLayers(page);
  await expect(page.locator(".ds-layer-thumbnail img:visible")).toHaveCount(1);
  const lock = page.locator(".ds-editor-layer:visible .ds-layer-button").first();
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await page.locator(".ds-sheet-close:visible").click();
  await setStudioView(page, "front");
  await expect(hits(page)).toHaveCount(0);
  await setStudioView(page, "back");
  await selectMobileTab(page, "layers");
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await page.locator(".ds-sheet-close:visible").click();
  await selectMobileTab(page, "upload");
  await expect(cards(page)).toHaveCount(1);
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(hits(page)).toHaveCount(0);
});

test("an imported layer shares pointer transforms, snap, visibility, locking and wrap projection", async ({
  page,
}) => {
  await open(page);
  await chooser(page).setInputFiles(await fixture("png"));
  await page.locator(".ds-image-preview:modal .ds-part-field select:visible").selectOption("");
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  const surface = page.locator('.ds-garments [data-editor-side="back"]');
  const hit = surface.locator(".ds-object-hit");
  const transform = async () =>
    JSON.parse((await hit.getAttribute("data-transform"))!) as {
      width: number;
      height: number;
      rotationDeg: number;
    };
  const center = async (locator: ReturnType<Page["locator"]>) => {
    const b = (await locator.boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const start = await transform();
  for (const handle of ["se", "e", "s"]) {
    const before = await transform();
    const pos = await center(surface.locator('[data-handle="' + handle + '"]'));
    await page.mouse.move(pos.x, pos.y);
    await page.mouse.down();
    await page.mouse.move(pos.x + (handle === "s" ? 0 : 14), pos.y + (handle === "e" ? 0 : 9), {
      steps: 3,
    });
    await page.mouse.up();
    const after = await transform();
    if (handle === "se")
      expect(after.width / after.height).toBeCloseTo(start.width / start.height, 3);
    if (handle === "e") {
      expect(after.width).toBeGreaterThan(before.width);
      expect(after.height).toBeCloseTo(before.height, 3);
    }
    if (handle === "s") {
      expect(after.height).toBeGreaterThan(before.height);
      expect(after.width).toBeCloseTo(before.width, 3);
    }
  }
  await toggleStudioSetting(page, "grid", "snap");
  const from = await center(hit),
    viewport = (await page.locator(".ds-position-grid").boundingBox())!;
  const grid = await page
    .locator(".ds-position-grid")
    .evaluate((el) => parseFloat(getComputedStyle(el).backgroundSize));
  const x = viewport.x + grid * (1 + Math.round((from.x - viewport.x) / grid)),
    y = viewport.y + grid * (1 + Math.round((from.y - viewport.y) / grid));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y - 2, { steps: 4 });
  await expect(surface).toHaveAttribute("data-snap-x", "");
  await page.mouse.up();
  await editSelection(page);
  const fields = page.locator(".ds-transform-controls:visible");
  async function number(name: string, value: number) {
    const input = fields.getByRole("spinbutton", { name, exact: true });
    await input.fill(String(value));
    await input.press("Enter");
  }
  await number(copy.editor.rotationDeg, 28);
  expect((await transform()).rotationDeg).toBe(28);
  await number(copy.elementPanel.opacity, 65);
  await showLayers(page);
  const row = page.locator(".ds-editor-layer:visible").first();
  await row.locator(".ds-layer-button").nth(0).click();
  await expect(page.locator(".ds-layer-edit")).toHaveCount(0);
  await expect(page.locator(".ds-context-toolbar [data-action=pencil]")).toBeDisabled();
  await expect(fields).toHaveCount(0);
  await showLayers(page);
  await row.locator(".ds-layer-button").nth(0).click();
  await row.locator(".ds-layer-button").nth(1).click();
  await expect(hit).toHaveCount(0);
  await row.locator(".ds-layer-button").nth(1).click();
  await hit.focus();
  await hit.press("Enter");
  if (await page.locator(".ds-layer-edit").isVisible())
    await page.locator(".ds-layer-edit").click();
  await number(copy.editor.centerX, 588);
  await number(copy.editor.centerY, 660);
  await fields.getByRole("checkbox", { name: copy.seams.toggle, exact: true }).check();
  await setStudioView(page, "both");
  const continuation = page.locator('.ds-garments [data-editor-side="front"] [data-seam-source]');
  await expect(continuation.first()).toBeAttached();
  await expect(hits(page)).toHaveCount(1);
  const projected = page.locator('.ds-garments [data-editor-side="front"] canvas');
  await expect
    .poll(() =>
      projected.evaluate((c: HTMLCanvasElement) =>
        c
          .getContext("2d")!
          .getImageData(0, 0, c.width, c.height)
          .data.some((v, i) => i % 4 === 3 && v > 0),
      ),
    )
    .toBe(true);
});
