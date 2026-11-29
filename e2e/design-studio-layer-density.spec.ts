import { expect, test } from "./browser-test";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

for (const mobile of [false, true]) {
  test.describe(mobile ? "touch screen" : "desktop", () => {
    test.use({ hasTouch: mobile });
    for (const locale of ["en", "ar"] as const) {
      test(
        locale +
          " layer rows remain visible and scrollable in " +
          (mobile ? "the bottom dock" : "a short desktop pane"),
        async ({ page }) => {
          const copy = { en, ar }[locale].designStudio;
          await page.setViewportSize({ width: 1180, height: 740 });
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.goto("/" + locale + "/design-studio");
          await page
            .locator(".ds-view-control")
            .getByRole("button", { name: copy.workspace.both, exact: true })
            .click();
          for (let i = 0; i < 7; i++) await page.locator(".ds-library-add:visible").first().click();
          if (mobile) {
            await page.setViewportSize({ width: 375, height: 812 });
            await page.locator("#ds-toggle-layers").tap();
          }
          const panel = page.locator(".ds-layers:visible");
          const rows = panel
            .getByRole("list", { name: copy.layers.topFirst })
            .getByRole("listitem");
          await expect(panel.locator("fieldset")).toHaveAccessibleName(copy.editor.layerSide);
          await expect(rows).toHaveCount(7);
          await expect(rows.first()).toBeInViewport({ ratio: 0.99 });
          await expect(rows.nth(1)).toBeInViewport({ ratio: 0.99 });
          if (mobile) {
            const order = panel.getByRole("button", { name: copy.layers.order, exact: true });
            await order.tap();
            await expect(
              panel.getByRole("button", { name: copy.layers.down, exact: true }),
            ).toBeEnabled();
            await order.tap();
            await expect(order).toHaveAttribute("aria-expanded", "false");
            const sheet = page.locator(".ds-panel-dialog");
            for (const name of [
              copy.dockTop,
              copy.floating,
              copy.dockLeft,
              copy.dockRight,
              copy.dockBottom,
            ]) {
              await page.locator(".ds-sheet-settings").tap();
              await sheet.getByRole("button", { name, exact: true }).tap();
              if ((await sheet.getAttribute("data-rail")) === "true")
                await sheet.locator("#ds-toggle-layers").tap();
              await expect(rows.first()).toBeInViewport({ ratio: 0.99 });
              await expect(rows.nth(1)).toBeInViewport({ ratio: 0.99 });
              for (const control of await rows.first().getByRole("button").all()) {
                const rect = (await control.boundingBox())!;
                expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
              }
            }
          }
          await rows.last().scrollIntoViewIfNeeded();
          await expect(rows.last()).toBeInViewport({ ratio: 0.99 });
          await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "7");
        },
      );
    }
  });
}
