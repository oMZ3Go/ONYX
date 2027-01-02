import { openTool } from "./studio-panels";
import { test, expect } from "./browser-test";
import {
  openStudioSettings,
  confirmStudioSettings,
  selectMobileTab,
  setStudioView,
  showEditingTools,
  observeBrush,
  setStudioTheme,
  type MotionProbe,
} from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;

  test(
    locale + " preview and arrangement share native focus, backdrop and reversible dismissal",
    async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      // Inspect the full motion track independently of Auto adapting under test load.
      await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "en" ? "light" : "dark");
      await openTool(page, "artwork");
      const preview = page.locator(".ds-library-preview").nth(1);
      const arrange = page.locator(".ds-arrange-trigger");
      for (const reducedMotion of ["no-preference", "reduce"] as const) {
        await page.emulateMedia({ reducedMotion });
        for (const [trigger, closeLabel] of [
          [preview, copy.imagePreview.close],
          [arrange, copy.overlayTools.closeArrange],
        ] as const) {
          if (reducedMotion === "no-preference") await observeBrush(page, { once: true });
          await trigger.focus();
          await trigger.press("Enter");
          const dialog = page.locator("dialog.ds-overlay:modal");
          const close = dialog.getByRole("button", { name: closeLabel, exact: true });
          await expect(close).toBeFocused();
          if (reducedMotion === "no-preference") {
            const opening = await dialog.evaluate((el: MotionProbe) => {
              const motion = el.brush!;
              const frames = (motion.effect as KeyframeEffect)
                .getKeyframes()
                .map((frame) => frame.maskPosition);
              const count = el.getAnimations().length;
              motion.play();
              return { frames, count };
            });
            expect(opening).toEqual({ count: 1, frames: ["100% 0%", "0% 0%"] });
            await expect(dialog).toHaveCSS("mask-image", "none");
            expect(await dialog.evaluate((el) => el.getAnimations().length)).toBe(0);
            // A settled window releases its mask. The new exit track must retrace the
            // same surface while native modality still protects the workspace.
            const leaving = await dialog.evaluate(
              (el: HTMLElement) =>
                new Promise<{
                  modal: boolean;
                  inert: boolean;
                  surface: boolean;
                  frames: unknown[];
                  rate: number;
                }>((resolve, reject) => {
                  const state = new MutationObserver(async () => {
                    if (el.dataset.open !== "false") return;
                    state.disconnect();
                    const motion = el.getAnimations()[0];
                    if (!motion) {
                      reject(new Error("Missing exit motion"));
                      return;
                    }
                    const effect = motion.effect as KeyframeEffect;
                    const modal = el.matches(":modal");
                    const inert = el.inert;
                    await motion.ready;
                    resolve({
                      modal,
                      inert,
                      surface: effect.target === el,
                      frames: effect.getKeyframes().map((frame) => frame.maskPosition),
                      rate: motion.playbackRate,
                    });
                  });
                  state.observe(el, { attributes: true, attributeFilter: ["data-open"] });
                  (el.querySelector(".ds-overlay-close") as HTMLButtonElement).click();
                }),
            );
            expect(leaving).toMatchObject({
              modal: true,
              inert: true,
              surface: true,
              frames: opening.frames,
            });
            expect(leaving.rate).toBeLessThan(0);
          } else {
            expect(await dialog.evaluate((el) => el.getAnimations().length)).toBe(0);
            await close.press("Enter");
          }
          await expect(dialog).toHaveCount(0);
          await expect(trigger).toBeFocused();
          await trigger.click();
          await page.keyboard.press("Escape");
          await expect(dialog).toHaveCount(0);
          await expect(trigger).toBeFocused();
          await trigger.click();
          await page.mouse.click(2, 2);
          await expect(dialog).toHaveCount(0);
          await expect(trigger).toBeFocused();
        }
      }
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    },
  );

  test(
    locale +
      " desktop and mobile View menus and complete editing toolbar stay reachable at normal and fullscreen sizes",
    async ({ page }, info) => {
      test.setTimeout(120000);
      const records = [];
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "en" ? "light" : "dark");
      for (const [width, height] of [
        [320, 568],
        [360, 740],
        [375, 812],
        [390, 844],
        [430, 932],
        [820, 1180],
        [844, 390],
        [1180, 820],
        [1440, 900],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect(page.locator(".ds-viewport")).toHaveAttribute("data-max-zoom", /\d+/);
        for (const fullscreen of [false, true]) {
          if (fullscreen && width < 1000) await page.locator("#ds-fullscreen").click();
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              ),
          );
          await expect(page.locator(".ds-tools-trigger")).toHaveCount(0);
          const mobile = width < 1000;
          if (mobile) await showEditingTools(page);
          else await openStudioSettings(page);
          const grid = page.locator(
            mobile
              ? "#ds-tools-menu-menu [data-item=grid]"
              : ".ds-arrange-settings [data-setting=grid]",
          );
          if ((await grid.getAttribute(mobile ? "aria-checked" : "aria-pressed")) === "true")
            await grid.click();
          const bounds = () => page.locator(".ds-workspace-actions").boundingBox();
          const before = await bounds();
          await grid.click();
          if (mobile) {
            await expect(page.locator("#ds-tools-menu-menu [data-item=snap]")).toBeInViewport();
            await page.keyboard.press("Escape");
          } else {
            await expect(page.locator("[data-setting=snap]")).toBeEnabled();
            await confirmStudioSettings(page);
          }
          const after = await bounds();
          expect(after).toEqual(before);
          if (fullscreen && !mobile) await page.locator("#ds-fullscreen").click();
          const state = await page.locator(".ds-canvas").evaluate((canvas) => {
            const rect = (s: string) => canvas.querySelector(s)!.getBoundingClientRect();
            const hit = (el: Element) => {
              const b = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2),
              );
            };
            const mobile = canvas.dataset.mobile === "true";
            const stage = rect(".ds-stage"),
              rail = rect(".ds-view-control,#ds-view-menu"),
              bar = canvas.querySelector<HTMLElement>(".ds-workspace-actions")!;
            const hood = rect("#ds-hood-view");
            const widthOfPair = rail.width + (Math.abs(hood.y - rail.y) < 1 ? hood.width : 0);
            const magnet = mobile ? null : rect(".ds-smart-toggle"),
              mainRail = mobile ? null : rect(".ds-command-bank");
            const pointer = rect(".ds-select-tool,.ds-mode-toggle"),
              svg = rect(".ds-select-tool svg,.ds-mode-toggle svg");
            const buttons = [
              ...canvas.querySelectorAll(
                ".ds-workspace-actions button, .ds-editing-rail button, .ds-view-control button",
              ),
            ].filter((button) => button.getClientRects().length);
            return {
              stageHeight: stage.height,
              garmentOffset: Math.abs(
                rect(".ds-garments img").x +
                  rect(".ds-garments img").width / 2 -
                  (canvas.getBoundingClientRect().left + canvas.getBoundingClientRect().width / 2),
              ),
              railRight:
                canvas.dataset.mobile === "true"
                  ? canvas.querySelector(".ds-view-control") === null &&
                    bar.contains(canvas.querySelector("#ds-view-menu")) &&
                    Math.abs(
                      (widthOfPair === rail.width ? rail.x : Math.min(hood.x, rail.x)) +
                        widthOfPair / 2 -
                        (bar.getBoundingClientRect().x + bar.getBoundingClientRect().width / 2),
                    ) < 1
                  : mainRail !== null && rail.left >= mainRail.left && rail.right <= mainRail.right,
              iconOffset: [
                Math.abs(pointer.x + pointer.width / 2 - (svg.x + svg.width / 2)),
                Math.abs(pointer.y + pointer.height / 2 - (svg.y + svg.height / 2)),
              ],
              toolbarHeight: bar.clientHeight,
              overflow: bar.scrollWidth - bar.clientWidth,
              magnetGap:
                magnet && mainRail
                  ? Math.min(magnet.top - mainRail.top, mainRail.bottom - magnet.bottom)
                  : null,
              editingCount: canvas.querySelectorAll(".ds-editing-rail button:not([data-item])")
                .length,
              actions: buttons.map((el) => ({
                name: el.getAttribute("aria-label"),
                reachable: hit(el),
                size: Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height),
              })),
            };
          });
          expect(state.railRight).toBe(true);
          expect(state.garmentOffset).toBeLessThan(1);
          expect(state.overflow).toBeLessThanOrEqual(1);
          expect(Math.max(...state.iconOffset)).toBeLessThan(1);
          if (!mobile) expect(state.magnetGap).toBeCloseTo(4, 1);
          expect(state.editingCount).toBe(mobile ? 0 : 5);
          expect(state.actions.length).toBe(mobile ? 8 : 11);
          for (const action of state.actions) {
            expect(action.reachable, width + " " + action.name).toBe(true);
            expect(action.size, width + " " + action.name).toBeGreaterThanOrEqual(44);
          }
          records.push({ width, height, fullscreen, ...state });
          if (fullscreen) await page.keyboard.press("Escape");
        }
      }
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
      await info.attach("workspace-layout", {
        body: JSON.stringify(records),
        contentType: "application/json",
      });
    },
  );

  test(
    locale +
      " Shift alone leaves pointer canvas focus quiet and preserves keyboard selection and nudge",
    async ({ page }) => {
      await page.goto("/" + locale + "/design-studio");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await setStudioView(page, "front");
      await openTool(page, "artwork");
      await page.locator(".ds-library-add").first().click();
      const hit = page.locator(".ds-garments .ds-object-hit").first(),
        surface = page.locator(".ds-garments .ds-editor-surface").first();
      await hit.click();
      await expect(surface).toBeFocused();
      const transform = await hit.getAttribute("data-transform");
      const camera = () =>
        page
          .locator(".ds-viewport")
          .evaluate((el) => [
            el.getAttribute("data-zoom"),
            el.getAttribute("data-pan-x"),
            el.getAttribute("data-pan-y"),
          ]);
      const before = await camera();
      await page.keyboard.down("Shift");
      await expect(surface).toHaveCSS("outline-style", "none");
      await expect(hit).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.up("Shift");
      await expect(hit).toHaveAttribute("data-transform", transform!);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
      expect(await camera()).toEqual(before);
      await page.keyboard.press("Shift+ArrowRight");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
      expect(JSON.parse((await hit.getAttribute("data-transform"))!).centerX).toBe(
        JSON.parse(transform!).centerX + 10,
      );
      const fit = page.locator(".ds-fit");
      const pointerShadow = await fit.evaluate((el) => getComputedStyle(el).boxShadow);
      await page.keyboard.press("Tab");
      await surface.focus();
      await expect(surface).toBeFocused();
      expect(
        await surface.evaluate(
          (el) => el.matches(":focus-visible") && !el.hasAttribute("data-pointer-focus"),
        ),
      ).toBe(true);
      // V7 signals keyboard focus on Fit so the artwork stays unobstructed.
      await expect(fit).not.toHaveCSS("box-shadow", pointerShadow);
      await expect(fit).toHaveCSS("box-shadow", /inset/);
    },
  );
}

test("docked phone panels preserve seven direct editing commands and the View menu", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height, locale] of [
    [320, 568, "ar"],
    [568, 320, "en"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/" + locale + "/design-studio");
    await selectMobileTab(page, "artwork");
    await expect(page.locator("#ds-view-menu")).toHaveCount(1);
    await expect(page.locator(".ds-tools-trigger,.ds-view-control,.ds-view-trigger")).toHaveCount(
      0,
    );
    const garment = page.locator(".ds-garments img").first();
    await expect
      .poll(async () => (await garment.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);
    const targets = page.locator(".ds-mobile-commands button:visible");
    expect(await targets.count()).toBe(8);
    for (const target of await targets.all()) {
      await expect
        .poll(() =>
          target.evaluate((button) => {
            const r = button.getBoundingClientRect();
            return (
              r.width >= 44 &&
              r.height >= 44 &&
              button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          }),
        )
        .toBe(true);
    }
    for (const view of ["both", "front", "back"] as const) {
      await setStudioView(page, view);
      await expect(page.locator("#ds-view-menu")).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", view);
    }
    await page.locator("#ds-fullscreen").click();
    await expect(page.locator("#ds-fullscreen")).toHaveAttribute("aria-pressed", "true");
  }
});
