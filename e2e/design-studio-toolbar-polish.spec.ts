import { test, expect } from "./browser-test";
import { openTool } from "./studio-panels";
import {
  openStudioSettings,
  confirmStudioSettings,
  selectMobileTab,
  showEditingTools,
  setStudioTheme,
} from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;

  test(`${locale}: view shortcuts preserve camera zoom and selection commands leave the fitted stage fixed`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/design-studio`);
    const camera = page.locator(".ds-viewport");
    const menu = page.locator("#ds-view-menu");
    const popup = page.locator("#ds-view-menu-menu");
    await expect(camera).toHaveAttribute("data-max-zoom", /\d+/);
    await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
    const zoom = await camera.getAttribute("data-zoom");
    expect(Number(zoom)).toBeGreaterThan(100);
    await menu.press("ArrowDown");
    await expect(popup.getByRole("menuitemradio")).toHaveCount(4);
    await expect(popup.getByRole("menuitemradio", { name: "3D" })).toBeEnabled();
    await page.keyboard.press("End");
    await expect(popup.locator("[data-item='3d']")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(popup.locator("[data-item=both]")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeFocused();
    await expect(camera).toHaveAttribute("data-zoom", zoom!);
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "both");
    await menu.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "back");
    await page.locator(".ds-fit").click();
    await expect(camera).toHaveAttribute("data-zoom", "100");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    await openTool(page, "artwork");
    const stage = page.locator(".ds-stage");
    const canvas = page.locator(".ds-canvas");
    const tools = page.locator(".ds-context-toolbar");
    await expect(canvas).toHaveAttribute("data-context-edge", "right");
    const fitted = await stage.boundingBox();
    await page.locator(".ds-library-add").first().click();
    await expect(tools).toBeVisible();
    expect(await stage.boundingBox()).toEqual(fitted);
    expect((await tools.boundingBox())!.x).toBeGreaterThanOrEqual(fitted!.x + fitted!.width);
    const object = page.locator(".ds-object-hit");
    const transform = await object.getAttribute("data-transform");
    for (const layout of ["adjacent", "stacked"]) {
      await page.locator("#ds-arrange-workspace").click();
      await page.locator('[data-choice="' + layout + '"]').click();
      await confirmStudioSettings(page);
      await expect(canvas).toHaveAttribute("data-context-edge", "top");
      const bounds = (await tools.boundingBox())!;
      expect(bounds.y + bounds.height).toBeLessThanOrEqual((await stage.boundingBox())!.y);
      await expect(object).toHaveAttribute("data-transform", transform!);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    }
  });

  test(`${locale}: workspace controls preserve their state and geometry and show localized hints`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "light" : "dark");
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-max-zoom", /\d+/);

    const rail = page.locator(".ds-command-bank");
    const stage = page.locator(".ds-stage");
    const bar = page.locator(".ds-workspace-actions");
    const select = rail.locator(".ds-select-tool");
    const hand = rail.locator(".ds-hand");
    const snap = page.locator("#ds-arrange-dialog [data-setting=snap]");
    const smart = rail.locator(".ds-smart-toggle");
    const viewTools = rail.locator("#ds-view-menu");
    const front = page.locator("#ds-view-menu-menu [data-item=front]");
    const tooltip = page.getByRole("tooltip");
    const width = (el: Element) => el.getBoundingClientRect().width;

    await expect(stage).toHaveCSS("transform", "none");
    const before = await Promise.all([
      rail.evaluate(width),
      stage.boundingBox(),
      bar.boundingBox(),
    ]);
    await openStudioSettings(page);
    await page.locator("[data-setting=grid]").click();
    await expect(snap).toBeVisible();
    expect(
      await Promise.all([rail.evaluate(width), stage.boundingBox(), bar.boundingBox()]),
    ).toEqual(before);
    const snapState = (await snap.getAttribute("aria-pressed")) === "true" ? "false" : "true";
    const smartState = (await smart.getAttribute("aria-pressed")) === "true" ? "false" : "true";
    await snap.click();
    await expect(snap).toHaveAttribute("aria-pressed", snapState);
    await confirmStudioSettings(page);
    await smart.click();
    await expect(smart).toHaveAttribute("aria-pressed", smartState);

    await hand.click();
    await expect(hand).toHaveAttribute("aria-pressed", "true");
    await expect(select).toHaveAttribute("aria-pressed", "false");
    await openStudioSettings(page);
    await expect(snap).toHaveAttribute("aria-pressed", snapState);
    await expect(smart).toHaveAttribute("aria-pressed", smartState);
    await confirmStudioSettings(page);
    await page.mouse.move(2, 2);
    await expect(hand).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect((await rail.boundingBox())!.x).toBeLessThan((await stage.boundingBox())!.x);
    expect((await viewTools.boundingBox())!.x).toBe((await hand.boundingBox())!.x);

    await select.focus();
    await page.keyboard.press("Tab");
    await expect(hand).toBeFocused();
    await expect(hand).toHaveCSS("outline-style", "solid");
    await expect(tooltip).toContainText(copy.hand);
    const editTip = (await tooltip.boundingBox())!;
    const handBox = (await hand.boundingBox())!;
    expect(editTip.x).toBeGreaterThan(handBox.x + handBox.width);
    await page.keyboard.press("Escape");
    await expect(tooltip).toHaveCount(0);

    const barBox = await bar.boundingBox();
    await expect(bar.locator("output")).toHaveText("100%");
    await bar.getByRole("button", { name: copy.workspace.zoomOut, exact: true }).click();
    await expect(bar.locator("output")).toHaveText("75%");
    expect(await bar.boundingBox()).toEqual(barBox);

    await viewTools.hover();
    await expect(tooltip).toContainText(copy.workspace.view);
    const viewTip = (await tooltip.boundingBox())!;
    expect(viewTip.x).toBeGreaterThan((await viewTools.boundingBox())!.x + handBox.width);
    const indicator = () =>
      smart.evaluate((el) => ({
        low: el.closest(".ds-page")?.getAttribute("data-performance") === "low",
        duration: parseFloat(getComputedStyle(el, "::after").transitionDuration),
      }));
    const { low, duration } = await indicator();
    if (low) expect(duration).toBeCloseTo(0.07);
    else expect(duration).toBeGreaterThanOrEqual(0.18);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await indicator()).duration).toBe(0);
    await viewTools.click();
    await expect(front).toHaveAccessibleName(copy.workspace.front);
    await front.click();
    await expect(front).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "front");
  });

  test(`${locale}: the rail targets keep their centers through hover, panel resizing and fullscreen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/design-studio`);
    const canvas = page.locator(".ds-canvas");
    const splitter = page.locator(".ds-panel-resizer:visible").first();
    const geometry = () =>
      canvas.evaluate((surface) => {
        const bounds = (selector: string) =>
          surface.querySelector(selector)!.getBoundingClientRect();
        const stage = bounds(".ds-stage");
        const edit = bounds(".ds-command-bank");
        const view = bounds("#ds-view-menu");
        const bar = bounds(".ds-workspace-actions");
        const centerX = (box: DOMRect) => box.x + box.width / 2;
        const centerY = (box: DOMRect) => box.y + box.height / 2;
        const targets = Array.from(
          surface.querySelectorAll(".ds-command-bank button:not([data-item])"),
        ).map((button) => {
          const box = button.getBoundingClientRect();
          const icon = button.querySelector("svg")!.getBoundingClientRect();
          return {
            size: [box.width, box.height],
            offset: [
              Math.abs(centerX(box) - centerX(icon)),
              Math.abs(centerY(box) - centerY(icon)),
            ],
            hit: button.contains(document.elementFromPoint(centerX(box), centerY(box))),
          };
        });
        const views = Array.from(
          surface.querySelectorAll(".ds-command-bank button:not([data-item])"),
          (b) => b.getBoundingClientRect(),
        );
        return {
          width: stage.width,
          sides: edit.right <= stage.left && view.right <= stage.left,
          alignment: [
            Math.abs(centerY(edit) - centerY(stage)),
            Math.abs(centerX(view) - centerX(edit)),
            Math.abs(centerX(bar) - centerX(stage)),
          ],
          gaps: [views[1]!.top - views[0]!.bottom, views[2]!.top - views[1]!.bottom],
          targets,
        };
      });
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-max-zoom", /\d+/);
    for (const action of ["initial", "resized", "fullscreen"] as const) {
      if (action === "resized") await splitter.press("End");
      if (action === "fullscreen") await page.locator("#ds-fullscreen").click();
      const hand = canvas.locator(".ds-hand");
      await page.mouse.move(2, 2);
      // Wait for the responsive panel transition to settle before measuring hover.
      await hand.hover({ trial: true });
      await expect.poll(async () => (await geometry()).alignment.every((n) => n < 1)).toBe(true);
      const state = await geometry();
      expect(state.sides).toBe(true);
      expect(state.gaps[0]).toBe(state.gaps[1]);
      expect(state.targets).toHaveLength(5);
      for (const target of state.targets) {
        expect(target.size).toEqual([44, 44]);
        expect(Math.max(...target.offset)).toBeLessThan(1);
        expect(target.hit).toBe(true);
      }
      const original = await hand.boundingBox();
      await hand.hover();
      expect(await hand.boundingBox()).toEqual(original);
      expect((await geometry()).targets.every((target) => Math.max(...target.offset) < 1)).toBe(
        true,
      );
    }
    await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", "0");
  });
}

test("low effects preserve an inspected camera and reopen fitted after a 200% pan", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  const studio = page.locator(".ds-page");
  await expect(studio).toHaveAttribute("data-performance-mode", "auto");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  for (let step = 0; step < 4; step++)
    await page.getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true }).click();
  const camera = page.locator(".ds-viewport");
  await expect(camera).toHaveAttribute("data-zoom", "200");
  const artwork = page.locator(".ds-object-hit");
  const placement = await artwork.getAttribute("data-transform");
  const source = await page.locator(".ds-garment img").getAttribute("src");
  await page.locator(".ds-hand").click();
  const box = (await camera.boundingBox())!;
  const x = Math.round(box.x + box.width / 2),
    y = Math.round(box.y + box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 54, y + 33, { steps: 4 });
  await page.mouse.up();
  await expect(camera).toHaveAttribute("data-pan-x", "54");
  await expect(camera).toHaveAttribute("data-pan-y", "33");
  await openStudioSettings(page);
  await page.locator('input[name="ds-performance"][value="low"]').check();
  await confirmStudioSettings(page);
  await expect(studio).toHaveAttribute("data-performance", "low");
  await expect(camera).toHaveAttribute("data-zoom", "200");
  await expect(camera).toHaveAttribute("data-pan-x", "54");
  await expect(camera).toHaveAttribute("data-pan-y", "33");
  // Hand mode removes hit targets while the design remains painted.
  await expect(page.locator(".ds-artwork-render canvas")).toBeVisible();
  await page.locator(".ds-select-tool").click();
  await expect(artwork).toHaveAttribute("data-transform", placement!);
  await expect(page.locator(".ds-garment img")).toHaveAttribute("src", source!);
  await expect(studio).toHaveAttribute("data-undo-count", "1");
  await page.reload();
  await expect(studio).toHaveAttribute("data-performance-mode", "low");
  await expect(camera).toHaveAttribute("data-zoom", "100");
  await expect(camera).toHaveAttribute("data-pan-x", "0");
  await expect(camera).toHaveAttribute("data-pan-y", "0");
  await openStudioSettings(page);
  await expect(page.locator("#ds-arrange-dialog")).toHaveCSS("backdrop-filter", "none");
  await expect(page.locator('input[name="ds-performance"][value="low"]')).toBeChecked();
  await confirmStudioSettings(page);
  await expect(camera).toBeVisible();
});

test.describe("phone editing rails", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("docked Text keeps the hood toggle and seven direct controls and independent Tools settings", async ({
    page,
  }) => {
    await page.goto("/en/design-studio");
    await selectMobileTab(page, "text");
    const bar = page.locator(".ds-mobile-commands");
    const toggle = bar.locator(".ds-mode-toggle");
    await expect(bar.locator("button:visible")).toHaveCount(8);
    await expect(page.locator(".ds-editing-rail")).toHaveCount(0);
    await expect(toggle).toHaveAttribute("data-mode", "select");
    await toggle.tap();
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-hand", "true");
    await showEditingTools(page);
    const menu = page.locator("#ds-tools-menu-menu");
    const grid = menu.locator('[data-item="grid"]'),
      smart = menu.locator('[data-item="smart"]');
    await grid.tap();
    await expect(menu.locator('[data-item="snap"]')).toBeInViewport();
    await smart.tap();
    await expect(smart).toHaveAttribute("aria-checked", "true");
    await expect(grid).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await toggle.tap();
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-hand", "false");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });
});
for (const locale of ["en", "ar"] as const) {
  test.describe(`${locale} selected artwork tools`, () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
    test("right-hand actions preserve camera and apply one history command per document edit", async ({
      page,
    }) => {
      const copy = { en, ar }[locale].designStudio;
      await page.goto(`/${locale}/design-studio`);
      const rail = page.locator('.ds-context-toolbar[data-mobile="true"]');
      const root = page.locator(".ds-page");
      const hit = page.locator(".ds-garments .ds-object-hit");
      await expect(rail).toHaveCount(0);
      await selectMobileTab(page, "artwork");
      await page.locator(".ds-library-add").first().tap();
      await expect(page.locator(".ds-sheet-close")).toBeHidden();
      await expect(rail).toHaveCount(1);
      const transform = await hit.getAttribute("data-transform");
      const camera = () =>
        page
          .locator(".ds-viewport")
          .evaluate((el) => [
            el.getAttribute("data-zoom"),
            el.getAttribute("data-pan-x"),
            el.getAttribute("data-pan-y"),
          ]);
      const position = await camera();
      await rail.getByRole("button", { name: copy.workspace.moreActions }).tap();
      await expect(page.locator("#ds-object-more-menu")).toBeVisible();
      await expect(root).toHaveAttribute("data-undo-count", "1");
      expect(await hit.getAttribute("data-transform")).toBe(transform);
      await page.getByRole("menuitem", { name: copy.elementPanel.flipX, exact: true }).tap();
      await expect(root).toHaveAttribute("data-undo-count", "2");
      expect(JSON.parse((await hit.getAttribute("data-transform"))!).flipX).toBe(true);
      await expect(page.locator("#ds-object-more-menu")).toBeHidden();
      await rail.getByRole("button", { name: copy.editor.duplicate, exact: true }).tap();
      await expect(hit).toHaveCount(2);
      await expect(root).toHaveAttribute("data-undo-count", "3");
      await rail.locator('[data-action="duplicate"]').tap();
      const id = await hit.last().getAttribute("data-object-id");
      const stage = await page.locator(".ds-stage").boundingBox();
      const bounds = await rail.boundingBox();
      expect(Math.abs(bounds!.x + bounds!.width - (stage!.x + stage!.width))).toBeLessThan(1);
      const selection = await page.locator(".ds-selection-box").boundingBox();
      expect(bounds!.x).toBeGreaterThan(selection!.x + selection!.width);
      await rail.locator("#ds-object-more").tap();
      await page.locator('#ds-object-more-menu [data-item="toBack"]').tap();
      await expect(hit.first()).toHaveAttribute("data-object-id", id!);
      await rail.locator('[data-action="toFront"]').tap();
      await expect(hit.last()).toHaveAttribute("data-object-id", id!);
      await rail.locator('[data-action="delete"]').tap();
      await expect(hit).toHaveCount(2);
      await expect(root).toHaveAttribute("data-undo-count", "7");
      // The copies overlap. Tapping the upper copy selects the remaining duplicate.
      await hit.last().tap();
      await rail.getByRole("button", { name: copy.editor.delete, exact: true }).tap();
      await expect(hit).toHaveCount(1);
      await expect(root).toHaveAttribute("data-undo-count", "8");
      await expect(rail).toHaveCount(0);
      expect(await camera()).toEqual(position);
      await hit.tap();
      await expect(rail).toHaveCount(1);
      const point = await page.locator(".ds-viewport").evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + 3, y: r.y + 3 };
      });
      await page.touchscreen.tap(point.x, point.y);
      await expect(rail).toHaveCount(0);
      await expect(root).toHaveAttribute("data-undo-count", "8");
      await expect(page.locator("#ds-view-menu")).toHaveAccessibleName(
        copy.workspace.view + " · " + copy.workspace.back,
      );
      await hit.tap();
      await selectMobileTab(page, "properties");
      const centerX = page.getByRole("spinbutton", { name: copy.editor.centerX, exact: true });
      await centerX.fill("1540");
      await centerX.press("Enter");
      await page.locator(".ds-sheet-close").tap();
      await expect(rail).toBeInViewport({ ratio: 1 });
      // The selected object now occupies the same physical right lane as the rail.
      // All eight transform grips and the rotation control must remain accessible.
      const handles = page.locator(".ds-transform-handle");
      await expect(handles).toHaveCount(9);
      await expect
        .poll(() =>
          handles.evaluateAll((buttons) => {
            const rail = document.querySelector(".ds-context-toolbar")!.getBoundingClientRect();
            return buttons.every((button) => {
              const grip = button.getBoundingClientRect();
              return (
                grip.right <= rail.left ||
                grip.left >= rail.right ||
                grip.top >= rail.bottom ||
                grip.bottom <= rail.top
              );
            });
          }),
        )
        .toBe(true);
      expect(await camera()).toEqual(position);
    });
  });
}
