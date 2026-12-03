import { expect, test } from "./browser-test";
import { studioImagesReady } from "./studio-images";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("mobile menus share keyboard navigation, focus return and one light-dismiss surface", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await studioImagesReady(page);
  const library = page.locator("#ds-toggle-library");
  const inspector = page.locator("#ds-toggle-inspector");
  const openMenu = page.locator(".ds-mobile-menu:popover-open");
  const sheet = page.locator("#ds-mobile-tools[open]");

  await library.focus();
  await page.keyboard.press("ArrowUp");
  await expect(library).toHaveAttribute("aria-expanded", "true");
  await expect(openMenu.getByRole("menuitemradio").last()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(openMenu.locator('[data-item="artwork"]')).toBeFocused();
  await page.keyboard.press("t");
  await expect(openMenu.locator('[data-item="text"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sheet).toHaveAttribute("data-tab", "text");
  await expect(openMenu).toHaveCount(0);

  await library.tap();
  await expect(openMenu.locator('[data-item="text"]')).toBeChecked();
  await inspector.tap();
  await expect(library).toHaveAttribute("aria-expanded", "false");
  await expect(openMenu).toHaveCount(1);
  await expect(openMenu.getByRole("menuitemradio")).toHaveCount(2);
  await page.keyboard.press("End");
  await expect(openMenu.locator('[data-item="layers"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector).toBeFocused();
  await expect(sheet).toHaveAttribute("data-tab", "text");

  await library.press("Space");
  await expect(openMenu.locator("button").first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(inspector).toBeFocused();
  await expect(openMenu).toHaveCount(0);
  await inspector.tap();
  await page.locator("#ds-sheet-heading").tap();
  await expect(openMenu).toHaveCount(0);
  await expect(inspector).toHaveAttribute("aria-expanded", "false");
  await expect(sheet).toHaveAttribute("data-tab", "text");
});

test("short RTL touch menus fit, scroll and anchor without moving the canvas", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ar/design-studio");
  await studioImagesReady(page);
  const viewport = page.locator(".ds-viewport");
  const before = await viewport.boundingBox();
  const camera = await viewport.getAttribute("data-zoom");
  const tools = page.locator("#ds-tools-menu");
  await tools.tap();
  const menu = page.locator("#ds-tools-menu-menu:popover-open");
  await expect(menu).toHaveAttribute("data-placement", "above");
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(7.5);
  expect(box.y).toBeGreaterThanOrEqual(7.5);
  expect(box.x + box.width).toBeLessThanOrEqual(659.5);
  expect(box.y + box.height).toBeLessThanOrEqual((await tools.boundingBox())!.y);
  expect(await menu.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  const last = menu.locator("button:not(:disabled)").last();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(
    await last.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(tools).toBeFocused();
  expect(await viewport.boundingBox()).toEqual(before);
  await expect(viewport).toHaveAttribute("data-zoom", camera!);
});

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: touch navigation, fullscreen switching and native panel scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await studioImagesReady(page);
    const sheet = page.locator("#ds-mobile-tools[open]");
    const library = page.locator("#ds-toggle-library");
    const tabs = page.locator("#ds-sheet-tabs");
    const menu = page.locator(".ds-mobile-menu:popover-open");
    await library.tap();
    await menu.locator('[data-item="text"]').tap();
    await expect(sheet).toHaveAttribute("data-tab", "text");
    await sheet.locator(".ds-sheet-fullscreen").tap();
    await tabs.tap();
    await expect(menu.getByRole("menuitemradio")).toHaveCount(7);
    await expect(menu.locator('[data-item="text"]')).toBeChecked();
    await menu.locator('[data-item="layers"]').tap();
    await expect(sheet).toHaveAttribute("data-tab", "layers");
    await expect(sheet).toHaveAttribute("data-fullscreen", "true");
    await tabs.tap();
    await menu.locator('[data-item="artwork"]').tap();
    await sheet.locator(".ds-sheet-fullscreen").tap();
    await expect(sheet).toHaveAttribute("data-fullscreen", "false");

    const list = sheet.locator(".ds-library-tools");
    const stable = await sheet.boundingBox();
    await list.evaluate((el) => {
      new MutationObserver((records, observer) => {
        if (
          el.getAttribute("data-scroll-activity") === "scrolling" ||
          records.some((record) => record.oldValue === "scrolling")
        ) {
          el.setAttribute("data-observed-native-scroll", "true");
          observer.disconnect();
        }
      }).observe(el, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ["data-scroll-activity"],
      });
    });
    await list.hover();
    await page.mouse.wheel(0, 150);
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(list).toHaveAttribute("data-observed-native-scroll", "true");
    await expect(list).toHaveAttribute("data-scroll-activity", "idle");
    expect(await sheet.boundingBox()).toEqual(stable);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    await sheet.locator(".ds-sheet-close").tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator(".ds-workflow")).toBeVisible();
  });
}
