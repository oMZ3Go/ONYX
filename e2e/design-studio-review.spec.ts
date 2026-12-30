import { editSelection, openTool, switchLanguage, showLayers } from "./studio-panels";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import { setStudioTheme, setStudioView, selectMobileTab } from "./studio-controls";
import { savedArea, exportFile } from "./fixtures/ox-proof";
import { reviewCopy } from "../src/modules/design-studio/review/copy";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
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
  await expect(page.locator('.ds-header [aria-current="step"]')).toHaveCount(1);
  await expect(page.locator(".ds-header .ds-review-order")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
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
  await expect(panel.locator(".ds-review-summary")).toContainText("L × 2");
  await expect(panel.locator(".ds-review-availability")).toContainText(reviewCopy.en.pricePending);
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
  await panel.getByRole("button", { name: reviewCopy.en.edit, exact: true }).click();
  await expect(review(page)).toBeHidden();
  await expect.poll(() => camera(page)).toEqual(viewpoint);
  await expect(layer).toHaveAttribute("aria-pressed", "true");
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
  await page.locator(".ds-header .ds-review-edit").click();
  await page.keyboard.press("Control+z");
  await expect(layer).toHaveAttribute("data-transform", initial!);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-redo-count", "1");
  await enter(page);
  await expect(choice(page)).toBeChecked();
  await stepper(page, "plus").click();
  await page.locator(".ds-header .ds-review-edit").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-redo-count", "1");
  await page.keyboard.press("Control+Shift+z");
  await expect
    .poll(async () => JSON.parse((await layer.getAttribute("data-transform"))!).rotationDeg)
    .toBe(23);
});

test("one reverse transition returns to the preserved RTL scene through each exit", async ({
  page,
}) => {
  const layer = await place(page, "ar");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const root = page.locator(".ds-page");
  const before = await camera(page);
  await root.evaluate((el) => {
    let runs = 0;
    new MutationObserver((records) => {
      for (const record of records)
        for (const child of record.addedNodes)
          if (child instanceof Element && child.matches(".ds-return-bridge"))
            el.setAttribute("data-test-runs", String(++runs));
    }).observe(el, { childList: true });
  });
  for (const [index, exit] of [".ds-edit-design", ".ds-review-edit", "history"].entries()) {
    await enter(page);
    await expect(page.locator(".ds-review-preview img:visible")).toHaveCount(1);
    await expect(page.locator(".ds-proof-bridge")).toHaveCount(0);
    if (index === 0) await choice(page).check();
    await expect(choice(page)).toBeChecked();
    if (index === 1) await page.locator('[data-face="front"]').click();
    await page.locator(".ds-review-preview").press("+");
    if (exit === "history") await page.goBack();
    else await page.locator(exit).click();
    await expect(root).toHaveAttribute("data-test-runs", String(index + 1));
    await expect(page.locator(".ds-return-bridge")).toHaveCount(0);
    await expect(layer).toHaveAttribute("aria-pressed", "true");
    await expect(root).toHaveAttribute("data-undo-count", "1");
    await expect(page.locator(".ds-project-notice[data-notice=restored]")).toHaveCount(0);
    expect(await camera(page)).toEqual(before);
  }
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
  await panel.locator(".ds-issue-page button").first().click();
  await expect(page.locator(".ds-selection-recovery")).toBeVisible();
  await showLayers(page);
  const row = page.locator(".ds-editor-layer:visible").first();
  await row.locator(".ds-layer-button").nth(1).click();
  await expect(row).toHaveAttribute("data-visible", "false");
  await enter(page);
  await expect(panel.locator(".ds-review-preview img").first()).toBeVisible();
  await expect(panel).not.toContainText(reviewCopy.en.clipped);
  await panel.locator(".ds-proof-mark").click();
  await expect(
    panel.locator(".ds-review-dialog").getByText(reviewCopy.en.empty, { exact: true }),
  ).toHaveCount(1);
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
  await page.locator(".ds-header .ds-review-edit").click();
  await page.reload();
  const shelf = await savedArea(page);
  await shelf
    .locator(".ds-project-card")
    .filter({ hasText: "Size proof" })
    .locator(".ds-project-open")
    .click();
  // Recovery may have already drawn an identical layer before the explicit open finishes.
  await expect(page.locator(".ds-project-notice")).toContainText(projectCopy.en.opened);
  await expect(layer).toHaveAttribute("data-transform", initial!);
  await enter(page);
  await expect(choice(page)).toBeChecked();
  await expect(quantity(page)).toHaveValue("3");
  await page.locator(".ds-header .ds-review-edit").click();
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

test("direct review without a design offers the local recovery path", async ({ page }) => {
  await page.goto("/ar/design-studio?step=review");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.designStudio.workflow.review);
  await expect(review(page)).toContainText(reviewCopy.ar.noDesign);
  await expect(review(page).locator("img")).toHaveCount(0);
  await page.locator(".ds-review-edit").press("Enter");
  await expect(page).toHaveURL(/\/ar\/design-studio$/);
  await expect(page.locator(".ds-continue")).toBeFocused();
});

test.describe("Read-only garment inspection", () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 720 } });
  test("multiple sizes, local summary and camera stay independent in both directions", async ({
    page,
    browserName,
  }) => {
    await page.goto("/en/design-studio");
    await studioImagesReady(page);
    for (const side of ["front", "back"] as const) {
      await setStudioView(page, side);
      await openTool(page, "artwork");
      await page.locator(".ds-library-add:visible").first().click();
      await expect(page.locator('[data-editor-side="' + side + '"] .ds-object-hit')).toBeVisible();
    }
    const header = page.locator(".ds-header");
    const height = await header.evaluate((el) => el.clientHeight);
    await enter(page);
    await expect(header.locator(".ds-home-link,#ds-arrange-workspace")).toHaveCount(0);
    expect(await header.evaluate((el) => el.clientHeight)).toBe(height);
    const panel = review(page);
    await expect(panel.locator(".ds-proof-mark")).toContainText(reviewCopy.en.print[3]!);
    const cta = panel.locator(".ds-review-next");
    await cta.click();
    await expect(panel.getByRole("alert")).toHaveText(reviewCopy.en.choose);
    const add = panel.locator(".ds-add-size");
    const remove = panel.locator(".ds-remove-size");
    const lines = panel.locator("[data-line]");
    const picker = panel.locator(".ds-add-dialog");
    await expect(add).toBeDisabled();
    await choice(page, "M").check();
    await stepper(page, "plus").tap();
    await choice(page).tap();
    await choice(page).tap();
    await expect(quantity(page)).toHaveValue("2");
    await expect(choice(page, "M")).not.toHaveAttribute("data-count");
    await expect(panel.locator("input[data-count]")).toHaveCount(1);
    await expect(remove).toHaveCount(0);
    await expect(lines).toHaveCount(0);
    await add.press("Enter");
    await expect(picker.locator("[data-add]")).toHaveCount(4);
    await expect(picker.locator('[data-add="L"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(add).toBeFocused();
    await expect(quantity(page)).toHaveValue("2");
    const append = async (id: string) => {
      await add.tap();
      await picker.locator('[data-add="' + id + '"]').tap();
      await expect(picker).toHaveCount(0);
      await expect(choice(page, id)).toBeChecked();
      await expect(quantity(page)).toHaveValue("1");
    };
    await append("S");
    await cta.tap();
    const details = panel.locator(".ds-review-dialog");
    const rows = details.locator("tbody tr");
    await expect(details.getByRole("heading", { name: reviewCopy.en.order })).toBeVisible();
    await expect(details.locator(".ds-order-thumb img")).toBeVisible();
    await expect(rows).toHaveCount(2);
    await expect(rows.locator("th")).toHaveText(["S", "L"]);
    await expect(rows.locator("td")).toHaveText(["1", "2"]);
    await expect(details.locator("tfoot")).toHaveText("3 pieces");
    await expect(details.getByText(reviewCopy.en.pricePending, { exact: true })).toHaveCount(1);
    await expect(details.locator(".ds-costs > span")).toHaveCount(1);
    await expect(details).toContainText(reviewCopy.en.pending);
    await page.keyboard.press("Escape");
    await expect(cta).toBeFocused();
    await panel.locator('[data-line="L"]').tap();
    await choice(page, "XL").tap();
    await expect(quantity(page)).toHaveValue("2");
    await expect(choice(page, "S")).toHaveAttribute("data-count", "1");
    await expect(choice(page)).not.toHaveAttribute("data-count");
    await choice(page, "S").tap();
    await expect(lines).toHaveCount(2);
    await expect(quantity(page)).toHaveValue("1");
    await remove.tap();
    await expect(choice(page, "XL")).toBeChecked();
    await expect(quantity(page)).toHaveValue("2");
    await expect(remove).toHaveCount(0);
    await choice(page, "M").tap();
    for (const id of ["S", "XL", "XXL", "L"]) await append(id);
    await expect(add).toBeDisabled();
    const root = page.locator(".ds-page");
    const revision = await root.getAttribute("data-document-revision");
    const bill = await panel.locator(".ds-review-bill").innerText();
    const viewport = panel.locator(".ds-review-preview");
    const rect = (await viewport.boundingBox())!;
    const stage = (await panel.locator(".ds-review-stage").boundingBox())!;
    expect(Math.abs(stage.width - rect.width)).toBeLessThan(3);
    expect(Math.abs(stage.height - rect.height)).toBeLessThan(3);
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await panel.getByRole("button", { name: "Outline", exact: true }).tap();
    await panel.locator('[data-face="front"]').tap();
    await expect(viewport.locator(".ds-proof-outline:visible path")).toHaveAttribute(
      "vector-effect",
      "non-scaling-stroke",
    );
    await page.mouse.move(x + 55, y);
    await page.mouse.wheel(0, -130);
    const zoom = () => viewport.evaluate((el) => Number(el.dataset.zoom));
    await expect.poll(zoom).toBeGreaterThan(110);
    const pan = () => viewport.evaluate((el) => Number(el.dataset.panX));
    expect(await pan()).toBeCloseTo(55 * (1 - (await zoom()) / 100), 0);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 85, y + 60);
    await page.mouse.up();
    await expect.poll(pan).toBeGreaterThan(35);
    const fit = panel.getByRole("button", { name: en.designStudio.workspace.fit, exact: true });
    await fit.tap();
    await expect.poll(zoom).toBe(100);
    if (browserName === "chromium") {
      const session = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", offsets: number[]) =>
        session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: offsets.map((dx, id) => ({ x: x + dx, y, id })),
        });
      await touch("touchStart", [-30, 30]);
      await touch("touchMove", [-60, 60]);
      await touch("touchEnd", []);
      await expect.poll(zoom).toBeGreaterThan(170);
      await touch("touchStart", [0]);
      await touch("touchMove", [50]);
      await touch("touchEnd", []);
      await expect.poll(pan).toBeGreaterThan(35);
      await session.detach();
      await fit.press("Enter");
    }
    await expect.poll(pan).toBe(0);
    await expect(root).toHaveAttribute("data-document-revision", revision!);
    expect(await panel.locator(".ds-review-bill").innerText()).toBe(bill);
    for (const locale of ["en", "ar"]) {
      if (locale === "ar") {
        await switchLanguage(page);
        await setStudioTheme(page, "light");
      }
      for (const [width, height] of [
        [1280, 720],
        [768, 1024],
        [390, 844],
        [360, 640],
        [320, 568],
        [667, 375],
        [568, 320],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const errors: string[] = [];
                const root = document.documentElement;
                if (root.scrollHeight > innerHeight || root.scrollWidth > innerWidth)
                  errors.push("page");
                for (const el of document.querySelectorAll(
                  ".ds-review,.ds-review-stage,.ds-review-options,.ds-review-form",
                )) {
                  if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
                    errors.push(el.className);
                }
                const controls = Array.from(
                  document.querySelectorAll<HTMLElement>(
                    ".ds-review button,.ds-review input,.ds-review select,.ds-header button",
                  ),
                ).filter((el) => el.clientHeight > 0 && !el.closest("[popover]"));
                for (const [i, el] of controls.entries()) {
                  const a = el.getBoundingClientRect();
                  if (a.top < 0 || a.left < 0 || a.bottom > innerHeight || a.right > innerWidth)
                    errors.push("offscreen " + el.className);
                  for (const other of controls.slice(i + 1)) {
                    const b = other.getBoundingClientRect();
                    if (
                      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
                    )
                      errors.push(el.className + " overlaps " + other.className);
                  }
                }
                return errors;
              }),
            { message: locale + " " + width + "×" + height },
          )
          .toEqual([]);
        await expect(cta).toBeInViewport({ ratio: 1 });
      }
      await cta.tap();
      await expect(rows).toHaveCount(5);
      await expect(details.locator(".ds-order-body")).toBeInViewport({ ratio: 1 });
      await expect(details.locator("tfoot")).toHaveText(locale === "en" ? "6 pieces" : "6 قطع");
      await details.locator(".ds-overlay-primary").tap();
      await expect(cta).toBeFocused();
    }
    await page.goBack();
    await expect(panel).toBeHidden();
    await enter(page, true);
    await expect(panel.locator("input[data-count]")).toHaveCount(5);
    await choice(page, "M").tap();
    await expect(quantity(page)).toHaveValue("2");
  });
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
    await choice(page, "M").tap();
    await panel.locator(".ds-add-size").tap();
    await panel.locator('[data-add="L"]').tap();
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
    await panel.locator(".ds-edit-design").tap();
    await expect(layer).toHaveAttribute("data-transform", origin!);
    await page.reload();
    await studioImagesReady(page);
    await selectMobileTab(page, "saved");
    await page.locator(".ds-project-card:visible .ds-project-open").tap();
    await expect(page.locator(".ds-project-notice")).toContainText(projectCopy.ar.opened);
    await expect(layer).toHaveAttribute("data-transform", origin!);
    const close = page.locator(".ds-sheet-close:visible");
    if (await close.isVisible()) await close.tap();
    await enter(page, true);
    await expect(choice(page)).toBeChecked();
    await expect(choice(page, "M")).toHaveAttribute("data-count", "1");
    await expect(quantity(page)).toHaveValue("2");
    await expect(page.locator(".ds-header .ds-review-order")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
