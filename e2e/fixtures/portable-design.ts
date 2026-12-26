import { editSelection, openTool, showLayers } from "../studio-panels";
import sharp from "sharp";
import { expect, type Page } from "../browser-test";
import { setStudioView } from "../studio-controls";
import en from "../../messages/en.json";

const copy = en.designStudio;

/** Build the specimen through normal editor controls using generated, non-customer artwork. */
export async function composePortableDesign(page: Page) {
  const spin = async (label: string, value: number) => {
    const field = page
      .locator(".ds-properties:visible")
      .getByRole("spinbutton", { name: label, exact: true });
    await field.fill(String(value));
    await field.press("Enter");
  };
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "upload");
  const original = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="408" height="174"><path fill="#f75469" d="M0 12h192v150H0z"/><path fill="#12c3db" d="m154 87 98-87 98 87-98 87z"/><path fill="#e5cd80" fill-opacity=".6" d="M300 35h108v102H300z"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  await page.locator(".ds-upload-library:visible input[type=file]").setInputFiles({
    name: "registration-flags.png",
    mimeType: "image/png",
    buffer: original,
  });
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  await editSelection(page);
  await spin(copy.editor.width, 480);
  await spin(copy.editor.centerX, 535);
  await spin(copy.editor.centerY, 620);
  await spin(copy.editor.rotationDeg, 8);
  await page.locator(".ds-seam-control input").check();
  await page
    .locator(".ds-properties")
    .getByRole("button", { name: "Design Placement", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create mirrored copy · Left ↔ right", exact: true })
    .click();
  await expect(page.locator(".ds-garment-actions")).toHaveCount(0);

  await openTool(page, "text");
  const draft = page.locator(".ds-text-library:visible");
  async function addText(text: string) {
    await openTool(page, "text");
    await draft.locator("textarea").fill(text);
    await draft.locator(".ds-text-add").click();
    await editSelection(page);
    await expect(page.locator(".ds-text-inspector")).toBeVisible();
  }
  await addText("دار أونيكس");
  const type = page.locator(".ds-text-inspector");
  await type.locator("select[data-font]").selectOption("amiri");
  await spin(copy.textTools.size, 74);
  await type.getByRole("checkbox", { name: copy.textTools.stroke, exact: true }).check();
  await type.getByRole("checkbox", { name: copy.textTools.shadow, exact: true }).check();
  await spin(copy.editor.centerY, 335);
  await addText("ONYX / دمشق");
  await type.locator("select[data-font]").selectOption("noto-sans-arabic");
  await spin(copy.textTools.size, 60);
  await spin(copy.editor.centerY, 505);
  await spin(copy.elementPanel.opacity, 76);

  await openTool(page, "shapes");
  const vectors = page.locator(".ds-vector-library:visible");
  await vectors.locator('[data-vector-id="star"]').click();
  await vectors.locator(".ds-vector-add").click();
  await editSelection(page);
  await spin(copy.editor.width, 85);
  await spin(copy.editor.centerY, 413);
  await spin(copy.editor.rotationDeg, 31);
  await page.getByRole("button", { name: copy.elementPanel.flipX, exact: true }).click();
  await showLayers(page);
  await page
    .locator(".ds-editor-layer[data-selected=true] .ds-layer-button[aria-pressed]")
    .first()
    .click();
  await setStudioView(page, "back");
  await openTool(page, "shapes");
  await vectors.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
  await vectors.getByRole("combobox", { name: copy.vectors.category }).selectOption("energy");
  await vectors.getByRole("button", { name: "Afterburn", exact: true }).click();
  await vectors.locator(".ds-vector-add").click();
  await editSelection(page);
  const color = page.locator(".ds-vector-inspector input[type=color]").first();
  await color.fill("#3dcebd");
  await spin(copy.editor.width, 140);
  await spin(copy.editor.centerY, 402);
  await page.getByRole("button", { name: copy.workspace.undo, exact: true }).focus();
  await openTool(page, "text");
  await addText("ATELIER 032");
  await type.locator("select[data-font]").selectOption("oswald");
  await spin(copy.editor.centerY, 510);
  await addText("Hidden proof");
  await showLayers(page);
  await page
    .locator(".ds-editor-layer[data-selected=true] .ds-layer-button[aria-pressed]")
    .nth(1)
    .click();
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  await editSelection(page);
  await spin(copy.editor.width, 125);
  await spin(copy.editor.centerX, 887);
  await spin(copy.editor.centerY, 260);
  await openTool(page, "shapes");
  await vectors.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
  await vectors.locator('[data-vector-id="rectangle"]').click();
  // Two solid test swatches share no other back-side paint at their locations.
  // One crosses the lower-left body edge. The other sits outside the shoulder.
  for (const [x, y, ink] of [
    [590, 750, "#27bd77"],
    [480, 130, "#c465ee"],
  ] as const) {
    await openTool(page, "shapes");
    await vectors.locator(".ds-vector-add").click();
    await editSelection(page);
    await color.fill(ink);
    await spin(copy.editor.width, 72);
    await spin(copy.editor.centerX, x);
    await spin(copy.editor.centerY, y);
  }
  return original;
}
