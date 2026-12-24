import { test, expect, type Locator, type Page } from "./browser-test";
import { editSelection, openTool } from "./studio-panels";
import {
  confirmStudioSettings,
  openStudioSettings,
  setStudioTheme,
  setStudioView,
} from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import type { Transform } from "../src/modules/design-studio/editor/document";

async function center(locator: Locator) {
  const b = (await locator.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function committed(page: Page): Promise<Transform> {
  return JSON.parse((await page.locator(".ds-object-hit").getAttribute("data-transform"))!);
}
async function grip(page: Page, mouse = false) {
  const selection = page.locator(".ds-selection-box");
  const handle = await center(selection.locator("[data-handle=rotate]"));
  // Firefox dispatches integer CSS pointer coordinates. Use an integer starting point
  // and find a pixel on the requested ray so quantization does not change the angle.
  const start = mouse ? { x: Math.round(handle.x), y: Math.round(handle.y) } : handle;
  const pivot = await center(selection);
  const current = (await committed(page)).rotationDeg;
  const bearing = Math.atan2(start.y - pivot.y, start.x - pivot.x);
  const pointAt = (degrees: number) => {
    const radians = bearing + ((degrees - current) * Math.PI) / 180;
    const x = Math.cos(radians),
      y = Math.sin(radians);
    if (!mouse) return { x: pivot.x + 140 * x, y: pivot.y + 140 * y };
    let best = { x: 0, y: 0 };
    let error = Infinity;
    for (let r = 112; r <= 214; r++) {
      const px = Math.round(pivot.x + r * x),
        py = Math.round(pivot.y + r * y);
      const deviation = Math.abs((px - pivot.x) * y - (py - pivot.y) * x) / r;
      if (deviation < error) {
        best = { x: px, y: py };
        error = deviation;
      }
    }
    return best;
  };
  return { start, pivot, pointAt };
}
async function beginMouse(page: Page) {
  const { start, pointAt } = await grip(page, true);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  return async (degrees: number) => {
    const p = pointAt(degrees);
    await page.mouse.move(p.x, p.y);
  };
}

for (const locale of ["en", "ar"] as const) {
  test(`${locale} magnetic rotation preserves precision, mirroring, history and cancellation`, async ({
    page,
  }, info) => {
    const copy = { en, ar }[locale].designStudio;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "en" ? "dark" : "light");
    await setStudioView(page, locale === "en" ? "front" : "back");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await editSelection(page);
    const field = page.getByRole("spinbutton", { name: copy.editor.rotationDeg, exact: true });
    await field.fill("-14.625");
    await field.press("Enter");
    await page
      .locator(".ds-element-actions")
      .getByRole("button", { name: copy.elementPanel.flipX, exact: true })
      .click();
    if (locale === "ar") {
      await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
      // Pan mode removes artwork hit targets. Capture the point while selecting.
      const pivot = await center(page.locator(".ds-object-hit"));
      await page.locator(".ds-hand").click();
      await page.mouse.move(pivot.x, pivot.y);
      await page.mouse.down();
      await page.mouse.move(pivot.x + 32, pivot.y + 12, { steps: 4 });
      await page.mouse.up();
      await expect(page.locator(".ds-viewport")).not.toHaveAttribute("data-pan-x", "0");
      await page.locator(".ds-select-tool").click();
    }
    const before = await committed(page);
    expect(before).toMatchObject({ rotationDeg: -14.625, flipX: true });
    const studio = page.locator(".ds-page");
    const history = Number(await studio.getAttribute("data-undo-count"));
    const badge = page.locator(".ds-rotation-readout");
    const turn = await beginMouse(page);
    await turn(-1);
    await expect(badge).toHaveText("0°");
    await turn(3.6);
    await expect(badge).toHaveText("0°");
    await turn(5.5);
    await expect(badge).toHaveAttribute("data-snapped", "false");
    await turn(14);
    await expect(badge).toHaveText("15°");
    await turn(43.5);
    await expect(badge).toHaveText("45°");
    await expect(badge).toHaveAttribute("data-snapped", "true");
    await page.screenshot({ path: info.outputPath("snap.png") });
    await page.keyboard.down("Alt");
    await expect(badge).toHaveAttribute("data-snapped", "false");
    await expect(badge).toHaveText("43.5°");
    await page.keyboard.up("Alt");
    await expect(badge).toHaveText("45°");
    await turn(179);
    await expect(badge).toHaveText("-180°");
    await turn(-177);
    await expect(badge).toHaveText("-180°");
    await turn(-89);
    await expect(badge).toHaveText("-90°");
    await expect(studio).toHaveAttribute("data-undo-count", String(history));
    await page.mouse.up();
    await expect(badge).toHaveCount(0);
    expect(await committed(page)).toEqual({ ...before, rotationDeg: -90 });
    await expect(studio).toHaveAttribute("data-undo-count", String(history + 1));
    await page.keyboard.press("Control+z");
    await expect.poll(() => committed(page)).toEqual(before);
    const reverse = await beginMouse(page);
    await reverse(-29);
    await expect(badge).toHaveText("-30°");
    await page.keyboard.press("Escape");
    await expect(badge).toHaveCount(0);
    await page.mouse.up();
    expect(await committed(page)).toEqual(before);
    await expect(studio).toHaveAttribute("data-undo-count", String(history));
  });
}

test("rotation preference is independent of Smart Alignment and restores on Cancel", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  const setting = page.locator("[data-setting=rotation]");
  await openStudioSettings(page);
  await expect(setting).toHaveAttribute("aria-pressed", "true");
  await setting.press("Space");
  await expect(setting).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(page.locator("#ds-arrange-dialog")).toHaveCount(0);
  await openStudioSettings(page);
  await expect(setting).toHaveAttribute("aria-pressed", "true");
  await setting.click();
  await confirmStudioSettings(page);
  await page.reload();
  await openStudioSettings(page);
  await expect(setting).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("[data-setting=smart]")).toHaveAttribute("aria-pressed", "false");
});

test.describe("touch rotation", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("touch cancellation restores the selection and Tools allows free rotation", async ({
    page,
    context,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/ar/design-studio");
    await openTool(page, "artwork");
    await page.locator(".ds-artwork").first().tap();
    await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
    await expect(page.locator(".ds-sheet-close")).toBeHidden();
    const before = await committed(page);
    const badge = page.locator(".ds-rotation-readout");
    const client = await context.newCDPSession(page);
    try {
      for (const enabled of [true, false]) {
        if (!enabled) {
          await page.locator("#ds-tools-menu").tap();
          const setting = page.locator("#ds-tools-menu-menu [data-item=rotation]");
          await expect(setting).toBeChecked();
          await setting.tap();
          await expect(setting).not.toBeChecked();
          await page.locator("#ds-tools-menu").tap();
        }
        const { start, pointAt } = await grip(page);
        await client.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ ...start, id: 1 }],
        });
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ ...pointAt(43.5), id: 1 }],
        });
        await expect(badge).toHaveAttribute("data-snapped", String(enabled));
        await expect(badge).toHaveText(enabled ? "45°" : "43.5°");
        await page.screenshot({
          path: info.outputPath(enabled ? "touch-snap.png" : "touch-free.png"),
        });
        await client.send("Input.dispatchTouchEvent", {
          type: enabled ? "touchCancel" : "touchEnd",
          touchPoints: [],
        });
        await expect(badge).toHaveCount(0);
        if (enabled) expect(await committed(page)).toEqual(before);
        else expect((await committed(page)).rotationDeg).toBeCloseTo(43.5, 2);
      }
    } finally {
      await client.detach();
    }
  });
});
