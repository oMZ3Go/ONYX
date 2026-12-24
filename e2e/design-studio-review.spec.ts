import { editSelection, openTool, switchLanguage, showLayers } from "./studio-panels";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import { setStudioTheme, setStudioView, selectMobileTab } from "./studio-controls";
import { savedArea, exportFile } from "./fixtures/ox-proof";
import { reviewCopy } from "../src/modules/design-studio/review/copy";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const review = (page: Page) => page.locator(".ds-review");
const quantity = (page: Page) => review(page).locator("input.ds-review-quantity");
const choice = (page: Page, size = "L") => review(page).locator('[data-size="' + size + '"]');
const stepper = (page: Page, action: "plus" | "minus") =>
  review(page).locator('[data-quantity="' + action + '"]');
const camera = (page: Page) =>
  page
    .locator(".ds-viewport")
    .evaluate((el) => [el.dataset.zoom, el.dataset.panX, el.dataset.panY]);

async function enter(page: Page, touch = false) {
  const button = page.locator(".ds-continue");
  if (touch) await button.tap();
  else await button.press("Enter");
  await expect(page).toHaveURL(/[?&]step=review(?:&|$)/);
  await expect(review(page)).toBeVisible();
  await expect(review(page).locator('[aria-current="step"]')).toHaveCount(1);
  await expect(review(page).locator(".ds-review-order")).toHaveAttribute("aria-disabled", "true");
  await expect(
    review(page).locator(".ds-selection-box,.ds-context-toolbar,.ds-transform-handle"),
  ).toHaveCount(0);
}
async function place(page: Page, lang: "en" | "ar", touch = false) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/" + lang + "/design-studio");
  await studioImagesReady(page);
  await setStudioView(page, "back");
  if (touch) {
    await setStudioTheme(page, "light");
    await selectMobileTab(page, "upload");
  } else await openTool(page, "upload");
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles("e2e/fixtures/wrap-registration.png");
  const add = page.locator(".ds-image-preview:modal .ds-preview-add");
  if (touch) await add.tap();
  else await add.click();
  const layer = page.locator('[data-editor-side="back"] .ds-object-hit');
  await expect(layer).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  return layer;
}
async function namedReviewSave(page: Page, name: string, lang: "en" | "ar") {
  const save = review(page).locator(".ds-review-save");
  if (lang === "ar") await save.tap();
  else await save.click();
  const prompt = page.locator(".ds-project-dialog:modal");
  await prompt.getByRole("textbox").fill(name);
  await prompt.locator('button[type="submit"]').click();
  await expect(prompt).toHaveCount(0);
  await expect(page.locator(".ds-save-status").first()).toHaveText(
    (lang === "ar" ? ar : en).designStudio.saveStates.saved,
    { timeout: 30000 },
  );
}

test("Review keeps the actual sides, editor camera, selection and undo across Back, Forward and another edit", async ({
  page,
}) => {
  const layer = await place(page, "en");
  const selected = await layer.getAttribute("data-object-id");
  const initial = await layer.getAttribute("data-transform");
  const start = await camera(page);
  await page.getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true }).click();
  await expect.poll(() => camera(page)).not.toEqual(start);
  const viewpoint = await camera(page);
  await enter(page);
  const panel = review(page);
  const swatches = async () =>
    panel.locator(".ds-review-preview img:visible").evaluateAll(async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 500;
      canvas.height = 250;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const proof = [];
      for (const node of images) {
        const image = node as HTMLImageElement;
        await image.decode();
        ctx.clearRect(0, 0, 500, 250);
        ctx.drawImage(image, 0, 0, 500, 250);
        const data = ctx.getImageData(0, 0, 500, 250).data;
        // The neutral black hoodie has no saturated inks. Only the uploaded
        // numbered fixture on Back can contribute these strongly colored pixels.
        let saturated = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]!,
            g = data[i + 1]!,
            b = data[i + 2]!;
          if (data[i + 3]! > 220 && Math.max(r, g, b) - Math.min(r, g, b) > 55) saturated++;
        }
        proof.push(saturated > 200);
      }
      return proof.sort();
    });
  for (const [side, expected] of [
    ["front", [false]],
    ["back", [true]],
    ["both", [false, true]],
  ] as const) {
    const face = panel.locator('[data-face="' + side + '"]');
    await face.click();
    await expect.poll(swatches, { timeout: 15000 }).toEqual(expected);
  }
  await expect(panel.locator("[data-size]:checked")).toHaveCount(0);
  const previews = panel.locator(".ds-review-preview img");
  const originals = await previews.evaluateAll((images) =>
    images.map((node) => (node as HTMLImageElement).currentSrc),
  );
  const width = async () => (await previews.first().boundingBox())!.width;
  const fitted = await width();
  await panel.getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true }).click();
  await expect.poll(width).toBeGreaterThan(fitted);
  await panel.getByRole("button", { name: en.designStudio.workspace.fit, exact: true }).click();
  await expect.poll(width).toBeCloseTo(fitted, 1);
  await panel.locator(".ds-review-save").click();
  await expect(panel).toContainText(reviewCopy.en.choose);
  await expect(panel.locator("[data-size]:enabled").first()).toBeFocused();
  await expect(page.locator(".ds-project-dialog:modal")).toHaveCount(0);
  await choice(page).check();
  await stepper(page, "plus").click();
  await expect(quantity(page)).toHaveValue("2");
  await expect(panel.locator(".ds-review-summary summary")).toContainText("L × 2");
  await expect(panel.locator(".ds-review-availability")).toContainText(
    en.designStudio.workflow.priceUnavailable,
  );
  expect(
    await previews.evaluateAll((images) =>
      images.map((node) => (node as HTMLImageElement).currentSrc),
    ),
  ).toEqual(originals);
  await page.goBack();
  await expect(review(page)).toBeHidden();
  await expect.poll(() => camera(page)).toEqual(viewpoint);
  await expect(layer).toHaveAttribute("data-transform", initial!);
  await expect(layer).toHaveAttribute("data-object-id", selected!);
  await expect(layer).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await expect(review(page)).toBeVisible();
  await expect(choice(page)).toBeChecked();
  await expect(quantity(page)).toHaveValue("2");
  await panel.locator(".ds-review-edit").click();
  await expect(review(page)).toBeHidden();
  await editSelection(page);
  const field = page.getByRole("spinbutton", {
    name: en.designStudio.editor.rotationDeg,
    exact: true,
  });
  await field.fill("23");
  await field.press("Enter");
  await expect
    .poll(async () => JSON.parse((await layer.getAttribute("data-transform"))!).rotationDeg)
    .toBe(23);
  await enter(page);
  await expect(choice(page)).toBeChecked();
  await expect(quantity(page)).toHaveValue("2");
  await panel.locator(".ds-review-edit").click();
  await page.keyboard.press("Control+z");
  await expect(layer).toHaveAttribute("data-transform", initial!);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-redo-count", "1");
  await enter(page);
  await expect(choice(page)).toBeChecked();
  await stepper(page, "plus").click();
  await panel.locator(".ds-review-edit").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-redo-count", "1");
  await page.keyboard.press("Control+Shift+z");
  await expect
    .poll(async () => JSON.parse((await layer.getAttribute("data-transform"))!).rotationDeg)
    .toBe(23);
});

test("clipping is a review warning and intentionally hidden artwork is omitted", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await studioImagesReady(page);
  await setStudioView(page, "front");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  await editSelection(page);
  await page.locator(".ds-part-control select").selectOption("pocket");
  const y = page.getByRole("spinbutton", { name: en.designStudio.editor.centerY, exact: true });
  await y.fill("310");
  await y.press("Enter");
  await expect(page.locator(".ds-selection-recovery")).toBeVisible();
  await enter(page);
  const panel = review(page);
  await expect(panel).toContainText(reviewCopy.en.clipped);
  await choice(page).check();
  await expect(panel.locator(".ds-review-save")).toBeEnabled();
  await panel.locator('.ds-review-issues button[data-level="warning"]').click();
  await expect(page.locator(".ds-selection-recovery")).toBeVisible();
  await showLayers(page);
  const row = page.locator(".ds-editor-layer:visible").first();
  await row.locator(".ds-layer-button").nth(1).click();
  await expect(row).toHaveAttribute("data-visible", "false");
  await enter(page);
  await expect(panel.locator(".ds-review-preview img").first()).toBeVisible();
  await expect(panel).not.toContainText(reviewCopy.en.clipped);
  await panel.locator(".ds-review-summary summary").click();
  await expect(
    panel.locator(".ds-review-summary").getByText(reviewCopy.en.empty, { exact: true }),
  ).toHaveCount(2);
  await expect(choice(page)).toBeChecked();
});

test("review size, quantity and original placement survive save, reopen and portable import", async ({
  page,
  browser,
}, info) => {
  const layer = await place(page, "en");
  const initial = await layer.getAttribute("data-transform");
  await enter(page);
  await expect(quantity(page)).toHaveValue("1");
  await expect(stepper(page, "minus")).toBeDisabled();
  await choice(page).check();
  const save = review(page).locator(".ds-review-save");
  for (const value of ["", "-2", "0", "2.5"]) {
    await quantity(page).fill(value);
    await quantity(page).press("Tab");
    await expect(quantity(page)).toHaveAttribute("aria-invalid", "true");
    await expect(review(page)).toContainText(reviewCopy.en.invalid);
    await expect(save).toBeDisabled();
  }
  await quantity(page).fill("4");
  await stepper(page, "minus").click();
  await expect(quantity(page)).toHaveValue("3");
  await expect(save).toBeEnabled();
  await namedReviewSave(page, "Size proof", "en");
  await review(page).locator(".ds-review-edit").click();
  await page.reload();
  const shelf = await savedArea(page);
  await shelf
    .locator(".ds-project-card")
    .filter({ hasText: "Size proof" })
    .locator(".ds-project-open")
    .click();
  await expect(layer).toHaveAttribute("data-transform", initial!);
  await enter(page);
  await expect(choice(page)).toBeChecked();
  await expect(quantity(page)).toHaveValue("3");
  await review(page).locator(".ds-review-edit").click();
  const path = info.outputPath("review.ox");
  const archive = await exportFile(page, path);
  const project = JSON.parse(archive.get("design.json")!.toString());
  expect(project.garment.sizeId).toBe("L");
  expect(project.review).toEqual({ quantity: 3 });
  expect(JSON.parse(archive.get("manifest.json")!.toString())).toMatchObject({
    garment: { sizeId: "L" },
    review: { quantity: 3 },
  });
  expect(project.sides.back.objectsById[project.sides.back.layerOrder[0]].transform).toEqual(
    JSON.parse(initial!),
  );
  const isolated = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  try {
    const clean = await isolated.newPage();
    await clean.goto(new URL("/en/design-studio", page.url()).href);
    await (await savedArea(clean)).locator("input[type=file]").setInputFiles(path);
    await expect(clean.locator(".ds-save-status").first()).toHaveText(
      en.designStudio.saveStates.unsaved,
      { timeout: 30000 },
    );
    await enter(clean);
    await expect(choice(clean)).toBeChecked();
    await expect(quantity(clean)).toHaveValue("3");
  } finally {
    await isolated.close();
  }
});

test.describe("Arabic mobile Review", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
  test("the unavailable size guide returns focus, locale changes preserve input and the saved size survives reopening", async ({
    page,
  }) => {
    const layer = await place(page, "ar", true);
    const origin = await layer.getAttribute("data-transform");
    await enter(page, true);
    const panel = review(page);
    const guide = panel.locator(".ds-size-guide");
    await guide.tap();
    await expect(page.locator(".ds-size-dialog .ds-measurements-unavailable")).toBeVisible();
    await expect(page.locator(".ds-size-dialog")).toContainText(reviewCopy.ar.missing);
    const diagram = page.locator(".ds-size-body > svg");
    await expect
      .poll(() => diagram.evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThan(200);
    await page.keyboard.press("Escape");
    await expect(guide).toBeFocused();
    await choice(page).tap();
    await stepper(page, "plus").tap();
    await expect(quantity(page)).toHaveValue("2");
    for (const [lang, width, height] of [
      ["en", 667, 375],
      ["ar", 320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await switchLanguage(page);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
      await expect(page).toHaveURL(new RegExp("/" + lang + "/design-studio\\?step=review"));
      await expect(choice(page)).toBeChecked();
      await expect(quantity(page)).toHaveValue("2");
      await expect
        .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
      await panel.locator('[data-face="both"]').tap();
      await expect(panel.locator(".ds-review-preview img:visible")).toHaveCount(2);
    }
    await namedReviewSave(page, "قطعة بحجم كبير", "ar");
    await panel.locator(".ds-review-edit").tap();
    await expect(layer).toHaveAttribute("data-transform", origin!);
    await page.reload();
    await studioImagesReady(page);
    await selectMobileTab(page, "saved");
    await page.locator(".ds-project-card:visible .ds-project-open").tap();
    await expect(layer).toHaveAttribute("data-transform", origin!);
    const close = page.locator(".ds-sheet-close:visible");
    if (await close.isVisible()) await close.tap();
    await enter(page, true);
    await expect(choice(page)).toBeChecked();
    await expect(quantity(page)).toHaveValue("2");
    await expect(panel.locator(".ds-review-order")).toHaveAttribute("aria-disabled", "true");
  });
});
