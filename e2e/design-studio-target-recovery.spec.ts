import { editSelection, openTool, showLayers } from "./studio-panels";
import { expect, test, type Page } from "./browser-test";
import {
  toggleStudioSetting,
  selectMobileTab,
  setStudioTheme,
  setStudioView,
} from "./studio-controls";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

type Point = { x: number; y: number };
async function gesture(
  page: Page,
  from: Point,
  to: Point,
  input: "touch" | "mouse" | "pen",
  cancel = false,
) {
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  if (input === "mouse") {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
    return;
  }
  const client = await page.context().newCDPSession(page);
  try {
    if (input === "touch") {
      for (const [type, point] of [
        ["touchStart", from],
        ["touchMove", middle],
        ["touchMove", to],
        [cancel ? "touchCancel" : "touchEnd", null],
      ] as const)
        await client.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: point ? [{ x: point.x, y: point.y, id: 1 }] : [],
        });
    } else {
      for (const [type, point] of [
        ["mousePressed", from],
        ["mouseMoved", middle],
        ["mouseMoved", to],
        ["mouseReleased", to],
      ] as const)
        await client.send("Input.dispatchMouseEvent", {
          type,
          x: point.x,
          y: point.y,
          pointerType: "pen",
          button: "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          clickCount: 1,
        });
    }
  } finally {
    await client.detach();
  }
}

for (const touch of [false, true])
  test.describe(touch ? "Arabic touch" : "English desktop", () => {
    test.use(
      touch
        ? { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1 }
        : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    );
    test("pocket draft, pick cancellation, clipped release and drag recovery preserve edit history", async ({
      page,
      browserName,
    }, info) => {
      const locale = touch ? "ar" : "en";
      const copy = touch ? ar.designStudio : en.designStudio;
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioView(page, "front");
      if (touch) {
        await setStudioTheme(page, "light");
        await selectMobileTab(page, "artwork");
        await page.locator(".ds-artwork").first().tap();
      } else {
        await openTool(page, "artwork");
        await page.locator(".ds-library-preview").first().click();
      }
      const modal = page.locator(".ds-image-preview:modal");
      const show = modal.locator(".ds-part-field select:visible");
      await expect(show.locator("option")).toHaveCount(9);
      await show.selectOption("pocket");
      const side = modal.locator(".ds-preview-target select");
      await side.selectOption("back");
      await expect(show).toHaveValue("torso-full");
      await expect(show.locator("option")).toHaveCount(8);
      await side.selectOption("front");
      await expect(show).toHaveValue("pocket");
      const picker = modal.locator(".ds-part-pick");
      if (touch) await picker.tap();
      else await picker.click();
      await expect(page.locator("dialog:modal")).toHaveCount(1);
      const map = modal.locator(".ds-part-map");
      const rect = (await map.boundingBox())!;
      const press = async (x: number, y: number) => {
        const p = [rect.x + (x * rect.width) / 1774, rect.y + (y * rect.height) / 887] as const;
        if (touch) await page.touchscreen.tap(...p);
        else await page.mouse.click(...p);
      };
      await press(724, 132);
      await expect(show).toHaveValue("hood");
      await press(1053, 132);
      await expect(show).toHaveValue("hood");
      await press(887, 100); // aperture is not printable
      await expect(show).toHaveValue("hood");
      await press(886, 401);
      await expect(show).toHaveValue("torso-full");
      await page.screenshot({ path: info.outputPath(locale + "-picker.png") });
      await page.keyboard.press("Escape");
      await expect(picker).toBeFocused();
      await expect(show).toHaveValue("pocket");
      const shell = page.locator(".ds-page");
      await expect(shell).toHaveAttribute("data-undo-count", "0");
      if (touch) await modal.locator(".ds-preview-add").tap();
      else await modal.locator(".ds-preview-add").click();
      const surface = page.locator(".ds-garments [data-editor-side=front]");
      const hit = surface.locator(".ds-object-hit");
      await expect(hit).toHaveAttribute("data-garment-part", "pocket");
      await expect(shell).toHaveAttribute("data-undo-count", "1");
      const transform = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
      const t = await transform();
      expect(t.centerY).toBeGreaterThan(590);
      const box = (await surface.boundingBox())!;
      const start = {
        x: box.x + (t.centerX * box.width) / 1774,
        y: box.y + (t.centerY * box.height) / 887,
      };
      const end = { x: start.x, y: start.y - 0.5 * box.height };
      const kind = touch && browserName === "chromium" ? "touch" : "mouse";
      await gesture(page, start, end, kind);
      const grip = surface.locator(".ds-selection-recovery");
      await expect(grip).toBeVisible();
      await expect(shell).toHaveAttribute("data-undo-count", "2");
      const hidden = await transform();
      expect(hidden.centerY + hidden.height / 2).toBeLessThan(560);
      const point = await grip.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const x = b.x + b.width / 2,
          y = b.y + b.height / 2;
        if (!el.contains(document.elementFromPoint(x, y))) throw new Error("Covered move handle");
        return { x, y };
      });
      await page.screenshot({ path: info.outputPath(locale + "-clipped.png") });
      if (kind === "touch") {
        await gesture(page, point, start, kind, true);
        expect(await transform()).toEqual(hidden);
        await expect(shell).toHaveAttribute("data-undo-count", "2");
      }
      await gesture(page, point, start, !touch && browserName === "chromium" ? "pen" : kind);
      await expect(grip).toHaveCount(0);
      await expect(shell).toHaveAttribute("data-undo-count", "3");
      const restored = await transform();
      expect(restored.centerY).toBeGreaterThan(610);
      expect(restored.width).toBe(t.width);
      expect(restored.rotationDeg).toBe(t.rotationDeg);
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      await expect(grip).toBeVisible();
      expect(await transform()).toEqual(hidden);
      await showLayers(page);
      const check = page.locator(".ds-editor-layer").getByRole("checkbox");
      await check.uncheck();
      await expect(grip).toHaveCount(0);
      await expect(surface.locator(".ds-logical-hit")).toHaveCount(0);
      await check.check();
      await expect(grip).toBeVisible();
      if (touch) await selectMobileTab(page, "properties");
      else await page.locator(".ds-layer-edit").click();
      await page.locator(".ds-move-into-part").click();
      expect(await transform()).toEqual(t);
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      expect(await transform()).toEqual(hidden);
      await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
      expect(await transform()).toEqual(t);
    });
  });
test.describe("Landscape placement", () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, deviceScaleFactor: 1 });
  test("the single dialog swaps the placement draft for a complete picker and rejects drags", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/ar/design-studio");
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-artwork").first().tap();
    const modal = page.locator(".ds-image-preview:modal");
    const placement = modal.locator(".ds-preview-options");
    const choice = placement.locator(".ds-part-field select");
    await choice.selectOption("hood");
    const opener = placement.locator(".ds-part-pick");
    await opener.tap();
    await expect(placement).toBeHidden();
    const map = modal.locator(".ds-part-map");
    await expect(map).toBeInViewport({ ratio: 1 });
    const apply = modal.locator(".ds-placement-apply");
    await expect(apply).toBeInViewport({ ratio: 1 });
    const rect = (await map.boundingBox())!;
    const start = { x: rect.x + rect.width / 2, y: rect.y + rect.height * 0.5 };
    await gesture(page, start, { x: start.x + rect.width * 0.12, y: start.y }, "mouse");
    await expect(modal.locator(".ds-pick-content select")).toHaveValue("hood");
    await page.touchscreen.tap(start.x, start.y);
    await expect(modal.locator(".ds-pick-content select")).toHaveValue("torso-full");
    await apply.tap();
    await expect(opener).toBeFocused();
    await expect(choice).toHaveValue("torso-full");
    await modal.locator(".ds-preview-back").tap();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });
});

test("a rotated part selection remains recoverable in Both with master clipping off and zoom applied", async ({
  page,
}) => {
  const c = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await editSelection(page);
  const surface = page.locator(".ds-garments [data-editor-side=front]");
  await page.locator(".ds-part-control select").selectOption("pocket");
  for (const [label, value] of [
    [c.editor.width, 150],
    [c.editor.rotationDeg, 33],
    [c.editor.centerY, 342],
  ] as const) {
    const field = page.getByRole("spinbutton", { name: label, exact: true });
    await field.fill(String(value));
    await field.press("Enter");
  }
  await toggleStudioSetting(page, "clip");
  await setStudioView(page, "both");
  await page.getByRole("button", { name: c.workspace.zoomIn, exact: true }).click();
  const grip = surface.locator(".ds-selection-recovery");
  await expect(grip).toBeVisible();
  await showLayers(page);
  const row = page.locator(".ds-editor-layer");
  for (const control of [
    row.locator(".ds-layer-button").first(),
    row.locator(".ds-layer-button").nth(1),
  ]) {
    await control.click();
    await expect(grip).toHaveCount(0);
    await expect(surface.locator(".ds-object-hit")).toHaveCount(0);
    await control.click();
    await expect(grip).toBeVisible();
  }
  await page.locator(".ds-layer-edit").click();
  await page.locator(".ds-move-into-part").click();
  await expect(grip).toHaveCount(0);
  const t = JSON.parse((await surface.locator(".ds-object-hit").getAttribute("data-transform"))!);
  expect(t.rotationDeg).toBe(33);
  expect(t.width).toBe(150);
  expect(t.centerY).toBeGreaterThan(600);
});
