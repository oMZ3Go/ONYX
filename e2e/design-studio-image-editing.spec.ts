import { editSelection, openTool } from "./studio-panels";
import sharp from "sharp";
import { test, expect, type Page } from "./browser-test";
import { setStudioTheme, setStudioView, selectMobileTab } from "./studio-controls";
import { exportFile, verifyPreview } from "./fixtures/ox-proof";
import type { DesignObject, EditorProject } from "../src/modules/design-studio/editor/document";

const fixture = async () => {
  const width = 400,
    height = 300;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      data.set(
        [x < 200 ? 215 : 31, y < 150 ? 52 : 209, 124, x < 50 ? 0 : 255],
        4 * (x + y * width),
      );
  return {
    name: "mask-proof.png",
    mimeType: "image/png",
    buffer: await sharp(data, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer(),
  };
};
async function preview(page: Page, mobile = false) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile ? "/ar/design-studio" : "/en/design-studio");
  await setStudioView(page, "back");
  if (mobile) {
    await setStudioTheme(page, "light");
    await selectMobileTab(page, "upload");
  } else await openTool(page, "upload");
  const file = await fixture();
  await page.locator(".ds-upload-library:visible input[type=file]").setInputFiles(file);
  const edit = page.locator(".ds-image-preview:modal .ds-image-edit");
  if (mobile) await edit.tap();
  else await edit.click();
  await expect(page.locator(".ds-image-editor:modal")).toBeVisible();
  return file;
}
async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}
test("a cropped, panned circular upload preserves the original and registered pixels through editing and export", async ({
  page,
}, info) => {
  const file = await preview(page);
  const modal = page.locator(".ds-image-editor:modal");
  await modal.locator('[data-ratio="1:1"]').click();
  const corner = modal.locator('[data-handle="nw"]');
  const box = (await corner.boundingBox())!;
  await drag(page, box.x + box.width / 2, box.y + box.height / 2, 50, 50);
  expect((await corner.boundingBox())!.x).toBeGreaterThan(box.x + 45);
  await corner.press("ArrowRight");
  expect((await corner.boundingBox())!.x).toBeGreaterThan(box.x + 50);
  await modal.locator(".ds-edit-reset").click();
  await modal.locator('[data-tool="mask"]').click();
  await modal.locator('[data-mask="circle"]').click();
  await modal.locator('input[type="range"]').fill("2");
  const stage = (await modal.locator("canvas").boundingBox())!;
  await drag(
    page,
    stage.x + stage.width / 2,
    stage.y + stage.height / 2,
    Math.min(stage.width - 24, stage.height - 24) / 5,
    0,
  );
  await modal.locator(".ds-edit-apply").click();
  await expect(page.locator(".ds-image-preview:modal .ds-image-edit")).toBeFocused();
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  const hit = page.locator('[data-editor-side="back"] .ds-object-hit');
  await expect(hit).toHaveCount(1);
  const state = page.locator(".ds-page");
  await expect(state).toHaveAttribute("data-undo-count", "1");
  await editSelection(page);
  const edit = page.locator(".ds-transform-controls:visible .ds-image-edit");
  await edit.click();
  await expect(modal.locator('[data-mask="circle"]')).toHaveAttribute("aria-pressed", "true");
  await expect(modal.locator('input[type="range"]')).toHaveValue("2");
  await modal.locator(".ds-edit-reset").click();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await expect(state).toHaveAttribute("data-undo-count", "1");
  await edit.click();
  await modal.locator('[data-mask="heart"]').click();
  await modal.locator(".ds-edit-apply").click();
  await expect(state).toHaveAttribute("data-undo-count", "2");
  await page.keyboard.press("Control+z");
  await expect(state).toHaveAttribute("data-undo-count", "1");
  const files = await exportFile(page, info.outputPath("masked.ox"));
  expect(JSON.parse(files.get("manifest.json")!.toString()).requirements).toContain("imageEdit v1");
  expect([...files.values()].filter((body) => body.equals(file.buffer))).toHaveLength(1);
  const project: EditorProject = JSON.parse(files.get("design.json")!.toString());
  const image = Object.values(project.sides.back.objectsById)[0]! as Extract<
    DesignObject,
    { kind: "image" }
  >;
  expect(image.crop).toEqual({ x: 50, y: 0, width: 300, height: 300 });
  expect(image.imageEdit).toMatchObject({ mask: { type: "circle" }, zoom: 2, centerY: 0.5 });
  expect(image.imageEdit!.centerX).toBeCloseTo(0.425, 2);
  const t = image.transform;
  expect(t.width).toBeCloseTo(t.height, 8);
  const { data, info: meta } = await sharp(files.get("elements/id-" + image.id + "/rendered.png")!)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Independent reference: authored circle in the object frame, with the original's
  // x=200 split shifted right by 20% of the diameter after a 2× zoom and pan.
  let inside = 0,
    outside = 0,
    bad = 0;
  for (let y = 0; y < meta.height; y++)
    for (let x = 0; x < meta.width; x++) {
      const u = (x + 0.5 + Math.floor(t.centerX - t.width / 2) - 1 - t.centerX) / t.width;
      const v = (y + 0.5 + Math.floor(t.centerY - t.height / 2) - 1 - t.centerY) / t.height;
      const radius = Math.hypot(u, v);
      const i = 4 * (x + y * meta.width);
      if (radius > 0.52) {
        outside++;
        if (data[i + 3] !== 0) bad++;
      }
      if (radius < 0.48 && Math.abs(u - 0.2) > 0.02 && Math.abs(v) > 0.02) {
        inside++;
        const rgba = [u < 0.2 ? 215 : 31, v < 0 ? 52 : 209, 124, 255];
        if (rgba.some((value, channel) => data[i + channel] !== value)) bad++;
      }
    }
  expect(inside).toBeGreaterThan(30000);
  expect(outside).toBeGreaterThan(5000);
  expect(bad).toBe(0);
  await verifyPreview(files, "back");
});

test("the upload inspector preserves a keyboard-drawn mask in the placed layer and its PNG", async ({
  page,
}, info) => {
  await preview(page);
  await page.keyboard.press("Escape");
  await page.locator(".ds-preview-back").click();
  await page.locator(".ds-upload-inspect-name").click();
  await page.locator('[data-inspection-kind="upload"] .ds-placement-proof').click();
  await page.locator(".ds-image-preview:modal .ds-image-edit").click();
  const modal = page.locator(".ds-image-editor:modal");
  await modal.locator('[data-tool="lasso"]').click();
  const stage = modal.locator("canvas");
  await stage.focus();
  // Author a rectangle in the lower-right quadrant via the accessible lasso.
  await page.keyboard.press("Space");
  for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft"]) {
    for (let n = 0; n < 7; n++) await page.keyboard.press("Shift+" + key);
    await page.keyboard.press("Space");
  }
  await page.keyboard.press("Enter");
  await modal.locator(".ds-edit-apply").click();
  await page.locator(".ds-preview-add").click();
  const hit = page.locator('[data-editor-side="back"] .ds-object-hit');
  await expect(hit).toHaveCount(1);
  await expect
    .poll(() =>
      hit.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return [0.3, 0.68].map(
          (f) =>
            document
              .elementFromPoint(box.x + box.width * f, box.y + box.height * f)
              ?.closest(".ds-object-hit") === node,
        );
      }),
    )
    .toEqual([false, true]);
  const files = await exportFile(page, info.outputPath("custom.ox"));
  const id = await hit.getAttribute("data-object-id");
  const { data, info: meta } = await sharp(files.get("elements/id-" + id + "/rendered.png")!)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let visible = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 255) visible++;
  // Both spans are 35% of the local frame. The export includes one antialias
  // pixel of padding and fractional edge coverage on each side.
  expect(visible).toBeGreaterThan((meta.width * 0.35 - 3) * (meta.height * 0.35 - 3));
  expect(visible).toBeLessThan(meta.width * 0.35 * meta.height * 0.35);
  const center = 4 * (Math.floor(meta.height * 0.68) * meta.width + Math.floor(meta.width * 0.68));
  expect([...data.subarray(center, center + 4)]).toEqual([31, 209, 124, 255]);
});

test.describe("touch image editing", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  test("Arabic lasso separates a cancelled touch, a pinch and an intentional stroke through rotation", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Requires CDP multi-touch input");
    await preview(page, true);
    const modal = page.locator(".ds-image-editor:modal");
    await modal.locator('[data-tool="lasso"]').tap();
    const canvas = modal.locator("canvas");
    const box = (await canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const contact = (x: number, y: number, id = 1) => ({
      id,
      x: box.x + box.width / 2 + x,
      y: box.y + box.height / 2 + y,
    });
    const dispatch = (
      type: "touchStart" | "touchMove" | "touchCancel" | "touchEnd",
      ...touchPoints: ReturnType<typeof contact>[]
    ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await dispatch("touchStart", contact(0, 0));
    await dispatch("touchMove", contact(60, 0));
    await dispatch("touchCancel");
    await expect(modal.locator(".ds-edit-apply")).toBeEnabled();
    await dispatch("touchStart", contact(-24, 0), contact(24, 0, 2));
    await dispatch("touchMove", contact(-42, 0), contact(42, 0, 2));
    await dispatch("touchEnd");
    await expect
      .poll(async () => Number(await modal.locator("input").inputValue()))
      .toBeGreaterThan(1.5);
    await dispatch("touchStart", contact(-70, -64));
    await dispatch("touchEnd");
    await expect(modal.locator(".ds-edit-apply")).toBeDisabled();
    await dispatch("touchStart", contact(-70, -64));
    for (const [x, y] of [
      [15, -64],
      [70, -30],
      [50, 60],
      [-70, 60],
      [-70, -64],
    ] as const)
      await dispatch("touchMove", contact(x, y));
    await dispatch("touchEnd");
    await expect(modal.locator(".ds-edit-apply")).toBeEnabled();
    await expect(modal.locator(".ds-edit-draw button").last()).toBeEnabled();
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(modal.locator(".ds-edit-apply")).toBeInViewport();
    await expect(modal.locator("canvas")).toBeInViewport();
    await modal.locator(".ds-edit-apply").tap();
    await page.locator(".ds-preview-add").tap();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    await selectMobileTab(page, "properties");
    await page.locator(".ds-transform-controls:visible .ds-image-edit").tap();
    await expect(modal.locator('[data-tool="lasso"]')).toHaveAttribute("aria-pressed", "true");
    await expect(modal.locator(".ds-edit-draw button").last()).toBeEnabled();
    await modal.locator(".ds-edit-draw button").last().tap();
    await expect(modal.locator(".ds-edit-draw button").last()).toBeDisabled();
    await modal.locator(".ds-edit-draw button").nth(1).tap();
    await expect(modal.locator(".ds-edit-draw button").last()).toBeEnabled();
    await modal.locator(".ds-placement-cancel").tap();
    await expect(modal).toHaveCount(0);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    await cdp.detach();
  });
});
