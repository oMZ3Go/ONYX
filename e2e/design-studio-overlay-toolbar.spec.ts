import { test, expect } from "./browser-test";
import { setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;

  test(
    locale + " preview and arrangement share native focus, backdrop and reversible dismissal",
    async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "en" ? "light" : "dark");
      const preview = page.locator(".ds-library-preview").nth(1);
      const arrange = page.locator(".ds-arrange-trigger");
      for (const reducedMotion of ["no-preference", "reduce"] as const) {
        await page.emulateMedia({ reducedMotion });
        for (const [trigger, closeLabel] of [
          [preview, copy.imagePreview.close],
          [arrange, copy.overlayTools.closeArrange],
        ] as const) {
          await trigger.focus();
          await trigger.press("Enter");
          const dialog = page.locator("dialog.ds-overlay:modal");
          const close = dialog.getByRole("button", { name: closeLabel, exact: true });
          await expect(close).toBeFocused();
          const count = await dialog.evaluate((el) => el.getAnimations().length);
          expect(count).toBe(reducedMotion === "reduce" ? 0 : 1);
          if (count) {
            const leaving = await dialog.evaluate(async (el) => {
              const motion = el.getAnimations()[0]!;
              await motion.finished;
              // Observe the actual dismissal inside the frame where React commits it.
              return new Promise<boolean>((resolve) => {
                const state = new MutationObserver(() => {
                  if ((el as HTMLElement).dataset.open !== "false") return;
                  state.disconnect();
                  resolve(
                    el.matches(":modal") &&
                      (el as HTMLElement).inert &&
                      el.getAnimations().includes(motion),
                  );
                });
                state.observe(el, { attributes: true, attributeFilter: ["data-open"] });
                (el.querySelector(".ds-overlay-close") as HTMLButtonElement).click();
              });
            });
            expect(leaving).toBe(true);
          } else await close.press("Enter");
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
      " physical right view rail and complete toolbar stay reachable at normal and fullscreen sizes",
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
          if (fullscreen) await page.locator("#ds-fullscreen").click();
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              ),
          );
          const more = page.locator(".ds-tools-trigger");
          const grid = page.locator(".ds-grid-toggle");
          if ((await grid.getAttribute("aria-pressed")) === "true") await grid.click();
          const bounds = () => page.locator(".ds-workspace-actions").boundingBox();
          const before = await bounds();
          await grid.click();
          const after = await bounds();
          expect(after).toEqual(before);
          if (await more.isVisible()) {
            await more.click();
            await expect(more).toHaveAttribute("aria-expanded", "true");
          }
          const state = await page.locator(".ds-canvas").evaluate((canvas) => {
            const rect = (s: string) => canvas.querySelector(s)!.getBoundingClientRect();
            const hit = (el: Element) => {
              const b = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2),
              );
            };
            const stage = rect(".ds-stage"),
              rail = rect(".ds-view-control"),
              bar = canvas.querySelector<HTMLElement>(".ds-workspace-actions")!;
            const magnet = rect(".ds-snap-toggle"),
              smart = rect(".ds-smart-toggle");
            const pointer = rect(".ds-select-tool"),
              svg = rect(".ds-select-tool svg");
            const buttons = [
              ...canvas.querySelectorAll(
                ".ds-workspace-actions button, .ds-editing-rail .ds-command-bank button, .ds-view-control button",
              ),
            ];
            return {
              stageHeight: stage.height,
              railRight:
                rail.left > stage.left + stage.width / 2 &&
                rail.right <= canvas.getBoundingClientRect().right + 1,
              iconOffset: [
                // Rail icons center in square targets; labeled palette icons have a 10px leading inset.
                canvas.querySelector(".ds-command-bank:popover-open")
                  ? Math.abs(
                      (getComputedStyle(canvas).direction === "rtl"
                        ? pointer.right - svg.right
                        : svg.left - pointer.left) - 10,
                    )
                  : Math.abs(pointer.x + pointer.width / 2 - (svg.x + svg.width / 2)),
                Math.abs(pointer.y + pointer.height / 2 - (svg.y + svg.height / 2)),
              ],
              toolbarHeight: bar.clientHeight,
              overflow: bar.scrollWidth - bar.clientWidth,
              magnetGap: Math.max(
                magnet.left - smart.right,
                smart.left - magnet.right,
                magnet.top - smart.bottom,
                smart.top - magnet.bottom,
              ),
              actions: buttons.map((el) => ({
                name: el.getAttribute("aria-label"),
                reachable: hit(el),
                size: Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height),
              })),
            };
          });
          expect(state.railRight).toBe(true);
          expect(state.overflow).toBeLessThanOrEqual(1);
          expect(Math.max(...state.iconOffset)).toBeLessThan(1);
          expect(state.magnetGap).toBeGreaterThanOrEqual(5);
          expect(state.actions.length).toBe(16);
          for (const action of state.actions) {
            expect(action.reachable, width + " " + action.name).toBe(true);
            expect(action.size, width + " " + action.name).toBeGreaterThanOrEqual(44);
          }
          records.push({ width, height, fullscreen, ...state });
          if (await more.isVisible()) {
            await page.keyboard.press("Escape");
            await expect(more).toHaveAttribute("aria-expanded", "false");
          }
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
      await page.locator(".ds-view-control button").first().click();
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
      await page.keyboard.press("Tab");
      await surface.focus();
      await expect(surface).toBeFocused();
      expect(
        await surface.evaluate(
          (el) => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none",
        ),
      ).toBe(true);
    },
  );
}

test("expanded phone sheets leave the physical-right view controls and camera reachable", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() =>
    localStorage.setItem(
      "onyx-studio-panels-v1",
      JSON.stringify({ size: "expanded", dock: "bottom" }),
    ),
  );
  for (const [width, height, locale] of [
    [320, 568, "ar"],
    [568, 320, "en"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/" + locale + "/design-studio");
    await page.locator("#ds-toggle-library").click();
    await expect(page.locator(".ds-canvas")).toHaveAttribute("data-short-controls", "true");
    const garment = page.locator(".ds-garments img").first();
    await expect
      .poll(async () => (await garment.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(width > height ? 44 : 90);
    if (width > height) {
      const camera = (await page.locator(".ds-workspace-actions").boundingBox())!;
      const image = (await garment.boundingBox())!;
      expect(image.x + image.width).toBeLessThanOrEqual(camera.x);
    }
    const rail = page.locator(".ds-view-control");
    const opener = page.locator(".ds-view-trigger");
    if (await opener.isVisible()) {
      await opener.click();
      await expect(opener).toHaveAttribute("aria-expanded", "true");
    }
    const buttons = rail.locator("button");
    const geometry = await buttons.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          x: r.x,
          y: r.y,
          size: Math.min(r.width, r.height),
          hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
        };
      }),
    );
    expect(geometry).toHaveLength(3);
    for (const [i, b] of geometry.entries()) {
      expect(b.hit).toBe(true);
      expect(b.size).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThan(width / 2);
      if (i) expect(b.y).toBeGreaterThanOrEqual(geometry[i - 1]!.y + 44);
    }
    await buttons.nth(2).click();
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "both");
    await page.locator("#ds-fullscreen").click();
    await expect(page.locator("#ds-fullscreen")).toHaveAttribute("aria-pressed", "true");
  }
});
