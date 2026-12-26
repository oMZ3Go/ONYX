import { openTool } from "./studio-panels";
import { selectMobileTab } from "./studio-controls";
import { test, expect } from "./browser-test";
import { setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const copies = { en: en.designStudio, ar: ar.designStudio };
test.use({ reducedMotion: "reduce" });

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: category arrows follow reading direction and card placement is explicit`, async ({
    page,
  }, info) => {
    const copy = copies[locale];
    await page.goto(`/${locale}/design-studio`);
    await openTool(page, "artwork");
    const library = page.locator(".ds-library");
    const studio = page.locator(".ds-page");
    // Exercise directional navigation in the full tab row. The compact picker has separate coverage.
    await page.locator(".ds-library-host .ds-panel-resizer").press("End");
    const categories = library.getByRole("group", { name: copy.library.categories });
    expect(await categories.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const first = categories.getByRole("button").first();
    await first.focus();
    await first.press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
    await expect(categories.getByRole("button").nth(1)).toBeFocused();
    await expect(categories.getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(library.locator(".ds-library-empty")).toContainText(copy.library.emptyHint);
    await page.keyboard.press("End");
    await expect(categories.getByRole("button").last()).toBeFocused();
    await library.getByRole("button", { name: copy.library.back, exact: true }).click();
    await expect(first).toBeFocused();
    const cards = library.locator(".ds-library-card");
    await expect(cards).toHaveCount(4);
    const crown = locale === "ar" ? "تاج" : "Crown";
    const dragon = locale === "ar" ? "تنين" : "Dragon";
    const inspect = library.getByRole("button", {
      name: `${copy.library.inspect}: ${crown}`,
      exact: true,
    });
    await inspect.press("Enter");
    await expect(inspect).toHaveAttribute("aria-pressed", "true");
    await expect(cards.first()).toHaveAttribute("data-inspected", "true");
    await expect(studio).toHaveAttribute("data-document-revision", "0");
    const addDragon = library.getByRole("button", {
      name: `${copy.properties.add} · ${dragon} · ${copy.workspace.back}`,
      exact: true,
    });
    await addDragon.press("Enter");
    await expect(page.locator("#ds-tool-artwork")).toBeFocused();
    await openTool(page, "artwork");
    await expect(studio).toHaveAttribute("data-undo-count", "1");
    await expect(page.locator('.ds-garments [data-editor-side="back"]')).not.toHaveAttribute(
      "data-selected",
      "",
    );
    await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(1);
    await expect(page.locator(".ds-project-notice")).toHaveCount(0);
    const announcement = page.getByRole("status").filter({ hasText: dragon });
    await expect(announcement).toHaveCount(1);
    await expect(announcement).toHaveText(
      [copy.library.added, dragon, copy.workspace.back].join(" · "),
    );
    const surface = page.locator('.ds-garments [data-editor-side="back"]');
    const selected = await surface.getAttribute("data-selected");
    await inspect.press("Enter");
    await expect(surface).toHaveAttribute("data-selected", selected!);
    await expect(page.locator(".ds-transform-controls")).toHaveCount(0);
    await expect(studio).toHaveAttribute("data-undo-count", "1");
    await expect(page.locator(".ds-artwork-detail")).toContainText(copy.properties.unverified);
    const theme = locale === "ar" ? "dark" : "light";
    await setStudioTheme(page, theme);
    await expect(library).toHaveCSS("direction", locale === "ar" ? "rtl" : "ltr");
    for (const image of await library.locator(".ds-artwork-image img").all()) {
      const src = await image.getAttribute("src");
      expect(decodeURIComponent(src!)).toContain("/web/design-studio/prints/");
    }
    await info.attach(`library-${locale}-${theme}-desktop`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });
}

test.describe("compact design library", () => {
  test.use({ hasTouch: true });
  for (const [width, locale] of [
    [320, "en"],
    [375, "ar"],
    [390, "en"],
    [768, "ar"],
  ] as const) {
    test(`${locale}: ${width}px panel leaves touch placement and planned tools reachable`, async ({
      page,
    }, info) => {
      const copy = copies[locale];
      await page.setViewportSize({ width, height: width === 768 ? 1024 : 844 });
      await page.goto(`/${locale}/design-studio`);
      const theme = locale === "ar" ? "light" : "dark";
      await setStudioTheme(page, theme);
      await selectMobileTab(page, "artwork");
      const panel = page.locator("#ds-library-panel");
      await expect(panel).toBeVisible();
      const categories = panel
        .getByRole("group", { name: copy.library.categories })
        .or(panel.locator("#ds-category-picker"));
      await expect(categories).toBeVisible();
      expect(await categories.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const add = panel.locator(".ds-library-add").first();
      const rect = await add.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(44);
      expect(rect!.height).toBeGreaterThanOrEqual(44);
      await add.tap();
      await expect(page.locator("#ds-mobile-tools")).toBeHidden();
      await expect(page.locator(".ds-workflow")).toBeVisible();
      await selectMobileTab(page, "artwork");
      await expect(panel).toBeVisible();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await info.attach(`library-${locale}-${theme}-${width}`, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      for (const section of ["text", "upload", "shapes", "saved"] as const) {
        await selectMobileTab(page, section);
        const region = panel.locator(`#ds-tool-content-${section}`);
        if (section === "text") {
          await expect(
            region.getByRole("textbox", { name: copy.textEditing.content }),
          ).toBeEditable();
          await expect(region.locator(".ds-text-add")).toBeEnabled();
          continue;
        }
        if (section === "upload") {
          await expect(region.locator("input[type=file]")).toHaveCount(1);
          await expect(region.getByRole("button", { name: copy.uploads.choose })).toBeEnabled();
          continue;
        }
        if (section === "shapes") {
          await region.getByRole("button", { name: copy.vectors.shapes, exact: true }).tap();
          await expect(region.locator(".ds-vector-card")).toHaveCount(15);
          await region.locator('[data-vector-id="rectangle"]').tap();
          const preview = page.locator(".ds-image-preview:modal");
          await expect(preview.locator(".ds-preview-add")).toBeEnabled();
          await preview.locator(".ds-preview-back").tap();
          continue;
        }
        await expect(region.locator(".ds-project-empty")).toBeVisible();
        await expect(region.locator("input[type=file]")).toHaveAttribute("accept", ".ox");
        await expect(region.locator(".ds-project-primary")).toBeEnabled();
      }
      await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", "1");
    });
  }
});
