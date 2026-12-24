import { switchLanguage } from "./studio-panels";
import { sheetSizes } from "../src/modules/design-studio/panel-layout";
import { mkdir, writeFile } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import { selectMobileTab, setStudioView, setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const shots = ".cache/phase-03/foundations";
test.use({ hasTouch: true });
async function settle(page: Page) {
  await studioImagesReady(page);
  await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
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
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png` });
}

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: every legacy dock opens a single bottom sheet without changing desktop preferences`, async ({
    page,
  }) => {
    const preferences = {
      library: 370,
      inspector: 292,
      split: 0.61,
      size: "medium",
      mobileWidth: 350,
    };
    for (const [width, height, dock] of [
      [320, 568, "left"],
      [390, 844, "right"],
      [667, 375, "top"],
      [844, 390, "floating"],
      [768, 1024, "bottom"],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/${locale}/design-studio`);
      const legacy = JSON.stringify({ ...preferences, dock });
      await page.evaluate(
        (legacy) => localStorage.setItem("onyx-studio-panels-v1", legacy),
        legacy,
      );
      await page.reload();
      const tools = page.locator(".ds-upper-panels");
      await expect(tools.getByRole("button")).toHaveCount(2);
      await expect(
        page.locator(
          "#ds-arrange-workspace,.ds-sheet-position,.ds-canvas-bottom .ds-panel-toggles",
        ),
      ).toHaveCount(0);
      await selectMobileTab(page, "artwork");
      const sheet = page.locator("#ds-mobile-tools");
      await expect(sheet.locator(".ds-sheet-pin")).toHaveAttribute("aria-pressed", "false");
      await expect(sheet).toHaveAttribute("data-fullscreen", "false");
      const layout = await page.locator(".ds-layout").evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          height: el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
          chosen: parseFloat(style.getPropertyValue("--ds-sheet-height")),
        };
      });
      expect(Math.abs(layout.chosen - sheetSizes(height, layout.height).medium)).toBeLessThan(1);
      await settle(page);
      const canvas = (await page.locator(".ds-center").boundingBox())!;
      const box = (await sheet.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
      expect(canvas.height).toBeGreaterThanOrEqual(115);
      expect(box.width).toBeGreaterThan(width * 0.9);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => localStorage.getItem("onyx-studio-panels-v1"))).toBe(legacy);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
      await capture(page, `${locale}-migrated-${dock}`);
    }
  });
  test(`${locale}: Top Bar appearance and distinct view controls reclaim preview space`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const measurements = [];
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      await page.context().clearCookies();
      await page.goto(`/${locale}/design-studio`);
      await settle(page);
      await expect(
        page.locator(".ds-canvas .ds-background-control, .ds-canvas .ds-appearance-controls"),
      ).toHaveCount(0);
      await expect(page.locator(".ds-header .ds-appearance-toggle")).toBeVisible();
      await expect(page.locator(".ds-header")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      expect(
        await page
          .locator(".ds-header")
          .evaluate((el) => getComputedStyle(el, "::before").backgroundImage),
      ).toContain("linear-gradient");
      await expect(page.locator(".ds-header")).toHaveCSS("backdrop-filter", "none");
      const geometry = await page.evaluate(() => {
        const controls = [
          ...document.querySelectorAll<HTMLElement>(
            ".ds-header a, #ds-language, .ds-appearance-toggle, .ds-header h1, .ds-save-status",
          ),
        ]
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            const b = el.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
          });
        const viewport = document.querySelector(".ds-viewport")!.getBoundingClientRect();
        return {
          controls,
          header: document.querySelector(".ds-header")!.getBoundingClientRect().height,
          viewport: viewport.height,
          railWidth: document.querySelector(".ds-command-bank")?.getBoundingClientRect().width ?? 0,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      if (width! < 1000) expect(geometry.railWidth).toBe(0);
      else expect(geometry.railWidth).toBeGreaterThanOrEqual(44);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      if (width! < 700) expect(geometry.header).toBeLessThanOrEqual(60);
      if (width === 320) expect(geometry.viewport).toBeGreaterThanOrEqual(240);
      for (const [i, a] of geometry.controls.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w).toBeLessThanOrEqual(width!);
        for (const b of geometry.controls.slice(i + 1))
          expect(
            Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 &&
              Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1,
          ).toBe(false);
      }
      measurements.push({ width, height, ...geometry });
      const paths = new Set<string | null>();
      for (const face of ["both", "front", "back"] as const) {
        await setStudioView(page, face);
        paths.add(
          await page.locator("#ds-view-menu [data-view-icon] path").first().getAttribute("d"),
        );
      }
      expect(paths.size).toBe(3);
      await capture(page, `${locale}-${width}-main-back`);
      const toggle = page.locator(".ds-appearance-toggle");
      await expect(toggle).toHaveCount(1);
      await expect(toggle).toHaveAccessibleName(
        copy.navigation.appearance + " · " + copy.navigation.main,
      );
      await expect(toggle.locator("svg")).toHaveAttribute("data-theme-icon", "palette");
      expect(await toggle.getAttribute("aria-pressed")).toBeNull();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      const previewState = () =>
        page.evaluate(() => {
          const viewport = document.querySelector(".ds-viewport")!;
          return {
            zoom: viewport.getAttribute("data-zoom"),
            x: viewport.getAttribute("data-pan-x"),
            y: viewport.getAttribute("data-pan-y"),
            view: document.querySelector(".ds-garments")!.getAttribute("data-view"),
            source: document.querySelector(".ds-garments img")!.getAttribute("src"),
          };
        });
      const before = await previewState();
      await setStudioTheme(page, "light");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "light");
      await expect(toggle).toHaveAccessibleName(
        copy.navigation.appearance + " · " + copy.navigation.light,
      );
      await expect(toggle.locator("svg")).toHaveAttribute("data-theme-icon", "sun");
      expect(await previewState()).toEqual(before);
      await expect(page.locator("#ds-appearance-menu")).toBeHidden();
      await setStudioTheme(page, "dark");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "dark");
      await expect(toggle).toHaveAccessibleName(
        copy.navigation.appearance + " · " + copy.navigation.dark,
      );
      await toggle.focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "light");
      await expect(toggle).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "dark");
      await expect(toggle).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator("#ds-language").first()).toBeFocused();
      await setStudioTheme(page, "light");
      await settle(page);
      await capture(page, `${locale}-${width}-light-topbar`);
      for (const view of ["front", "both"] as const) {
        await setStudioView(page, view);
        await settle(page);
        await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", view);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "light");
        const buttons = await page.locator("#ds-view-menu").evaluateAll((els) =>
          els.map((el) => {
            const b = el.getBoundingClientRect(),
              icon = el.querySelector("svg")!.getBoundingClientRect();
            return {
              height: b.height,
              x: b.x,
              y: b.y,
              width: b.width,
              icon: icon.height,
              name: el.getAttribute("aria-label"),
            };
          }),
        );
        for (const [index, b] of buttons.entries()) {
          expect(b.height).toBeGreaterThanOrEqual(44);
          expect(b.x).toBe(buttons[0]!.x);
          if (index) expect(b.y).toBeGreaterThanOrEqual(buttons[index - 1]!.y + 44);
          expect(b.icon).toBe(width! < 1000 ? 19 : 20);
          expect(b.name).toBeTruthy();
        }
        await capture(page, `${locale}-${width}-light-${view}`);
      }
      await expect(page.locator(".ds-save-status")).toContainText(copy.notSaved);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator(".ds-appearance-toggle").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator(".ds-appearance-toggle svg")).toHaveCSS("animation-name", "none");
    await expect(page.locator(".ds-environment-dark")).toHaveCSS("transition-duration", "0s");
    await writeFile(
      `${shots}/${locale}-preview-measurements.json`,
      JSON.stringify(measurements, null, 2),
    );
  });
  test(`${locale}: changing language preserves panel fullscreen, theme and desktop layout`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-sheet-fullscreen").tap();
    await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("data-fullscreen", "true");
    const prefs = await page.evaluate(() => localStorage.getItem("onyx-studio-sheet-fullscreen"));
    expect(prefs).toBe("true");
    await page.locator(".ds-sheet-close").tap();
    await setStudioTheme(page, "light");
    const other = locale === "ar" ? "en" : "ar";
    await switchLanguage(page);
    await expect(page).toHaveURL(new RegExp(`/${other}/design-studio$`));
    await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "light");
    await selectMobileTab(page, "properties");
    await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("data-fullscreen", "true");
    expect(await page.evaluate(() => localStorage.getItem("onyx-studio-sheet-fullscreen"))).toBe(
      prefs,
    );
    expect(await page.evaluate(() => localStorage.getItem("onyx-studio-panels-v1"))).toBeNull();
    await expect(page.locator(".ds-home-link")).toHaveAttribute("href", `/${other}`);
  });
}
