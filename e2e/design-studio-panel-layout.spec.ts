import { editSelection, openTool, showLayers } from "./studio-panels";
import { expect, test, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import {
  openStudioSettings,
  confirmStudioSettings,
  selectMobileTab,
  showEditingTools,
  setStudioTheme,
} from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

async function geometry(page: Page) {
  return page.locator(".ds-canvas").evaluate((canvas) => {
    const rect = (selector: string) => canvas.querySelector(selector)!.getBoundingClientRect();
    const bottom = rect(".ds-canvas-bottom");
    const clip = rect(".ds-mobile-commands #ds-tools-menu, .ds-smart-toggle");
    return {
      previewHeight: rect(".ds-viewport").height,
      bottomHeight: bottom.height,
      clipLeft: clip.left,
      clipRight: clip.right,
      pageWidth: document.documentElement.scrollWidth,
    };
  });
}

async function expectTouchToolbar(page: Page) {
  const toolbar = page.locator('.ds-context-toolbar[data-mobile="true"]');
  await expect(toolbar).toHaveCount(1);
  await expect(page.locator(".ds-viewport .ds-context-toolbar")).toHaveCount(0);
  const primary = toolbar.locator(":scope > button");
  await expect(primary).toHaveCount(5);
  const reachable = async () =>
    primary.evaluateAll((buttons) =>
      buttons.every((button) => {
        const r = button.getBoundingClientRect();
        const canvas = button.closest(".ds-canvas")!.getBoundingClientRect();
        return (
          r.x > canvas.x + canvas.width / 2 &&
          r.width >= 44 &&
          r.height >= 44 &&
          button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        );
      }),
    );
  await expect.poll(reachable).toBe(true);
  await toolbar.locator("#ds-object-more").click();
  const options = toolbar.locator("#ds-object-more-menu:popover-open");
  await expect(options.locator("button")).toHaveCount(9);
  await expect(options.locator("[data-item=toBack]")).toBeInViewport();
  for (const action of ["flipX", "flipY", "centerX", "centerY", "forward", "backward", "seamWrap"])
    await expect(options.locator(`[data-item="${action}"]`)).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(options).toHaveCount(0);
}

for (const [locale, theme, width, height] of [
  ["en", "dark", 1440, 1000],
  ["ar", "light", 1440, 1000],
  ["ar", "dark", 390, 844],
  ["en", "light", 375, 812],
  ["ar", "light", 820, 1180],
] as const) {
  test(`panel captures at ${width}px in ${locale}, ${theme}`, async ({ page }, info) => {
    const copy = { en, ar }[locale].designStudio;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, theme);
    await studioImagesReady(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const compact = await page.locator("#ds-toggle-library").isVisible();
    await openTool(page, "artwork");
    const screenshot = async (panel: string) => {
      await studioImagesReady(page);
      await info.attach(`${width}-${locale}-${theme}-${panel}`, {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    };
    await expect(page.locator(".ds-artwork").first()).toBeVisible();
    if (compact) {
      await screenshot("compact-library");
      await page.locator(".ds-sheet-fullscreen").click();
    }
    await screenshot("library");
    if (compact) await page.locator(".ds-sheet-fullscreen").click();
    const place = async (index: number) => {
      await openTool(page, "artwork");
      await page.locator(".ds-artwork").nth(index).click();
      if (compact) {
        await page.locator(".ds-image-preview:modal .ds-preview-add").click();
        await expect(page.locator("#ds-mobile-tools")).toBeHidden();
        await selectMobileTab(page, "properties");
        return;
      }
      await page
        .locator(".ds-properties")
        .getByRole("button", { name: copy.properties.add, exact: true })
        .click();
      await editSelection(page);
    };
    await place(0);
    await expect(page.locator(".ds-transform-controls")).toBeVisible();
    if (width === 375 || width === 390) {
      await expectTouchToolbar(page);
      if (width === 375) {
        await page.setViewportSize({ width: 320, height });
        await expectTouchToolbar(page);
        await page.setViewportSize({ width: 520, height });
        await expectTouchToolbar(page);
        await page.setViewportSize({ width, height });
        await expectTouchToolbar(page);
      }
    }
    if (compact)
      await expect(page.locator("#ds-sheet-heading")).toContainText(copy.arrangement.properties);
    await screenshot("element");
    if (compact) await selectMobileTab(page, "artwork");
    await place(1);
    await showLayers(page);
    await expect(page.locator(".ds-editor-layer")).toHaveCount(2);
    await page.locator(".ds-editor-layer").last().scrollIntoViewIfNeeded();
    await screenshot("layers");
  });
}

for (const locale of ["en", "ar"] as const) {
  for (const sizes of [
    [
      [320, 568],
      [375, 812],
      [390, 844],
    ],
    [
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ],
  ] as const)
    test(`${locale}: clipping adds no toolbar row or lost preview height from ${sizes[0][0]}px`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/${locale}/design-studio`);
      const readings = [];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await studioImagesReady(page);
        for (const mode of ["normal", "fullscreen"] as const) {
          const mobile = width < 1000;
          if (mode === "fullscreen" && mobile) await page.locator("#ds-fullscreen").click();
          const control = page.locator(
            mobile
              ? "#ds-tools-menu-menu [data-item=clip]"
              : ".ds-arrange-settings [data-setting=clip]",
          );
          if (mobile) await showEditingTools(page);
          else await openStudioSettings(page);
          const revision = await page.locator(".ds-page").getAttribute("data-document-revision");
          const history = await page.locator(".ds-page").getAttribute("data-undo-count");
          await expect(page.locator(".ds-tools-trigger")).toHaveCount(0);
          await expect(control).toBeInViewport({ ratio: 1 });
          const withControl = await geometry(page);
          const style = await page.addStyleTag({
            content:
              (mobile
                ? "#ds-tools-menu-menu [data-item=clip]"
                : ".ds-arrange-settings [data-setting=clip]") + "{display:none !important}",
          });
          const withoutControl = await geometry(page);
          await style.evaluate((el) => el.parentNode?.removeChild(el));
          expect(withControl.bottomHeight).toBeCloseTo(withoutControl.bottomHeight, 1);
          expect(withControl.previewHeight).toBeCloseTo(withoutControl.previewHeight, 1);
          expect(withControl.clipLeft).toBeGreaterThanOrEqual(-1);
          expect(withControl.clipRight).toBeLessThanOrEqual(width + 1);
          expect(withControl.pageWidth).toBeLessThanOrEqual(width + 1);
          const hit = await control.boundingBox();
          expect(hit!.width).toBeGreaterThanOrEqual(44);
          expect(hit!.height).toBeGreaterThanOrEqual(44);
          if (mobile) await page.keyboard.press("Escape");
          if (width === 320) {
            for (const button of await page.locator(".ds-mobile-commands > button:visible").all()) {
              expect(
                await button.evaluate((el) => {
                  const r = el.getBoundingClientRect();
                  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                  return r.width >= 44 && r.height >= 44 && hit !== null && el.contains(hit);
                }),
                (await button.getAttribute("aria-label")) ?? "toolbar action",
              ).toBe(true);
            }
          }
          if (mobile) await showEditingTools(page);
          await control.click();
          await expect(control).toHaveAttribute(mobile ? "aria-checked" : "aria-pressed", "false");
          if (!mobile) {
            await confirmStudioSettings(page);
            if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
            await expect(page.locator("[data-clipped]").first()).toHaveAttribute(
              "data-clipped",
              "false",
            );
            const withoutClip = await geometry(page);
            if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
            await openStudioSettings(page);
            await control.click();
            await confirmStudioSettings(page);
            if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
            await expect(page.locator("[data-clipped]").first()).toHaveAttribute(
              "data-clipped",
              "true",
            );
            const withClip = await geometry(page);
            expect(withClip.bottomHeight).toBeCloseTo(withoutClip.bottomHeight, 1);
            expect(withClip.previewHeight).toBeCloseTo(withoutClip.previewHeight, 1);
          } else {
            await control.click();
            await expect(control).toHaveAttribute("aria-checked", "true");
          }
          if (mobile) await page.keyboard.press("Escape");
          await expect(page.locator(".ds-page")).toHaveAttribute(
            "data-document-revision",
            revision!,
          );
          await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", history!);
          readings.push({ width, height, mode, withControl, withoutControl });
          if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
        }
      }
      await info.attach("toolbar-geometry", {
        body: JSON.stringify(readings),
        contentType: "application/json",
      });
    });
}

test("the mobile sheet keeps a live garment bitmap through resize, reversal and rotation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Inspect the full motion track independently of Auto adapting under test load.
  await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
  await page.goto("/en/design-studio");
  await selectMobileTab(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  const sheet = page.locator("#ds-mobile-tools");
  await expect(sheet).toBeHidden();
  const layout = page.locator(".ds-layout");
  const settle = async () => {
    await layout.evaluate(async (el) => {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      await Promise.allSettled(el.getAnimations().map((animation) => animation.finished));
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    });
  };
  await settle();
  const canvas = page.locator(".ds-garments canvas");
  const monitor = await canvas.evaluateHandle((el) => {
    const c = el as HTMLCanvasElement;
    const ctx = c.getContext("2d")!;
    let paints = 0;
    const clear = ctx.clearRect.bind(ctx);
    ctx.clearRect = (...args) => {
      paints++;
      clear(...args);
    };
    let writes = 0;
    for (const key of ["width", "height"] as const) {
      const native = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, key)!;
      Object.defineProperty(c, key, {
        configurable: true,
        get: () => native.get!.call(c),
        set: (v: number) => {
          writes++;
          native.set!.call(c, v);
        },
      });
    }
    return () => ({
      writes,
      paints,
      width: c.width,
      height: c.height,
      cssWidth: c.getBoundingClientRect().width,
      cssHeight: c.getBoundingClientRect().height,
    });
  });
  const crisp = async () => {
    await settle();
    await expect
      .poll(async () => {
        const x = await monitor.evaluate((read) => read());
        return Math.max(Math.abs(x.width - x.cssWidth), Math.abs(x.height - x.cssHeight));
      })
      .toBeLessThan(1.1);
    return monitor.evaluate((read) => read());
  };
  await expect
    .poll(() =>
      canvas.evaluate((el) => {
        const c = el as HTMLCanvasElement;
        return c
          .getContext("2d")!
          .getImageData(0, 0, c.width, c.height)
          .data.some((channel, i) => i % 4 === 3 && channel > 0);
      }),
    )
    .toBe(true);
  const before = await crisp();
  const pixels = () => canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const original = await pixels();
  await page.locator("#ds-toggle-library").click();
  await expect(page.locator("#ds-toggle-library-menu")).toBeVisible();
  const menuOpen = await crisp();
  expect(menuOpen.writes).toBe(before.writes);
  expect(menuOpen.paints).toBe(before.paints);
  await selectMobileTab(page, "text");
  const docked = await crisp();
  expect(docked.width).toBeLessThan(before.width - 20);
  expect(docked.writes - before.writes).toBe(2);
  await sheet.locator(".ds-sheet-fullscreen").click();
  await selectMobileTab(page, "layers");
  await sheet.locator(".ds-sheet-fullscreen").click();
  expect((await crisp()).writes).toBe(docked.writes);
  await sheet.locator(".ds-sheet-close").click();
  await expect(sheet).toBeHidden();
  const closed = await crisp();
  expect(closed.writes - docked.writes).toBe(2);
  expect(await pixels()).toBe(original);

  await page.locator("#ds-toggle-library").click();
  await expect(page.locator("#ds-toggle-library-menu")).toBeVisible();
  await settle();
  // The compact footer frees space for the sheet. ResizeObserver can then
  // retarget the row, cancelling the first transition before the click returns.
  // Hold each live transition at its start and seek only the settled one.
  const opening = await layout.evaluateHandle((el) => {
    const root = el.closest(".ds-page")!;
    const rows = () =>
      el
        .getAnimations()
        .find(
          (a): a is CSSTransition =>
            a instanceof CSSTransition && a.transitionProperty === "grid-template-rows",
        );
    let held: CSSTransition | undefined;
    const observer = new MutationObserver(() => {
      if (root.getAttribute("data-panel-open") !== "true") return;
      const transition = rows();
      if (!transition || transition === held) return;
      held = transition;
      transition.pause();
      transition.currentTime = 0;
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-panel-open"] });
    observer.observe(el, { attributes: true, attributeFilter: ["style"] });
    return { observer, rows, current: () => held };
  });
  await page.locator('#ds-toggle-library-menu [data-item="artwork"]').click();
  await expect(sheet).toHaveAttribute("data-tab", "artwork");
  const paused = await opening.evaluateHandle(async ({ observer, rows, current }) => {
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    let transition;
    do {
      transition = current();
      await frame();
      await frame();
    } while (transition !== current());
    observer.disconnect();
    if (!transition || transition !== rows() || transition.playState !== "paused")
      throw new Error("Opening the sheet produced no live row transition");
    transition.currentTime = Number(transition.effect!.getTiming().duration) / 2;
    return transition;
  });
  await expect
    .poll(async () => {
      const { cssWidth } = await monitor.evaluate((read) => read());
      return cssWidth > docked.cssWidth + 1 && cssWidth < closed.cssWidth - 1;
    })
    .toBe(true);
  // A CSS midpoint can become visible before ResizeObserver and React have
  // committed the associated density. Hold it across complete paint cycles.
  const middle = await monitor.evaluate(async (read) => {
    for (let frame = 0; frame < 12; frame++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return read();
  });
  expect(middle.width).toBe(before.width);
  expect(middle.writes).toBe(closed.writes);
  // Release the test's pause on the actual close activation. Chromium can
  // carry a script-paused timeline into the reversing CSS transition.
  await paused.evaluate((transition) => {
    if (transition.playState !== "paused") throw new Error("The measured transition was replaced");
    document
      .querySelector(".ds-mobile-sheet[open] .ds-sheet-close")!
      .addEventListener("click", () => transition.play(), { once: true, capture: true });
  });
  await sheet.locator(".ds-sheet-close").press("Enter");
  await paused.dispose();
  await opening.dispose();
  await expect(sheet).toBeHidden();
  await crisp();
  expect(await pixels()).toBe(original);

  await selectMobileTab(page, "properties");
  await page.setViewportSize({ width: 390, height: 844 });
  const portrait = await crisp();
  expect(portrait.width).toBeGreaterThan(docked.width + 20);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  await monitor.dispose();
});
