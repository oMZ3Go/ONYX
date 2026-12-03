import { expect, test, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import { selectMobileTab, showEditingTools, setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

async function geometry(page: Page) {
  return page.locator(".ds-canvas").evaluate((canvas) => {
    const rect = (selector: string) => canvas.querySelector(selector)!.getBoundingClientRect();
    const bottom = rect(".ds-canvas-bottom");
    const clip = rect(".ds-mobile-commands #ds-tools-menu, .ds-clip-toggle");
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
  await expect(options.locator("button")).toHaveCount(7);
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
    if (compact) await selectMobileTab(page, "artwork");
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
      await page.locator(".ds-artwork").nth(index).click();
      await page
        .locator(".ds-properties")
        .getByRole("button", { name: copy.properties.add, exact: true })
        .click();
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
    if (compact) await selectMobileTab(page, "layers");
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
          if (mode === "fullscreen") await page.locator("#ds-fullscreen").click();
          const mobile = width < 1000;
          const control = page.locator(
            mobile ? "#ds-tools-menu-menu [data-item=clip]" : ".ds-clip-toggle",
          );
          if (mobile) await showEditingTools(page);
          const revision = await page.locator(".ds-page").getAttribute("data-document-revision");
          const history = await page.locator(".ds-page").getAttribute("data-undo-count");
          await expect(page.locator(".ds-tools-trigger")).toHaveCount(0);
          await expect(control).toBeInViewport({ ratio: 1 });
          const withControl = await geometry(page);
          const style = await page.addStyleTag({
            content:
              (mobile ? "#ds-tools-menu-menu [data-item=clip]" : ".ds-clip-toggle") +
              "{display:none !important}",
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
          await control.click();
          await expect(control).toHaveAttribute(mobile ? "aria-checked" : "aria-pressed", "true");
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
  await page.goto("/en/design-studio");
  await selectMobileTab(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  const sheet = page.locator("#ds-mobile-tools");
  await sheet.locator(".ds-sheet-close").click();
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

  // Hold a real CSS resize mid-flight, then reverse it using the live close action.
  await layout.evaluate((el) => {
    function hold(event: Event) {
      const t = event as TransitionEvent;
      if (t.target !== el || t.propertyName !== "grid-template-rows") return;
      if (el.hasAttribute("data-test-reverse")) {
        el.removeEventListener("transitionrun", hold);
        return;
      }
      const animation = el
        .getAnimations()
        .find((a) => a instanceof CSSTransition && a.transitionProperty === t.propertyName)!;
      animation.pause();
      animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
      el.setAttribute("data-test-holding-sheet", "true");
    }
    el.addEventListener("transitionrun", hold);
  });
  await selectMobileTab(page, "artwork");
  await expect(layout).toHaveAttribute("data-test-holding-sheet", "true");
  await expect
    .poll(async () => (await monitor.evaluate((read) => read())).cssWidth)
    .toBeLessThan(before.cssWidth - 1);
  const middle = await monitor.evaluate((read) => read());
  expect(middle.width).toBe(before.width);
  expect(middle.writes).toBe(closed.writes);
  await layout.evaluate((el) => el.setAttribute("data-test-reverse", ""));
  await sheet.locator(".ds-sheet-close").press("Enter");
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
