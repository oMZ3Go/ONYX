import { openTool } from "./studio-panels";
import {
  openStudioSettings,
  confirmStudioSettings,
  selectMobileTab,
  showEditingTools,
  setStudioView,
  setStudioTheme,
} from "./studio-controls";
import { mkdir, writeFile } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const captures = ".cache/phase-03/layout";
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
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await mkdir(captures, { recursive: true });
  await page.screenshot({ path: `${captures}/${name}.png`, animations: "allow" });
}
async function contained(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const element = document.querySelector<HTMLElement>(".ds-viewport")!;
        const viewport = element.getBoundingClientRect();
        const boxes = [...document.querySelectorAll(".ds-garment img")].map((image) =>
          image.getBoundingClientRect(),
        );
        // Fit still contains every garment. Inspection zoom intentionally clips
        // content; assert visibility and clipping at the workspace perimeter.
        if (
          Number(element.dataset.zoom) <= 100 &&
          Number(element.dataset.panX) === 0 &&
          Number(element.dataset.panY) === 0
        )
          return boxes.every(
            (b) =>
              b.width > 0 &&
              b.height > 0 &&
              b.left >= viewport.left - 1 &&
              b.right <= viewport.right + 1 &&
              b.top >= viewport.top - 1 &&
              b.bottom <= viewport.bottom + 1,
          );
        return (
          getComputedStyle(element).overflow === "visible" &&
          getComputedStyle(document.querySelector(".ds-layout")!).overflow === "visible" &&
          getComputedStyle(document.querySelector(".ds-page")!).overflow === "clip" &&
          boxes.some(
            (b) =>
              b.right > viewport.left &&
              b.left < viewport.right &&
              b.bottom > viewport.top &&
              b.top < viewport.bottom,
          )
        );
      }),
    )
    .toBe(true);
  expect(
    await page.evaluate(() =>
      Math.max(
        document.documentElement.scrollWidth - innerWidth,
        document.documentElement.scrollHeight - innerHeight,
      ),
    ),
  ).toBeLessThanOrEqual(1);
}
async function garment(page: Page) {
  return page
    .locator(".ds-garment img")
    .first()
    .evaluate((image: HTMLImageElement) => {
      const b = image.getBoundingClientRect();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width,
        right = 0,
        top = canvas.height,
        bottom = 0;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          if (pixels[(y * canvas.width + x) * 4 + 3]! < 16) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      return {
        image: { width: b.width, height: b.height },
        silhouette: {
          width: (b.width * (right - left + 1)) / canvas.width,
          height: (b.height * (bottom - top + 1)) / canvas.height,
        },
      };
    });
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: independent desktop and tablet panels preserve content and release width`, async ({
    page,
  }) => {
    for (const width of [1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: width === 1024 ? 768 : 900 });
      await page.goto(`/${locale}/design-studio`);
      await settled(page);
      await capture(page, `${locale}-${width}-both-panels`);
      const before = await page.locator(".ds-center").boundingBox();
      await openTool(page, "text");
      await page.locator("#ds-desktop-library").click();
      await settled(page);
      expect((await page.locator(".ds-center").boundingBox())!.width).toBeGreaterThan(
        before!.width + 180,
      );
      await expect(page.locator("#ds-library-panel")).toHaveAttribute("inert", "");
      await expect(page.locator("#ds-desktop-inspector")).toHaveAttribute("aria-expanded", "true");
      await capture(page, `${locale}-${width}-left-collapsed`);
      await page.locator("#ds-desktop-inspector").click();
      await capture(page, `${locale}-${width}-both-collapsed`);
      await contained(page);
      await page.locator("#ds-desktop-library").click();
      await expect(page.locator("#ds-tool-content-text")).toBeVisible();
      await capture(page, `${locale}-${width}-right-collapsed`);
      await page.locator("#ds-desktop-inspector").click();
      await settled(page);
      expect((await page.locator(".ds-center").boundingBox())!.width).toBeCloseTo(before!.width, 0);
      await expect(page.locator(".ds-save-status")).toContainText(copy.notSaved);
      await contained(page);
    }
  });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ] as const)
    test(`${locale}: fullscreen preserves every view, appearance and layout with working zoom and keyboard exit at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: width!, height: height! });
      await page.goto(`/${locale}/design-studio`);
      await setStudioTheme(page, "light");
      const mobile = width! < 1000;
      const grid = page.locator(
        mobile ? "#ds-tools-menu-menu [data-item=grid]" : "#ds-arrange-dialog [data-setting=grid]",
      );
      const checked = mobile ? "aria-checked" : "aria-pressed";
      // Exercise both values and verify an actual stored preference on a fresh page.
      let gridEnabled = width === 390;
      if (gridEnabled) {
        await showEditingTools(page);
        await grid.click();
        await page.reload();
      }
      if (mobile) await showEditingTools(page);
      else await openStudioSettings(page);
      await expect(grid).toHaveAttribute(checked, String(gridEnabled));
      await grid.click();
      gridEnabled = !gridEnabled;
      await expect(grid).toHaveAttribute(checked, String(gridEnabled));
      if (mobile) await page.keyboard.press("Escape");
      else await confirmStudioSettings(page);
      if (width! >= 1000) await page.locator("#ds-desktop-library").click();
      else await selectMobileTab(page, "properties");
      for (const view of ["front", "back", "both"] as const) {
        await setStudioView(page, view);
        await settled(page);
        await page.locator("#ds-fullscreen").click();
        await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "true");
        if (gridEnabled) await expect(page.locator(".ds-position-grid")).toBeVisible();
        await expect(page.locator(".ds-position-grid")).toHaveCSS(
          "opacity",
          gridEnabled ? "1" : "0",
        );
        await expect(page.locator("#ds-fullscreen")).toBeFocused();
        await expect(page.locator(".ds-header")).toBeHidden();
        await expect(page.locator(".ds-workflow")).toBeHidden();
        await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", view);
        await expect(page.locator(".ds-garment img")).toHaveCount(view === "both" ? 2 : 1);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "light");
        await expect(page.locator(".ds-center")).toHaveAttribute("aria-modal", "true");
        await settled(page);
        const viewport = page.locator(".ds-viewport");
        await expect(viewport).toHaveAttribute("data-zoom", "100");
        if (mobile) await showEditingTools(page);
        await page
          .locator(
            mobile ? "#ds-tools-menu-menu [data-item=zoomIn]" : ".ds-zoom button:nth-of-type(2)",
          )
          .click();
        expect(Number(await viewport.getAttribute("data-zoom"))).toBeGreaterThan(100);
        await contained(page);
        await page
          .locator(
            mobile ? "#ds-tools-menu-menu [data-item=zoomOut]" : ".ds-zoom button:first-of-type",
          )
          .click();
        await expect(viewport).toHaveAttribute("data-zoom", "100");
        if (mobile) await page.keyboard.press("Escape");
        await page.getByRole("button", { name: copy.workspace.fit, exact: true }).click();
        await expect(viewport).toHaveAttribute("data-zoom", "100");
        await capture(page, `${locale}-${width}-fullscreen-${view}`);
        await contained(page);
        const last = page.locator(mobile ? "#ds-tools-menu" : "#ds-fullscreen");
        await last.focus();
        await page.keyboard.press("Tab");
        await expect(page.locator(mobile ? ".ds-mode-toggle" : ".ds-select-tool")).toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await expect(last).toBeFocused();
        if (view === "back")
          await page.getByRole("button", { name: copy.exitFullscreen, exact: true }).click();
        else await page.keyboard.press("Escape");
        await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "false");
        await expect(page.locator("#ds-fullscreen")).toBeFocused();
        await expect(page.locator(".ds-save-status")).toContainText(copy.notSaved);
        if (mobile) await showEditingTools(page);
        else await openStudioSettings(page);
        await expect(grid).toHaveAttribute(checked, String(gridEnabled));
        if (mobile) await page.keyboard.press("Escape");
        else await confirmStudioSettings(page);
        if (width! >= 1000)
          await expect(page.locator("#ds-desktop-library")).toHaveAttribute(
            "aria-expanded",
            "false",
          );
        else await expect(page.locator("#ds-mobile-tools")).toBeVisible();
        await contained(page);
      }
    });
  test(`${locale}: mobile header, measured garment, reversible sheet motion and rapid tools`, async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "balanced"));
    const measurements = [];
    for (const [width, height] of [
      [320, 568],
      [390, 844],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      await page.goto(`/${locale}/design-studio`);
      await settled(page);
      const boxes = await page.evaluate(() =>
        [".ds-brand h1", ".ds-save-status", ".ds-brand a", ".ds-title-status", "#ds-language"].map(
          (s) => {
            const b = document.querySelector(s)!.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
          },
        ),
      );
      const [title, status, logo, group, language] = boxes;
      expect(locale === "en" ? title!.x : title!.x + title!.w).toBeCloseTo(
        locale === "en" ? status!.x : status!.x + status!.w,
        0,
      );
      expect(logo!.y + logo!.h / 2).toBeCloseTo(group!.y + group!.h / 2, 0);
      expect(
        locale === "en"
          ? group!.x + group!.w <= language!.x
          : language!.x + language!.w <= group!.x,
      ).toBe(true);
      await capture(page, `${locale}-${width}-normal`);
      const closed = await garment(page);
      const sheet = page.locator("#ds-mobile-tools");
      const motion = await sheet.evaluateHandle((element) => {
        const native = element.animate.bind(element);
        const effects: { duration: number; first: number; last: number }[] = [];
        element.animate = (...args) => {
          const animation = native(...args);
          const effect = animation.effect as KeyframeEffect;
          const frames = effect.getKeyframes();
          effects.push({
            duration: Number(effect.getTiming().duration),
            first: Number(frames[0]?.opacity),
            last: Number(frames.at(-1)?.opacity),
          });
          return animation;
        };
        return effects;
      });
      await selectMobileTab(page, "artwork");
      await expect
        .poll(() =>
          motion.evaluate((effects) =>
            effects.some(
              (e) => e.duration >= 180 && e.duration <= 280 && e.first === 0 && e.last === 1,
            ),
          ),
        )
        .toBe(true);
      await capture(page, `${locale}-${width}-library`);
      const open = await garment(page);
      // Both side slots remain available for touch even while the inspector is empty.
      // Verify that the hoodie fills the usable stage on its limiting axis and
      // that the independently decoded silhouette occupies the expected image area.
      const stage = (await page.locator(".ds-stage").boundingBox())!;
      const ratio = open.image.width / open.image.height;
      expect(
        Math.min((stage.width - 8) / ratio, stage.height - 8) - open.image.height,
      ).toBeLessThan(1);
      expect(open.image.width).toBeGreaterThan(width! * 0.53);
      expect(open.silhouette.height / open.image.height).toBeGreaterThanOrEqual(0.94);
      expect(open.silhouette.width / open.image.width).toBeGreaterThanOrEqual(0.94);
      measurements.push({ locale, width, height, closed, open });
      await sheet.evaluate((el) => el.setAttribute("data-retained", "yes"));
      for (const tool of [
        "text",
        "upload",
        "shapes",
        "saved",
        "artwork",
        "text",
        "artwork",
      ] as const)
        await selectMobileTab(page, tool);
      await expect(sheet).toHaveAttribute("data-tab", "artwork");
      await expect(sheet).toHaveAttribute("data-retained", "yes");
      await expect(page.locator("dialog[open]")).toHaveCount(1);
      await settled(page);
      const original = await sheet.boundingBox();
      await page.locator(".ds-sheet-fullscreen").click();
      await settled(page);
      expect((await sheet.boundingBox())!.height).toBeGreaterThan(original!.height);
      await contained(page);
      await page.locator(".ds-sheet-fullscreen").click();
      await settled(page);
      await page.locator(".ds-library-tools").evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      expect(
        await page.locator(".ds-library-tools").evaluate((el) => el.scrollTop),
      ).toBeGreaterThan(0);
      await selectMobileTab(page, "properties");
      await expect(sheet).toHaveAttribute("data-retained", "yes");
      await capture(page, `${locale}-${width}-properties`);
      await expect(page.locator(".ds-workflow-actions")).toBeHidden();
      await page.getByRole("button", { name: copy.closePanel, exact: true }).click();
      await expect
        .poll(() =>
          motion.evaluate((effects) =>
            effects.some((e) => e.duration > 0 && e.first === 1 && e.last === 0),
          ),
        )
        .toBe(true);
      await expect(sheet).toBeHidden();
      await expect(page.locator("#ds-toggle-inspector")).toBeFocused();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await selectMobileTab(page, "artwork");
      await settled(page);
      expect(
        await sheet.evaluate(
          (el) => el.getAnimations().filter((a) => a.playState === "running").length,
        ),
      ).toBe(0);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await motion.dispose();
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
    await writeFile(
      `${captures}/${locale}-measurements.json`,
      JSON.stringify(measurements, null, 2),
    );
  });
}
