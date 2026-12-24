import { expect, test } from "./browser-test";
import { editSelection, openTool, showLayers } from "./studio-panels";
import { openStudioSettings, confirmStudioSettings, setStudioTheme } from "./studio-controls";

for (const locale of ["en", "ar"] as const) {
  test(
    locale + " · theme and effects survive a reload without changing artwork or the canvas",
    async ({ page }) => {
      await page.goto("/" + locale + "/design-studio");
      const studio = page.locator(".ds-page");
      await expect(studio).toHaveAttribute("data-theme", "main");
      for (const theme of ["light", "dark", "main"]) {
        await setStudioTheme(page, theme);
        await page.reload();
        await expect(studio).toHaveAttribute("data-theme", theme);
        await expect(page.locator("#ds-appearance [data-theme-icon]")).toHaveCount(1);
      }
      await openTool(page, "artwork");
      await page.locator(".ds-library-add").first().click();
      const surface = page.locator(".ds-artwork-render canvas");
      const original = await surface.elementHandle();
      const rev = await studio.getAttribute("data-document-revision");
      const transform = await page.locator(".ds-object-hit").getAttribute("data-transform");
      for (const mode of ["low", "balanced", "high", "auto", "low"]) {
        await openStudioSettings(page);
        await page.locator("[name=ds-performance][value=" + mode + "]").check();
        await expect(studio).toHaveAttribute("data-performance-mode", mode);
        if (mode !== "auto") await expect(studio).toHaveAttribute("data-performance", mode);
        await confirmStudioSettings(page);
        await expect(studio).toHaveAttribute("data-document-revision", rev!);
        await expect(studio).toHaveAttribute("data-undo-count", "1");
        await expect(page.locator(".ds-object-hit")).toHaveAttribute("data-transform", transform!);
        expect(await surface.evaluate((canvas, first) => canvas === first, original)).toBe(true);
      }
      await page.reload();
      await expect(studio).toHaveAttribute("data-performance-mode", "low");
      await openStudioSettings(page);
      await page.locator("[name=ds-performance][value=high]").check();
      await page.keyboard.press("Escape");
      await expect(page.locator("#ds-arrange-dialog")).toHaveCount(0);
      await expect(studio).toHaveAttribute("data-performance-mode", "low");
      await expect(page.locator("#ds-arrange-workspace")).toBeFocused();
    },
  );
  test(
    locale + " · a text draft and selected text share formatting and persistent actions",
    async ({ page }) => {
      await page.goto("/" + locale + "/design-studio");
      await openTool(page, "text");
      const draft = page.locator(".ds-text-library");
      await draft.locator("textarea").fill("ONYX · دمشق");
      await draft.locator(".ds-draft-layout").click();
      const studio = page.locator(".ds-page");
      await expect(studio).toHaveAttribute("data-undo-count", "0");
      await draft.locator(".ds-text-add").click();
      await expect(page.locator(".ds-layers")).toBeVisible();
      await editSelection(page);
      const inspector = page.locator(".ds-text-inspector");
      await expect(inspector).toBeVisible();
      const fields =
        ".ds-type-grid input,.ds-type-grid select,.ds-draft-layout-fields input, .ds-ink-picker input";
      const values = (elements: Element[]) =>
        elements.map((el) => [
          el.tagName,
          (el as HTMLInputElement).type,
          (el as HTMLInputElement).value,
        ]);
      const expected = await draft.locator(fields).evaluateAll(values);
      expect(expected.length).toBeGreaterThanOrEqual(9);
      expect(await inspector.locator(fields).evaluateAll(values)).toEqual(expected);
      const panel = page.locator("#ds-inspector-panel");
      await expect.poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      const actions = page.locator(".ds-element-actions");
      await expect(actions).toBeInViewport({ ratio: 0.95 });
      const top = (await actions.boundingBox())!.y;
      await panel.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect((await actions.boundingBox())!.y).toBeCloseTo(top, 0);
      await showLayers(page);
      await expect(page.locator(".ds-editor-layer input")).toBeChecked();
      await page.locator(".ds-layer-edit").click();
      await expect(inspector).toBeVisible();
      await expect(studio).toHaveAttribute("data-undo-count", "1");
    },
  );
}

test.describe("Short landscape phones", () => {
  test.use({ hasTouch: true, reducedMotion: "reduce" });
  for (const locale of ["en", "ar"] as const)
    test(locale + " · stages and workflow actions have separate hit areas", async ({ page }) => {
      await page.goto("/" + locale + "/design-studio");
      for (const width of [560, 629, 630, 667, 812, 915]) {
        await page.setViewportSize({ width, height: 375 });
        await expect(page.locator(".ds-canvas")).toHaveAttribute("data-mobile", "true");
        const actions = page.locator(".ds-workflow-actions");
        await expect(actions).toBeInViewport({ ratio: 1 });
        const bounds = (await actions.boundingBox())!;
        const steps = page.locator(".ds-steps");
        await expect(steps).toBeInViewport({ ratio: 1 });
        const stage = (await steps.boundingBox())!;
        if (locale === "ar") expect(stage.x).toBeGreaterThanOrEqual(bounds.x + bounds.width);
        else expect(bounds.x).toBeGreaterThanOrEqual(stage.x + stage.width);
        await expect(page.locator(".ds-steps li")).toHaveCount(3);
        for (const button of await actions.locator("button").all()) {
          expect(
            await button.evaluate((el) => {
              const r = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
              );
            }),
          ).toBe(true);
        }
      }
    });
});
