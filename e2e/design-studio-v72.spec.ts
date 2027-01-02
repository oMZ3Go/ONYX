import { test, expect } from "./browser-test";
import { openTool } from "./studio-panels";

test.use({
  launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  reducedMotion: "no-preference",
});

test("3D options share the Studio stage, preserve the project and settle after an orbit", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/en/design-studio");
  const root = page.locator(".ds-page[data-restoring=false]");
  await root.locator(".ds-viewport[data-max-zoom]").waitFor();
  await page.keyboard.press("Escape");
  const option = page.locator("#ds-model-options");
  await expect(option).toHaveCount(0);
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  const hit = page.locator(".ds-garments .ds-object-hit").first();
  const original = await hit.getAttribute("data-transform");
  const count = await root.getAttribute("data-undo-count");
  await page.evaluate(() => {
    const gl = WebGL2RenderingContext.prototype,
      sub = gl.bufferSubData;
    // Count only updates to large vertex arrays on this garment's context.
    gl.bufferSubData = new Proxy(sub, {
      apply(target, context: WebGL2RenderingContext, args) {
        const canvas = context.canvas;
        if (
          canvas instanceof HTMLCanvasElement &&
          canvas.closest(".ds-model") &&
          args[2] instanceof Float32Array &&
          args[2].length > 10000
        ) {
          canvas.dataset.writes = String(Number(canvas.dataset.writes ?? 0) + 1);
        }
        return Reflect.apply(target, context, args);
      },
    });
  });
  const view = page.locator("#ds-view-menu");
  const model = page.locator(".ds-model[data-state=ready]");
  const c = model.locator("canvas");
  const load = async () => {
    await view.click();
    await expect(page.locator("#ds-view-menu-menu [data-item=walk]")).toHaveCount(0);
    await page.locator('#ds-view-menu-menu [data-item="3d"]').click();
    await c.waitFor();
    await expect(model).toHaveAttribute("data-physics", "false");
  };
  await load();
  await page.locator(".ds-playback [data-action=stop]").click();
  await page.waitForTimeout(650);
  const b = (await c.boundingBox())!;
  const area = (await page.locator(".ds-canvas").boundingBox())!,
    studio = (await page.locator(".ds-page").boundingBox())!;
  expect(b).toEqual(studio);
  expect(b.width).toBeGreaterThan(area.width);
  const bank = (await page.locator("#ds-command-bank").boundingBox())!;
  const trigger = (await option.boundingBox())!;
  expect(trigger.y).toBeGreaterThan(bank.y + bank.height);
  expect(Math.abs(trigger.x + trigger.width / 2 - bank.x - bank.width / 2)).toBeLessThan(2);
  await c.click({ position: { x: area.x - b.x + 80, y: area.y - b.y + 70 } });
  await expect(hit).toHaveAttribute("aria-pressed", "false");
  await expect(c).toHaveCSS("outline-style", "none");
  await expect(page.locator(".ds-model-edit,.ds-orbit,.ds-transform-controls")).toHaveCount(0);
  const writes = async () => Number((await c.getAttribute("data-writes")) ?? 0);
  const orbit = async () => {
    await page.mouse.move(area.x + 90, area.y + 80);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(area.x + 295, area.y + 100, { steps: 7 });
    await page.mouse.up({ button: "right" });
  };
  await page.waitForTimeout(380);
  const start = await writes();
  await orbit();
  expect(await writes()).toBe(start);
  await option.click();
  const physics = page.locator("#ds-model-options-menu [data-item=physics]");
  await expect(physics).toHaveAccessibleName("Physics");
  await expect(physics).not.toBeChecked();
  await physics.click();
  await expect(physics).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(model).toHaveAttribute("data-physics", "true");
  await orbit();
  await expect.poll(writes).toBeGreaterThan(start + 2);
  await option.click();
  await physics.click();
  await page.keyboard.press("Escape");
  await expect(model).toHaveAttribute("data-physics", "false");
  await page.waitForTimeout(1450);
  const idle = await writes();
  await c.press("+");
  await expect(page.locator(".ds-canvas-bottom")).toContainText("125%");
  await page.setViewportSize({ width: 1300, height: 845 });
  await c.press("ArrowRight");
  await expect(page.locator(".ds-canvas-bottom")).toContainText("125%");
  expect(await writes()).toBe(idle);
  await c.press("Home");
  await expect(page.locator(".ds-canvas-bottom")).toContainText("100%");
  await expect(c).toHaveCSS("outline-style", "none");
  await expect(hit).toHaveAttribute("data-transform", original!);
  await expect(root).toHaveAttribute("data-undo-count", count!);
  await view.click();
  await page.locator('#ds-view-menu-menu [data-item="2d"]').click();
  await expect(option).toHaveCount(0);
  await expect(page.locator(".ds-viewport")).toBeVisible();
});
