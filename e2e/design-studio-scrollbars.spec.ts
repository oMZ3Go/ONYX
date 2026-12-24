import { selectMobileTab } from "./studio-controls";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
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
  if (
    await owner.evaluate(
      (el) => getComputedStyle(el).getPropertyValue("--onyx-overlay-track").trim() === "1",
    )
  ) {
    await expect(owner).toHaveCSS("scrollbar-width", "none");
    expect(
      await owner.evaluate((el) => {
        const style = getComputedStyle(el);
        return (
          el.getBoundingClientRect().width -
          el.clientWidth -
          parseFloat(style.borderLeftWidth) -
          parseFloat(style.borderRightWidth)
        );
      }),
    ).toBeLessThan(1);
    return;
  }
  if (
    await owner.evaluate(
      () =>
        CSS.supports("selector(::-webkit-scrollbar)") &&
        document.documentElement.dataset.scrollGutter === "classic",
    )
  ) {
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
async function swipe(page: Page, selector: string, release: "at rest" | "fling") {
  const box = (await page.locator(selector).boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const y = Math.min(box.y + box.height, page.viewportSize()!.height) - 12;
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

async function nativePhoneGesture(page: Page) {
  await page.bringToFront();
  // The input session and the page evaluation use separate protocol channels.
  // Return a handle only after the listeners exist, before sending touchStart.
  const observation = await page.evaluateHandle(() => ({
    release: new Promise<{
      atLift: number;
      fingerDistance: number | null;
      trusted: boolean;
      nativeRoot: boolean;
    }>((resolve) => {
      let start: number | null = null;
      let trusted = false;
      document.addEventListener(
        "touchstart",
        (e) => {
          trusted = e.isTrusted;
          start = e.changedTouches[0]!.clientY;
        },
        { once: true, passive: true },
      );
      document.addEventListener(
        "touchend",
        (e) =>
          resolve({
            atLift: scrollY,
            fingerDistance: start === null ? null : start - e.changedTouches[0]!.clientY,
            trusted: trusted && e.isTrusted && !e.defaultPrevented,
            nativeRoot: document.scrollingElement === document.documentElement,
          }),
        { once: true, passive: true },
      );
    }),
  }));
  const client = await page.context().newCDPSession(page);
  try {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 194, y: 590, id: 1 }],
    });
    for (let step = 1; step <= 5; step++) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: 194, y: 590 - 44 * step, id: 1 }],
      });
      // Give Chromium a compositor frame per move. An artificial clock can
      // collapse several moves when another worker is rendering at the same time.
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await client.detach();
  }
  const gesture = await observation.evaluate((event) => event.release);
  await observation.dispose();
  const settled = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = scrollY,
          unchanged = performance.now();
        const sample = (now: number) => {
          if (scrollY !== last) {
            last = scrollY;
            unchanged = now;
          }
          if (now - unchanged >= 180) resolve(scrollY);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
  return { ...gesture, settled };
}

async function nativeRootScrollbar(page: Page, forcedColors: "active" | "none") {
  // Headless Firefox overrides even an explicitly styled root to "none".
  // Read the browser's actual policy in an independently scrolling document.
  const native = await page.context().newPage();
  try {
    await native.emulateMedia({ forcedColors });
    const width = forcedColors === "active" ? "auto" : "thin";
    await native.setContent(
      `<!doctype html><style>html{scrollbar-width:${width}}body{height:300vh}</style>`,
    );
    return await native.locator("html").evaluate((el) => getComputedStyle(el).scrollbarWidth);
  } finally {
    await native.close();
    await page.bringToFront();
  }
}

test.describe("desktop viewport scrollbar", () => {
  test.use({ hasTouch: false, viewport: { width: 1100, height: 568 }, reducedMotion: "reduce" });
  for (const locale of ["en", "ar"]) {
    test(`${locale}: Home paints a slim native thumb over the page while scrolling and dragging`, async ({
      page,
      browserName,
    }, info) => {
      await page.goto("/" + locale);
      await page.evaluate(() => document.fonts.ready);
      const root = page.locator("html");
      await page.keyboard.press("PageDown");
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
      await expect(root).toHaveAttribute("data-scroll-activity", "idle");
      const size = () =>
        root.evaluate((el) => [innerWidth, el.clientWidth, document.body.clientWidth]);
      const { width, height } = page.viewportSize()!;
      expect(await size()).toEqual([width, width, width]);

      const rail = page.locator(".home-scrollbar");
      if (!(await rail.isVisible())) {
        await expect(root).toHaveAttribute("data-scroll-gutter", "overlay");
        await expect(root).toHaveCSS("scrollbar-width", await nativeRootScrollbar(page, "none"));
        return; // Overlay visibility is controlled by the operating system.
      }
      const gutter = await rail.evaluate(
        (el: HTMLElement) => el.getBoundingClientRect().width - el.clientWidth,
      );
      expect(gutter).toBeGreaterThan(0);
      await expect(rail).toHaveAttribute("tabindex", "-1");
      const clip = { x: width - gutter, y: 0, width: gutter, height };
      const edge = (png: Buffer) =>
        sharp(png)
          .extract({ left: clip.x, top: 0, width: gutter, height })
          .removeAlpha()
          .raw()
          .toBuffer();
      await expect(rail).toHaveAttribute("data-scroll-activity", "idle");
      const uncovered = await edge(
        await page.screenshot({ style: ".home-scrollbar { visibility: hidden !important }" }),
      );
      await expect
        .poll(
          async () => {
            const idle = await page.screenshot({ path: info.outputPath("home-idle.png") });
            return (await edge(idle)).equals(uncovered);
          },
          { message: "idle track preserves every underlying edge pixel" },
        )
        .toBe(true);
      const measureInk = (image: Buffer) => {
        const xs = new Set<number>(),
          ys = new Set<number>();
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < gutter; x++) {
            const i = 3 * (y * gutter + x);
            if (image[i] === 113 && image[i + 1] === 142 && image[i + 2] === 159) {
              xs.add(x);
              ys.add(y);
            }
          }
        }
        return { width: xs.size, centerY: (Math.min(...ys) + Math.max(...ys)) / 2 };
      };
      const ink = async (evidence?: string) => {
        const bytes = await page.screenshot(evidence ? { path: info.outputPath(evidence) } : {});
        return measureInk(await edge(bytes));
      };
      expect((await ink()).width).toBe(0);
      const pulse = await page.evaluate(() =>
        window.setInterval(() => window.scrollBy({ top: 1, behavior: "instant" }), 35),
      );
      let active = { width: 0, centerY: 0 };
      try {
        await expect(rail).toHaveAttribute("data-scroll-activity", "scrolling");
        await expect
          .poll(async () => {
            active = await ink("home-scrolling.png");
            return active.width;
          })
          .toBeGreaterThanOrEqual(2);
        expect(active.width).toBeLessThanOrEqual(4);
      } finally {
        await page.evaluate((id) => clearInterval(id), pulse);
      }
      await page.mouse.move(width - gutter / 2, active.centerY);
      await page.mouse.down();
      let held: Buffer;
      const heldY = Math.round(active.centerY + 24);
      try {
        const initial = await page.evaluate(() => scrollY);
        await page.mouse.move(width - gutter / 2, active.centerY + 24, { steps: 3 });
        await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(initial + 10);
        await expect(root).toHaveAttribute("data-scroll-activity", "idle");
        await expect(rail).toHaveAttribute("data-scroll-activity", "idle");
        held = await edge(await page.screenshot({ path: info.outputPath("home-held.png") }));
        if (browserName === "chromium") {
          // A native drag can finish in the DOM before Chromium composites
          // its fixed layers at the new document offset. Check registration
          // against the pointer before subtracting the uncovered pixels.
          await expect
            .poll(
              async () => {
                const distance = Math.abs(measureInk(held).centerY - heldY);
                if (distance <= 2) return distance;
                held = await edge(
                  await page.screenshot({ path: info.outputPath("home-held.png") }),
                );
                return Math.abs(measureInk(held).centerY - heldY);
              },
              { message: "pressed thumb follows the physical drag by 24px" },
            )
            .toBeLessThanOrEqual(2);
        }
      } finally {
        await page.mouse.up();
      }
      await page.mouse.move(50, 50);
      const released = await edge(
        await page.screenshot({ style: ".home-scrollbar { visibility:hidden!important }" }),
      );
      // Firefox shades the pressed native thumb. Measure its painted width
      // against the actual uncovered section at the same scroll offset.
      for (let y = heldY - 8; y <= heldY + 8; y++) {
        let painted = 0;
        for (let x = 0; x < gutter; x++) {
          const i = 3 * (y * gutter + x);
          if (!held.subarray(i, i + 3).equals(released.subarray(i, i + 3))) painted++;
        }
        expect(painted, `held thumb pixels on row ${y}`).toBeGreaterThanOrEqual(2);
        expect(painted).toBeLessThanOrEqual(4);
      }
      await expect
        .poll(async () => (await edge(await page.screenshot())).equals(released))
        .toBe(true);
      expect(await size()).toEqual([width, width, width]);
      // A native scrollbar drag focuses its scroll owner. Chromium may still be
      // finishing the End key's compositor scroll after it reports the last
      // pixel. Issuing the opposite key during that same gesture can be ignored
      // even on an ordinary unstyled document.
      const endGesture = await page.evaluateHandle(() => ({
        settled: new Promise<void>((resolve) => {
          const rail = document.querySelector<HTMLElement>(".home-scrollbar")!;
          const owner = document.activeElement === rail ? rail : document;
          const offset = owner === rail ? rail : document.documentElement;
          const done = () => {
            if (Math.abs(offset.scrollHeight - offset.clientHeight - offset.scrollTop) <= 1) {
              owner.removeEventListener("scrollend", done);
              resolve();
            }
          };
          owner.addEventListener("scrollend", done);
        }),
      }));
      await page.keyboard.press("End");
      await endGesture.evaluate((observer) => observer.settled);
      await endGesture.dispose();
      await expect
        .poll(() => root.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
        .toBeLessThanOrEqual(1);
      await page.keyboard.press("Home");
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    });
  }

  test("Home respects forced colors and leaves native document navigation available", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/en");
    await expect(page.locator(".home-scrollbar")).toBeHidden();
    await expect(page.locator("html")).toHaveCSS(
      "scrollbar-width",
      await nativeRootScrollbar(page, "active"),
    );
    await page.keyboard.press("Tab");
    await expect(page.locator(".skip-link")).toBeFocused();
    await page.keyboard.press("PageDown");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  });
});

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: a narrow Home page keeps its full width through a native touch fling`, async ({
    page,
    browserName,
  }, info) => {
    test.skip(
      browserName !== "chromium",
      "The native touch input fixture uses the Chromium protocol.",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/" + locale);
    await page.evaluate(() => document.fonts.ready);
    const control = await page.context().newPage();
    await control.setViewportSize({ width: 390, height: 844 });
    await control.setContent(
      `<!doctype html><html dir="${locale === "ar" ? "rtl" : "ltr"}"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;height:1000vh"></body></html>`,
    );
    const reference = await nativePhoneGesture(control);
    await control.close();
    const home = await nativePhoneGesture(page);
    await info.attach("native-touch-reference", {
      body: JSON.stringify({ reference, home }),
      contentType: "application/json",
    });
    for (const result of [reference, home]) {
      expect(result).toMatchObject({ fingerDistance: 220, trusted: true, nativeRoot: true });
      expect(result.atLift).toBeGreaterThan(150);
      expect(result.settled).toBeGreaterThanOrEqual(result.atLift);
    }
    // Platforms that deliver a kinetic tail after touchend must retain it.
    // Some headless drivers finish their movement before delivering touchend.
    if (reference.settled > reference.atLift) expect(home.settled).toBeGreaterThan(home.atLift);
    await expect(page.locator("html")).toHaveAttribute("data-scroll-activity", "idle");
    expect(
      await page.evaluate(() => [
        document.documentElement.clientWidth,
        document.documentElement.scrollWidth,
      ]),
    ).toEqual([390, 390]);
    await page.screenshot({ path: info.outputPath("phone-home-idle.png") });
  });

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
        await page.locator("#ds-tool-artwork").click();
        await thinScrollbar(page, "#ds-library-panel");
        await page.locator(".ds-library-host .ds-panel-back").click();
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
