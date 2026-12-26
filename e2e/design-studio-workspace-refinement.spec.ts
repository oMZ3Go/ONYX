import { openTool } from "./studio-panels";
import sharp from "sharp";
import type { Page } from "@playwright/test";
import { expect, test } from "./browser-test";
import { selectMobileTab, setStudioTheme, observeBrush, type MotionProbe } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const copies = { en: en.designStudio, ar: ar.designStudio };
const sections = ["artwork", "upload", "text", "shapes", "saved"] as const;

function editorState(page: Page) {
  return page.locator(".ds-page").evaluate((el) => ({
    revision: el.getAttribute("data-document-revision"),
    undo: el.getAttribute("data-undo-count"),
    selected: el.querySelector(".ds-garments [data-editor-side]")?.getAttribute("data-selected"),
    object: el.querySelector(".ds-garments .ds-object-hit")?.getAttribute("data-transform"),
    zoom: el.querySelector(".ds-viewport")?.getAttribute("data-zoom"),
  }));
}

function optionGeometry(page: Page) {
  return page.locator(".ds-category-tabs button").evaluateAll((buttons) =>
    buttons.map((el) => {
      const content = [...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!;
      const range = document.createRange();
      range.selectNodeContents(content);
      const text = range.getBoundingClientRect();
      // The Arabic ONYX label has separate RTL and LTR runs on the same line.
      const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.y)));
      const box = el.getBoundingClientRect();
      const icon = el.querySelector("svg")!.getBoundingClientRect();
      return {
        y: box.y,
        height: box.height,
        icon: icon.width,
        complete: text.left >= box.left && text.right <= box.right && lines.size === 1,
      };
    }),
  );
}

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: every library section closes independently and category labels adapt to the column`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "dark" : "light");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await expect(page.locator("[data-panel=library] .ds-library-nav")).toBeVisible();
    const before = await editorState(page);
    expect(before.undo).toBe("1");
    const library = page.locator(".ds-library");
    for (const section of sections) {
      const trigger = library.locator(`#ds-tool-${section}`);

      await trigger.press("Enter");
      await expect(library.locator("#ds-tool-content-" + section)).toBeVisible();
      const back = page.locator("[data-panel=library] .ds-panel-back");
      await expect(back).toBeFocused();
      await back.press("Space");
      await expect(trigger).toBeFocused();
      await expect(library.locator(".ds-tool-trigger:visible")).toHaveCount(6);
      await expect(library.locator(".ds-tool-content[inert][aria-hidden=true]")).toHaveCount(5);
    }
    expect(await editorState(page)).toEqual(before);
    await library.locator("#ds-tool-artwork").press("Enter");
    const resizer = page.locator('.ds-panel-resizer[aria-controls="ds-library-panel"]');
    const metrics = [];
    for (const key of ["Home", "End"] as const) {
      await resizer.press(key);
      // A narrow column offers one keyboard menu. The wide row keeps the same labels and icons.
      const trigger = library.locator("#ds-category-picker");
      if (key === "Home") {
        await expect(trigger).toBeVisible();
        await expect(trigger.locator("svg")).toHaveCount(2);
        await trigger.press("ArrowDown");
        const choices = library.locator("#ds-category-picker-menu [role=menuitemradio]");
        await expect(choices).toHaveCount(3);
        await expect(choices.first()).toBeFocused();
        await choices.first().press("End");
        await expect(choices.last()).toBeFocused();
        await choices.last().press("Enter");
        await expect(trigger).toBeFocused();
        await expect(trigger).toHaveText(locale === "ar" ? "خطوط" : "Typography");
        await trigger.press("Enter");
        await expect(choices.last()).toHaveAttribute("aria-checked", "true");
        await choices.first().press("Enter");
        await expect(trigger).toHaveText(locale === "ar" ? "رسومات ONYX" : "ONYX artwork");
        continue;
      }
      await expect(library.locator(".ds-category-tabs")).toBeVisible();
      await expect
        .poll(async () => new Set((await optionGeometry(page)).map((item) => item.y)).size)
        .toBe(1);
      const options = await optionGeometry(page);
      expect(options).toHaveLength(3);
      expect(options.every((o) => o.icon > 0 && o.complete)).toBe(true);
      metrics.push({ column: await resizer.getAttribute("aria-valuenow"), options });
    }
    const options = library.locator(".ds-category-tabs button");
    await options.first().press("ArrowDown");
    await expect(options.nth(1)).toBeFocused();
    await options.nth(1).press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
    await expect(options.last()).toHaveAttribute("aria-pressed", "true");
    await options.last().press("Home");
    await expect(options.first()).toBeFocused();
    expect(await editorState(page)).toEqual(before);
    await info.attach("artwork-options", {
      body: JSON.stringify(metrics),
      contentType: "application/json",
    });
  });

  test(`${locale}: a single centered Arrange control animates, dismisses and restores focus`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Inspect the full motion track independently of Auto adapting under test load.
    await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "light" : "dark");
    const trigger = page.getByRole("button", {
      name: copies[locale].arrangement.title,
      exact: true,
    });
    const group = page.locator(".ds-header-workspace");
    const dialog = page.locator("#ds-arrange-dialog");
    await expect(trigger).toHaveCount(1);
    await expect(group.getByRole("link", { name: copies[locale].backHome })).toBeVisible();
    const box = (await group.boundingBox())!;
    expect(box.x + box.width / 2).toBeCloseTo(720, 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await observeBrush(page);
    await trigger.press("Enter");
    await expect(dialog.locator(".ds-overlay-close")).toBeFocused();
    const motion = await dialog.evaluate((surface: MotionProbe) => {
      const track = surface.brush!;
      const effect = track.effect as KeyframeEffect;
      const duration = Number(effect.getTiming().duration);
      const positions = [0.2, 0.4, 0.7].map((fraction) => {
        track.currentTime = duration * fraction;
        return parseFloat(getComputedStyle(surface).maskPosition);
      });
      // Hold the opening at 40%. Closing must reverse this same track.
      track.currentTime = duration * 0.4;
      const observer = new MutationObserver(() => {
        if (surface.dataset.open !== "false") return;
        track.pause();
        observer.disconnect();
      });
      observer.observe(surface, { attributes: true, attributeFilter: ["data-open"] });
      return {
        duration,
        positions,
        fullWindow: effect.target === surface,
        mask: getComputedStyle(surface).maskImage,
      };
    });
    expect(motion.fullWindow).toBe(true);
    expect(motion.mask).toContain("image/svg+xml");
    expect(motion.duration).toBeGreaterThan(0);
    expect([165, 300, 400]).toContain(motion.duration);
    expect(motion.positions[0]!).toBeGreaterThan(motion.positions[1]!);
    expect(motion.positions[1]!).toBeGreaterThan(motion.positions[2]!);
    expect(motion.positions[1]!).toBeGreaterThan(0);
    expect(motion.positions[1]!).toBeLessThan(100);
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveJSProperty("inert", true);
    const reverse = await dialog.evaluate(async (surface: MotionProbe) => {
      const track = surface.brush!;
      await track.ready;
      const at = Number(track.currentTime);
      const result = {
        same: surface.getAnimations().includes(track),
        at,
        rate: track.playbackRate,
        native: surface.matches(":modal"),
      };
      track.play();
      return result;
    });
    expect(reverse.same).toBe(true);
    expect(reverse.native).toBe(true);
    expect(reverse.rate).toBeLessThan(0);
    expect(reverse.at).toBeGreaterThan(0);
    expect(reverse.at).toBeLessThanOrEqual(motion.duration * 0.4 + 1);
    await info.attach("arrangement-motion", {
      body: JSON.stringify({ motion, reverse }),
      contentType: "application/json",
    });
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.press("Space");
    await page.mouse.click(2, 2);
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await trigger.press("Enter");
    expect(await dialog.evaluate((el) => el.getAnimations().length)).toBe(0);
    await dialog.locator(".ds-arrange-done").press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test.describe("touch workspace", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const locale of ["en", "ar"] as const) {
    test(`${locale}: portrait, landscape and tablet controls leave the preview accessible`, async ({
      page,
    }, info) => {
      test.setTimeout(120000);
      const sizes = [
        [320, 568],
        [360, 740],
        [375, 812],
        [390, 844],
        [430, 932],
        [820, 1180],
        [844, 390],
        [1024, 768],
      ] as const;
      const measurements = [];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}/design-studio`);
        await setStudioTheme(page, locale === "ar" ? "light" : "dark");
        await page.locator(".ds-viewport[data-max-zoom]").waitFor();
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.evaluate(() => {
          const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
          const sorted = [".ds-brand h1", ".ds-home-link", ".ds-header-utilities"]
            .map(rect)
            .sort((a, b) => a.x - b.x);
          const view = rect(".ds-viewport");
          const targets = [
            ...document.querySelectorAll(
              ".ds-header-workspace > *, .ds-upper-panels > button, .ds-workspace-actions .ds-history button",
            ),
          ]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0);
          return {
            headerGap: Math.min(...sorted.slice(1).map((r, i) => r.left - sorted[i]!.right)),
            overflow: document.documentElement.scrollWidth - innerWidth,
            preview: [view.width, view.height],
            target: Math.min(...targets.map((r) => Math.min(r.width, r.height))),
          };
        });
        expect(layout.headerGap, `${width}px header`).toBeGreaterThanOrEqual(-1);
        expect(layout.overflow).toBeLessThanOrEqual(1);
        expect(layout.target).toBeGreaterThanOrEqual(44);
        expect(layout.preview[1], `${width}px preview height`).toBeGreaterThan(100);
        measurements.push({ width, height, ...layout });
        await expect(page.locator("#ds-arrange-workspace")).toHaveCount(width >= 1000 ? 1 : 0);
        if (width >= 1000) continue;
        await expect(page.locator(".ds-upper-panels > button")).toHaveCount(2);
        await selectMobileTab(page, "layers");
        await expect(page.locator(".ds-inspector[data-tab=layers]")).toBeVisible();
        await page.locator(".ds-sheet-close").tap();
        await expect(page.locator("#ds-toggle-inspector")).toBeFocused();
      }
      await info.attach("viewport-measurements", {
        body: JSON.stringify(measurements),
        contentType: "application/json",
      });
    });

    test(`${locale}: import, close every section, place, view layers, undo and redo by touch`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`/${locale}/design-studio`);
      await expect(page.locator("#ds-toggle-library")).toBeVisible();
      await setStudioTheme(page, locale === "ar" ? "light" : "dark");
      await selectMobileTab(page, "upload");
      const input = page.locator(".ds-upload-library input");
      const buffer = await sharp({
        create: { width: 96, height: 72, channels: 4, background: "#5b83a8" },
      })
        .png()
        .toBuffer();
      await input.setInputFiles({ name: "swatch.png", mimeType: "image/png", buffer });
      await page.locator(".ds-image-preview:modal .ds-preview-back").tap();
      await expect(page.locator(".ds-upload-card")).toContainText("swatch.png");
      await page.locator(".ds-sheet-close").tap();
      await expect(page.locator("#ds-mobile-tools")).toBeHidden();
      await selectMobileTab(page, "upload");
      await expect(page.locator(".ds-image-preview:modal")).toHaveCount(0);
      await expect(page.locator(".ds-upload-card")).toContainText("swatch.png");
      expect((await editorState(page)).undo).toBe("0");
      await page.locator(".ds-upload-add").tap();
      const placed = await editorState(page);
      expect(placed.undo).toBe("1");
      await selectMobileTab(page, "layers");
      await expect(page.locator(".ds-inspector[data-tab=layers]")).toBeVisible();
      await page.locator(".ds-sheet-close").tap();
      await expect(page.locator("#ds-toggle-inspector")).toBeFocused();
      const history = async (direction: "undo" | "redo") => {
        await page
          .locator(".ds-workspace-actions .ds-history")
          .getByRole("button", { name: copies[locale].workspace[direction] })
          .tap();
      };
      await history("undo");
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(0);
      await history("redo");
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(1);
      expect((await editorState(page)).object).toBe(placed.object);
      await expect(page.locator("#ds-arrange-workspace")).toHaveCount(0);
      await selectMobileTab(page, "upload");
      await expect(page.locator(".ds-image-preview:modal")).toHaveCount(0);
      await expect(page.locator(".ds-upload-card")).toContainText("swatch.png");
      await info.attach("bottom-panel-with-preview", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.locator(".ds-sheet-close").tap();
      await expect(page.locator(".ds-upper-panels")).toBeVisible();
    });
  }
});
