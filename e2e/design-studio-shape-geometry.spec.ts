import { editSelection, openTool, showLayers } from "./studio-panels";
import { selectMobileTab } from "./studio-controls";
import { test, expect, type Page, type Locator } from "./browser-test";
import en from "../messages/en.json";
import { shapeCatalog } from "../src/modules/design-studio/editor/vector-catalog";
import ar from "../messages/ar.json";

async function point(handle: Locator) {
  const b = await handle.boundingBox();
  expect(b).not.toBeNull();
  const x = b!.x + b!.width / 2,
    y = b!.y + b!.height / 2;
  const target = await handle.evaluate(
    (el, p) => {
      const top = document.elementFromPoint(p.x, p.y);
      return {
        reachable: el.contains(top),
        at: top?.outerHTML.slice(0, 145),
        size: el.getBoundingClientRect().toJSON(),
        before: getComputedStyle(el, "::before").clipPath,
      };
    },
    { x, y },
  );
  expect(target.reachable, JSON.stringify(target)).toBe(true);
  return { x, y };
}
function visibleGeometry(page: Page) {
  return page.locator('.ds-garments [data-geometry="radius"]:visible');
}
test("ring bore and arrow shoulder grips follow the native shape without resizing the frame", async ({
  page,
}) => {
  const c = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "shapes");
  const lib = page.locator(".ds-vector-library:visible");
  await lib.getByRole("button", { name: c.vectors.shapes, exact: true }).click();
  for (const [type, property, expected] of [
    ["ring", "thickness", 0.3],
    ["arrow", "headLength", 0.52],
  ] as const) {
    await openTool(page, "shapes");
    await lib.locator(`[data-vector-id="${type}"]`).click();
    await lib.locator(".ds-vector-add").click();
    await editSelection(page);
    const hit = page.locator(".ds-garments .ds-object-hit[aria-pressed=true]:visible");
    const frame = await hit.getAttribute("data-transform");
    const box = await hit.boundingBox();
    const control = page.locator(`.ds-garments [data-geometry="${property}"]:visible`);
    const slider = page
      .locator(".ds-properties:visible")
      .getByRole("slider", { name: c.vectors[property], exact: true });
    const change = expected - Number(await slider.inputValue());
    const start = await point(control);
    // An inner-circle diagonal meets the bore at 45 degrees; the arrow neck follows its x-axis.
    const dx = -(type === "ring" ? Math.SQRT1_2 : 1) * change * box!.width;
    const dy = type === "ring" ? Math.SQRT1_2 * change * box!.height : 0;
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + dx, start.y + dy, { steps: 4 });
    await page.mouse.up();
    // CSS pointer coordinates quantize to one output pixel at this zoom.
    expect(Math.abs(Number(await slider.inputValue()) - expected)).toBeLessThanOrEqual(
      1.1 / Math.min(box!.width, box!.height),
    );
    expect(await hit.getAttribute("data-transform")).toBe(frame);
    for (const resize of ["nw", "n", "ne", "e", "se", "s", "sw", "w"])
      await point(page.locator(`.ds-garments [data-handle="${resize}"]:visible`));
  }
});
test.describe("mobile direct geometry", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("streetwear editions and touch corner editing share the canvas with docking and camera controls", async ({
    page,
  }, info) => {
    const c = ar.designStudio;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/ar/design-studio");
    await selectMobileTab(page, "shapes");
    const lib = page.locator(".ds-vector-library:visible");
    await lib.getByRole("button", { name: c.vectors.stickers, exact: true }).tap();
    await lib.getByRole("combobox", { name: c.vectors.category }).selectOption("pressworks");
    await expect(lib.locator(".ds-vector-card")).toHaveCount(3);
    const inspectionTab = lib.locator('[data-vector-id="inspection-tab"]');
    await expect(inspectionTab).toHaveAccessibleDescription(c.vectors.fixed);
    await inspectionTab.tap();
    const preview = page.locator(".ds-image-preview:modal");
    await expect(preview.locator(".ds-preview-image svg path").first()).toBeVisible();
    await page.keyboard.press("Escape");
    const root = page.locator(".ds-page");
    await expect(root).toHaveAttribute("data-undo-count", "0");
    await expect(inspectionTab).toBeFocused();
    await inspectionTab.tap();
    await preview.locator(".ds-preview-add").tap();
    await expect(lib).toBeHidden();
    await selectMobileTab(page, "shapes");
    await lib.getByRole("button", { name: c.vectors.shapes, exact: true }).tap();
    await lib.locator('[data-vector-id="square"]').tap();
    await preview.locator(".ds-preview-add").tap();
    await expect(page.locator("dialog.ds-panel-dialog[open]")).toHaveCount(0);
    const handle = visibleGeometry(page).first();
    const start = await point(handle);
    const vp = page.locator(".ds-viewport");
    const pan = [await vp.getAttribute("data-pan-x"), await vp.getAttribute("data-pan-y")];
    const cdp = await page.context().newCDPSession(page);
    const touch = async (
      type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
      x?: number,
      y?: number,
    ) => {
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: y!, id: 1 }],
      });
    };
    await touch("touchStart", start.x, start.y);
    await touch("touchMove", start.x + 8, start.y + 8);
    await touch("touchCancel");
    await expect(root).toHaveAttribute("data-undo-count", "2");
    await touch("touchStart", start.x, start.y);
    await touch("touchMove", start.x + 7, start.y + 7);
    await touch("touchEnd");
    await expect(root).toHaveAttribute("data-undo-count", "3");
    expect([await vp.getAttribute("data-pan-x"), await vp.getAttribute("data-pan-y")]).toEqual(pan);
    await expect(page.locator(".ds-object-hit[aria-pressed=true]:visible")).toHaveCount(1);
    const hit = page.locator(".ds-object-hit[aria-pressed=true]:visible");
    const frame = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
    const beforeResize = await frame();
    const edge = await point(page.locator('.ds-garments [data-handle="e"]:visible'));
    await touch("touchStart", edge.x, edge.y);
    await touch("touchMove", edge.x + 18, edge.y);
    await touch("touchEnd");
    expect((await frame()).width).toBeGreaterThan(beforeResize.width);
    expect((await frame()).height).toBe(beforeResize.height);
    await selectMobileTab(page, "properties");
    const props = page.locator(".ds-vector-inspector:visible");
    const input = props.getByRole("textbox", { name: c.vectors.fillColor + " · HEX", exact: true });
    await input.fill("#da7350");
    await input.press("Enter");
    await props.getByRole("checkbox", { name: c.vectors.stroke, exact: true }).check();
    await selectMobileTab(page, "layers");
    const panel = page.locator(".ds-layers:visible");
    const rows = panel.locator(".ds-editor-layer");
    await expect(rows.first()).toHaveAttribute("data-selected", "true");
    const outline = rows.first().locator(".ds-vector-thumb path");
    await expect(outline).toHaveAttribute("fill", "#da7350");
    await expect(outline).toHaveAttribute("stroke", "#182632");
    await expect(panel.getByRole("button", { name: c.layers.order, exact: true })).toHaveCount(0);
    await rows.first().locator(".ds-layer-grip").press("ArrowDown");
    await expect(rows.last()).toHaveAttribute("data-selected", "true");
    await info.attach("touch-radius", { body: await page.screenshot(), contentType: "image/png" });
    await cdp.detach();
  });
});
for (const locale of ["en", "ar"] as const) {
  const c = { en, ar }[locale].designStudio;
  test(`${locale}: source-local corner widgets preview, cancel and commit one command after rotation and mirror`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/" + locale + "/design-studio");
    await openTool(page, "shapes");
    const lib = page.locator(".ds-vector-library:visible");
    await lib.getByRole("button", { name: c.vectors.shapes, exact: true }).click();
    await expect(lib.getByRole("combobox")).toHaveCount(0);
    await expect(lib.locator(".ds-vector-card")).toHaveCount(shapeCatalog.length);
    await lib.locator('[data-vector-id="rectangle"]').click();
    await lib.locator(".ds-vector-add").click();
    await editSelection(page);
    const inspector = page.locator(".ds-vector-inspector:visible"),
      root = page.locator(".ds-page");
    const corners = inspector.getByRole("checkbox", { name: c.vectors.linkCorners });
    await expect(corners).toBeChecked();
    const spin = page.getByRole("spinbutton", { name: c.editor.rotationDeg, exact: true });
    await spin.fill("90");
    await spin.press("Enter");
    await page.getByRole("button", { name: c.elementPanel.flipX, exact: true }).click();
    const slider = inspector.getByRole("slider", { name: c.vectors.radius, exact: true });
    await expect(slider).toHaveValue("0");
    const handle = visibleGeometry(page).first();
    const before = Number(await root.getAttribute("data-undo-count"));
    const start = await point(handle);
    await showLayers(page);
    const initial = await page
      .locator(".ds-editor-layer .ds-vector-thumb path")
      .last()
      .getAttribute("d");
    await page.locator(".ds-layer-edit").click();
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 4, start.y - 4, { steps: 4 });
    await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(0);
    await expect(root).toHaveAttribute("data-undo-count", String(before));
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(slider).toHaveValue("0");
    await expect(root).toHaveAttribute("data-undo-count", String(before));
    const origin = await point(handle);
    await page.mouse.move(origin.x, origin.y);
    await page.mouse.down();
    await page.mouse.move(origin.x - 10, origin.y - 10, { steps: 4 });
    await page.mouse.up();
    await expect(root).toHaveAttribute("data-undo-count", String(before + 1));
    const rounded = await slider.inputValue();
    expect(Number(rounded)).toBeGreaterThan(0);
    await showLayers(page);
    await expect(page.locator(".ds-editor-layer .ds-vector-thumb path").last()).not.toHaveAttribute(
      "d",
      initial!,
    );
    await page.locator(".ds-layer-edit").click();
    await page.keyboard.press("Control+z");
    await expect(slider).toHaveValue("0");
    await page.keyboard.press("Control+Shift+z");
    await expect(slider).toHaveValue(rounded);
    await corners.uncheck();
    await expect(visibleGeometry(page)).toHaveCount(4);
    const tl = inspector.getByRole("slider", { name: c.vectors.cornerNames[0]!, exact: true });
    await tl.focus();
    await tl.press("Home");
    await expect(tl).toHaveValue("0");
    await expect(
      inspector.getByRole("slider", { name: c.vectors.cornerNames[1]!, exact: true }),
    ).toHaveValue(rounded);
    await info.attach("editable-corners-" + locale, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });
}
