import sharp from "sharp";
import type { Page } from "@playwright/test";
import { expect, test } from "./browser-test";
import { setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const copies = { en: en.designStudio, ar: ar.designStudio };
const sections = ["artwork", "upload", "text", "shapes", "saved"] as const;

function editorState(page: Page) {
  return page.locator(".ds-page").evaluate((el) => ({
    revision: el.getAttribute("data-document-revision"),
    undo: el.getAttribute("data-undo-count"),
    selected: el.querySelector(".ds-garments [data-editor-side]")?.getAttribute("data-selected"),
    object: el.querySelector(".ds-garments .ds-object-hit")?.getAttribute("data-transform"),
    zoom: el.querySelector(".ds-viewport")?.getAttribute("data-zoom"),
  }));
}

function optionGeometry(page: Page) {
  return page.locator(".ds-category-tabs button").evaluateAll((buttons) =>
    buttons.map((el) => {
      const content = [...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!;
      const range = document.createRange();
      range.selectNodeContents(content);
      const text = range.getBoundingClientRect();
      // The Arabic ONYX label has separate RTL and LTR runs on the same line.
      const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.y)));
      const box = el.getBoundingClientRect();
      const icon = el.querySelector("svg")!.getBoundingClientRect();
      return {
        y: box.y,
        height: box.height,
        icon: icon.width,
        complete: text.left >= box.left && text.right <= box.right && lines.size === 1,
      };
    }),
  );
}

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: every library section closes independently and category labels adapt to the column`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "dark" : "light");
    await page.locator(".ds-library-add").first().click();
    const before = await editorState(page);
    expect(before.undo).toBe("1");
    const library = page.locator(".ds-library");
    for (const section of sections) {
      const trigger = library.locator(`#ds-tool-${section}`);
      if ((await trigger.getAttribute("aria-expanded")) === "false") await trigger.press("Enter");
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      await trigger.press("Space");
      await expect(trigger).toBeFocused();
      await expect(library.locator(".ds-tool-trigger[aria-expanded=true]")).toHaveCount(0);
      await expect(library.locator(".ds-tool-content[inert][aria-hidden=true]")).toHaveCount(5);
    }
    expect(await editorState(page)).toEqual(before);
    await library.locator("#ds-tool-artwork").press("Enter");
    const resizer = page.locator('.ds-panel-resizer[aria-controls="ds-library-panel"]');
    const metrics = [];
    for (const key of ["Home", "End"] as const) {
      await resizer.press(key);
      const rows = key === "Home" ? 3 : 1;
      await expect
        .poll(async () => new Set((await optionGeometry(page)).map((item) => item.y)).size)
        .toBe(rows);
      const options = await optionGeometry(page);
      expect(options.every((o) => o.icon > 0 && o.complete)).toBe(true);
      metrics.push({ column: await resizer.getAttribute("aria-valuenow"), options });
    }
    const options = library.locator(".ds-category-tabs button");
    await options.first().press("ArrowDown");
    await expect(options.nth(1)).toBeFocused();
    await options.nth(1).press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
    await expect(options.last()).toHaveAttribute("aria-pressed", "true");
    await options.last().press("Home");
    await expect(options.first()).toBeFocused();
    expect(await editorState(page)).toEqual(before);
    await info.attach("artwork-options", {
      body: JSON.stringify(metrics),
      contentType: "application/json",
    });
  });

  test(`${locale}: a single centered Arrange control animates, dismisses and restores focus`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "light" : "dark");
    const trigger = page.getByRole("button", {
      name: copies[locale].arrangement.title,
      exact: true,
    });
    const group = page.locator(".ds-header-workspace");
    const dialog = page.locator("#ds-arrange-dialog");
    await expect(trigger).toHaveCount(1);
    await expect(group.getByRole("link", { name: copies[locale].backHome })).toBeVisible();
    const box = (await group.boundingBox())!;
    expect(box.x + box.width / 2).toBeCloseTo(720, 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await trigger.press("Enter");
    await expect(dialog).toBeVisible();
    const motion = await dialog.evaluate((el) => {
      const animation = el
        .getAnimations()
        .find((a) => (a.effect as KeyframeEffect)?.target === el)!;
      const effect = animation.effect as KeyframeEffect;
      return {
        duration: effect.getTiming().duration,
        frames: effect.getKeyframes().map(({ opacity, transform }) => ({ opacity, transform })),
      };
    });
    expect(Number(motion.duration)).toBeGreaterThan(0);
    expect(Number(motion.duration)).toBeLessThanOrEqual(300);
    expect(motion.frames.map((f) => Number(f.opacity))).toEqual([0, 1]);
    expect(motion.frames[0]!.transform).not.toBe(motion.frames[1]!.transform);
    await info.attach("arrangement-motion", {
      body: JSON.stringify(motion),
      contentType: "application/json",
    });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.press("Space");
    await page.mouse.click(2, 2);
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await trigger.press("Enter");
    expect(await dialog.evaluate((el) => el.getAnimations().length)).toBe(0);
    await dialog.locator(".ds-arrange-done").press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test.describe("touch workspace", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: portrait, landscape and tablet controls leave the preview accessible`, async ({
      page,
    }, info) => {
      const sizes = [
        [320, 568],
        [360, 740],
        [375, 812],
        [390, 844],
        [430, 932],
        [820, 1180],
        [844, 390],
        [1024, 768],
      ] as const;
      const measurements = [];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}/design-studio`);
        await setStudioTheme(page, locale === "ar" ? "light" : "dark");
        await page.locator(".ds-viewport[data-max-zoom]").waitFor();
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.evaluate(() => {
          const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
          const sorted = [".ds-brand h1", ".ds-header-workspace", ".ds-header-utilities"]
            .map(rect)
            .sort((a, b) => a.x - b.x);
          const view = rect(".ds-viewport");
          const targets = [
            ...document.querySelectorAll(
              ".ds-header-workspace > *, .ds-panel-toggles button, .ds-workspace-actions .ds-history button",
            ),
          ]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0);
          return {
            headerGap: Math.min(...sorted.slice(1).map((r, i) => r.left - sorted[i]!.right)),
            overflow: document.documentElement.scrollWidth - innerWidth,
            preview: [view.width, view.height],
            target: Math.min(...targets.map((r) => Math.min(r.width, r.height))),
          };
        });
        expect(layout.headerGap, `${width}px header`).toBeGreaterThanOrEqual(-1);
        expect(layout.overflow).toBeLessThanOrEqual(1);
        expect(layout.target).toBeGreaterThanOrEqual(44);
        expect(layout.preview[1], `${width}px preview height`).toBeGreaterThan(100);
        measurements.push({ width, height, ...layout });
        await expect(page.locator("#ds-arrange-workspace")).toHaveCount(1);
        if (width >= 1000) continue;
        await expect(page.locator(".ds-panel-toggles button")).toHaveCount(4);
        await page.locator("#ds-toggle-layers").tap();
        await expect(page.locator(".ds-inspector[data-tab=layers]")).toBeVisible();
        await page.locator(".ds-sheet-close").tap();
        await expect(page.locator("#ds-toggle-layers")).toBeFocused();
      }
      await info.attach("viewport-measurements", {
        body: JSON.stringify(measurements),
        contentType: "application/json",
      });
    });

    test(`${locale}: import, close every section, place, view layers, undo and redo by touch`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`/${locale}/design-studio`);
      await setStudioTheme(page, locale === "ar" ? "light" : "dark");
      await page.locator("#ds-toggle-upload").tap();
      const trigger = page.locator("#ds-tool-upload");
      const input = page.locator(".ds-upload-library input");
      const buffer = await sharp({
        create: { width: 96, height: 72, channels: 4, background: "#5b83a8" },
      })
        .png()
        .toBuffer();
      await input.setInputFiles({ name: "swatch.png", mimeType: "image/png", buffer });
      await expect(page.locator(".ds-upload-card")).toContainText("swatch.png");
      await trigger.tap();
      await expect(page.locator(".ds-tool-trigger[aria-expanded=true]")).toHaveCount(0);
      await trigger.tap();
      await expect(page.locator(".ds-upload-card")).toContainText("swatch.png");
      expect((await editorState(page)).undo).toBe("0");
      await page.locator(".ds-upload-add").tap();
      const placed = await editorState(page);
      expect(placed.undo).toBe("1");
      await page.locator("#ds-toggle-layers").tap();
      await expect(page.locator(".ds-inspector[data-tab=layers]")).toBeVisible();
      await page.locator(".ds-sheet-close").tap();
      await expect(page.locator("#ds-toggle-layers")).toBeFocused();
      const history = page.locator(".ds-workspace-actions .ds-history");
      await history.getByRole("button", { name: copies[locale].workspace.undo }).tap();
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(0);
      await history.getByRole("button", { name: copies[locale].workspace.redo }).tap();
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(1);
      expect((await editorState(page)).object).toBe(placed.object);
      await page.locator("#ds-arrange-workspace").tap();
      await expect(page.locator("#ds-panel-options")).toBeFocused();
      await page.getByRole("button", { name: copies[locale].dockLeft, exact: true }).tap();
      await expect(page.locator("#ds-arrange-workspace")).toBeFocused();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-rail", "true");
      await page.locator("#ds-toggle-library").tap();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-rail", "false");
      await expect(page.locator(".ds-side-reveal")).toHaveCount(0);
      await info.attach("side-panel-with-preview", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.locator(".ds-sheet-close").tap();
      await expect(page.locator(".ds-panel-toggles")).toBeVisible();
    });
  }
});
