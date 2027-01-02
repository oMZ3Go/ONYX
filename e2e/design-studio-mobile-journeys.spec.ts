import { expect, test, type Locator } from "./browser-test";
import { selectMobileTab, setStudioMode, setStudioView, showEditingTools } from "./studio-controls";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

async function expectControlsReachable(controls: Locator, count: number) {
  await expect(controls).toHaveCount(count);
  await expect
    .poll(() =>
      controls.evaluateAll((elements) =>
        elements.every((element) => {
          const r = element.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            [r.top + 2, r.top + r.height / 2, r.bottom - 2].every((y) =>
              element.contains(document.elementFromPoint(r.left + r.width / 2, y)),
            )
          );
        }),
      ),
    )
    .toBe(true);
}

for (const locale of ["en", "ar"] as const) {
  test(`${locale} library tabs stay reachable after configuring a below-fold sticker and typing`, async ({
    page,
  }) => {
    const copy = { en, ar }[locale].designStudio;
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [390, 844],
      [667, 375],
      [768, 1024],
    ] as const) {
      await test.step(`${width} × ${height}`, async () => {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}/design-studio`);
        await page.locator("#ds-toggle-library").tap();
        const sheet = page.locator("#ds-mobile-tools");
        const header = sheet.locator(".ds-sheet-heading > button");
        await expectControlsReachable(page.locator("#ds-toggle-library-menu [data-item]"), 5);
        await page.evaluate(() => document.fonts.ready);
        const labelsFit = await page
          .locator("#ds-toggle-library-menu [data-item]")
          .evaluateAll((buttons) =>
            buttons.every(
              (button) =>
                button.getBoundingClientRect().width >= 44 &&
                button.getBoundingClientRect().height >= 44 &&
                button.scrollWidth <= button.clientWidth + 1,
            ),
          );
        expect(labelsFit, "Each localized tab caption fits its own touch target").toBe(true);
        await selectMobileTab(page, "shapes");
        await sheet.getByRole("button", { name: copy.vectors.stickers, exact: true }).tap();
        const card = sheet.locator(".ds-sticker-card .ds-vector-card").last();
        const scroller = sheet.locator(".ds-library-tools");
        const cardBounds = (await card.boundingBox())!;
        const scrollBounds = (await scroller.boundingBox())!;
        // At tablet width the denser sticker grid fits in full. Keep the
        // offscreen return check for phones and verify the whole tablet row.
        if (width === 768) await expect(card).toBeInViewport({ ratio: 0.99 });
        else expect(cardBounds.y).toBeGreaterThan(scrollBounds.y + scrollBounds.height);
        await card.scrollIntoViewIfNeeded();
        const originalScroll = await scroller.evaluate((el) => el.scrollTop);
        await card.tap();
        const preview = page.locator(".ds-image-preview:modal");
        await expect(preview).toBeVisible();
        await expectControlsReachable(preview.locator(".ds-overlay-footer button"), 2);
        await preview.locator(".ds-preview-back").tap();
        await expect(preview).toHaveCount(0);
        await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(originalScroll);
        await expect(card).toBeFocused();
        await expectControlsReachable(header, 3);
        await selectMobileTab(page, "text");
        const field = sheet.locator("textarea");
        await field.tap();
        await expect(field).toBeFocused();
        await field.fill("ONYX دمشق");
        await field.press("Tab");
        await expect(field).not.toBeFocused();
        await expectControlsReachable(header, 3);
      });
    }
  });
}

test("phone text author changes font, ink, outline and content and returns to the artwork", async ({
  page,
}) => {
  const copy = ar.designStudio;
  await page.goto("/ar/design-studio");
  await selectMobileTab(page, "text");
  const draft = page.locator(".ds-text-library:visible");
  await draft.locator("textarea").fill("دمشق ONYX");
  await draft.locator(".ds-font-browser summary").tap();
  await draft.locator("select[data-font]").selectOption("reem-kufi");
  await draft.locator(".ds-text-add").tap();
  const sheet = page.locator(".ds-panel-dialog");
  await selectMobileTab(page, "properties");
  const inspector = sheet.locator(".ds-text-inspector");
  await expect(inspector.locator(".ds-type-details")).toHaveJSProperty("open", true);
  const ink = inspector.getByRole("textbox", { name: copy.textTools.ink + " · HEX", exact: true });
  await ink.fill("#df9b5c");
  await ink.press("Enter");
  await inspector.getByRole("checkbox", { name: copy.textTools.stroke, exact: true }).check();
  const outline = inspector.getByRole("spinbutton", {
    name: copy.textTools.strokeWidth,
    exact: true,
  });
  await outline.fill("4");
  await outline.press("Enter");
  await inspector.getByRole("button", { name: copy.textEditing.edit, exact: true }).tap();
  const editor = page.locator(".ds-native-text-dialog[open]");
  const revised = "دِمَشق ONYX 42";
  await editor.locator("textarea").fill(revised);
  await editor.getByRole("button", { name: copy.textEditing.apply }).tap();
  await expect(sheet.locator(".ds-content-excerpt")).toHaveText(revised);
  await expect(inspector.locator("select[data-font]")).toHaveValue("reem-kufi");
  await expect(ink).toHaveValue(/#df9b5c/i);
  await expect(outline).toHaveValue("4");
  await sheet.getByRole("button", { name: copy.closePanel, exact: true }).tap();
  await expect(sheet).toBeHidden();
  await expect(page.locator(".ds-garments .ds-object-hit")).toHaveAttribute("aria-pressed", "true");
});

test("phone workspace user changes panels, pans in Hand, changes sides, fits and leaves fullscreen", async ({
  page,
  context,
}) => {
  const copy = en.designStudio;
  await page.goto("/en/design-studio");
  await selectMobileTab(page, "artwork");
  const sheet = page.locator(".ds-panel-dialog");
  await expect(sheet.locator("#ds-tool-content-artwork")).toBeVisible();
  await selectMobileTab(page, "layers");
  await expect(sheet.locator(".ds-editor-layers")).toBeVisible();
  await page.locator(".ds-sheet-close").tap();
  await expect(sheet).toBeHidden();
  await setStudioMode(page, "hand");
  await showEditingTools(page);
  await page.locator("#ds-tools-menu-menu [data-item=zoomIn]").tap();
  await page.keyboard.press("Escape");
  const viewport = page.locator(".ds-viewport");
  const panBefore = await viewport.getAttribute("data-pan-x");
  const rect = (await viewport.boundingBox())!;
  const contact = { id: 1, x: rect.x + rect.width / 2, y: rect.y + rect.height / 3 };
  const client = await context.newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [contact] });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ ...contact, x: contact.x + 48 }],
  });
  // Hold the final point before lifting. An instantaneous 48px fling can make
  // Chromium consume the following tap as a kinetic-scroll stop, even on a blank page.
  await page.waitForTimeout(180);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
  await expect(viewport).not.toHaveAttribute("data-pan-x", panBefore!);
  await setStudioView(page, "front");
  await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "front");
  await page.getByRole("button", { name: copy.workspace.fit, exact: true }).tap();
  await expect(viewport).toHaveAttribute("data-zoom", "100");
  await expect(viewport).toHaveAttribute("data-pan-x", "0");
  await page.locator("#ds-fullscreen").tap();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "true");
  await page.locator("#ds-fullscreen").tap();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "false");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", "0");
});

test("panel pin distinguishes completed artwork taps from touch edits, cancellation and pinch", async ({
  page,
  context,
}) => {
  await page.goto("/en/design-studio");
  await selectMobileTab(page, "artwork");
  await page.locator(".ds-library-add").first().tap();
  const panel = page.locator("#ds-mobile-tools");
  const object = page.locator(".ds-garments .ds-object-hit");
  const editor = page.locator(".ds-page");
  const pin = panel.locator(".ds-sheet-pin");
  const original = await object.getAttribute("data-transform");
  await expect(editor).toHaveAttribute("data-undo-count", "1");
  await selectMobileTab(page, "properties");
  await expect(panel.locator(".ds-transform-controls")).toBeVisible();
  await pin.tap();
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await object.tap();
  await expect(object).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeVisible();
  const blank = await page.locator(".ds-viewport").evaluate((surface) => {
    const r = surface.getBoundingClientRect();
    for (let y = r.top + 4; y < r.bottom; y += 6) {
      for (let x = r.left + 4; x < r.right; x += 6) {
        const hit = document.elementFromPoint(x, y);
        if (hit === surface || (hit instanceof HTMLImageElement && hit.closest(".ds-garment")))
          return { x, y };
      }
    }
    throw new Error("No visible unoccupied garment target");
  });
  await page.touchscreen.tap(blank.x, blank.y);
  await expect(object).toHaveAttribute("aria-pressed", "false");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("data-tab", "layers");
  await expect(panel.locator(".ds-transform-controls")).toHaveCount(0);
  await pin.tap();
  await object.tap();
  await expect(object).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeHidden();
  await expect(page.locator(".ds-workflow")).toBeInViewport();
  await expect(object).toHaveAttribute("data-transform", original!);
  await expect(editor).toHaveAttribute("data-undo-count", "1");
  await selectMobileTab(page, "layers");

  const session = await context.newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    touchPoints: { x: number; y: number; id: number }[],
  ) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const center = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
  };
  try {
    const start = await center(object);
    for (const ending of ["touchCancel", "touchEnd"] as const) {
      await touch("touchStart", [start]);
      await touch("touchMove", [{ ...start, x: start.x + 16, y: start.y + 8 }]);
      await expect(panel).toBeVisible();
      await touch(ending, []);
      await expect(panel).toBeVisible();
      if (ending === "touchCancel") {
        await expect(object).toHaveAttribute("data-transform", original!);
        await expect(editor).toHaveAttribute("data-undo-count", "1");
      }
    }
    await expect(object).not.toHaveAttribute("data-transform", original!);
    await expect(editor).toHaveAttribute("data-undo-count", "2");
    const handle = await center(page.locator(".ds-garments [data-handle=se]"));
    await touch("touchStart", [handle]);
    await touch("touchMove", [{ ...handle, x: handle.x + 10, y: handle.y + 8 }]);
    await touch("touchEnd", []);
    await expect(panel).toBeVisible();
    await expect(editor).toHaveAttribute("data-undo-count", "3");
    const beforePinch = await object.getAttribute("data-transform");
    const viewport = page.locator(".ds-viewport");
    const mid = await center(viewport);
    const fingers = (spread: number) => [
      { ...mid, x: mid.x - spread },
      { ...mid, id: 2, x: mid.x + spread },
    ];
    const zoom = Number(await viewport.getAttribute("data-zoom"));
    await touch("touchStart", fingers(28));
    await touch("touchMove", fingers(45));
    await touch("touchEnd", []);
    await expect
      .poll(async () => Number(await viewport.getAttribute("data-zoom")))
      .toBeGreaterThan(zoom);
    await expect(panel).toBeVisible();
    await expect(object).toHaveAttribute("data-transform", beforePinch!);
    await expect(editor).toHaveAttribute("data-undo-count", "3");
  } finally {
    await session.detach();
  }
});
