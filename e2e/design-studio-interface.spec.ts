import { showLayers, openTool } from "./studio-panels";
import { expect, test } from "./browser-test";
import { setStudioTheme } from "./studio-controls";
import { shapeCatalog } from "../src/modules/design-studio/editor/vector-catalog";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: hoodie controls, stack icons, property sections and library navigation`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    const theme = locale === "en" ? "dark" : "light";
    await setStudioTheme(page, theme);
    for (const section of ["upload", "text", "shapes", "saved"] as const) {
      const back = page.locator('[data-panel="library"] .ds-panel-back');
      if (await back.isVisible()) await back.click();
      const tab = page.locator(`#ds-tool-${section}`);
      await expect(tab).toHaveAccessibleName(copy.library[section]);
      await expect(tab.locator(".ds-chevron")).toHaveCount(1);
      await tab.click();
      const content = page.locator(`#ds-tool-content-${section}`);
      if (section === "text") {
        await expect(
          content.getByRole("textbox", { name: copy.textEditing.content }),
        ).toBeEditable();
        await expect(content.locator(".ds-text-add")).toBeEnabled();
        continue;
      }
      if (section === "upload") {
        await expect(content.locator("input[type=file]")).toHaveCount(1);
        await expect(content.getByRole("button", { name: copy.uploads.choose })).toBeEnabled();
        continue;
      }
      if (section === "shapes") {
        await expect(content.locator(".ds-vector-card")).toHaveCount(shapeCatalog.length);
        await content.locator('[data-vector-id="rectangle"]').click();
        await expect(content.locator(".ds-vector-add")).toBeEnabled();
        await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
        continue;
      }
      await expect(content.locator(".ds-project-empty")).toBeVisible();
      await expect(content.locator("input[type=file]")).toHaveAttribute("accept", ".ox");
      await expect(content.locator(".ds-project-primary")).toBeEnabled();
    }
    await openTool(page, "garment");
    await expect(page.locator(".ds-color-panel")).toContainText(copy.properties.color);
    await openTool(page, "artwork");
    await page.locator(".ds-artwork").first().click();
    await expect(page.locator(".ds-object-hit")).toHaveCount(0);
    // Repeated explicit additions of the inspected reference remain independent objects.
    const add = page.locator(".ds-library-add").first();
    await add.click();
    await add.click();
    await expect(page.locator(".ds-object-hit")).toHaveCount(2);
    const props = page.locator(".ds-transform-controls");
    const layers = page.locator(".ds-layer-order-tools");
    const floating = page.locator(".ds-context-toolbar");
    const icon = (group: typeof layers, label: string) =>
      group.getByRole("button", { name: label, exact: true }).locator("svg").innerHTML();
    await showLayers(page);
    await expect(page.locator(".ds-layer-order-toggle")).toHaveCount(0);
    const graphics = await Promise.all(
      [copy.layers.up, copy.layers.down, copy.layers.front, copy.layers.back].map((label) =>
        icon(layers, label),
      ),
    );
    expect(new Set(graphics).size).toBe(4);
    expect(await icon(floating, copy.editor.forward)).toBe(graphics[0]);
    expect(await icon(floating, copy.editor.backward)).toBe(graphics[1]);

    await expect(layers.getByRole("button", { name: copy.layers.up })).toBeDisabled();
    await layers.getByRole("button", { name: copy.layers.down }).click();
    await expect(layers.getByRole("button", { name: copy.layers.up })).toBeEnabled();
    await page.locator(".ds-layer-edit").click();
    await page.locator("#ds-element-more").click();
    const menuIcon = (name: string) =>
      page.getByRole("menuitem", { name, exact: true }).locator("svg").innerHTML();
    expect(await menuIcon(copy.editor.bringFront)).toBe(graphics[2]);
    expect(await menuIcon(copy.editor.sendBack)).toBe(graphics[3]);
    await page.keyboard.press("Escape");
    await expect(page.locator("#ds-element-more")).toBeFocused();
    for (const name of [copy.elementPanel.flipX, copy.elementPanel.flipY])
      await expect(
        page.locator(".ds-element-actions").getByRole("button", { name, exact: true }),
      ).toBeVisible();
    for (const heading of [
      copy.elementPanel.position,
      copy.editor.align,
      copy.elementPanel.size,
      copy.elementPanel.rotation,
      copy.elementPanel.appearance,
    ]) {
      await expect(props.locator("legend").filter({ hasText: heading }).first()).toBeVisible();
    }
    await expect(page.locator(".ds-viewport")).toHaveAccessibleName(copy.workspace.preview);
    const full = page.locator("#ds-fullscreen");
    await full.click();
    await expect(page.locator(".ds-editing-rail .ds-smart-toggle")).toHaveAccessibleName(
      copy.workspace.smartAlignment,
    );
    await page.mouse.move(1, 1);
    const bounds = await full.boundingBox();
    const background = await full.evaluate((el) => getComputedStyle(el).backgroundColor);
    await full.hover();
    await expect
      .poll(() => full.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(background);
    await expect(full).toHaveAttribute("aria-pressed", "true");
    expect(await full.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
    await page.mouse.move(1, 1);
    await expect(full).toHaveCSS("background-color", background);
    expect(await full.boundingBox()).toEqual(bounds);
    await full.press("Tab");
    await full.focus();
    await expect(full).toHaveCSS("outline-style", "solid");
    await info.attach(`fullscreen-${locale}-${theme}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await full.press("Escape");
    await expect(full).toBeFocused();
  });
}

for (const motion of ["reduce", "no-preference"] as const) {
  test(`selection affordances accept input immediately and animate once (${motion})`, async ({
    page,
  }, info) => {
    await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto("/en/design-studio");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    const hit = page.locator(".ds-garments .ds-object-hit");
    await expect(hit).toHaveCount(1);
    const surface = page.locator(".ds-garments canvas").first();
    const frame = page.locator(".ds-selection-box");
    const toolbar = page.locator(".ds-context-toolbar");
    const animations = async () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".ds-selection-box,.ds-context-toolbar")].map(
          (el) => getComputedStyle(el).animationName,
        ),
      );
    expect(await animations()).toEqual([
      motion === "reduce" ? "none" : "ds-select-reveal",
      motion === "reduce" ? "none" : "ds-select-reveal",
    ]);
    await expect
      .poll(() =>
        surface.evaluate((c: HTMLCanvasElement) =>
          c
            .getContext("2d")!
            .getImageData(0, 0, c.width, c.height)
            .data.some((alpha, i) => i % 4 === 3 && alpha > 0),
        ),
      )
      .toBe(true);
    await showLayers(page);
    await page.locator(".ds-editor-layer input").uncheck();
    await expect(frame).toHaveCount(0);
    await expect(toolbar).toHaveCount(0);
    const tracking = await surface.evaluateHandle((canvas: HTMLCanvasElement) => {
      const counts = { starts: 0, allocations: 0, decodes: 0 };
      document.addEventListener("animationstart", (event) => {
        if (event.animationName === "ds-select-reveal") counts.starts++;
      });
      new MutationObserver((entries) => {
        counts.allocations += entries.length;
      }).observe(canvas, { attributes: true, attributeFilter: ["width", "height"] });
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () {
        if (!this.isConnected && this.src.endsWith(".png")) counts.decodes++;
        return decode.call(this);
      };
      return { canvas, counts };
    });
    const target = (await hit.boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2 + 22, target.y + target.height / 2 + 12, {
      steps: 4,
    });
    await page.mouse.up();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
    await expect(frame).toHaveCount(1);
    await expect(toolbar).toHaveCount(1);
    await expect
      .poll(() => tracking.evaluate((t) => t.counts.starts))
      .toBe(motion === "reduce" ? 0 : 2);
    const metrics = await tracking.evaluate((t) => ({
      sameCanvas: t.canvas === document.querySelector(".ds-garments canvas"),
      ...t.counts,
    }));
    expect(metrics).toMatchObject({ sameCanvas: true, allocations: 0, decodes: 0 });
    await info.attach("selection-metrics", {
      body: JSON.stringify(metrics),
      contentType: "application/json",
    });
    if (motion === "no-preference") {
      // Seek only the visual entrance for a reproducible screenshot of its midpoint.
      await frame.evaluate((el) => {
        const overlays = [el, document.querySelector(".ds-context-toolbar")!];
        for (const overlay of overlays) {
          const anim = overlay
            .getAnimations()
            .find((a) => a instanceof CSSAnimation && a.animationName === "ds-select-reveal");
          if (anim) {
            anim.pause();
            anim.currentTime = 72;
          }
        }
      });
      await info.attach("selection-midpoint", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    }
    await tracking.dispose();
  });
}

test.describe("touch fullscreen control", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("tapping fullscreen keeps the exit state stable on a coarse pointer", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/ar/design-studio");
    await expect(page.locator(".ds-mobile-commands #ds-fullscreen")).toBeVisible();
    const exit = page.locator("#ds-fullscreen");
    await exit.tap();
    await expect(exit).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => exit.evaluate((button) => button.matches(":active"))).toBe(false);
    const bounds = await exit.boundingBox();
    const afterTap = await exit.evaluate((button) => getComputedStyle(button).backgroundColor);
    await expect(page.locator(".ds-tools-trigger")).toHaveCount(0);
    await page.locator("#ds-tools-menu").tap();
    await page.locator("#ds-tools-menu-menu [data-item=clip]").tap();
    await page.keyboard.press("Escape");
    await expect(exit).toHaveCSS("background-color", afterTap);
    expect(await exit.boundingBox()).toEqual(bounds);
    await exit.tap();
    await expect(exit).toHaveAttribute("aria-pressed", "false");
  });
});
