import { mkdir } from "node:fs/promises";
import { test, expect } from "./browser-test";
import { setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const evidence = ".cache/phase-03/editor-panels";
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: inspect the actual selection, edit linked size and reset rotation by keyboard`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "en" ? "dark" : "light");
    const properties = page.locator(".ds-properties");
    const tab = properties.locator(".ds-property-tabs button").first();
    expect(
      await tab.evaluate((button) => {
        const label = button.querySelector("span")!;
        const range = document.createRange();
        range.selectNodeContents(label.lastChild!);
        const text = range.getBoundingClientRect();
        const icon = label.querySelector("svg")!.getBoundingClientRect();
        return Math.min(icon.bottom, text.bottom) > Math.max(icon.top, text.top);
      }),
    ).toBe(true);
    const controls = properties.locator(".ds-transform-controls");
    const layers = page.locator(".ds-editor-layer");
    const revision = () => page.locator(".ds-page").getAttribute("data-document-revision");
    await page.locator(".ds-artwork").first().click();
    const name = await properties.locator(".ds-artwork-summary h3").innerText();
    const add = properties.getByRole("button", { name: copy.properties.add, exact: true });
    await add.focus();
    await page.keyboard.press("Enter");
    await expect(controls.locator(".ds-element-summary")).toBeFocused();
    await expect(controls.locator("h3")).toHaveText(name);
    await expect(controls.locator(".ds-selection-thumbnail img")).toHaveCount(1);
    const hit = page.locator(".ds-garments .ds-object-hit");
    const transform = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
    const original = await transform();
    const placedRevision = await revision();
    await page.locator(".ds-artwork").nth(1).click();
    await expect(properties.locator(".ds-artwork-summary h3")).not.toHaveText(name);
    await expect(controls).toHaveCount(0);
    await expect(layers).toHaveCount(1);
    await hit.click();
    await expect(controls.locator("h3")).toHaveText(name);
    const width = controls.getByRole("spinbutton", { name: copy.editor.width, exact: true });
    await width.focus();
    await width.press("Tab");
    await expect(page.locator(".ds-page")).toHaveAttribute(
      "data-document-revision",
      placedRevision!,
    );
    expect(await transform()).toEqual(original);
    await width.fill("216.25");
    await width.press("Enter");
    await expect(width).toBeFocused();
    const resized = await transform();
    expect(resized.width).toBe(216.25);
    expect(resized.width / resized.height).toBeCloseTo(original.width / original.height, 10);
    const rotation = controls.getByRole("spinbutton", {
      name: copy.editor.rotationDeg,
      exact: true,
    });
    await rotation.fill("25.5");
    await rotation.press("Enter");
    await controls.getByRole("button", { name: copy.elementPanel.resetRotation }).focus();
    await page.keyboard.press("Enter");
    expect(await transform()).toEqual(resized);
    await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
    await expect(rotation).toHaveValue("25.5");
    const x = controls.getByRole("button", { name: copy.elementPanel.flipX, exact: true });
    const y = controls.getByRole("button", { name: copy.elementPanel.flipY, exact: true });
    const undo = page.getByRole("button", { name: copy.workspace.undo, exact: true });
    await x.focus();
    await page.keyboard.press("Space");
    await expect(x).toHaveAttribute("aria-pressed", "true");
    expect(await transform()).toMatchObject({ flipX: true, flipY: false, rotationDeg: 25.5 });
    await y.click();
    expect(await transform()).toMatchObject({ flipX: true, flipY: true });
    await undo.click();
    await undo.click();
    expect(await transform()).toEqual({ ...resized, rotationDeg: 25.5 });
    const opacity = controls.getByRole("spinbutton", {
      name: copy.elementPanel.opacity,
      exact: true,
    });
    const maxAlpha = () =>
      page.locator(".ds-garments .ds-artwork-render canvas").evaluate((node) => {
        const c = node as HTMLCanvasElement;
        const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let max = 0;
        for (let i = 3; i < pixels.length; i += 4) max = Math.max(max, pixels[i]!);
        return max;
      });
    await expect.poll(maxAlpha).toBeGreaterThan(150);
    const opaque = await maxAlpha();
    const beforeOpacity = await revision();
    await opacity.focus();
    await opacity.press("Tab");
    await expect(page.locator(".ds-page")).toHaveAttribute(
      "data-document-revision",
      beforeOpacity!,
    );
    await opacity.fill("50");
    await opacity.press("Enter");
    await expect.poll(async () => Math.abs((await maxAlpha()) - opaque / 2)).toBeLessThanOrEqual(2);
    await undo.click();
    await expect(opacity).toHaveValue("100");
    await expect.poll(maxAlpha).toBe(opaque);
    await controls.getByRole("button", { name: copy.editor.lock, exact: true }).click();
    await expect(width).toBeDisabled();
    await expect(opacity).toBeDisabled();
    await expect(x).toBeDisabled();
    await expect(
      controls.getByRole("button", { name: copy.editor.delete, exact: true }),
    ).toBeDisabled();
    await controls.getByRole("button", { name: copy.editor.unlock, exact: true }).click();
    await controls.getByRole("button", { name: copy.editor.hide, exact: true }).click();
    await expect(hit).toHaveCount(0);
    await expect(controls.locator("[role=status]")).toContainText(copy.elementPanel.hidden);
    await controls.getByRole("button", { name: copy.editor.show, exact: true }).click();
    expect(await transform()).toEqual({ ...resized, rotationDeg: 25.5 });
    await controls.locator(".ds-element-summary").scrollIntoViewIfNeeded();
    await mkdir(evidence, { recursive: true });
    const path = `${evidence}/${locale}-desktop-element.png`;
    await page.screenshot({ path });
    await info.attach("desktop-element", { path, contentType: "image/png" });
  });

  test(`${locale}: compact inspector tabs and numeric controls stay reachable`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "en" ? "light" : "dark");
    await page.locator("#ds-toggle-library").click();
    await page.locator(".ds-artwork").first().click();
    const panel = page.locator(".ds-panel-dialog");
    await panel.getByRole("button", { name: copy.properties.add, exact: true }).click();
    for (const width of [320, 375, 390, 768]) {
      await page.setViewportSize({ width, height: width === 768 ? 1024 : 812 });
      const tabs = panel.locator(".ds-property-tabs");
      await tabs.getByRole("button", { name: copy.layers.title, exact: true }).click();
      await expect(panel.locator(".ds-editor-layer")).toHaveCount(1);
      await expect(tabs).toBeHidden();
      await panel.getByRole("button", { name: copy.arrangement.properties, exact: true }).click();
      await tabs.getByRole("button", { name: copy.properties.garment, exact: true }).click();
      await expect(panel.locator(".ds-variants button")).toHaveAttribute("aria-pressed", "true");
      await tabs.getByRole("button", { name: copy.properties.element, exact: true }).click();
      const controls = panel.locator(".ds-transform-controls");
      const field = controls.getByRole("spinbutton", { name: copy.editor.width, exact: true });
      await field.scrollIntoViewIfNeeded();
      const box = (await field.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await controls.locator(".ds-element-summary").scrollIntoViewIfNeeded();
      if (width === 375 || width === 768) {
        await mkdir(evidence, { recursive: true });
        const path = `${evidence}/${locale}-${width}-element.png`;
        await page.screenshot({ path });
        await info.attach(`element-${width}`, { path, contentType: "image/png" });
      }
    }
  });
}
