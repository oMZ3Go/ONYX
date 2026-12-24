import { test, expect } from "./browser-test";
import { selectMobileTab, setStudioMode, setStudioView } from "./studio-controls";
import sharp from "sharp";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });

for (const pinned of [false, true]) {
  test(`adding a shape from fullscreen respects pin ${pinned} and keeps the editable selection`, async ({
    page,
  }) => {
    await page.goto("/ar/design-studio");
    const mode = page.locator(".ds-mode-toggle");
    if ((await mode.getAttribute("data-mode")) !== "hand") await mode.tap();
    const viewport = page.locator(".ds-viewport");
    const zoom = await viewport.getAttribute("data-zoom");
    await selectMobileTab(page, "shapes");
    const sheet = page.locator(".ds-mobile-sheet[open]");
    if (pinned) await sheet.locator(".ds-sheet-pin").tap();
    await sheet.locator(".ds-sheet-fullscreen").tap();
    await sheet.locator('[data-vector-id="ring"]').tap();
    await expect(page.locator(".ds-image-preview[open]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeVisible();
    await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(0);
    await sheet.locator('[data-vector-id="ring"]').tap();
    await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
    if (pinned) {
      await expect(sheet).toHaveAttribute("data-fullscreen", "true");
      await expect(sheet).toHaveAttribute("data-tab", "shapes");
      await sheet.locator(".ds-sheet-close").tap();
    }
    await expect(sheet).toHaveCount(0);
    await expect(mode).toHaveAttribute("data-mode", "select");
    await expect(viewport).toHaveAttribute("data-zoom", zoom!);
    await expect(page.locator(".ds-context-toolbar")).toBeVisible();
    await expect(page.locator(".ds-selection-box")).toBeInViewport();
    if (!pinned)
      await test.info().attach("selected-shape-after-placement", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    await selectMobileTab(page, "shapes");
    await expect(sheet).toHaveAttribute("data-fullscreen", "true");
  });
}

for (const fullscreen of [true, false]) {
  for (const pinned of [true, false]) {
    test(`mobile Add follows pin ${pinned}, fullscreen ${fullscreen}`, async ({ page }) => {
      const locale = pinned === fullscreen ? "en" : "ar";
      const copy = (locale === "en" ? en : ar).designStudio;
      const side = pinned ? "front" : "back";
      await page.goto(`/${locale}/design-studio`);
      await setStudioView(page, side);
      await setStudioMode(page, "hand");
      const viewport = page.locator(".ds-viewport");
      const frame = (await viewport.boundingBox())!;
      const x = frame.x + frame.width / 2;
      const y = frame.y + frame.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 64, y + 24, { steps: 4 });
      await page.mouse.up();
      await expect(viewport).not.toHaveAttribute("data-pan-x", "0");
      await selectMobileTab(page, "artwork");
      const sheet = page.locator("#ds-mobile-tools[open]:not([inert])");
      if (pinned) await sheet.locator(".ds-sheet-pin").tap();
      if (fullscreen) await sheet.locator(".ds-sheet-fullscreen").tap();
      const camera = () =>
        viewport.evaluate((el) => [el.dataset.zoom, el.dataset.panX, el.dataset.panY]);
      const initialCamera = await camera();
      expect(Number(initialCamera[1])).not.toBe(0);
      const selectedIds = new Set<string>();
      let total = 0;
      async function placed(tab: string) {
        await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(++total));
        if (pinned) {
          await expect(sheet).toHaveAttribute("data-tab", tab);
          await expect(sheet).toHaveAttribute("data-pinned", "true");
          await expect(sheet).toHaveAttribute("data-fullscreen", String(fullscreen));
        } else {
          await expect(sheet).toHaveCount(0);
          await expect(page.locator(".ds-workflow")).toBeInViewport();
          await expect(page.locator(".ds-selection-box")).toBeInViewport();
        }
        expect(await camera()).toEqual(initialCamera);
        const objects = page.locator(`.ds-garments [data-side="${side}"] .ds-object-hit`);
        await expect(objects).toHaveCount(total);
        const selected = objects.and(page.locator('[aria-pressed="true"]'));
        await expect(selected).toHaveCount(1);
        const id = await selected.getAttribute("data-object-id");
        expect(id).toBeTruthy();
        selectedIds.add(id!);
        expect(selectedIds.size).toBe(total);
      }
      const catalogAdd = sheet.locator(".ds-library-add").last();
      await catalogAdd.scrollIntoViewIfNeeded();
      const scroller = sheet.locator("#ds-library-panel");
      const scrollTop = await scroller.evaluate((el) => el.scrollTop);
      await catalogAdd.tap();
      await placed("artwork");
      if (pinned) expect(await scroller.evaluate((el) => el.scrollTop)).toBeCloseTo(scrollTop, 0);

      await selectMobileTab(page, "upload");
      const buffer = await sharp({
        create: { width: 72, height: 48, channels: 4, background: "#8aa9ba" },
      })
        .png()
        .toBuffer();
      await sheet
        .locator("input[type=file]")
        .setInputFiles({ name: "sample.png", mimeType: "image/png", buffer });
      const preview = page.locator(".ds-image-preview:modal");
      await preview.locator(".ds-preview-back").tap();
      await expect(preview).toHaveCount(0);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(total));
      await sheet.locator(".ds-upload-preview").first().tap();
      await preview.locator(".ds-preview-add").tap();
      await expect(preview).toHaveCount(0);
      await placed("upload");

      await selectMobileTab(page, "text");
      await sheet.locator("textarea").fill("ONYX · دمشق");
      await expect(sheet.locator(".ds-draft-proof")).toBeVisible();
      await sheet.locator(".ds-text-add").tap();
      await placed("text");
      if (!pinned) await selectMobileTab(page, "text");
      await expect(sheet.locator("textarea")).toHaveValue("ONYX · دمشق");
      await selectMobileTab(page, "shapes");
      await sheet.locator('[data-vector-id="ring"]').tap();
      await preview.locator(".ds-preview-add").tap();
      await placed("shapes");
      if (!pinned) await selectMobileTab(page, "shapes");
      await sheet.getByRole("button", { name: copy.vectors.stickers, exact: true }).tap();
      await sheet.locator(".ds-sticker-card .ds-vector-card").first().tap();
      await preview.locator(".ds-preview-add").tap();
      await expect(preview).toHaveCount(0);
      await placed("shapes");
      if (pinned) await sheet.locator(".ds-sheet-close").tap();
      await expect(page.locator(".ds-selection-box")).toBeVisible();
      const history = page.locator(".ds-workspace-actions .ds-history button:visible");
      await history.first().tap();
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(4);
      await history.last().tap();
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(5);
    });
  }
}

test("a failed mobile placement retains the edited preview and a double tap retries once on the chosen side", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await setStudioView(page, "both");
  await selectMobileTab(page, "shapes");
  const sheet = page.locator("#ds-mobile-tools");
  await sheet.locator(".ds-sheet-fullscreen").tap();
  const shape = sheet.locator('[data-vector-id="rectangle"]');
  await shape.tap();
  const preview = page.locator(".ds-image-preview:modal");
  await preview.locator(".ds-preview-target select").selectOption("front");
  await preview.getByTitle("#1a3651", { exact: true }).tap();
  const history = page.locator(".ds-page");
  // Exercise a failed identifier allocation at the browser boundary, before any model commit.
  await page.evaluate(() => {
    Object.defineProperty(crypto, "randomUUID", {
      configurable: true,
      value() {
        throw new DOMException("Identifier unavailable", "OperationError");
      },
    });
  });
  const add = preview.locator(".ds-preview-add");
  await add.tap();
  await expect(preview.locator(".ds-preview-error")).toHaveText(en.designStudio.editor.invalid);
  await expect(preview.locator(".ds-preview-image path")).toHaveAttribute("fill", "#1a3651");
  await expect(preview.locator(".ds-preview-target select")).toHaveValue("front");
  await expect(history).toHaveAttribute("data-undo-count", "0");
  await expect(sheet).toHaveAttribute("data-fullscreen", "true");
  await page.evaluate(() => Reflect.deleteProperty(crypto, "randomUUID"));
  await preview.locator(".ds-preview-back").tap();
  await expect(shape).toBeFocused();
  await shape.tap();
  await expect(preview.locator(".ds-preview-image path")).toHaveAttribute("fill", "#a8d2e6");
  await preview.locator(".ds-preview-target select").selectOption("front");
  const box = (await add.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect(preview).toHaveCount(0);
  await expect(sheet).toBeHidden();
  await expect(history).toHaveAttribute("data-undo-count", "1");
  await expect(page.locator('[data-editor-side="front"] .ds-object-hit')).toHaveCount(1);
  await expect(page.locator('[data-editor-side="back"] .ds-object-hit')).toHaveCount(0);
});

test("mobile keeps every decoded batch image available after closing the first preview", async ({
  page,
}) => {
  await page.goto("/ar/design-studio");
  await selectMobileTab(page, "upload");
  const sheet = page.locator("#ds-mobile-tools");
  const files = await Promise.all(
    ["#145c92", "#ab5739"].map(async (background, i) => ({
      name: `batch-${i}.png`,
      mimeType: "image/png",
      buffer: await sharp({ create: { width: 36, height: 52, channels: 4, background } })
        .png()
        .toBuffer(),
    })),
  );
  await sheet.locator("input[type=file]").setInputFiles(files);
  const preview = page.locator(".ds-image-preview:modal");
  await expect(preview).toHaveAccessibleName(files[0]!.name);
  await preview.locator(".ds-preview-back").tap();
  await expect(preview).toHaveCount(0);
  await expect(sheet.locator(".ds-upload-card")).toHaveCount(2);
  await sheet.locator(".ds-upload-inspect-name").filter({ hasText: files[1]!.name }).tap();
  await expect(preview).toHaveAccessibleName(files[1]!.name);
  await preview.locator(".ds-preview-add").tap();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  await expect(sheet).toBeHidden();
  await expect(page.locator(".ds-garments .ds-object-hit")).toHaveAttribute(
    "aria-label",
    /batch-1/,
  );
});

for (const width of [999, 1000]) {
  test(`artwork first activation uses the correct workspace at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto("/en/design-studio");
    const compact = width < 1000;
    if (compact) await selectMobileTab(page, "artwork");
    else await page.locator("#ds-tool-artwork").tap();
    await page.locator(".ds-artwork:visible").first().tap();
    const modal = page.locator(".ds-image-preview:modal");
    if (compact) {
      await expect(modal).toBeVisible();
      await modal.locator(".ds-preview-back").tap();
      await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("data-tab", "artwork");
    } else {
      await expect(modal).toHaveCount(0);
      await expect(page.locator(".ds-placement[data-inspection-kind=artwork]")).toBeVisible();
    }
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });
}

test("a pinned text draft survives validation and a rapid double tap adds exactly one layer", async ({
  page,
}) => {
  await page.goto("/ar/design-studio");
  await selectMobileTab(page, "text");
  const sheet = page.locator("#ds-mobile-tools");
  await sheet.locator(".ds-sheet-pin").tap();
  const draft = sheet.locator("textarea");
  const tooTall = Array(65).fill("نص").join("\n");
  await draft.fill(tooTall);
  const add = sheet.locator(".ds-text-add");
  await add.tap();
  await expect(sheet).toHaveAttribute("data-tab", "text");
  await expect(draft).toHaveValue(tooTall);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  await expect(page.locator(".ds-project-notice[data-tone=error]")).toContainText(
    ar.designStudio.editor.tooManyLines.replace("{count}", "64"),
  );
  await draft.fill("نص");
  await add.scrollIntoViewIfNeeded();
  const box = (await add.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(1);
  await expect(sheet).toHaveAttribute("data-tab", "text");
});

test("closing the library reveals an offscreen new shape after the animated viewport settles", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/en/design-studio");
  await setStudioMode(page, "hand");
  const viewport = page.locator(".ds-viewport");
  await page.locator("#ds-tools-menu").tap();
  const zoomIn = page.locator("#ds-tools-menu-menu [data-item=zoomIn]");
  for (let i = 0; i < 5; i++) await zoomIn.tap();
  await page.keyboard.press("Escape");
  const zoom = await viewport.getAttribute("data-zoom");
  const rect = (await viewport.boundingBox())!;
  const y = rect.y + rect.height / 2;
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(rect.x + 25, y);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width - 25, y, { steps: 5 });
    await page.mouse.up();
  }
  // The canonical placement centre starts beyond the viewport's physical right edge.
  await expect
    .poll(async () => {
      const garment = (await page.locator(".ds-garments .ds-garment-image").boundingBox())!;
      return garment.x + garment.width / 2 > rect.x + rect.width;
    })
    .toBe(true);
  await selectMobileTab(page, "shapes");
  await page.locator('[data-vector-id="ring"]').tap();
  await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
  await expect(page.locator("#ds-mobile-tools")).toBeHidden();
  await expect(page.locator(".ds-workflow")).toBeInViewport();
  await expect
    .poll(async () => {
      const hit = await page.locator(".ds-garments .ds-object-hit").boundingBox();
      const vp = await viewport.boundingBox();
      return (
        hit &&
        vp &&
        hit.x + hit.width / 2 >= vp.x &&
        hit.x + hit.width / 2 <= vp.x + vp.width &&
        hit.y + hit.height / 2 >= vp.y &&
        hit.y + hit.height / 2 <= vp.y + vp.height
      );
    })
    .toBe(true);
  await expect(viewport).toHaveAttribute("data-zoom", zoom!);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
});

test("short landscape keeps the complete preview and confirmation visible while editing a vector HEX ink", async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/ar/design-studio");
  await selectMobileTab(page, "shapes");
  await page.locator(".ds-sheet-fullscreen").tap();
  await page.locator('[data-vector-id="ring"]').tap();
  const dialog = page.locator(".ds-image-preview:modal");
  const hex = dialog.locator(".ds-ink-picker input[type=text]");
  await hex.fill("#335587");
  await hex.press("Enter");
  await expect(hex).toBeFocused();
  const sample = dialog.locator(".ds-preview-image");
  const area = (await dialog.locator(".ds-preview-body").boundingBox())!;
  const image = (await sample.boundingBox())!;
  expect(image.y).toBeGreaterThanOrEqual(area.y);
  expect(image.y + image.height).toBeLessThanOrEqual(area.y + area.height);
  expect(Math.min(image.width, image.height)).toBeGreaterThan(110);
  await expect(dialog.locator(".ds-preview-image path")).toHaveAttribute("fill", "#335587");
  const add = dialog.locator(".ds-preview-add");
  expect(
    await add.evaluate((b) => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }),
  ).toBe(true);
  await add.tap();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
});
