import { editSelection, openTool, showLayers } from "./studio-panels";
import sharp from "sharp";
import { expect, test } from "./browser-test";
import { setStudioView, selectMobileTab } from "./studio-controls";
import en from "../messages/en.json";

for (const mobile of [false, true])
  test.describe(mobile ? "Touch polygon" : "Desktop polygon", () => {
    test.use(
      mobile ? { hasTouch: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : {},
    );
    test("catalog polygon closes, cancels and reopens without leaking local points", async ({
      page,
      browserName,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(mobile ? "/ar/design-studio" : "/en/design-studio");
      await setStudioView(page, "front");
      if (mobile) {
        await selectMobileTab(page, "artwork");
        await page.locator(".ds-artwork").nth(1).tap();
      } else {
        await openTool(page, "artwork");
        await page.locator(".ds-library-preview").nth(1).click();
      }
      const preview = page.locator(".ds-image-preview:modal");
      await preview.locator(".ds-image-edit").click();
      const edit = page.locator(".ds-image-editor:modal");
      const mode = edit.locator("[data-tool=polygon]");
      await mode.click();
      const area = edit.locator("canvas");
      const apply = edit.locator(".ds-edit-apply");
      const box = (await area.boundingBox())!;
      const point = (x: number, y: number) => ({
        x: box.x + box.width / 2 + x * Math.min(box.width, box.height),
        y: box.y + box.height / 2 + y * Math.min(box.width, box.height),
      });
      const mark = async (x: number, y: number) => {
        const pos = point(x, y);
        if (mobile) await page.touchscreen.tap(pos.x, pos.y);
        else await page.mouse.click(pos.x, pos.y);
      };
      await mark(-0.19, -0.22);
      await mark(0.19, -0.22);
      await expect(apply).toBeDisabled();
      if (mobile && browserName === "chromium") {
        const input = await page.context().newCDPSession(page);
        for (const [type, span] of [
          ["touchStart", 0.09],
          ["touchMove", 0.12],
          ["touchEnd", 0],
        ] as const)
          await input.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: span
              ? [
                  { ...point(-span, 0), id: 1 },
                  { ...point(span, 0), id: 2 },
                ]
              : [],
          });
        await input.detach();
        await expect(edit.locator(".ds-close-shape")).toBeDisabled();
        await expect(edit.locator("input[type=range]")).not.toHaveValue("1");
      }
      await mark(0.19, 0.22);
      await mark(-0.19, 0.22);
      if (mobile) await mark(-0.19, -0.22);
      else await area.press("Enter");
      await expect(apply).toBeEnabled();
      await apply.click();
      await expect(edit).toHaveCount(0);
      const mask = preview.locator(".ds-preview-image clipPath path");
      await expect(mask).toHaveAttribute("d", /^M[^L]+L[^L]+L[^L]+L[^L]+Z$/);
      const first = await mask.getAttribute("d");
      await preview.locator(".ds-image-edit").click();
      await expect(mode).toHaveAttribute("aria-pressed", "true");
      await edit.locator(".ds-edit-polygon button").first().click();
      await edit.locator(".ds-edit-polygon button").nth(1).click();
      await expect(apply).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(edit).toBeVisible();
      await expect(apply).toBeEnabled();
      await page.keyboard.press("Escape");
      await expect(edit).toHaveCount(0);
      expect(await mask.getAttribute("d")).toBe(first);
      await preview.locator(".ds-part-field select").selectOption("pocket");
      await preview.locator(".ds-preview-add").click();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
      await expect(page.locator(".ds-object-hit clipPath path")).toHaveAttribute("d", first!);
    });
  });

test("Design Placement cancels a region draft and keeps the selected grip inside the zoomed workspace", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await editSelection(page);
  const placement = page.locator(".ds-garment-actions:modal");
  const open = async () => {
    await page.locator("#ds-object-more").click();
    await page.locator("[data-item=garmentPlacement]").click();
  };
  await open();
  await placement.locator(".ds-part-field select").selectOption("pocket");
  await expect(placement.locator(".ds-place-commands button").first()).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-part-control select")).toHaveValue("");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  await open();
  await placement.locator(".ds-part-field select").selectOption("pocket");
  await placement.locator(".ds-overlay-footer .ds-overlay-primary").click();
  await expect(page.locator(".ds-part-control select")).toHaveValue("pocket");
  for (const [name, value] of [
    [en.designStudio.editor.centerX, 1640],
    [en.designStudio.editor.centerY, 144],
  ] as const) {
    const input = page.getByRole("spinbutton", { name, exact: true });
    await input.fill(String(value));
    await input.press("Enter");
  }
  for (let i = 0; i < 6; i++)
    await page.getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true }).click();
  const grip = page.locator(".ds-selection-recovery");
  await expect(grip).toHaveAttribute("data-edge", "true");
  const target = async () =>
    grip.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      return { x, y, usable: el.contains(document.elementFromPoint(x, y)) };
    });
  await expect.poll(async () => (await target()).usable).toBe(true);
  const { x, y } = await target();
  const hit = page.locator(".ds-object-hit");
  const before = JSON.parse((await hit.getAttribute("data-transform"))!);
  const surface = (await page.locator(".ds-garments [data-editor-side=front]").boundingBox())!;
  const old = Number(await page.locator(".ds-page").getAttribute("data-undo-count"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 40, y + 23, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(old + 1));
  const after = JSON.parse((await hit.getAttribute("data-transform"))!);
  expect(Math.abs(after.centerX - before.centerX + (40 * 1774) / surface.width)).toBeLessThan(3);
  expect(Math.abs(after.centerY - before.centerY - (23 * 887) / surface.height)).toBeLessThan(3);
  await page.keyboard.press("Control+z");
  expect(JSON.parse((await hit.getAttribute("data-transform"))!)).toEqual(before);
});

test("transparent margins do not hide Pocket recovery or steal empty canvas input", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "upload");
  const buffer = await sharp({
    create: { width: 400, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: { create: { width: 75, height: 38, channels: 4, background: "#ef7755" } },
        left: 162,
        top: 359,
      },
    ])
    .png()
    .toBuffer();
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles({ name: "transparent.png", mimeType: "image/png", buffer });
  const preview = page.locator(".ds-image-preview:modal");
  await preview.locator(".ds-part-field select").selectOption("pocket");
  await preview.locator(".ds-preview-add").click();
  await editSelection(page);
  const number = async (name: string, n: number) => {
    const field = page.getByRole("spinbutton", { name, exact: true });
    await field.fill(String(n));
    await field.press("Enter");
  };
  await number(en.designStudio.editor.width, 400);
  await number(en.designStudio.editor.centerY, 710);
  const hit = page.locator(".ds-object-hit");
  const grip = page.locator(".ds-selection-recovery");
  await expect(grip).toBeVisible();
  await expect(hit).toHaveCSS("pointer-events", "none");
  await showLayers(page);
  const layer = page.locator(".ds-editor-layer input");
  await layer.uncheck();
  await expect(grip).toHaveCount(0);
  expect(
    await hit.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }),
  ).toBe(false);
  await layer.check();
  await page.locator(".ds-layer-edit").click();
  await expect(grip).toBeVisible();
  await number(en.designStudio.editor.centerY, 490);
  await expect(grip).toHaveCount(0);
  await expect(hit).not.toHaveCSS("pointer-events", "none");
  // Leave the numeric field so Ctrl+Z exercises document history.
  await hit.focus();
  await page.keyboard.press("Control+z");
  await expect(grip).toBeVisible();
});
