import { editSelection, openTool, showLayers } from "./studio-panels";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import { exportFile, namedSave, raster, savedArea, verifyPreview } from "./fixtures/ox-proof";
import { setStudioView } from "./studio-controls";
import en from "../messages/en.json";
import type { EditorProject } from "../src/modules/design-studio/editor/document";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";

const copy = en.designStudio;
const name = "Dawn · الفجر";
const phrase = "على قمم النور";
const options = { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" as const };
const source = (drawing: string) =>
  sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">' +
        drawing +
        "</svg>",
    ),
  )
    .png()
    .toBuffer();

// Test-only original artwork, generated locally. Transparent stripes survive the
// crop so the fabric remains visible beneath the design on either sleeve.
const landscape = () =>
  source(`
  <path fill="#f3e7d4" d="M0 0H640V264L534 212 407 304 333 214 271 291 176 233 0 362Z"/>
  <circle cx="385" cy="158" r="73" fill="#ef855b"/>
  <path fill="#83c7cc" d="M0 387L177 249 270 310 334 231 399 317 217 460 96 385 0 465Z"/>
  <path fill="#f3e7d4" d="M0 506L101 403 211 476 534 231 640 292V416L530 355 321 557 209 503 0 604Z"/>
  <path fill="#ef855b" d="M263 640L518 394 640 473V640Z"/>
  <path fill="#142b39" d="M142 166L178 184 238 150 178 199Z"/>
`);
const sunrise = () =>
  source(`
  <path fill="#f2e7d7" d="M0 0H640V204H0Z M0 220H640V268H0Z M0 284H640V332H0Z"/>
  <path fill="#87cfd1" d="M0 348H640V396H0Z M0 412H640V640H0Z"/>
  <circle fill="#ef855b" cx="320" cy="247" r="62"/>
`);
async function setNumber(page: Page, name: string, value: number) {
  const field = page.getByRole("spinbutton", { name, exact: true });
  await field.fill(String(value));
  await field.press("Enter");
}
async function position(page: Page, width: number, x: number, y: number) {
  await setNumber(page, copy.editor.width, width);
  await setNumber(page, copy.editor.centerX, x);
  await setNumber(page, copy.editor.centerY, y);
}
async function gesture(page: Page, path: [number, number][]) {
  const canvas = page.locator(".ds-image-editor:modal .ds-image-canvas");
  await expect
    .poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width))
    .toBeGreaterThan(300);
  const rect = (await canvas.boundingBox())!;
  const side = Math.min(rect.width, rect.height);
  for (const [i, [x, y]] of path.entries()) {
    await page.mouse.move(rect.x + rect.width / 2 + x * side, rect.y + rect.height / 2 + y * side, {
      steps: i ? 5 : 1,
    });
    if (i === 0) await page.mouse.down();
  }
  await page.mouse.up();
}
async function applyImage(page: Page, bytes: Buffer, circle: boolean) {
  await openTool(page, "upload");
  await page.locator(".ds-upload-library:visible input[type=file]").setInputFiles({
    name: circle ? "dawn.png" : "summit.png",
    mimeType: "image/png",
    buffer: bytes,
  });
  const preview = page.locator(".ds-image-preview:modal");
  await preview.locator(".ds-image-edit").click();
  const dialog = page.locator(".ds-image-editor:modal");
  if (circle) {
    await dialog.locator("[data-tool=mask]").click();
    await dialog.locator("[data-mask=circle]").click();
    await dialog.locator("input[type=range]").fill("1.12");
    await gesture(page, [
      [0, 0],
      [0.03, 0.026],
    ]);
  } else {
    await dialog.locator("[data-tool=lasso]").click();
    await gesture(page, [
      [0, -0.31],
      [0.29, 0.17],
      [0, 0.32],
      [-0.29, 0.17],
      [0, -0.31],
    ]);
    await expect(dialog.locator(".ds-edit-draw button").first()).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  await dialog.locator(".ds-edit-apply").click();
  await expect(dialog).toHaveCount(0);
  await preview
    .locator(".ds-part-field select")
    .selectOption(circle ? "pocket" : "sleeve-wearer-right");
  await preview.locator(".ds-preview-add").click();
  await editSelection(page);
  await expect(page.locator(".ds-part-control select")).toHaveValue(
    circle ? "pocket" : "sleeve-wearer-right",
  );
}
async function create(page: Page, originals: Buffer[]) {
  await page.addInitScript(() => Reflect.set(window, "ONYX_ENABLE_WRAP_TOOLS", true));
  await page.goto("/en/design-studio");
  await page.locator(".ds-arrange-done").click();
  await setStudioView(page, "front");
  const garment = page.locator(".ds-garments img");
  await openTool(page, "garment");
  await page.locator("[data-hoodie-color=blue]").click();
  await expect(garment).toHaveAttribute("src", /front-blue\.svg$/);
  await applyImage(page, originals[0]!, true);
  await position(page, 177, 887, 679);
  await setNumber(page, copy.editor.centerY, 342);
  await expect(page.locator(".ds-object-hit").first()).toHaveAttribute(
    "data-garment-part",
    "pocket",
  );
  await page.locator(".ds-move-into-part").click();
  const y = page.getByRole("spinbutton", { name: copy.editor.centerY, exact: true });
  expect(Number(await y.inputValue())).toBeGreaterThan(570);
  await position(page, 177, 887, 679);
  await openTool(page, "text");
  const text = page.locator(".ds-text-library:visible");
  await text.locator("textarea").fill(phrase);
  await text.locator(".ds-part-field select").selectOption("torso-full");
  await text.locator(".ds-text-add").click();
  await editSelection(page);
  await page.locator(".ds-text-inspector select[data-font]").selectOption("amiri");
  await position(page, 366, 887, 406);
  await applyImage(page, originals[1]!, false);
  await position(page, 265, 430, 419);
  await openTool(page, "shapes");
  const vectors = page.locator(".ds-vector-library:visible");
  await vectors.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
  await vectors.getByRole("combobox", { name: copy.vectors.category }).selectOption("energy");
  await vectors.getByRole("button", { name: "Afterburn", exact: true }).click();
  await vectors.locator(".ds-vector-add").click();
  await editSelection(page);
  await page.locator(".ds-vector-inspector input[type=color]").first().fill("#ef855b");
  await position(page, 210, 1189, 665);
  await page.locator(".ds-part-control select").selectOption("torso-full");
  await page.locator(".ds-seam-control input").check();
  // The sleeve and the wrapped flame are a pair. Mirror them in a single
  // multi-selection operation to carry both motifs across the garment.
  await showLayers(page);
  await page.locator(".ds-editor-layer[data-garment-part=sleeve-wearer-right] input").check();
  await expect(page.locator(".ds-editor-layer[data-selected=true]")).toHaveCount(2);
  await page.locator(".ds-layer-edit").click();
  await page
    .locator(".ds-transform-controls")
    .getByRole("button", { name: "Design Placement" })
    .click();
  await page
    .locator(".ds-garment-actions:modal")
    .getByRole("button", { name: "Create mirrored copy · Left ↔ right" })
    .click();
  await showLayers(page);
  await expect(page.locator(".ds-editor-layer[data-garment-part=sleeve-wearer-left]")).toHaveCount(
    1,
  );
  await openTool(page, "garment");
  await page.locator("[data-hoodie-color=black]").click();
  await expect(garment).toHaveAttribute("src", /front-black\.svg$/);
  await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
  await expect(garment).toHaveAttribute("src", /front-blue\.svg$/);
  await page.locator(".ds-continue").click();
  await page.locator(".ds-review [data-size=L]").click();
  await page.locator(".ds-review [data-quantity=plus]").click();
  await page.locator(".ds-review-edit").click();
  await namedSave(page, name);
}
async function restore(page: Page) {
  await page.goto("/en/design-studio");
  await (
    await savedArea(page)
  )
    .getByRole("button", { name: projectCopy.en.open + " · " + name, exact: true })
    .click();
  await expect(page.locator(".ds-save-status")).toHaveText("Saved");
  await setStudioView(page, "front");
  await expect(page.locator(".ds-editor-layer")).toHaveCount(6);
  await openTool(page, "text");
  const library = page.locator("#ds-library-panel");
  await library.hover();
  await page.mouse.wheel(0, -4000);
  await expect.poll(() => library.evaluate((el) => el.scrollTop)).toBe(0);
  await page.mouse.wheel(0, 4000);
  await expect.poll(() => library.evaluate((el) => el.scrollTop)).toBeGreaterThan(30);
  await expect
    .poll(() => library.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(2);
  for (const [part, zoom] of [
    ["pocket", "1.16"],
    ["sleeve-wearer-right", "1.03"],
    ["sleeve-wearer-left", "1.03"],
  ] as const) {
    await showLayers(page);
    await page.locator(`.ds-editor-layer[data-garment-part=${part}] .ds-layer-name`).click();
    await editSelection(page);
    await page.locator(".ds-transform-controls .ds-image-edit").click();
    const dialog = page.locator(".ds-image-editor:modal");
    await expect(
      dialog.locator(part === "pocket" ? "[data-mask=circle]" : "[data-tool=lasso]"),
    ).toHaveAttribute("aria-pressed", "true");
    const range = dialog.locator("input[type=range]");
    await expect(range).toHaveValue(part === "pocket" ? "1.12" : "1");
    await range.fill(zoom);
    await dialog.locator(".ds-edit-apply").click();
    await expect(dialog).toHaveCount(0);
    await showLayers(page);
    await page.locator(`.ds-editor-layer[data-garment-part=${part}] .ds-layer-name`).click();
  }
}
function documentOf(files: Map<string, Buffer>): EditorProject {
  return JSON.parse(files.get("design.json")!.toString());
}

test("Dawn: circular pocket print, mirrored lasso sleeves, Arabic text and a wrap survive a restart and editable .ox round trip", async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  const profile = await mkdtemp(join(tmpdir(), "onyx-refinement-"));
  const originals = await Promise.all([landscape(), sunrise()]);
  const file = info.outputPath("dawn.ox");
  try {
    const launch = () =>
      browser.browserType().launchPersistentContext(profile, { ...options, baseURL });
    const first = await launch();
    try {
      await create(await first.newPage(), originals);
    } finally {
      await first.close();
    }
    const second = await launch();
    const files = await (async () => {
      const page = await second.newPage();
      try {
        await restore(page);
        await page.screenshot({ path: info.outputPath("restored.png") });
        return await exportFile(page, file);
      } finally {
        await second.close();
      }
    })();
    const doc = documentOf(files);
    expect(doc.garment).toMatchObject({ color: "blue", material: "fleece-v2", sizeId: "L" });
    expect(doc.review).toEqual({ quantity: 2 });
    expect(JSON.parse(files.get("manifest.json")!.toString())).toMatchObject({
      garment: doc.garment,
      review: doc.review,
    });
    const face = doc.sides.front;
    const objects = face.layerOrder.map((id) => face.objectsById[id]!);
    expect(objects).toHaveLength(6);
    const pocket = objects.find((o) => o.garmentPart === "pocket")!;
    expect(pocket).toMatchObject({
      kind: "image",
      imageEdit: { zoom: 1.16, mask: { type: "circle" } },
    });
    if (pocket.kind === "image") expect(pocket.imageEdit!.centerX).toBeLessThan(0.5);
    expect(objects.find((o) => o.kind === "text")).toMatchObject({
      text: phrase,
      fontId: "amiri",
      garmentPart: "torso-full",
    });
    const sleeves = objects.filter(
      (o) => o.kind === "image" && o.garmentPart?.startsWith("sleeve"),
    );
    expect(sleeves).toHaveLength(2);
    for (const sleeve of sleeves)
      expect(sleeve).toMatchObject({ imageEdit: { zoom: 1.03, mask: { type: "custom" } } });
    expect(sleeves[0]!.transform.centerX + sleeves[1]!.transform.centerX).toBe(1774);
    expect(sleeves[0]!.transform.flipX).not.toBe(sleeves[1]!.transform.flipX);
    const wraps = objects.filter((o) => o.kind === "sticker");
    expect(wraps).toHaveLength(2);
    for (const wrap of wraps)
      expect(wrap).toMatchObject({ seamWrap: { mapping: "black-hoodie-edges-v4" } });
    for (const original of originals)
      expect(
        [...files].some(
          ([key, bytes]) => key.startsWith("assets/images/") && bytes.equals(original),
        ),
      ).toBe(true);
    for (const side of ["front", "back"] as const) {
      await verifyPreview(files, side);
      for (const wrap of wraps) {
        const contribution = await raster(files.get(`elements/id-${wrap.id}/${side}.png`)!);
        expect(
          contribution.filter((value, index) => index % 4 === 3 && value > 0).length,
        ).toBeGreaterThan(100);
      }
    }
    const clean = await browser.newContext({ ...options, baseURL });
    try {
      const page = await clean.newPage();
      await page.goto("/en/design-studio");
      const shelf = await savedArea(page);
      await expect(shelf.locator(".ds-project-empty")).toBeVisible();
      await shelf.locator("input[type=file]").setInputFiles(file);
      await expect(page.locator(".ds-save-status")).toHaveText("Unsaved changes", {
        timeout: 30000,
      });
      const copy = await exportFile(page, info.outputPath("dawn-copy.ox"));
      const imported = documentOf(copy);
      expect(imported.id).not.toEqual(doc.id);
      for (const field of [
        "sides",
        "garment",
        "review",
        "assets",
        "fonts",
        "catalogRevision",
        "productionSpecRef",
      ] as const)
        expect(imported[field]).toEqual(doc[field]);
      for (const [path, bytes] of files)
        if (path.endsWith(".png") && !copy.get(path)?.equals(bytes))
          expect((await raster(copy.get(path)!)).equals(await raster(bytes)), path).toBe(true);
      await setStudioView(page, "front");
      await showLayers(page);
      await page.locator(".ds-editor-layer[data-garment-part=pocket] .ds-layer-name").click();
      await editSelection(page);
      await setNumber(page, en.designStudio.editor.centerY, 688);
      const edited = documentOf(await exportFile(page, info.outputPath("dawn-edited.ox")));
      expect(edited.garment.sizeId).toBe("L");
      expect(edited.review).toEqual({ quantity: 2 });
      expect(edited.sides.front.objectsById[pocket.id]).toEqual({
        ...pocket,
        transform: { ...pocket.transform, centerY: 688 },
      });
    } finally {
      await clean.close();
    }
    await info.attach("Dawn", { path: file, contentType: "application/zip" });
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});
