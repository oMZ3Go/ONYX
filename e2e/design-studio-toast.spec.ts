import { openTool } from "./studio-panels";
import { expect, test, type Page } from "./browser-test";
import { selectMobileTab, setStudioTheme } from "./studio-controls";

async function notice(page: Page, tone: "success" | "error", text: string) {
  await page.evaluate(
    (detail) => document.dispatchEvent(new CustomEvent("onyx-studio-notice", { detail })),
    { tone, text },
  );
}

for (const [width, height, locale, theme] of [
  [320, 640, "ar", "dark"],
  [390, 844, "en", "light"],
  [844, 390, "ar", "light"],
  [999, 760, "en", "dark"],
  [1000, 760, "ar", "dark"],
  [1440, 900, "en", "light"],
] as const) {
  test(`toast respects the workspace, touch targets and focus at ${width}px in ${locale}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/" + locale + "/design-studio");
    await setStudioTheme(page, theme);
    const surface = page.locator(".ds-center");
    const before = await surface.boundingBox();
    const trigger = page.locator(".ds-appearance-toggle");
    await trigger.focus();
    await notice(page, "error", locale === "ar" ? "تعذّر فتح الصورة" : "Image could not be opened");
    const card = page.locator(".ds-project-notice");
    await expect(card.getByRole("alert")).toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(card).toHaveCSS("animation-name", "none");
    expect(await surface.boundingBox()).toEqual(before);
    const bounds = (await card.boundingBox())!;
    const bar = (await page
      .locator(width < 1000 ? ".ds-upper-panels" : ".ds-header")
      .boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
    const center = width < 1000 ? width / 2 : before!.x + before!.width / 2;
    expect(Math.abs(bounds.x + bounds.width / 2 - center)).toBeLessThan(2);
    expect(
      await card.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left - 3, r.top + r.height / 2);
        return !!hit && !hit.closest(".ds-toast-anchor");
      }),
    ).toBe(true);
    if (width === 1000) {
      await page.setViewportSize({ width: 390, height: 844 });
      const nav = page.locator("#ds-toggle-inspector");
      await expect(nav).toBeVisible();
      await expect
        .poll(async () => {
          const navBox = (await nav.boundingBox())!;
          return (await card.boundingBox())!.y >= navBox.y + navBox.height;
        })
        .toBe(true);
      await nav.click();
      await expect(nav).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
    }
    await card.getByRole("button").click();
    await expect(card).toHaveCount(0);
    if (width === 390) {
      await selectMobileTab(page, "artwork");
      await page.locator(".ds-sheet-fullscreen").click();
      await openTool(page, "artwork");
      await page.locator(".ds-artwork:visible").first().click();
      const dialog = page.locator(".ds-image-preview:modal");
      await expect(dialog).toBeVisible();
      await notice(page, "error", "Review the image");
      await expect(card.getByRole("alert")).toBeVisible();
      const box = (await card.boundingBox())!;
      const heading = (await dialog.locator(".ds-overlay-heading").boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(heading.y);
      await expect(dialog.locator(".ds-overlay-close")).toBeInViewport();
      await card.getByRole("button").click();
      await expect(card).toHaveCount(0);
    }
  });
}

test("toast queues repeats once, holds on hover or focus, and finishes its exit before replacing the message", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeVisible();
  await notice(page, "success", "Saved to this device");
  const card = page.locator(".ds-project-notice");
  await expect(card).toHaveCSS("animation-duration", "0.2s");
  await card.hover();
  await notice(page, "success", "Saved to this device");
  await notice(page, "success", "Second update");
  await page.waitForTimeout(3150);
  await expect(card.getByRole("status")).toHaveText("Saved to this device");
  await card.getByRole("button").focus();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(3150);
  await expect(card.getByRole("status")).toHaveText("Saved to this device");
  await card.getByRole("button").evaluate((el) => (el as HTMLButtonElement).click());
  await expect(card).toHaveAttribute("data-phase", "leaving");
  await expect(card).toHaveCSS("animation-duration", "0.16s");
  await expect(card.getByRole("status")).toHaveText("Second update");
  await expect(card).toHaveCount(0, { timeout: 5500 });
  await notice(page, "error", "File could not be read");
  await page.waitForTimeout(3200);
  await expect(card.getByRole("alert")).toHaveText("File could not be read");
});
