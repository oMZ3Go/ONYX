import { editSelection, openTool } from "./studio-panels";
import { setStudioView, selectMobileTab } from "./studio-controls";
import { expect, test } from "./browser-test";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import { stickerCatalog } from "../src/modules/design-studio/editor/vector-catalog";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;

  test(`${locale} text creation previews ink and places an editable preset`, async ({ page }) => {
    await page.goto(`/${locale}/design-studio`);
    await page.locator("#ds-tool-text").click();
    const library = page.locator(".ds-text-library:visible");
    const specimen = library.locator(".ds-draft-specimen");
    const phrase = "دِمَشق ONYX 42\n2026";
    await library.locator("textarea").fill(phrase);
    await library
      .getByRole("button", {
        name: copy.textTools[locale === "en" ? "display" : "arabic"],
        exact: true,
      })
      .click();
    await expect(specimen).toHaveValue(phrase);
    const proof = library.locator(".ds-draft-proof");
    await expect(proof).toHaveCount(1);
    await expect(proof).toHaveAttribute("data-font", locale === "en" ? "alexandria" : "amiri");
    const paintedInk = () =>
      proof.evaluate((canvas: HTMLCanvasElement) => {
        const bytes = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < bytes.length; i += 4)
          if (bytes[i] === 255) return "rgb(" + bytes.slice(i - 3, i).join(", ") + ")";
        return "";
      });
    await expect(library.getByLabel(copy.textTools.customColor, { exact: true })).toBeVisible();
    const hex = library.getByRole("textbox", {
      name: `${copy.textTools.customColor} · HEX`,
      exact: true,
    });
    await expect(library.locator(".ds-ink-palette")).toHaveCount(0);
    await hex.fill("#000000");
    await hex.press("Enter");
    await expect.poll(paintedInk).toBe("rgb(0, 0, 0)");
    await hex.fill("#ffffff");
    await hex.press("Enter");
    await expect.poll(paintedInk).toBe("rgb(255, 255, 255)");
    await hex.fill("#a245e7");
    await expect.poll(paintedInk).toBe("rgb(162, 69, 231)");
    await hex.press("Escape");
    await expect.poll(paintedInk).toBe("rgb(255, 255, 255)");
    await hex.fill("#a245e7");
    const root = page.locator(".ds-page");
    await expect(root).toHaveAttribute("data-undo-count", "0");
    await library.locator(".ds-text-add").click();
    await editSelection(page);
    const inspector = page.locator(".ds-text-inspector");
    await expect(inspector.locator(".ds-content-excerpt")).toHaveText(phrase);
    await expect(inspector.locator("select[data-font]")).toHaveValue(
      locale === "en" ? "alexandria" : "amiri",
    );
    await expect(inspector.locator(".ds-type-details")).toHaveJSProperty("open", true);
    const placed = inspector.getByRole("textbox", {
      name: `${copy.textTools.ink} · HEX`,
      exact: true,
    });
    await expect(placed).toHaveValue("#a245e7");
    await placed.fill("#65ac92");
    await placed.press("Enter");
    await expect(placed).toHaveValue("#65ac92");
    await expect(root).toHaveAttribute("data-undo-count", "2");
  });

  test(`${locale} a sticker card previews and adds its own source to the active side`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/design-studio`);
    await setStudioView(page, "both");
    await page.locator("#ds-tool-shapes").click();
    const library = page.locator(".ds-vector-library:visible");
    await expect(
      library.locator(".ds-vector-modes").first().getByRole("button").first(),
    ).toHaveText(copy.vectors.shapes);
    await library.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
    await library
      .getByRole("button", {
        name: `${copy.workspace.front} · ${copy.editor.placementSide}`,
        exact: true,
      })
      .click();
    const sticker = stickerCatalog.find((item) => item.id === "afterburn")!;
    const name = sticker.name[locale];
    const card = library.locator(".ds-sticker-card").filter({
      has: page.getByRole("button", { name, exact: true }),
    });
    const inspect = card.getByRole("button", { name, exact: true });
    const preview = card.getByRole("button", {
      name: `${copy.imagePreview.open} · ${name}`,
      exact: true,
    });
    const add = card.getByRole("button", {
      name: `${copy.properties.add} · ${name} · ${copy.workspace.front}`,
      exact: true,
    });
    const root = page.locator(".ds-page");
    await expect(inspect).toHaveAttribute("aria-pressed", "false");
    await preview.click();
    const dialog = page.locator(".ds-image-preview[open]");
    await expect(dialog).toHaveAccessibleName(name);
    const [, , width, height] = sticker.viewBox;
    await expect(dialog.locator(".ds-preview-image svg")).toHaveAttribute(
      "viewBox",
      `${-width / 2} ${-height / 2} ${width} ${height}`,
    );
    await expect(root).toHaveAttribute("data-undo-count", "0");
    await dialog.press("Escape");
    await expect(preview).toBeFocused();
    await expect(inspect).toHaveAttribute("aria-pressed", "false");
    await add.click();
    await openTool(page, "shapes");
    await add.click();
    await expect(page.locator('[data-editor-side="front"] .ds-object-hit')).toHaveCount(2);
    await expect(page.locator('[data-editor-side="back"] .ds-object-hit')).toHaveCount(0);
    await expect(root).toHaveAttribute("data-undo-count", "2");
  });
}

test.describe("touch text creation", () => {
  test.use({ hasTouch: true, isMobile: true, reducedMotion: "reduce" });

  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [667, 375],
    [900, 740],
  ] as const) {
    test(`Add text owns its hit target in a ${width}×${height} sheet`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/ar/design-studio");
      await selectMobileTab(page, "artwork");
      if (width === 320) {
        const artwork = page.locator("#ds-tool-content-artwork");
        const tools = page.locator("#ds-library-panel .ds-library-tools");
        const previewButton = artwork.locator(".ds-library-preview").last();
        await previewButton.scrollIntoViewIfNeeded();
        const offset = await tools.evaluate((el) => el.scrollTop);
        expect(offset).toBeGreaterThan(0);
        await previewButton.tap();
        const preview = page.locator(".ds-image-preview");
        await preview.locator(".ds-preview-close").tap();
        await expect(preview).toHaveCount(0);
        expect(await tools.evaluate((el) => el.scrollTop)).toBeCloseTo(offset, 0);
      }
      await selectMobileTab(page, "text");
      const library = page.locator(".ds-text-library:visible");
      const add = library.locator(".ds-text-add");
      await expect(add).toBeEnabled();
      await expect
        .poll(() =>
          library.locator("textarea, .ds-text-add").evaluateAll((controls) =>
            controls.map((control) => {
              const { x, y, width, height } = control.getBoundingClientRect();
              return control.contains(document.elementFromPoint(x + width / 2, y + height / 2));
            }),
          ),
        )
        .toEqual([true, true]);
    });
  }

  test("tall phone exposes both actions on the second sticker row beside the fitted hoodie", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 398, height: 950 });
    await page.goto("/en/design-studio");
    await selectMobileTab(page, "shapes");
    await page
      .locator(".ds-vector-library:visible")
      .getByRole("button", { name: en.designStudio.vectors.stickers, exact: true })
      .tap();
    const fourth = page.locator(".ds-sticker-card").nth(3);
    for (const action of [".ds-library-preview", ".ds-library-add"]) {
      await expect
        .poll(() =>
          fourth.locator(action).evaluate((el) => {
            const bounds = el.getBoundingClientRect();
            return [bounds.top + 1, bounds.bottom - 1].every((y) =>
              el.contains(document.elementFromPoint(bounds.left + bounds.width / 2, y)),
            );
          }),
        )
        .toBe(true);
    }
    expect(
      (await page.locator(".ds-garment-image img").first().boundingBox())!.width,
    ).toBeGreaterThan(249);
  });

  test("short landscape keeps the garment, camera and saved dock when composing text", async ({
    page,
    context,
  }, info) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto("/en/design-studio");
    const root = page.locator(".ds-page");
    const viewport = page.locator(".ds-viewport");
    const garment = page.locator(".ds-garments .ds-garment-image");
    await selectMobileTab(page, "artwork");
    const dock = await root.getAttribute("data-panel-dock");
    const sheet = page.locator(".ds-panel-dialog");
    const dockedBounds = (await sheet.boundingBox())!;
    const dockedGarment = (await garment.boundingBox())!;

    await selectMobileTab(page, "text");
    const composedGarment = (await garment.boundingBox())!;
    const composerBounds = (await sheet.boundingBox())!;
    expect(composedGarment.height).toBeCloseTo(dockedGarment.height, 0);
    expect(composerBounds.y).toBeGreaterThanOrEqual(composedGarment.y + composedGarment.height);
    await expect(root).toHaveAttribute("data-panel-dock", dock!);
    await info.attach("landscape-text-and-garment", {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    const stage = (await viewport.boundingBox())!;
    const center = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
    const contacts = (radius: number) => [
      { x: center.x - radius, y: center.y, id: 1 },
      { x: center.x + radius, y: center.y, id: 2 },
    ];
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: contacts(25) });
    for (const distance of [35, 45, 55]) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: contacts(distance),
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(viewport).not.toHaveAttribute("data-zoom", "100");
    await expect(viewport).toHaveAttribute("data-dragging", "false");
    // Keep a single touchscreen input source from pinch through activation.
    // Press and lift on separate frames so each is a distinct touch contact.
    for (const focused of ["true", "false"]) {
      const target = await page.locator("#ds-fullscreen").evaluate((button) => {
        const bounds = button.getBoundingClientRect();
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        return { x, y, ownsCenter: button.contains(document.elementFromPoint(x, y)) };
      });
      expect(target.ownsCenter).toBe(true);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: target.x, y: target.y, id: 3 }],
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(root).toHaveAttribute("data-focus", focused);
    }
    await cdp.detach();
    await expect(root).toHaveAttribute("data-panel-dock", dock!);
    await selectMobileTab(page, "artwork");
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(dockedBounds.y, 0);
    await expect(root).toHaveAttribute("data-undo-count", "0");
  });

  test("an IME draft and Add stay reachable within the reduced visual viewport", async ({
    page,
    context,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ar/design-studio");
    await selectMobileTab(page, "text");
    const library = page.locator(".ds-text-library:visible");
    const field = library.locator("textarea");
    await field.tap();
    await field.fill("");
    const session = await context.newCDPSession(page);
    await session.send("Input.imeSetComposition", {
      text: "دم",
      selectionStart: 2,
      selectionEnd: 2,
    });
    await session.send("Input.insertText", { text: "دمشق ONYX" });
    await session.detach();
    await expect(field).toHaveValue("دمشق ONYX");
    // Headless Chromium has no operating-system keyboard. Drive the same VisualViewport event
    // with an offset and a smaller visible height while keeping layout and the focused field real.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", { value: 224, configurable: true });
      Object.defineProperty(viewport, "offsetTop", { value: 56, configurable: true });
      viewport.dispatchEvent(new Event("resize"));
    });
    const sheet = page.locator(".ds-panel-dialog");
    await expect(sheet).toHaveAttribute("data-composing-text", "short");
    const add = library.locator(".ds-text-add");
    await expect(add).toBeEnabled();
    await expect
      .poll(() =>
        add.evaluate((button) => {
          const bounds = button.getBoundingClientRect();
          const viewport = window.visualViewport!;
          const hit = document.elementFromPoint(
            bounds.x + bounds.width / 2,
            bounds.y + bounds.height / 2,
          );
          return (
            bounds.top >= viewport.offsetTop &&
            bounds.bottom <= viewport.offsetTop + viewport.height &&
            button.contains(hit)
          );
        }),
      )
      .toBe(true);
    await info.attach("touch-composer-in-visible-viewport", {
      body: await page.screenshot({ clip: { x: 0, y: 56, width: 390, height: 224 } }),
      contentType: "image/png",
    });
    await add.tap();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Reflect.deleteProperty(viewport, "height");
      Reflect.deleteProperty(viewport, "offsetTop");
      viewport.dispatchEvent(new Event("resize"));
    });
    await expect(sheet).not.toHaveAttribute("data-composing-text", /./);
    await selectMobileTab(page, "properties");
    await expect(sheet.locator(".ds-content-excerpt")).toHaveText("دمشق ONYX");
  });
});
