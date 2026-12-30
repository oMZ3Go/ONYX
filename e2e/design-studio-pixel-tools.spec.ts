import sharp from "sharp";
import { expect, test } from "./browser-test";
import { openTool, editSelection } from "./studio-panels";
import { exportFile } from "./fixtures/ox-proof";

test("a draft stays private until Add, then controls reopen neutral on an independent master", async ({
  page,
}, info) => {
  await page.goto("/en/design-studio");
  await openTool(page, "upload");
  const buffer = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#eadfe4"/><circle cx="300" cy="400" r="220" fill="#ab1111"/><path d="M300 120v450" stroke="#fdc300" stroke-width="8"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  const upload = () =>
    page
      .locator(".ds-upload-library:visible input[type=file]")
      .setInputFiles({ buffer, name: "sample.png", mimeType: "image/png" });
  const preview = page.locator(".ds-image-preview:modal");
  const editor = page.locator(".ds-pixel-editor:modal");
  const undo = () => page.locator(".ds-page").getAttribute("data-undo-count");
  const cut = async () => {
    await preview.locator(".ds-remove-background").click();
    await editor.locator(".ds-pixel-apply").click();
    await expect(preview.locator(".ds-image-original")).toBeVisible();
    expect(await undo()).toBe("0");
  };
  await upload();
  await cut();
  await preview.locator(".ds-preview-back").click();
  await expect(preview).toHaveCount(0);
  expect(await undo()).toBe("0");
  await upload();
  await cut();
  await preview.locator(".ds-preview-add").click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  expect(await undo()).toBe("1");
  await editSelection(page);
  await page.locator(".ds-open-pixels").click();
  await expect(editor.locator(".ds-pixel-apply")).toBeDisabled();
  await editor.locator("[data-pixel-tab=effects]").click();
  await editor.locator("[data-screen=poster]").click();
  await editor.locator("[data-pixel-tab=remove]").click();
  await editor.getByRole("button", { name: "Undo edit", exact: true }).click();
  await expect(editor.locator(".ds-pixel-apply")).toBeDisabled();
  await editor.getByRole("button", { name: "Redo edit", exact: true }).click();
  await editor.locator(".ds-pixel-apply").click();
  await expect(editor).toHaveCount(0);
  expect(await undo()).toBe("2");
  const files = await exportFile(page, info.outputPath("draft.ox"));
  expect([...files.values()].filter((b) => b.equals(buffer))).toHaveLength(1);
  const png = [...files.entries()].find(([k]) => k.startsWith("assets/images/master-"))![1];
  const { data, info: decoded } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  expect([decoded.width, decoded.height, decoded.channels]).toEqual([600, 800, 4]);
  expect(data[3]).toBe(0);
  expect(data.some((v, i) => i % 4 === 3 && v > 0 && v < 255)).toBe(true);
});

test("one ordered draft holds three ranges, creates one master and preserves the original", async ({
  page,
}, info) => {
  await page.goto("/en/design-studio");
  await openTool(page, "upload");
  const buffer = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="399" height="253"><rect width="399" height="253" fill="#33dd66"/><circle cx="120" cy="130" r="52" fill="#ad090f"/><rect x="260" y="70" width="95" height="90" fill="#cfa300"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles({ name: "three-regions.png", mimeType: "image/png", buffer });
  const preview = page.locator(".ds-image-preview:modal"),
    dialog = page.locator(".ds-pixel-editor:modal");
  await preview.locator(".ds-open-pixels").click();
  await dialog.locator("[data-pixel-tab=remove]").click();
  const hex = dialog.locator(".ds-pixel-hex");
  async function edit(hexCode: string, replace?: string) {
    await dialog
      .locator(replace ? "[data-color-mode=replace]" : "[data-color-mode=remove]")
      .click();
    await hex.first().fill(hexCode);
    if (replace) {
      await hex.last().fill(replace);
      await hex.last().press("Tab");
    }
  }
  await edit("#ad090f", "#1541e5");
  await dialog.locator(".ds-range summary").click();
  await dialog.locator("[data-range=hueLow]").press("ArrowLeft");
  await edit("#33dd66");
  await edit("#cfa300", "#eeaa2b");
  await dialog.getByRole("button", { name: "Undo edit", exact: true }).click();
  await dialog.getByRole("button", { name: "Redo edit", exact: true }).click();
  await dialog.locator(".ds-pixel-apply").click();
  await expect(preview.locator(".ds-image-original")).toBeVisible();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  await preview.locator(".ds-preview-add").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  const files = await exportFile(page, info.outputPath("three.ox"));
  expect([...files.values()].filter((b) => b.equals(buffer))).toHaveLength(1);
  const masters = [...files.entries()].filter(([k]) => k.startsWith("assets/images/master-"));
  expect(masters).toHaveLength(1);
  const { data, info: decoded } = await sharp(masters[0]![1])
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([decoded.width, decoded.height, decoded.channels]).toEqual([399, 253, 4]);
  const at = (x: number, y: number) => [...data.subarray((y * 399 + x) * 4, (y * 399 + x + 1) * 4)];
  expect(at(0, 0)[3]).toBe(0);
  expect(at(120, 130)).toEqual([21, 65, 229, 255]);
  expect(at(300, 100)).toEqual([238, 170, 43, 255]);
});
