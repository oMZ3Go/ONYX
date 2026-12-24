import sharp from "sharp";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import type { EditorProject, Transform } from "../src/modules/design-studio/editor/document";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import { expect, test, type Locator } from "./browser-test";
import { exportFile, namedSave, savedArea, verifyPreview } from "./fixtures/ox-proof";
import { editSelection, openTool } from "./studio-panels";
import { setStudioView } from "./studio-controls";

async function setValue(root: Locator, name: string, value: number) {
  const input = root.getByRole("spinbutton", { name, exact: true });
  await input.fill(String(value));
  await input.press("Enter");
  await expect(input).toHaveValue(String(value));
}

async function inkRatio(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().extractChannel("alpha").raw().toBuffer({
    resolveWithObject: true,
  });
  let left = info.width,
    right = 0,
    top = info.height,
    bottom = 0;
  for (let i = 0; i < data.length; i++) {
    if (data[i]! < 100) continue;
    const x = i % info.width,
      y = Math.floor(i / info.width);
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
  }
  expect(bottom - top).toBeGreaterThan(5);
  return (right - left + 1) / (bottom - top + 1);
}

const canvasPng = async (canvas: Locator) =>
  Buffer.from(
    await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL().split(",")[1]!),
    "base64",
  );

test("Arabic and Latin lines keep their layout through linked inputs, canvas edges and history", async ({
  page,
}, info) => {
  const copy = ar.designStudio,
    labels = copy.textTools;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ar/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  await openTool(page, "text");
  const library = page.locator(".ds-text-library");
  const phrase = "سَلامٌ لا\nONYX ١٢٣";
  await library.locator("textarea").fill(phrase);
  await library.getByRole("button", { name: labels.stretch, exact: true }).click();
  await setValue(library, labels.scaleX, 50);
  await setValue(library, labels.scaleY, 125.5);
  await library.locator(".ds-text-add").click();
  await editSelection(page);
  const props = page.locator(".ds-text-inspector");
  const hit = page.locator(".ds-garments .ds-object-hit");
  const transform = async () =>
    JSON.parse((await hit.getAttribute("data-transform"))!) as Transform;
  const width = props.getByRole("spinbutton", { name: labels.scaleX, exact: true });
  const height = props.getByRole("spinbutton", { name: labels.scaleY, exact: true });
  await expect(width).toHaveValue("50");
  await expect(height).toHaveValue("125.5");
  await props.getByRole("button", { name: labels.linkScales }).click();
  await setValue(props, labels.scaleX, 100);
  await expect(height).toHaveValue("251");
  await props.getByRole("button", { name: labels.linkScales }).click();
  await props.getByRole("button", { name: labels.resetScales }).click();
  await expect(height).toHaveValue("100");
  await expect(width).toHaveValue("100");
  await width.fill("0");
  await expect(width).toHaveAttribute("aria-invalid", "true");
  await width.press("Escape");
  const before = await transform();
  const drag = async (handle: string, dx: number, dy: number) => {
    const box = (await page.locator(`.ds-garments [data-handle="${handle}"]`).boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag("e", 24, 0);
  const wide = await transform();
  expect(wide.width).toBeGreaterThan(before.width);
  expect(wide.centerX - wide.width / 2).toBeCloseTo(before.centerX - before.width / 2);
  expect(wide.height).toBeCloseTo(before.height);
  expect(Number(await width.inputValue())).toBeCloseTo((100 * wide.width) / before.width, 2);
  await drag("s", 0, -12);
  const short = await transform();
  expect(short.height).toBeLessThan(before.height);
  expect(short.centerY - short.height / 2).toBeCloseTo(before.centerY - before.height / 2);
  expect(Number(await height.inputValue())).toBeCloseTo((100 * short.height) / before.height, 2);
  await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
  expect(await transform()).toEqual(wide);
  await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
  expect(await transform()).toEqual(short);
  await editSelection(page);
  await props.locator(".ds-text-stretch").scrollIntoViewIfNeeded();
  await info.attach("arabic-stretch", { body: await page.screenshot(), contentType: "image/png" });
  await props.locator(".ds-text-edit").click();
  await expect(page.locator(".ds-native-text-dialog textarea")).toHaveValue(phrase);
});

test("stretched text matches its preview, saved project, element and registered artwork", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const labels = en.designStudio.textTools;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  await openTool(page, "text");
  const library = page.locator(".ds-text-library");
  const proof = library.locator("canvas.ds-draft-proof");
  await library.locator("textarea").fill("ONYX");
  await expect(proof).toBeVisible();
  const original = await inkRatio(await canvasPng(proof));
  await library.getByRole("button", { name: labels.stretch, exact: true }).click();
  await setValue(library, labels.scaleX, 150);
  await setValue(library, labels.scaleY, 75);
  await expect
    .poll(async () => (await inkRatio(await canvasPng(proof))) / original)
    .toBeCloseTo(2, 0);
  await library.locator(".ds-text-add").click();
  const live = page.locator(".ds-garments canvas").first();
  await expect
    .poll(async () => (await inkRatio(await canvasPng(live))) / original)
    .toBeCloseTo(2, 0);
  const name = "Extended type";
  await namedSave(page, name);
  await page.reload();
  await (
    await savedArea(page)
  )
    .getByRole("button", { name: projectCopy.en.open + " · " + name, exact: true })
    .click();
  await expect(page.locator(".ds-save-status")).toHaveText("Saved");
  const path = info.outputPath("extended-type.ox");
  const files = await exportFile(page, path);
  expect(JSON.parse(files.get("manifest.json")!.toString()).requirements).toContain("textScale v1");
  const doc: EditorProject = JSON.parse(files.get("design.json")!.toString());
  const id = doc.sides.back.layerOrder[0]!;
  expect(doc.sides.back.objectsById[id]).toMatchObject({
    kind: "text",
    text: "ONYX",
    typography: { scaleX: 150, scaleY: 75 },
  });
  for (const key of ["artwork/back.png", `elements/id-${id}/rendered.png`]) {
    expect((await inkRatio(files.get(key)!)) / original).toBeCloseTo(2, 0);
  }
  await verifyPreview(files, "back");
  await (await savedArea(page)).locator("input[type=file]").setInputFiles(path);
  await expect(page.locator(".ds-save-status")).toHaveText("Unsaved changes", { timeout: 30000 });
  const again = await exportFile(page, info.outputPath("restored-type.ox"));
  expect(JSON.parse(again.get("design.json")!.toString()).sides).toEqual(doc.sides);
  expect(again.get("artwork/back.png")!.equals(files.get("artwork/back.png")!)).toBe(true);
});

test.describe("touch text proportions", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 }, reducedMotion: "reduce" });
  test("invalid drafts can be reset and a stretched front layer stays editable", async ({
    page,
  }) => {
    const labels = ar.designStudio.textTools;
    await page.goto("/ar/design-studio");
    await setStudioView(page, "front");
    await openTool(page, "text");
    const library = page.locator(".ds-text-library:visible");
    const scales = library.locator(".ds-text-stretch");
    await library.locator("textarea").fill("سَلامٌ ONYX");
    await scales.getByRole("button", { name: labels.stretch, exact: true }).tap();
    const width = scales.getByRole("spinbutton", { name: labels.scaleX });
    await width.fill("0");
    await expect(width).toHaveAttribute("aria-invalid", "true");
    await scales.getByRole("button", { name: labels.resetScales }).tap();
    await expect(width).toHaveValue("100");
    await expect(width).not.toHaveAttribute("aria-invalid", "true");
    expect(await scales.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const control of await scales.locator("button, input").all()) {
      const box = (await control.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await setValue(scales, labels.scaleX, 75);
    await setValue(scales, labels.scaleY, 150);
    const studio = page.locator(".ds-page");
    await expect(studio).toHaveAttribute("data-undo-count", "0");
    await library.locator(".ds-text-add").tap();
    await expect(studio).toHaveAttribute("data-undo-count", "1");
    await editSelection(page);
    const inspector = page.locator(".ds-text-inspector:visible");
    await expect(inspector.getByRole("spinbutton", { name: labels.scaleX })).toHaveValue("75");
    await expect(inspector.getByRole("spinbutton", { name: labels.scaleY })).toHaveValue("150");
    await inspector.getByRole("button", { name: labels.resetScales }).tap();
    await expect(studio).toHaveAttribute("data-undo-count", "2");
    await expect(inspector.getByRole("spinbutton", { name: labels.scaleY })).toHaveValue("100");
  });
});
