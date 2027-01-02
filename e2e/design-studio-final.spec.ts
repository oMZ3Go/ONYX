import { openTool } from "./studio-panels";
import {
  confirmStudioSettings,
  setStudioView,
  selectMobileTab,
  setStudioTheme,
} from "./studio-controls";
import { mkdir } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

test.use({ hasTouch: true });
const shots = ".cache/phase-03/final";
async function settled(page: Page) {
  await studioImagesReady(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
}
async function capture(page: Page, name: string) {
  await settled(page);
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png` });
}
async function bounds(page: Page) {
  expect(
    await page.evaluate(() =>
      Math.max(
        document.documentElement.scrollWidth - innerWidth,
        document.documentElement.scrollHeight - innerHeight,
      ),
    ),
  ).toBeLessThanOrEqual(1);
  const panel = (await page.locator("#ds-mobile-tools").count())
    ? await page.locator("#ds-mobile-tools").boundingBox()
    : null;
  if (panel) {
    const selector =
      (await page.locator("#ds-mobile-tools").getAttribute("data-fullscreen")) === "true"
        ? ".ds-page"
        : ".ds-layout";
    const main = await page.locator(selector).boundingBox();
    expect(panel.x).toBeGreaterThanOrEqual(main!.x);
    expect(panel.y).toBeGreaterThanOrEqual(main!.y);
    expect(panel.x + panel.width).toBeLessThanOrEqual(main!.x + main!.width + 1);
    expect(panel.y + panel.height).toBeLessThanOrEqual(main!.y + main!.height + 1);
  }
}
async function drag(page: Page, selector: string, dx: number, dy: number) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + dx, box!.y + box!.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: continuous garment under panels, toolbar groups and accessible stacked split`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/design-studio`);
    await settled(page);
    for (const zoom of [150, 200, 300]) {
      while (Number(await page.locator(".ds-viewport").getAttribute("data-zoom")) < zoom)
        await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
      // Zoom can promote the decoded preview to a new original image element.
      // Read both live rectangles in one browser task during that handoff.
      const overhang = await page.locator(".ds-viewport").evaluate((viewport) => {
        const garment = viewport.querySelector(".ds-garment img");
        if (!garment) throw new Error("The garment image is missing during zoom");
        const image = garment.getBoundingClientRect();
        const camera = viewport.getBoundingClientRect();
        return { left: camera.left - image.left, right: image.right - camera.right };
      });
      expect(overhang.left).toBeGreaterThan(0);
      expect(overhang.right).toBeGreaterThan(0);
      await expect(page.locator(".ds-viewport")).toHaveCSS("overflow", "visible");
      await expect(page.locator(".ds-layout")).toHaveCSS("overflow", "visible");
      await expect(page.locator(".ds-page")).toHaveCSS("overflow", "clip");
      await expect(page.locator(".ds-garment img")).toHaveCount(1);
      await expect(page.locator(".ds-garment img")).toHaveCSS("filter", "none");
      expect(
        await page
          .locator(".ds-library-host")
          .evaluate((el) => getComputedStyle(el).backdropFilter),
      ).toBe(
        ({ low: "none", balanced: "blur(5px)", high: "blur(14px)" } as Record<string, string>)[
          (await page.locator(".ds-page").getAttribute("data-performance"))!
        ],
      );
      // Real pointer hits on panels must win over the garment underneath.
      await openTool(page, "text");
      await openTool(page, "artwork");
      await capture(page, `${locale}-overlap-${zoom}`);
    }
    await setStudioTheme(page, "light");
    await capture(page, `${locale}-overlap-light`);
    await page.locator("#ds-arrange-workspace").click();
    await page.locator('[data-choice="stacked"]').click();
    await confirmStudioSettings(page);
    await settled(page);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
    const split = page.getByRole("separator", { name: copy.resizeSplit, exact: true });
    const initial = Number(await split.getAttribute("aria-valuenow"));
    await drag(page, ".ds-inspector-divider", 0, -80);
    await expect
      .poll(async () => Number(await split.getAttribute("aria-valuenow")))
      .toBeLessThan(initial);
    await split.focus();
    await page.keyboard.press("End");
    await expect
      .poll(async () => split.getAttribute("aria-valuenow"))
      .toBe(await split.getAttribute("aria-valuemax"));
    await page.keyboard.press("Home");
    await expect
      .poll(async () => split.getAttribute("aria-valuenow"))
      .toBe(await split.getAttribute("aria-valuemin"));
    await page.keyboard.press("ArrowDown");
    const ratio = await split.getAttribute("aria-valuenow");
    await page.locator("#ds-desktop-inspector").click();
    await page.locator("#ds-desktop-inspector").click();
    await expect(split).toHaveAttribute("aria-valuenow", ratio!);
    await capture(page, `${locale}-inspector-split`);
    await expect(page.locator(".ds-camera-controls .ds-fit")).toBeVisible();
    await expect(page.locator(".ds-canvas-tools .ds-hand")).toBeVisible();
    await expect(page.locator(".ds-workspace-actions .ds-history button").first()).toBeDisabled();
    expect((await page.locator("#ds-workflow-note").boundingBox())!.height).toBeLessThanOrEqual(1);
    await expect(page.locator(".ds-save")).toBeEnabled();
    await expect(page.locator(".ds-continue")).toBeEnabled();
    await expect(page.locator(".ds-continue")).toHaveAccessibleDescription(copy.workflow.review);
    await split.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    for (const width of [1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 768 });
      await page.locator(".ds-fit").click();
      await setStudioView(page, "both");
      await settled(page);
      const buttons = await page
        .locator(".ds-command-bank button:not([data-item])")
        .evaluateAll((els) =>
          els.map((el) => ({
            height: el.getBoundingClientRect().height,
            overflow: el.scrollWidth - el.clientWidth,
          })),
        );
      expect(new Set(buttons.map((b) => b.height)).size).toBe(1);
      expect(buttons.every((b) => b.overflow <= 1)).toBe(true);
      for (const selector of ["#ds-library-panel", "#ds-inspector-panel"]) {
        expect((await page.locator(selector).boundingBox())!.height).toBeGreaterThanOrEqual(139);
        await expect(page.locator(selector)).toHaveCSS("overflow-y", "auto");
      }
      await bounds(page);
      await capture(page, `${locale}-${width}-both`);
    }
  });
  test(`${locale}: bottom panel stays bounded through orientation changes and both upper destinations accept keyboard and touch`, async ({
    page,
  }) => {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/${locale}/design-studio`);
      await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
      const library = page.locator("#ds-toggle-library");
      const panel = page.locator(".ds-mobile-sheet");
      for (const section of ["text", "upload", "shapes", "saved", "artwork"] as const) {
        await library.press("Enter");
        const tab = page.locator(`#ds-toggle-library-menu [data-item="${section}"]`);
        await expect(tab).toBeVisible();
        await tab.evaluate(async (el) => {
          await Promise.allSettled(
            el
              .closest("[popover]")!
              .getAnimations()
              .map((animation) => animation.finished),
          );
        });
        const box = (await tab.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        await tab.tap();
        await expect(panel).toHaveAttribute("data-tab", section);
      }
      await settled(page);
      await bounds(page);
      await panel.locator(".ds-sheet-fullscreen").press("Enter");
      await expect(panel).toHaveAttribute("data-fullscreen", "true");
      await expect.poll(() => panel.boundingBox()).toEqual({ x: 0, y: 0, width, height });
      expect(
        await panel.locator(".ds-sheet-heading > button").evaluateAll((buttons) =>
          buttons.every((button) => {
            const r = button.getBoundingClientRect();
            return button.contains(
              document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
            );
          }),
        ),
      ).toBe(true);
      await capture(page, `${locale}-${width}-fullscreen-panel`);
      await page.setViewportSize({ width: 844, height: 390 });
      await settled(page);
      await bounds(page);
      await selectMobileTab(page, "layers");
      await expect(panel.locator(".ds-editor-layers")).toBeInViewport();
      await panel.locator(".ds-sheet-fullscreen").tap();
      await expect(panel).toHaveAttribute("data-fullscreen", "false");
      await page.setViewportSize({ width, height });
      await settled(page);
      await bounds(page);
      await capture(page, `${locale}-${width}-layers`);
      await panel.locator(".ds-sheet-close").tap();
      await expect(panel).toBeHidden();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    }
  });
}
