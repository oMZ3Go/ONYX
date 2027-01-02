import { test, expect, type Page } from "./browser-test";
import { editSelection, openTool, showLayers } from "./studio-panels";
import { selectMobileTab, setStudioTheme } from "./studio-controls";
import { desktopLayoutKey } from "../src/modules/design-studio/desktop-layout";

async function start(page: Page, locale = "en") {
  await page.goto("/" + locale + "/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  await openTool(page, "artwork");
}

test("placement, insertion and layer commands never impersonate a request to edit", async ({
  page,
}) => {
  await start(page);
  const add = page.locator(".ds-library-add");
  const rows = page.locator(".ds-editor-layer");
  const form = page.locator(".ds-transform-controls");
  const studio = page.locator(".ds-page");
  await add.nth(0).click();
  await expect(rows).toHaveCount(1);
  await expect(form).toHaveCount(0);
  const hit = page.locator(".ds-garments .ds-object-hit");
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").nth(1).click();
  await expect(page.locator(".ds-placement")).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  await expect(studio).toHaveAttribute("data-undo-count", "1");
  await page.locator(".ds-placement-proof").click();
  await expect(page.locator(".ds-image-preview:modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-image-preview:modal")).toHaveCount(0);
  await page.locator(".ds-placement .ds-add-reference").click();
  await expect(rows).toHaveCount(2);
  await expect(form).toHaveCount(0);
  const separators = await rows.evaluateAll((items) =>
    items.map((el) => {
      const style = getComputedStyle(el, "::before");
      return [
        style.content !== "none",
        style.height,
        parseFloat(style.insetInlineStart),
        parseFloat(style.insetInlineEnd),
      ];
    }),
  );
  expect(separators[0]?.[0]).toBe(false);
  expect(separators[1]?.slice(0, 2)).toEqual([true, "1px"]);
  expect(separators[1]?.[2]).toBeGreaterThan(0);
  expect(separators[1]?.[2]).toBe(separators[1]?.[3]);
  const top = rows.first(),
    bottom = rows.last();
  const lock = bottom.locator(".ds-layer-button").nth(0);
  const visibility = bottom.locator(".ds-layer-button").nth(1);
  for (const action of [lock, lock, visibility, visibility]) {
    await action.click();
    await expect(top.getByRole("checkbox")).toBeChecked();
    await expect(bottom.getByRole("checkbox")).not.toBeChecked();
    await expect(form).toHaveCount(0);
  }
  await bottom.getByRole("checkbox").check();
  await expect(rows.locator("input:checked")).toHaveCount(2);
  await expect(form).toHaveCount(0);
  await top.getByRole("checkbox").uncheck();
  await bottom.locator(".ds-layer-grip").focus();
  await page.keyboard.press("Control+d");
  await expect(rows).toHaveCount(3);
  await expect(form).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(rows).toHaveCount(2);
  await page.keyboard.press("Control+Shift+z");
  await expect(rows).toHaveCount(3);
  await expect(form).toHaveCount(0);
  await bottom.locator(".ds-layer-thumbnail").click();
  await expect(bottom.getByRole("checkbox")).toBeChecked();
  await expect(form).toHaveCount(0);
  await top.click({ position: { x: 2, y: 4 } });
  await expect(top.getByRole("checkbox")).toBeChecked();
  await expect(form).toHaveCount(0);
  await bottom.locator(".ds-layer-name").press("Enter");
  await expect(bottom.getByRole("checkbox")).toBeChecked();
  await expect(form).toHaveCount(0);
  await page.locator(".ds-layer-edit").press("Enter");
  await expect(form).toBeVisible();
  await showLayers(page);
  await hit.filter({ visible: true }).last().click();
  await expect(form).toHaveCount(0);
  await expect(hit.filter({ visible: true }).last()).toHaveAttribute("aria-pressed", "true");
  await editSelection(page);
  await expect(form).toBeVisible();
  await showLayers(page);
  await hit.filter({ visible: true }).last().click();
  await expect(form).toHaveCount(0);
  await expect(hit.filter({ visible: true }).last()).toHaveAttribute("aria-pressed", "true");
  await editSelection(page);
  await expect(form).toBeVisible();
});

test.describe("touch layer activation", () => {
  test.use({ hasTouch: true, reducedMotion: "reduce" });
  test("a touch selection stays on Layers until the edit icon is tapped", async ({ page }) => {
    await start(page, "ar");
    await page.locator(".ds-library-add").first().click();
    await page.setViewportSize({ width: 390, height: 844 });
    await selectMobileTab(page, "layers");
    const sheet = page.locator("#ds-mobile-tools");
    const row = page.locator(".ds-editor-layer:visible");
    await row.locator(".ds-layer-button").first().tap();
    await expect(sheet).toHaveAttribute("data-tab", "layers");
    await expect(row).toHaveAttribute("data-locked", "true");
    await row.locator(".ds-layer-thumbnail").tap();
    await expect(sheet).toHaveAttribute("data-tab", "layers");
    await expect(row.getByRole("checkbox")).toBeChecked();
    await expect(page.locator(".ds-layer-edit:visible")).toHaveCount(0);
    await row.locator(".ds-layer-button").first().tap();
    await expect(row).toHaveAttribute("data-locked", "false");
    await page.locator(".ds-layer-edit:visible").tap();
    await expect(sheet).toHaveAttribute("data-tab", "properties");
    await expect(page.locator(".ds-transform-controls")).toBeVisible();
    await expect(page.locator(".ds-element-actions button").first()).toBeEnabled();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "3");
  });
});

for (const [preset, theme, locale, dpr] of [
  ["stacked", "main", "en", 1],
  ["adjacent", "light", "ar", 1],
  ["split", "dark", "en", 2],
] as const) {
  test.describe(preset + " · " + theme, () => {
    test.use({
      viewport: { width: 1024, height: 640 },
      deviceScaleFactor: dpr,
      reducedMotion: "reduce",
    });
    test("the action dock spans the panel and leaves the final control exposed", async ({
      page,
    }) => {
      await page.addInitScript(
        ({ key, preset }) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              version: 3,
              preset,
              side: "left",
              first: "library",
              widths: { library: 260, layers: 260 },
              stackWidth: 260,
              collapsed: { library: false, layers: false },
              split: 0.5,
            }),
          ),
        { key: desktopLayoutKey, preset },
      );
      await start(page, locale);
      await setStudioTheme(page, theme);
      await page.locator(".ds-library-add").first().click();
      await editSelection(page);
      const panel = page.locator('[data-panel="layers"]');
      const body = panel.locator(".ds-panel-body");
      const bar = panel.locator(".ds-element-actions");
      await expect(bar).toBeVisible();
      const before = (await bar.boundingBox())!;
      await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      const host = (await panel.boundingBox())!;
      const after = (await bar.boundingBox())!;
      expect(after).toEqual(before);
      expect(after.x).toBeCloseTo(host.x, 1);
      expect(after.width).toBeCloseTo(host.width, 1);
      expect(after.y + after.height).toBeCloseTo(host.y + host.height, 1);
      for (const corner of ["border-bottom-left-radius", "border-bottom-right-radius"]) {
        const radius = await panel.evaluate(
          (el, corner) => getComputedStyle(el).getPropertyValue(corner),
          corner,
        );
        expect(parseFloat(radius)).toBeGreaterThan(0);
        await expect(bar).toHaveCSS(corner, radius);
      }
      const last = body.locator(".ds-transform-controls");
      await expect
        .poll(async () => {
          const r = (await last.boundingBox())!;
          return r.y + r.height;
        })
        .toBeLessThanOrEqual(after.y);
      const controls = bar.locator("button:visible");
      const count = await controls.count();
      expect(count).toBe(6);
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport({ ratio: 0.99 });
        expect(
          await control.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }),
        ).toBe(true);
      }
    });
  });
}
