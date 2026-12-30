import {
  selectMobileTab,
  setStudioMode,
  setStudioView,
  clickExposedWorkspace,
  setStudioTheme,
} from "./studio-controls";
import { mkdir } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

test.use({ hasTouch: true });
const shots = ".cache/phase-03/refinements";
async function settle(page: Page) {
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
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png`, animations: "allow" });
}
async function drag(page: Page, selector: string, dx: number, dy: number) {
  const box = (await page.locator(selector).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: the two upper panels keep their reading order, focus and retained content`, async ({
    page,
  }) => {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/${locale}/design-studio`);
      const controls = page.locator(".ds-upper-panels > button");
      const library = controls.nth(0),
        inspector = controls.nth(1);
      await expect(library).toHaveAccessibleName(copy.library.title);
      await expect(inspector).toHaveAccessibleName(copy.properties.title);
      const boxes = await controls.evaluateAll((nodes) =>
        nodes.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x,
            w: r.width,
            h: r.height,
            owns: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          };
        }),
      );
      expect(boxes.every((b) => b.owns && b.h >= 44)).toBe(true);
      expect(boxes[0]!.x < boxes[1]!.x).toBe(locale === "en");
      await selectMobileTab(page, "text");
      await page.locator(".ds-text-library textarea").fill("ONYX 42");
      await selectMobileTab(page, "layers");
      await expect(library).toHaveAttribute("aria-expanded", "false");
      await expect(inspector).toHaveAttribute("aria-expanded", "false");
      await selectMobileTab(page, "text");
      await expect(page.locator(".ds-text-library textarea")).toHaveValue("ONYX 42");
      await expect(page.locator("#ds-sheet-heading")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator(".ds-sheet-fullscreen")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator(".ds-sheet-pin")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator(".ds-sheet-close")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#ds-mobile-tools")).toBeHidden();
      await expect(library).toBeFocused();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    }
  });
  test(`${locale}: transition frames stay below panels and header through rapid high-zoom view changes`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "balanced"));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/design-studio`);
    await settle(page);
    while (Number(await page.locator(".ds-viewport").getAttribute("data-zoom")) < 300)
      await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
    await page.locator(".ds-hand").click();
    await drag(page, ".ds-viewport", 0, -180);
    await settle(page);
    expect((await page.locator(".ds-garments img").first().boundingBox())!.y).toBeLessThan(
      (await page.locator(".ds-header").boundingBox())!.height,
    );
    await capture(page, `${locale}-desktop-under-header`);
    for (const theme of ["dark", "light"]) {
      await setStudioTheme(page, theme);
      for (const collapsed of [false, true]) {
        if (collapsed) await page.locator("#ds-desktop-library").click();
        await setStudioView(page, "front");
        await settle(page);
        for (const view of ["back", "both", "front"] as const) {
          // Pause the actual running crossfade on its first frame, never a
          // recreated mock. Screenshots below sample its real compositor state.
          await page.evaluate(async (index) => {
            document.querySelector<HTMLButtonElement>("#ds-view-menu")!.click();
            const items = document.querySelectorAll<HTMLButtonElement>(
              "#ds-view-menu-menu [role=menuitemradio]",
            );
            items[index]!.click();
            await new Promise<void>((resolve) => {
              const pause = () => {
                const animations = document
                  .querySelector(".ds-garment-scene")!
                  .getAnimations({ subtree: true });
                if (animations.length < 2) {
                  requestAnimationFrame(pause);
                  return;
                }
                animations.forEach((a) => {
                  a.pause();
                  a.currentTime = 0;
                });
                resolve();
              };
              requestAnimationFrame(pause);
            });
          }, ["front", "back", "both"].indexOf(view));
          for (const time of [40, 120, 200]) {
            await page.locator(".ds-garment-scene").evaluate(
              (el, t) =>
                el.getAnimations({ subtree: true }).forEach((a) => {
                  a.currentTime = t;
                }),
              time,
            );
            const layers = await page.evaluate(() => {
              const opacity = getComputedStyle(document.querySelector(".ds-garments")!).opacity;
              const panels = [...document.querySelectorAll(".ds-panel-host")].map((el) => {
                const b = el.getBoundingClientRect();
                return !!document
                  .elementFromPoint(b.x + b.width / 2, b.y + 24)
                  ?.closest(".ds-panel-host");
              });
              const header = document.querySelector(".ds-header")!;
              const h = header.getBoundingClientRect();
              return {
                opacity: Number(opacity),
                panels,
                header: !!document
                  .elementFromPoint(h.width / 2, h.height / 2)
                  ?.closest(".ds-header"),
                native: document
                  .getAnimations()
                  .some(
                    (a) =>
                      !!(a.effect as KeyframeEffect).pseudoElement?.includes("view-transition"),
                  ),
                blur: getComputedStyle(document.querySelector(".ds-inspector-host")!)
                  .backdropFilter,
              };
            });
            expect(layers.opacity).toBeGreaterThan(0);
            expect(layers.opacity).toBeLessThan(1);
            expect(layers.panels).toEqual([true, true]);
            expect(layers.header).toBe(true);
            expect(layers.native).toBe(false);
            expect(layers.blur).toBe(
              (
                { low: "none", balanced: "blur(5px)", high: "blur(14px)" } as Record<string, string>
              )[(await page.locator(".ds-page").getAttribute("data-performance"))!],
            );
            await capture(
              page,
              `${locale}-${theme}-${collapsed ? "collapsed" : "panels"}-${view}-${time}ms`,
            );
          }
          await page
            .locator(".ds-garment-scene")
            .evaluate((el) => el.getAnimations({ subtree: true }).forEach((a) => a.finish()));
          await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
        }
        if (collapsed) await page.locator("#ds-desktop-library").click();
      }
    }
    await page.evaluate(async () => {
      for (const index of [0, 2, 1, 2, 0, 1, 2]) {
        document.querySelector<HTMLButtonElement>("#ds-view-menu")!.click();
        const items = document.querySelectorAll<HTMLButtonElement>(
          "#ds-view-menu-menu [role=menuitemradio]",
        );
        items[index]!.click();
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (document.querySelectorAll(".ds-garments-exit").length > 1)
          throw new Error("Stale outgoing scene");
      }
    });
    await settle(page);
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "both");
    await expect(page.locator(".ds-garment img")).toHaveCount(2);
    await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
    await expect(page.locator(".ds-header a").first()).toBeInViewport();
    expect(
      await page.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth - innerWidth,
          document.documentElement.scrollHeight - innerHeight,
        ),
      ),
    ).toBeLessThanOrEqual(1);
  });
  test(`${locale}: scoped selection and reduced-motion keyboard controls`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "artwork");
    const size = page.locator(".ds-sheet-fullscreen");
    await size.focus();
    await page.keyboard.press("Space");
    await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("data-fullscreen", "true");
    await expect(size).toBeFocused();
    await settle(page);
    await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
    for (const selector of [
      ".ds-header h1",
      "#ds-view-menu",
      ".ds-sheet-fullscreen",
      ".ds-sheet-pin",
    ])
      await expect(page.locator(selector).first()).toHaveCSS("user-select", "none");
    // Test-only editable fixtures verify the scope without shipping deferred tools.
    await page.evaluate(() => {
      const holder = document.createElement("div");
      holder.id = "selection-fixtures";
      holder.style.cssText =
        "position:fixed;top:120px;left:12px;z-index:10;background:white;color:black";
      holder.innerHTML =
        '<input aria-label="Selection input" value="select this text"><textarea aria-label="Selection textarea">select this text</textarea><div contenteditable="true" role="textbox" aria-label="Editable text"><span>select this text</span></div><p data-copyable>copy this data</p>';
      document.querySelector(".ds-page")!.append(holder);
    });
    for (const selector of ["input", "textarea", "[contenteditable] span", "[data-copyable]"])
      await expect(page.locator(`#selection-fixtures ${selector}`)).toHaveCSS(
        "user-select",
        "text",
      );
    for (const label of ["Selection input", "Selection textarea"]) {
      const input = page.getByRole("textbox", { name: label, exact: true });
      await input.focus();
      await page.keyboard.press("ControlOrMeta+A");
      expect(
        await input.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!),
      ).toBe(16);
    }
    await page.getByRole("textbox", { name: "Editable text", exact: true }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    expect(await page.evaluate(() => getSelection()?.toString())).toBe("select this text");
    await page.locator("#selection-fixtures").evaluate((el) => el.remove());
    await page.keyboard.press("Escape");
    await expect(page.locator("#ds-mobile-tools")).toBeHidden();
  });
  test(`${locale}: the sheet stays open through camera gestures and resumes after fullscreen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "text");
    const sheet = page.locator("#ds-mobile-tools");
    await setStudioMode(page, "hand");
    const original = await sheet.boundingBox();
    await drag(page, ".ds-viewport", 28, 16);
    await expect(sheet).toBeVisible();
    await page.locator("#ds-fullscreen").tap();
    await expect(sheet).toBeHidden();
    await expect(page.locator(".ds-upper-panels")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeVisible();
    await settle(page);
    expect((await sheet.boundingBox())!.height).toBeCloseTo(original!.height, 0);
    await expect(sheet).toHaveAttribute("data-tab", "text");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });
  test(`${locale}: cancelled touches leave the active destination and canvas history intact`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "artwork");
    const client = await context.newCDPSession(page);
    for (const selector of ["#ds-toggle-inspector", ".ds-sheet-close", ".ds-sheet-fullscreen"]) {
      const r = (await page.locator(selector).boundingBox())!;
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }],
      });
      await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
      await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("data-tab", "artwork");
      await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("data-fullscreen", "false");
    }
    await client.detach();
    await page.locator(".ds-sheet-pin").tap();
    await clickExposedWorkspace(page);
    await expect(page.locator("#ds-mobile-tools")).toBeVisible();
    await page.locator(".ds-sheet-pin").tap();
    await clickExposedWorkspace(page);
    await expect(page.locator("#ds-mobile-tools")).toBeHidden();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", "0");
  });
}
