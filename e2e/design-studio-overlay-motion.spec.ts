import { openTool } from "./studio-panels";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import {
  setStudioView,
  openStudioSettings,
  selectMobileTab,
  setStudioTheme,
  observeBrush,
  type MotionProbe,
} from "./studio-controls";

type CanvasProbe = {
  canvases: HTMLCanvasElement[];
  dimensions: number[][];
  mutations: number;
};

function documentState(page: Page) {
  return page.locator(".ds-page").evaluate((el) => ({
    revision: el.getAttribute("data-document-revision"),
    undo: el.getAttribute("data-undo-count"),
    zoom: el.querySelector(".ds-viewport")?.getAttribute("data-zoom"),
    selection: el.querySelector(".ds-garments [data-editor-side]")?.getAttribute("data-selected"),
  }));
}

test("successive native overlays keep their own focus and leave the garment canvas intact", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  const before = await documentState(page);
  expect(before.undo).toBe("1");
  const viewport = page.locator(".ds-viewport");
  await viewport.evaluate((el: HTMLElement & { overlayProbe?: CanvasProbe }) => {
    const canvases = [...el.querySelectorAll("canvas")];
    const probe = {
      canvases,
      dimensions: canvases.map((canvas) => [canvas.width, canvas.height]),
      mutations: 0,
    };
    el.overlayProbe = probe;
    new MutationObserver((records) => {
      probe.mutations += records.filter(
        (record) => record.target instanceof HTMLCanvasElement,
      ).length;
    }).observe(el, { attributes: true, attributeFilter: ["width", "height"], subtree: true });
  });

  const arrange = page.locator("#ds-arrange-workspace");
  await openTool(page, "artwork");
  const previews = page.locator(".ds-library-preview");
  const dialog = page.locator("dialog.ds-overlay:modal");
  await arrange.press("Enter");
  await expect(dialog.locator(".ds-overlay-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(arrange).toBeFocused();

  await previews.first().press("Enter");
  await expect(dialog.locator(".ds-overlay-close")).toBeFocused();
  const firstName = await dialog.locator("#ds-preview-name").textContent();
  await page.mouse.click(2, 2);
  await expect(dialog).toHaveCount(0);
  await expect(previews.first()).toBeFocused();
  await previews.nth(1).press("Enter");
  await expect(dialog.locator("#ds-preview-name")).not.toHaveText(firstName!);
  await expect(dialog.locator(".ds-overlay-close")).toBeFocused();
  // Placement is editable before insertion. Check the entire native focus
  // sequence, including both selects and the on-garment picker.
  for (const control of [
    ".ds-image-edit",
    ".ds-open-pixels",
    ".ds-remove-background",
    ".ds-preview-target select",
    ".ds-part-field select",
    ".ds-part-pick",
    ".ds-preview-back",
    ".ds-preview-add",
  ]) {
    await page.keyboard.press("Tab");
    await expect(dialog.locator(control)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  expect(
    await dialog.evaluate((el) => {
      const active = document.activeElement;
      return active === document.body || el.contains(active);
    }),
  ).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
  await expect(dialog).toHaveCSS("opacity", "1");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(previews.nth(1)).toBeFocused();

  expect(await documentState(page)).toEqual(before);
  const canvas = await viewport.evaluate((el: HTMLElement & { overlayProbe?: CanvasProbe }) => {
    const probe = el.overlayProbe!;
    const canvases = [...el.querySelectorAll("canvas")];
    return {
      count: canvases.length,
      same:
        canvases.length === probe.canvases.length &&
        canvases.every((element, index) => element === probe.canvases[index]),
      dimensions: canvases.map((element) => [element.width, element.height]),
      before: probe.dimensions,
      mutations: probe.mutations,
    };
  });
  expect(canvas.count).toBeGreaterThan(0);
  expect(canvas.same).toBe(true);
  expect(canvas.dimensions).toEqual(canvas.before);
  expect(canvas.mutations).toBe(0);
});

test("the brush progressively reveals and retracts the live artwork window across its full height", async ({
  page,
}, info) => {
  // Inspect the full motion track independently of Auto adapting under test load.
  await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
  await page.goto("/en/design-studio");
  await observeBrush(page);
  await openTool(page, "artwork");
  const opener = page.locator(".ds-library-preview").first();
  await opener.press("Enter");
  const dialog = page.locator("dialog.ds-image-preview:modal");
  await expect(dialog).toHaveAttribute("data-brushing", "true");
  await expect(dialog).toHaveCSS("backdrop-filter", "blur(14px)");
  expect(await dialog.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter)).toBe(
    "blur(2.5px)",
  );
  await dialog.locator("img").evaluate((image: HTMLImageElement) => image.decode());
  const bounds = (await dialog.boundingBox())!;
  // Keep the native backdrop constant while independently comparing pixels from the same
  // dialog at each brush position. The separate backdrop test exercises its real transition.
  await expect
    .poll(() => dialog.evaluate((el) => getComputedStyle(el, "::backdrop").opacity))
    .toBe("1");
  const sample = async (time: number) => {
    await dialog.evaluate((el: MotionProbe, time) => {
      el.brush!.currentTime = time;
    }, time);
    return page.screenshot({ clip: bounds });
  };
  const blank = await sample(0);
  const middle = await sample(173);
  const revealed = await sample(399);
  await info.attach("opening-brush", { body: middle, contentType: "image/png" });
  const [a, b, c] = await Promise.all(
    [blank, middle, revealed].map((buffer) =>
      sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ),
  );
  const { width, height } = a!.info;
  const distance = (first: Buffer, second: Buffer, index: number) =>
    Math.max(
      ...[0, 1, 2].map((channel) => Math.abs(first[index + channel]! - second[index + channel]!)),
    );
  // In each band find pixels sufficiently different in the two independent endpoints.
  // Fully revealed and still-hidden regions must coexist in the header, body and footer.
  for (const band of [
    [0.02, 0.08],
    [0.25, 0.75],
    [0.92, 0.98],
  ]) {
    let left = 0,
      right = 0,
      leftMatch = 0,
      rightMatch = 0;
    for (let y = Math.floor(height * band[0]!); y < height * band[1]!; y += 2) {
      for (let x = 10; x < width - 10; x += 3) {
        const index = (y * width + x) * 3;
        if (distance(a!.data, c!.data, index) < 14) continue;
        if (x < width * 0.13) {
          left++;
          if (distance(b!.data, c!.data, index) <= 3) leftMatch++;
        }
        if (x > width * 0.9) {
          right++;
          if (distance(b!.data, a!.data, index) <= 3) rightMatch++;
        }
      }
    }
    expect(Math.min(left, right)).toBeGreaterThan(20);
    expect(leftMatch / left).toBeGreaterThan(0.95);
    expect(rightMatch / right).toBeGreaterThan(0.95);
  }
  // Split bristles leave islands of window ink beyond an already uncovered
  // background gap on the same scanline. A straight or diagonal wipe cannot do this.
  let splitRows = 0;
  for (let y = Math.floor(height * 0.15); y < height * 0.8; y += 2) {
    let gap = 0,
      ink = 0,
      sawGap = false;
    for (let x = Math.floor(width * 0.22); x < width * 0.92; x++) {
      const index = (y * width + x) * 3;
      const contrast = distance(a!.data, c!.data, index);
      const fromBackground = distance(b!.data, a!.data, index);
      gap = contrast >= 20 && fromBackground <= 3 ? gap + 1 : 0;
      sawGap ||= gap >= 4;
      ink = contrast >= 20 && fromBackground >= contrast * 0.55 ? ink + 1 : 0;
      if (sawGap && ink >= 4) {
        splitRows++;
        break;
      }
    }
  }
  expect(splitRows).toBeGreaterThan(3);
  await dialog.evaluate((el: MotionProbe) => el.brush!.play());
  await expect(dialog).toHaveCSS("mask-image", "none");
  await dialog.locator(".ds-preview-back").press("Enter");
  await expect(dialog).toHaveAttribute("data-open", "false");
  await expect(dialog).toHaveAttribute("data-brushing", "true");
  await expect(dialog).toHaveJSProperty("inert", true);
  expect(await dialog.evaluate((el: MotionProbe) => el.brush!.playbackRate)).toBeCloseTo(
    -400 / 300,
  );
  const closing = await sample(173);
  await info.attach("closing-brush", { body: closing, contentType: "image/png" });
  await dialog.evaluate((el: MotionProbe) => el.brush!.play());
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("native fullscreen keeps the preview, its footer and the return to its opener usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.goto("/en/design-studio");
  await page.evaluate(() => document.documentElement.requestFullscreen());
  await openTool(page, "artwork");
  const opener = page.locator(".ds-library-preview").first();
  await opener.press("Enter");
  const dialog = page.locator(".ds-overlay:modal");
  await expect(dialog.locator(".ds-overlay-close")).toBeFocused();
  await expect(dialog.locator(".ds-preview-back")).toBeInViewport({ ratio: 1 });
  await expect(dialog.locator(".ds-preview-add")).toBeInViewport({ ratio: 1 });
  await dialog.locator(".ds-preview-back").press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(
    true,
  );
  await page.evaluate(() => document.exitFullscreen());
  expect((await documentState(page)).undo).toBe("0");
});

test("Arrange settings operate the same canvas preferences and keep the layout reset scoped to panels", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await setStudioView(page, "both");
  await page.locator(".ds-fit").click();
  await openStudioSettings(page);
  const dialog = page.locator(".ds-arrange-dialog");
  await expect(dialog.locator("[data-setting=snap]")).toBeDisabled();
  await dialog.getByRole("button", { name: "Show grid" }).click();
  await expect(dialog.locator("[data-setting=outline]")).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Show Hoodie Outline" }).click();
  await expect(dialog.locator("[data-setting=snap]")).toBeEnabled();
  await dialog.getByRole("button", { name: "Restore default layout" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "both");
  await expect(page.locator(".ds-position-grid")).toHaveAttribute("data-visible", "true");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
  await openStudioSettings(page);
  await expect(page.locator("[data-setting=outline]")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
});

test("reopening and placing a local image keeps one original upload resource", async ({ page }) => {
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL);
    const imageUrls: string[] = [];
    Object.assign(window, { imageUrls });
    URL.createObjectURL = (object) => {
      const url = create(object);
      if (object instanceof Blob && object.type.startsWith("image/")) imageUrls.push(url);
      return url;
    };
  });
  const imageUrls = () =>
    page.evaluate(() => (window as Window & { imageUrls?: string[] }).imageUrls);
  const buffer = await sharp({
    create: { width: 64, height: 48, channels: 4, background: "#6295b0" },
  })
    .png()
    .toBuffer();
  await page.goto("/en/design-studio");
  await page.locator("#ds-tool-upload").click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "overlay-proof.png",
    mimeType: "image/png",
    buffer,
  });
  const preview = page.locator(".ds-upload-preview");
  await expect(preview).toBeVisible();
  const [original, thumbnail] = (await imageUrls())!;
  expect(typeof original).toBe("string");
  expect(typeof thumbnail).toBe("string");
  expect(original).not.toBe(thumbnail);
  const dialog = page.locator("dialog.ds-image-preview:modal");
  for (const shouldAdd of [false, true, true]) {
    if (shouldAdd) {
      await openTool(page, "upload");
      await preview.click();
    }
    const image = dialog.locator(".ds-preview-image img");
    await expect(image).toHaveAttribute("src", original!);
    await expect(image).toHaveJSProperty("naturalWidth", 64);
    await expect(image).toHaveJSProperty("naturalHeight", 48);
    await dialog.locator(shouldAdd ? ".ds-preview-add" : ".ds-overlay-close").click();
    await expect(dialog).toHaveCount(0);
    expect(await imageUrls()).toEqual([original, thumbnail]);
  }
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
  await expect(page.locator(".ds-object-hit")).toHaveCount(2);
});

test.describe("touch previews", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2 });

  test("touch preview reverses its full-window brush and returns to the retained library", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Inspect the full motion track independently of Auto adapting under test load.
    await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
    await page.goto("/ar/design-studio");
    await selectMobileTab(page, "artwork");
    const sheet = page.locator(".ds-mobile-sheet[open]");
    const preview = sheet.locator(".ds-library-preview").first();
    const dialog = page.locator(".ds-image-preview:modal");
    await expect(sheet).toHaveAttribute("aria-modal", "false");
    await observeBrush(page);
    await preview.tap();
    await expect(dialog.locator(".ds-overlay-close")).toBeFocused();
    await expect(dialog).toHaveCSS("mask-image", /svg/);
    expect(await dialog.evaluate((el: MotionProbe) => el.brush!.effect!.getTiming().duration)).toBe(
      400,
    );
    // Stop the real reverse animation at its first committed frame. A round
    // trip to the runner can outlast the remaining fraction of the 300ms exit.
    await dialog.evaluate((surface: MotionProbe) => {
      const observer = new MutationObserver(() => {
        if (surface.inert && surface.brush) {
          surface.brush.pause();
          observer.disconnect();
        }
      });
      observer.observe(surface, { attributes: true, attributeFilter: ["inert"] });
    });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveJSProperty("inert", true);
    expect(await dialog.evaluate((el: MotionProbe) => el.brush!.playbackRate)).toBeCloseTo(
      -400 / 300,
    );
    await dialog.evaluate((el: MotionProbe) => el.brush!.play());
    await expect(dialog).toHaveCount(0);
    await expect(preview).toBeFocused();
    await expect(sheet).toBeVisible();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await preview.tap();
    await expect(dialog).toHaveCSS("mask-image", "none");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(sheet).toHaveAttribute("data-active-panel", "library");
    expect((await documentState(page)).undo).toBe("0");
  });

  for (const [locale, width, height, theme] of [
    ["ar", 320, 568, "light"],
    ["en", 667, 375, "dark"],
  ] as const) {
    test(`${locale}: preview fits a ${width} × ${height} touch viewport and places only on Add`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() =>
        localStorage.setItem("onyx-studio-performance-v1", "balanced"),
      );
      await page.goto(`/${locale}/design-studio`);
      await setStudioTheme(page, theme);
      await selectMobileTab(page, "artwork");
      const card = page.locator(".ds-library-preview").first();
      await card.tap();
      const dialog = page.locator("dialog.ds-image-preview:modal");
      const add = dialog.locator(".ds-preview-add");
      const close = dialog.locator(".ds-overlay-close");
      await expect(add).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
      await expect(dialog.locator(".ds-preview-image img")).toBeVisible();
      await expect(dialog.locator(".ds-preview-target")).toBeVisible();
      expect(await dialog.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter)).toBe(
        "blur(2.5px)",
      );
      await dialog.evaluate((el) =>
        Promise.all(el.getAnimations().map((animation) => animation.finished)).then(() => {}),
      );
      expect((await close.boundingBox())!.width).toBeGreaterThanOrEqual(44);
      expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await close.tap();
      await expect(dialog).toHaveCount(0);
      await expect(card).toBeFocused();
      expect((await documentState(page)).undo).toBe("0");

      await card.tap();
      await add.tap();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
      await expect(page.locator(".ds-object-hit")).toHaveCount(1);
    });
  }
});
