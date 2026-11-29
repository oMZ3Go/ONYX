import { expect, test, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import { setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

async function geometry(page: Page) {
  return page.locator(".ds-canvas").evaluate((canvas) => {
    const rect = (selector: string) => canvas.querySelector(selector)!.getBoundingClientRect();
    const bottom = rect(".ds-canvas-bottom");
    const clip = rect(".ds-clip-toggle");
    return {
      previewHeight: rect(".ds-viewport").height,
      bottomHeight: bottom.height,
      clipLeft: clip.left,
      clipRight: clip.right,
      pageWidth: document.documentElement.scrollWidth,
    };
  });
}

for (const [locale, theme, width, height] of [
  ["en", "dark", 1440, 1000],
  ["ar", "light", 1440, 1000],
  ["ar", "dark", 390, 844],
  ["en", "light", 375, 812],
  ["ar", "light", 820, 1180],
] as const) {
  test(`panel captures at ${width}px in ${locale}, ${theme}`, async ({ page }, info) => {
    const copy = { en, ar }[locale].designStudio;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, theme);
    await studioImagesReady(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const compact = await page.locator("#ds-toggle-library").isVisible();
    if (compact) await page.locator("#ds-toggle-library").click();
    const screenshot = async (panel: string) => {
      await studioImagesReady(page);
      await info.attach(`${width}-${locale}-${theme}-${panel}`, {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    };
    await expect(page.locator(".ds-artwork").first()).toBeVisible();
    if (compact) {
      await screenshot("compact-library");
      await page.locator(".ds-sheet-settings").click();
      await page.getByRole("button", { name: copy.expandedSize, exact: true }).click();
      await page.locator(".ds-sheet-settings").click();
    }
    await screenshot("library");
    const place = async (index: number) => {
      await page.locator(".ds-artwork").nth(index).click();
      await page
        .locator(".ds-properties")
        .getByRole("button", { name: copy.properties.add, exact: true })
        .click();
    };
    await place(0);
    await expect(page.locator(".ds-transform-controls")).toBeVisible();
    if (width === 375 || width === 390) {
      const rows = () =>
        page.locator(".ds-context-toolbar button").evaluateAll((buttons) => {
          const lines = new Map<number, number>();
          for (const button of buttons) {
            const bounds = button.getBoundingClientRect();
            if (bounds.width < 44 || bounds.height < 44) return [];
            const y = Math.round(bounds.top);
            lines.set(y, (lines.get(y) ?? 0) + 1);
          }
          return [...lines.values()];
        });
      await expect.poll(rows).toEqual([7]);
      if (width === 375) {
        await page.setViewportSize({ width: 320, height });
        await expect.poll(rows).toEqual([4, 3]);
        await page.setViewportSize({ width, height });
        await expect.poll(rows).toEqual([7]);
      }
    }
    if (compact) await page.locator(".ds-property-tabs").scrollIntoViewIfNeeded();
    await screenshot("element");
    if (compact) await page.locator("#ds-toggle-library").click();
    await place(1);
    if (compact) await page.locator(".ds-layers-tab").click();
    await expect(page.locator(".ds-editor-layer")).toHaveCount(2);
    await page.locator(".ds-editor-layer").last().scrollIntoViewIfNeeded();
    await screenshot("layers");
  });
}

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: clipping adds no toolbar row or lost preview height on small screens`, async ({
    page,
  }, info) => {
    const copy = { en, ar }[locale].designStudio;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    const readings = [];
    for (const [width, height] of [
      [320, 568],
      [375, 812],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await studioImagesReady(page);
      for (const mode of ["normal", "fullscreen"] as const) {
        if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
        const control = page
          .locator(".ds-editing-rail")
          .getByRole("button", { name: copy.editor.clip, exact: true });
        const revision = await page.locator(".ds-page").getAttribute("data-document-revision");
        const history = await page.locator(".ds-page").getAttribute("data-undo-count");
        const more = page.locator(".ds-tools-trigger");
        if (await more.isVisible()) {
          await more.click();
          await expect(more).toHaveAttribute("aria-expanded", "true");
        }
        await expect(control).toBeInViewport({ ratio: 1 });
        const withControl = await geometry(page);
        const style = await page.addStyleTag({
          content: ".ds-clip-toggle{display:none !important}",
        });
        const withoutControl = await geometry(page);
        await style.evaluate((el) => el.parentNode?.removeChild(el));
        expect(withControl.bottomHeight).toBeCloseTo(withoutControl.bottomHeight, 1);
        expect(withControl.previewHeight).toBeCloseTo(withoutControl.previewHeight, 1);
        expect(withControl.clipLeft).toBeGreaterThanOrEqual(-1);
        expect(withControl.clipRight).toBeLessThanOrEqual(width + 1);
        expect(withControl.pageWidth).toBeLessThanOrEqual(width + 1);
        const hit = await control.boundingBox();
        expect(hit!.width).toBeGreaterThanOrEqual(44);
        expect(hit!.height).toBeGreaterThanOrEqual(44);
        if (width === 320) {
          for (const button of await page.locator(".ds-workspace-actions button:visible").all()) {
            expect(
              await button.evaluate((el) => {
                const r = el.getBoundingClientRect();
                const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return r.width >= 44 && r.height >= 44 && hit !== null && el.contains(hit);
              }),
              (await button.getAttribute("aria-label")) ?? "toolbar action",
            ).toBe(true);
          }
        }
        await control.click();
        await expect(control).toHaveAttribute("aria-pressed", "false");
        await control.click();
        await expect(control).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", revision!);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", history!);
        readings.push({ width, height, mode, withControl, withoutControl });
        if (await more.isVisible()) {
          await page.keyboard.press("Escape");
          await expect(more).toHaveAttribute("aria-expanded", "false");
        }
        if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
      }
    }
    await info.attach("toolbar-geometry", {
      body: JSON.stringify(readings),
      contentType: "application/json",
    });
  });
}
