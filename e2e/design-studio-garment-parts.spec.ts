import { editSelection, openTool, showLayers } from "./studio-panels";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./browser-test";
import { selectMobileTab, setStudioTheme, setStudioView } from "./studio-controls";
import en from "../messages/en.json";
import { garmentPartCopy } from "../src/modules/design-studio/components/garment-part-copy";

const evidence = ".cache/phase032/garment-parts";

async function pickAt(page: Page, x: number, y: number, touch = false) {
  const rect = (await page.locator(".ds-part-map").boundingBox())!;
  expect(rect.width).toBeGreaterThan(240);
  expect(rect.width / rect.height).toBeCloseTo(2, 1);
  const clientX = rect.x + (x * rect.width) / 1774;
  const clientY = rect.y + (y * rect.height) / 887;
  if (touch) await page.touchscreen.tap(clientX, clientY);
  else await page.mouse.click(clientX, clientY);
}

test("registered pocket picking, Layers recovery, opposite copy and sleeve mirroring are reversible", async ({
  page,
}) => {
  const c = en.designStudio,
    labels = garmentPartCopy.en;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "garment");
  await page.locator("[data-hoodie-color='blue']").click();
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  const surface = page.locator(".ds-garments [data-editor-side='front']");
  const artwork = surface.locator(".ds-object-hit").first(),
    id = (await artwork.getAttribute("data-object-id"))!;
  await editSelection(page);
  const inspector = page.locator(".ds-transform-controls");
  const part = inspector.getByRole("combobox", { name: labels.show, exact: true });
  const row = page.locator(`.ds-editor-layer[data-layer-id="${id}"]`);
  const transform = () => artwork.getAttribute("data-transform");
  const before = await transform();
  const field = page.locator(".ds-page");
  const history = Number(await field.getAttribute("data-undo-count"));
  const chooser = inspector.getByRole("button", { name: labels.pick, exact: true });
  await chooser.click();
  const dialog = page.locator(".ds-part-dialog:modal");
  const draft = dialog.getByRole("combobox");
  await expect(dialog.getByRole("button", { name: labels.close })).toBeFocused();
  // Independent landmarks on the source garment, in its original viewBox.
  await pickAt(page, 880, 695);
  await expect(draft).toHaveValue("pocket");
  await expect(dialog.locator("[data-pick-part=pocket]")).toHaveAttribute("data-active", "true");
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: evidence + "/desktop-pocket-picker.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(chooser).toBeFocused();
  await expect(part).toHaveValue("");
  await expect(field).toHaveAttribute("data-undo-count", String(history));
  await chooser.click();
  await pickAt(page, 890, 395);
  await expect(draft).toHaveValue("torso-full");
  await draft.focus();
  await draft.press("p");
  await expect(draft).toHaveValue("pocket");
  await dialog.getByRole("button", { name: labels.apply }).click();
  await expect(chooser).toBeFocused();
  await showLayers(page);
  await expect(row).toContainText(labels.parts.pocket);
  await expect(artwork).toHaveAttribute("data-garment-part", "pocket");
  expect(await transform()).toBe(before);
  await expect(field).toHaveAttribute("data-undo-count", String(history + 1));
  await page.locator(".ds-layer-edit").click();
  await expect(inspector.getByRole("checkbox", { name: labels.continuePart })).toBeDisabled();
  await part.selectOption("torso-full");
  await part.selectOption("");
  expect(await transform()).toBe(before);
  await part.selectOption("pocket");
  const x = inspector.getByRole("spinbutton", { name: c.editor.centerX, exact: true });
  await x.fill("-200");
  await x.press("Enter");
  await showLayers(page);
  await row.getByRole("checkbox").uncheck();
  await row.getByRole("checkbox").check();
  await page.locator(".ds-layer-edit").click();
  const placement = inspector.getByRole("button", { name: "Placement" });
  await placement.click();
  const actions = page.locator(".ds-garment-actions:modal");
  const copy = actions.getByRole("button", { name: "Copy to back" });
  await expect(copy).toBeDisabled();
  await actions.getByRole("combobox", { name: labels.destination }).selectOption("torso-full");
  await expect(copy).toBeEnabled();
  await actions.getByRole("button", { name: labels.recover }).click();
  const restored = JSON.parse((await transform())!);
  expect(restored.centerX).toBeGreaterThan(650);
  expect(restored.centerX).toBeLessThan(1120);
  expect(restored.centerY).toBeGreaterThan(570);
  await placement.click();
  await actions.getByRole("combobox", { name: labels.destination }).selectOption("torso-full");
  await copy.click();
  const back = page.locator(".ds-garments [data-editor-side='back']");
  await expect(back.locator(".ds-object-hit")).toHaveAttribute("data-garment-part", "torso-full");
  expect(await back.locator(".ds-object-hit").getAttribute("data-object-id")).not.toBe(id);
  await editSelection(page);
  await part.selectOption("sleeve-wearer-right");
  await placement.click();
  await actions.getByRole("checkbox", { name: "Keep artwork orientation" }).check();
  await actions.getByRole("button", { name: "Create mirrored copy · Left ↔ right" }).click();
  await expect(back.locator(".ds-object-hit")).toHaveCount(2);
  await showLayers(page);
  await expect(page.locator(".ds-editor-layer[data-garment-part=sleeve-wearer-right]")).toHaveCount(
    1,
  );
  await expect(page.locator(".ds-editor-layer[data-garment-part=sleeve-wearer-left]")).toHaveCount(
    1,
  );
  await page.getByRole("button", { name: c.workspace.undo, exact: true }).click();
  await expect(back.locator(".ds-object-hit")).toHaveCount(1);
  await page.getByRole("button", { name: c.workspace.redo, exact: true }).click();
  await expect(back.locator(".ds-object-hit")).toHaveCount(2);
});

test.describe("Arabic mobile garment targeting", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  test("touch picks the wearer's right sleeve on the front and preserves the library artwork", async ({
    page,
  }) => {
    const labels = garmentPartCopy.ar;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/ar/design-studio");
    await setStudioTheme(page, "light");
    await setStudioView(page, "front");
    await selectMobileTab(page, "properties");
    await page.locator("[data-hoodie-color='white']").tap();
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-artwork").first().tap();
    await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
    await selectMobileTab(page, "properties");
    await page.getByRole("button", { name: labels.pick, exact: true }).tap();
    const dialog = page.locator(".ds-part-dialog:modal");
    await expect(dialog).toHaveAttribute("dir", "rtl");
    await pickAt(page, 435, 435, true);
    await expect(dialog.getByRole("combobox")).toHaveValue("sleeve-wearer-right");
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: evidence + "/phone-arabic-sleeve-picker.png" });
    await dialog.getByRole("button", { name: labels.apply }).tap();
    await selectMobileTab(page, "layers");
    await expect(page.locator(".ds-editor-layer")).toHaveCount(1);
    await expect(page.locator(".ds-editor-layer")).toContainText(
      labels.parts["sleeve-wearer-right"],
    );
  });
});
