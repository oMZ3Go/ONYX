import { selectMobileTab } from "./studio-controls";
import { mkdir } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import { setStudioTheme } from "./studio-controls";

const shots = ".cache/phase-03/scrollbars";
test.use({
  hasTouch: true,
  // Headless Chromium otherwise suppresses the very scrollbar being reviewed.
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

async function thinScrollbar(page: Page, selector: string) {
  const owner = page.locator(selector);
  if (await page.locator("html[data-scroll-gutter=classic]").count()) {
    const parts = await owner.evaluate((el) => ({
      gutter: getComputedStyle(el, "::-webkit-scrollbar").width,
      target: getComputedStyle(el).getPropertyValue("--onyx-scroll-gutter"),
      arrow: getComputedStyle(el, "::-webkit-scrollbar-button").display,
    }));
    expect(parts.gutter).toBe(parts.target.trim());
    expect(parts.arrow).toBe("none");
  } else {
    await expect(owner).toHaveCSS("scrollbar-width", "thin");
  }
}
async function settle(page: Page) {
  await studioImagesReady(page);
  await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length),
    )
    .toBe(0);
}
async function capture(page: Page, name: string) {
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png` });
}
async function swipe(page: Page, selector: string, release: "at rest" | "fling") {
  const box = (await page.locator(selector).boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const y = box.y + box.height - 12;
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y, id: 1 }],
  });
  for (let step = 1; step <= 8; step++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - step * 10, id: 1 }],
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  if (release === "at rest") {
    // Model a finger stopping before lift. Lifting at speed starts a native
    // fling, whose next tap Chromium may consume to stop momentum.
    await page.waitForTimeout(210);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - 81, id: 1 }],
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
}
const camera = (page: Page) =>
  page
    .locator(".ds-viewport")
    .evaluate((el) => [
      el.getAttribute("data-zoom"),
      el.getAttribute("data-pan-x"),
      el.getAttribute("data-pan-y"),
    ]);

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: native scroll areas follow both themes without moving the bottom sheet or its content`, async ({
    page,
  }) => {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/${locale}/design-studio`);
      await selectMobileTab(page, "artwork");
      await settle(page);
      const library = page.locator(".ds-mobile-sheet .ds-library-tools");
      const size = await library.evaluate((el) => [el.clientWidth, el.clientHeight]);
      let ink = "";
      for (const theme of ["dark", "light"] as const) {
        await setStudioTheme(page, theme);
        await library.evaluate((el) => {
          el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) / 2);
        });
        const geometry = await library.evaluate((el) => ({
          size: [el.clientWidth, el.clientHeight],
          overflow: el.scrollWidth - el.clientWidth,
          direction: getComputedStyle(el).direction,
          top: el.scrollTop,
          range: el.scrollHeight - el.clientHeight,
          ink: getComputedStyle(el).getPropertyValue("--ds-muted").trim(),
        }));
        expect(geometry.size).toEqual(size);
        expect(geometry.overflow).toBeLessThanOrEqual(1);
        expect(geometry.direction).toBe(locale === "ar" ? "rtl" : "ltr");
        expect(geometry.ink).not.toBe(ink);
        ink = geometry.ink;
        expect(geometry.top).toBeCloseTo(Math.round(geometry.range / 2), 0);
        await thinScrollbar(page, ".ds-mobile-sheet .ds-library-tools");
        await expect(page.locator(".ds-mobile-sheet[open]")).toHaveCount(1);
        await capture(page, `${locale}-${width}-${theme}-library`);
      }
      await library.evaluate((el) => {
        el.scrollTop = 0;
      });
      await expect(library.locator(".ds-artwork").first()).toBeInViewport();
      await library.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect(library.locator(".ds-library-add").last()).toBeInViewport();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    }
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 768 });
      await page.goto(`/${locale}/design-studio`);
      for (const theme of ["dark", "light"] as const) {
        await setStudioTheme(page, theme);
        await thinScrollbar(page, ".ds-library-tools:visible");
        await settle(page);
        await capture(page, `${locale}-${width}-${theme}-desktop`);
      }
    }
  });

  test(`${locale}: keyboard scrolling reveals the thumb and focus alone leaves it idle and the primary gradient stays readable in both themes`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "artwork");
    const library = page.locator(".ds-mobile-sheet .ds-library-tools");
    const preview = library.locator(".ds-library-preview").first();
    const active: string[] = [];
    for (const theme of ["dark", "light"] as const) {
      await setStudioTheme(page, theme);
      await library.evaluate((el) => {
        el.scrollTop = 0;
      });
      await preview.focus();
      await page.keyboard.press("Tab");
      await expect
        .poll(() => library.evaluate((el) => !!el.querySelector(":focus-visible")))
        .toBe(true);
      const painted = () =>
        library.evaluate((el) => getComputedStyle(el).getPropertyValue("--onyx-scroll-thumb"));
      const clear = "rgba(0, 0, 0, 0)";
      await expect.poll(painted).toBe(clear);
      const width = await library.evaluate((el) => el.clientWidth);
      const [ink] = await Promise.all([
        library.evaluate(
          (el) =>
            new Promise<string>((resolve) => {
              el.addEventListener(
                "scroll",
                () => resolve(getComputedStyle(el).getPropertyValue("--onyx-scroll-thumb")),
                { once: true },
              );
            }),
        ),
        page.keyboard.press("PageDown"),
      ]);
      active.push(ink);
      expect(await library.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect(active.at(-1)).not.toBe(clear);
      await expect.poll(painted).toBe(clear);
      expect(await library.evaluate((el) => el.clientWidth)).toBe(width);
      await preview.press("Enter");
      const window = page.locator(".ds-image-preview:modal");
      await expect(window.locator(".ds-preview-add")).toHaveCSS(
        "background-image",
        /linear-gradient/,
      );
      await expect(window.locator(".ds-preview-add")).toHaveAccessibleName(/.+/);
      await page.keyboard.press("Escape");
      await expect(window).toHaveCount(0);
    }
    expect(active[0]).not.toBe(active[1]);
    await page.emulateMedia({ forcedColors: "active" });
    await expect(library).toHaveCSS("scrollbar-color", "auto");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });

  test(`${locale}: native touch scroll signals only its own region and keeps the camera and document stable`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "artwork");
    await settle(page);
    const panel = page.locator(".ds-mobile-sheet");
    const library = panel.locator(".ds-library-tools");
    const initial = await panel.boundingBox();
    const before = await camera(page);
    await library.evaluate((el) => {
      el.scrollTop = 0;
      new MutationObserver((records) => {
        if (
          records.some((record) => record.oldValue === "scrolling") ||
          el.getAttribute("data-scroll-activity") === "scrolling"
        )
          el.setAttribute("data-observed-scroll", "true");
      }).observe(el, {
        attributes: true,
        attributeFilter: ["data-scroll-activity"],
        attributeOldValue: true,
      });
    });
    await swipe(page, ".ds-mobile-sheet .ds-library-tools", "at rest");
    await expect.poll(() => library.evaluate((el) => el.scrollTop)).toBeGreaterThan(10);
    await expect(library).toHaveAttribute("data-observed-scroll", "true");
    await expect(library).toHaveAttribute("data-scroll-activity", "idle");
    expect(await panel.boundingBox()).toEqual(initial);
    expect(await camera(page)).toEqual(before);
    // Chromium touch momentum can finish without a scrollend. The native owner
    // must return to idle even when no further input arrives.
    await library.evaluate((el) => {
      el.addEventListener("scrollend", (event) => event.stopImmediatePropagation(), {
        once: true,
        capture: true,
      });
      el.scrollTop = 0;
    });
    await expect(library).toHaveAttribute("data-scroll-activity", "scrolling");
    await expect(library).toHaveAttribute("data-scroll-activity", "idle");
    for (const tool of ["upload", "text", "shapes", "saved", "artwork"] as const) {
      await selectMobileTab(page, tool);
      await expect(page.locator(`#ds-tool-content-${tool}`)).toHaveAttribute(
        "aria-hidden",
        "false",
      );
      await expect(panel).toBeVisible();
      expect(await camera(page)).toEqual(before);
      const scrollOwners = await panel
        .locator(".ds-mobile-body:visible")
        .evaluate(
          (el) =>
            [...el.querySelectorAll("*")].filter(
              (n) =>
                n.getClientRects().length &&
                /auto|scroll/.test(getComputedStyle(n).overflowY) &&
                n.scrollHeight > n.clientHeight + 1,
            ).length,
        );
      expect(scrollOwners).toBeLessThanOrEqual(1);
    }
    await selectMobileTab(page, "layers");
    await capture(page, `${locale}-390-layers`);
    await panel.locator(".ds-sheet-close").tap();
    await expect(panel).toBeHidden();
    await selectMobileTab(page, "artwork");
    await settle(page);
    await expect.poll(() => library.evaluate((el) => el.scrollTop)).toBe(0);
    await swipe(page, ".ds-mobile-sheet .ds-library-tools", "fling");
    await expect.poll(() => library.evaluate((el) => el.scrollTop)).toBeGreaterThan(10);
    await expect(library).toHaveAttribute("data-scroll-activity", "idle");
    expect(await camera(page)).toEqual(before);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });
}
