import { createHash } from "node:crypto";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import { openTool, editSelection, showLayers, elementAction } from "./studio-panels";
import { exportFile, namedSave, raster, savedArea, verifyPreview } from "./fixtures/ox-proof";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import type { DesignObject, EditorProject } from "../src/modules/design-studio/editor/document";
import en from "../messages/en.json";
const copy = en.designStudio;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const editor = (page: Page) => page.locator(".ds-pixel-editor:modal");
const project = (files: Map<string, Buffer>): EditorProject =>
  JSON.parse(files.get("design.json")!.toString());
const layers = (doc: EditorProject) =>
  Object.values(doc.sides.back.objectsById) as Extract<DesignObject, { kind: "image" }>[];
const hits = (page: Page) => page.locator(".ds-garments .ds-object-hit");
const undo = (page: Page) => page.locator(".ds-page").getAttribute("data-undo-count").then(Number);
const tab = (page: Page, key: string) =>
  editor(page)
    .locator("[data-pixel-tab=" + key + "]")
    .click();
const fill = (page: Page, name: string, value: number) =>
  editor(page).getByRole("spinbutton", { name, exact: true }).fill(String(value));
const sample = (data: Buffer, x: number, y: number, width = 2048) => [
  ...data.subarray((y * width + x) * 4, (y * width + x + 1) * 4),
];
async function patch() {
  const width = 2048,
    height = 1024,
    bytes = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const hole =
        (x - 850) ** 2 + (y - 465) ** 2 < 105 ** 2 || (x - 1190) ** 2 + (y - 465) ** 2 < 105 ** 2;
      const red = x >= 512 && x < 1536 && !hole;
      if (
        (x - 1024) ** 2 + (y - 512) ** 2 < 340 ** 2 &&
        (x - 1024) ** 2 + (y - 512) ** 2 > 330 ** 2
      ) {
        bytes.writeUInt32BE(0xffffffff, i);
        continue;
      }
      bytes[i] = red ? 241 : 0;
      bytes[i + 1] = red ? 36 : 20;
      bytes[i + 2] = red ? 72 : 245;
      bytes[i + 3] = y === 520 ? 7 : 255;
    }
  return sharp(bytes, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}
async function start(page: Page, buffer: Buffer, name = "two.png", mimeType = "image/png") {
  await page.goto("/en/design-studio");
  await openTool(page, "upload");
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles({ name, buffer, mimeType });
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  await expect(hits(page)).toHaveCount(1);
}
async function open(page: Page) {
  await editSelection(page);
  await page.locator(".ds-open-pixels").click();
  await expect(editor(page).locator(".ds-pixel-settings:not([inert])")).toBeVisible({
    timeout: 15000,
  });
  await expect(editor(page).locator(".ds-pixel-apply")).toBeDisabled();
  await expect(editor(page).locator("#ds-adjust-hue")).toHaveValue("0");
}
async function apply(page: Page) {
  const count = await undo(page);
  await editor(page).locator(".ds-pixel-apply").click();
  await expect(editor(page)).toHaveCount(0, { timeout: 35000 });
  await expect.poll(() => undo(page)).toBe(count + 1);
}
async function original(page: Page) {
  await openTool(page, "upload");
  const cards = page.locator(".ds-upload-card:visible");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("two.png");
  await cards.locator(".ds-upload-add").click();
}
test.use({ reducedMotion: "reduce" });
test("two placements, native hue, color key, fade, shared revisions and independent .ox recovery", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(150000);
  const src = await patch();
  await start(page, src);
  await original(page);
  await showLayers(page);
  await page.locator(".ds-layer-text:visible").last().click();
  await editSelection(page);
  await page.locator(".ds-transform-controls .ds-image-edit:not(.ds-open-pixels)").click();
  const geometry = page.locator(".ds-image-editor:modal");
  await geometry.locator('[data-tool="mask"]').click();
  await geometry.locator('[data-mask="circle"]').click();
  await geometry.locator('input[type="range"]').fill("1.2");
  await geometry.locator(".ds-edit-apply").click();
  const angle = page.getByRole("spinbutton", { name: copy.editor.rotationDeg, exact: true });
  await angle.fill("31");
  await angle.press("Enter");
  await elementAction(page, copy.elementPanel.flipX);
  const initial = project(await exportFile(page, info.outputPath("placements.ox")));
  const first = layers(initial).find((i) => i.transform.flipX)!;
  expect(first.transform.rotationDeg).toBe(31);
  expect(first.crop.width).toBe(1024);
  const other = layers(initial).find((i) => i !== first)!;
  await open(page);
  await fill(page, "Hue", 120);
  await tab(page, "remove");
  const view = editor(page).locator(".ds-pixel-viewport canvas").first(),
    box = (await view.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.08, box.y + box.height * 0.52);
  await expect(editor(page).locator(".ds-pixel-hex")).toHaveValue("#0014f5");
  await editor(page).getByText("All matches", { exact: true }).click();
  await tab(page, "edges");
  await fill(page, "Width (px)", 64);
  await editor(page).locator("[data-bg=mask]").click();
  await editor(page).locator("[data-bg=hoodie]").click();
  await apply(page);
  const count = await undo(page);
  const files = await exportFile(page, info.outputPath("edited.ox"));
  const doc = project(files);
  expect(JSON.parse(files.get("manifest.json")!.toString()).requirements).toEqual(
    expect.arrayContaining(["rgbaMaster v1", "imageEdit v1"]),
  );
  const edited = layers(doc).find((i) => i.id === first.id)!;
  expect(doc.sides.back.objectsById[other.id]).toEqual(other);
  expect(edited).toEqual({ ...first, assetId: edited.assetId, sourceAssetId: first.assetId });
  expect(doc.sides.back.layerOrder).toEqual(initial.sides.back.layerOrder);
  const path = "assets/images/" + edited.assetId + ".png",
    bytes = files.get(path)!;
  expect(edited.assetId).toBe("master-" + digest(bytes));
  expect([...files.values()].filter((b) => b.equals(src))).toHaveLength(1);
  expect(await sharp(bytes).metadata()).toMatchObject({
    width: 2048,
    height: 1024,
    channels: 4,
    hasAlpha: true,
  });
  const rgba = await raster(bytes);
  expect(sample(rgba, 1024, 512)).toEqual([72, 241, 36, 255]);
  expect(sample(rgba, 1024, 520)).toEqual([72, 241, 36, 7]);
  expect(sample(rgba, 12, 512)[3]).toBe(0);
  expect(sample(rgba, 2000, 512)[3]).toBe(0);
  expect(sample(rgba, 1024, 31)[3]).toBeGreaterThan(120);
  expect(sample(rgba, 1024, 31)[3]).toBeLessThan(130);
  await open(page);
  await fill(page, "Hue", -120);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  expect(await undo(page)).toBe(count);
  await page.keyboard.press("Control+z");
  expect(await undo(page)).toBe(count - 1);
  await page.keyboard.press("Control+Shift+z");
  expect(await undo(page)).toBe(count);
  await showLayers(page);
  await page.locator(".ds-layer-text:visible").first().click();
  await page.keyboard.press("Delete");
  await expect(hits(page)).toHaveCount(1);
  const portable = info.outputPath("approved-synthetic.ox");
  const single = await exportFile(page, portable);
  expect(layers(project(single))).toEqual([edited]);
  await verifyPreview(single, "back");
  expect(await raster(single.get("elements/id-" + edited.id + "/rendered.png")!)).toContain(241);
  const shelf = await savedArea(page);
  await expect(shelf.locator("[data-draft-id]")).toHaveCount(1, { timeout: 15000 });
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((resolve) => {
            const req = indexedDB.open("onyx-designs");
            req.onsuccess = () => resolve(req.result);
          });
          try {
            return await new Promise<number>((resolve) => {
              const req = db.transaction("documents").objectStore("documents").getAll();
              req.onsuccess = () => resolve(req.result[0]?.project.revision);
            });
          } finally {
            db.close();
          }
        }),
      { timeout: 15000 },
    )
    .toEqual(project(single).revision);
  await page.reload();
  await (
    await savedArea(page)
  )
    .getByRole("button", { name: projectCopy.en.recover, exact: true })
    .click();
  await expect(hits(page)).toHaveCount(1);
  await namedSave(page, "Master");
  await page.reload();
  await (await savedArea(page)).locator(".ds-project-open").first().click();
  await expect(hits(page)).toHaveCount(1);
  const reopened = await exportFile(page, info.outputPath("reopened.ox"));
  expect(reopened.get(path)!.equals(bytes)).toBe(true);
  await original(page);
  await expect(hits(page)).toHaveCount(2);
  const fresh = await browser.newPage();
  const network: string[] = [];
  try {
    await fresh.route(/studio-(models|cutout)/, (route) => {
      network.push(route.request().url());
      return route.abort();
    });
    await fresh.goto("/en/design-studio");
    await (await savedArea(fresh)).locator("input[type=file]").setInputFiles(portable);
    await expect(hits(fresh)).toHaveCount(1, { timeout: 20000 });
    const imported = await exportFile(fresh, info.outputPath("clean.ox"));
    expect(layers(project(imported))).toEqual([edited]);
    expect(imported.get(path)!.equals(bytes)).toBe(true);
    for (const p of ["artwork/back.png", "previews/back.png"])
      expect((await raster(imported.get(p)!)).equals(await raster(single.get(p)!))).toBe(true);
    await fresh.locator(".ds-continue").click();
    await fresh.locator('.ds-review [data-face="back"]').click();
    // Only the applied logo has green ink. Loading the upload here would paint red.
    const proof = fresh.locator(".ds-review-preview img:visible");
    await expect(proof).toHaveCount(1, { timeout: 15000 });
    const ink = await proof.evaluate(async (node: HTMLImageElement) => {
      await node.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 500;
      canvas.height = 250;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(node, 0, 0, 500, 250);
      const data = ctx.getImageData(0, 0, 500, 250).data;
      let green = 0,
        red = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 120) continue;
        if (data[i + 1]! > data[i]! + 80 && data[i + 1]! > data[i + 2]! + 80) green++;
        if (data[i]! > data[i + 1]! + 100 && data[i]! > data[i + 2]! + 85) red++;
      }
      return { green, red };
    });
    expect(ink.green).toBeGreaterThan(300);
    expect(ink.red).toBe(0);
    await fresh.locator(".ds-review-edit").click();
    await showLayers(fresh);
    await fresh.locator(".ds-layer-text:visible").first().click();
    await elementAction(fresh, copy.editor.duplicate);
    await open(fresh);
    await fill(fresh, "Hue", 120);
    await apply(fresh);
    const twice = await exportFile(fresh, info.outputPath("twice.ox")),
      pair = layers(project(twice));
    expect(pair).toContainEqual(edited);
    const newer = pair.find((x) => x.id !== edited.id)!;
    expect(newer.sourceAssetId).toBe(first.assetId);
    const pixels = await raster(twice.get("assets/images/" + newer.assetId + ".png")!);
    expect(sample(pixels, 1024, 520)).toEqual([36, 72, 241, 7]);
    expect(sample(pixels, 12, 512)[3]).toBe(0);
    await original(fresh);
    await expect(hits(fresh)).toHaveCount(3);
    expect(network).toEqual([]);
  } finally {
    await fresh.close();
  }
});

test("failed quota, aborted preparation, retry and double activation are atomic", async ({
  page,
}, info) => {
  await start(page, await patch());
  await open(page);
  await fill(page, "Exposure", 1);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      if (String(key).startsWith("staging/")) {
        IDBObjectStore.prototype.add = original;
        throw new DOMException("Test quota", "QuotaExceededError");
      }
      return original.call(this, value, key);
    };
  });
  await editor(page).locator(".ds-pixel-apply").click();
  await expect(editor(page).getByRole("alert")).toBeVisible({ timeout: 15000 });
  expect(await undo(page)).toBe(1);

  await editor(page).evaluate((el) => {
    (el.querySelector(".ds-pixel-apply") as HTMLButtonElement).click();
    (el.querySelector(".ds-overlay-close") as HTMLButtonElement).click();
  });
  await expect(editor(page)).toHaveCount(0);
  expect(await undo(page)).toBe(1);
  const original = project(await exportFile(page, info.outputPath("aborted.ox")));
  expect(Object.keys(original.assets).filter((k) => k.startsWith("master-"))).toEqual([]);
  await open(page);
  await fill(page, "Hue", -120);
  await editor(page)
    .locator(".ds-pixel-apply")
    .evaluate((el: HTMLButtonElement) => {
      el.click();
      el.click();
    });
  await expect(editor(page)).toHaveCount(0, { timeout: 15000 });
  expect(await undo(page)).toBe(2);
});

test("12 MP JPEG, >12 MiB RGBA, exact reimport and rejection of a second oversized active master", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const width = 4000,
    height = 3000;
  const noise = Buffer.alloc(width * height * 3);
  let seed = 46;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed >>> 24;
  }
  const jpeg = await sharp(noise, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 76 })
    .toBuffer();
  expect(jpeg.length).toBeLessThan(12 * 1024 ** 2);
  await start(page, jpeg, "near.jpg", "image/jpeg");
  await open(page);
  await fill(page, "Hue", 120);
  const now = Date.now();
  await apply(page);
  const ms = Date.now() - now;
  const path = info.outputPath("large.ox"),
    files = await exportFile(page, path);
  const doc = project(files);
  const master = layers(doc)[0]!;
  const png = files.get("assets/images/" + master.assetId + ".png")!;
  console.log(JSON.stringify({ input: jpeg.length, output: png.length, ms, sha256: digest(png) }));
  expect(png.length).toBeGreaterThan(12 * 1024 ** 2);
  expect(master.assetId).toBe("master-" + digest(png));
  expect(await sharp(png).metadata()).toMatchObject({ width, height, channels: 4 });
  const fresh = await browser.newPage();
  try {
    await fresh.goto("/en/design-studio");
    await (await savedArea(fresh)).locator("input[type=file]").setInputFiles(path);
    await expect(hits(fresh)).toHaveCount(1, { timeout: 45000 });
    await openTool(fresh, "upload");
    await expect(fresh.locator(".ds-upload-card:visible")).toHaveCount(1);
    await showLayers(fresh);
    await fresh.locator(".ds-layer-text:visible").first().click();
    await elementAction(fresh, copy.editor.duplicate);
    await open(fresh);
    await fill(fresh, "Hue", -90);
    await editor(fresh).locator(".ds-pixel-apply").click();
    await expect(editor(fresh).getByRole("alert")).toBeVisible({ timeout: 45000 });
    expect(await undo(fresh)).toBe(1);
    await fresh.keyboard.press("Escape");
    const restored = await exportFile(fresh, info.outputPath("after-refusal.ox"));
    expect(layers(project(restored)).map((o) => o.assetId)).toEqual([
      master.assetId,
      master.assetId,
    ]);
    expect(restored.get("assets/images/" + master.assetId + ".png")!.equals(png)).toBe(true);
  } finally {
    await fresh.close();
  }
});

test("catalog artwork retains its source, rights and pristine add path", async ({ page }, info) => {
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  await open(page);
  await fill(page, "Exposure", 0.7);
  await apply(page);
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  const files = await exportFile(page, info.outputPath("catalog.ox"));
  const objects = Object.values(project(files).sides.back.objectsById).filter(
    (o) => o.kind === "artwork",
  );
  const current = objects.find((o) => o.sourceAssetId)!,
    original = objects.find((o) => !o.sourceAssetId)!;
  expect(current.rights).toEqual(original.rights);
  expect(current.sourceAssetId).toBe(original.assetId);
  expect(current.assetId).toMatch(/^master-/);
  expect(original.assetId).toMatch(/^catalog-/);
  await verifyPreview(files, "back");
  await page.locator(".ds-continue").click();
  await page.locator('.ds-review [data-face="back"]').click();
  await expect(page.locator(".ds-review-preview img:visible")).toHaveCount(1, { timeout: 15000 });
});

for (const mime of ["jpeg", "webp"] as const) {
  test(mime + " orientation and color round trip", async ({ page }, info) => {
    let source = sharp({ create: { width: 160, height: 80, channels: 3, background: "#d31420" } });
    if (mime === "jpeg") source = source.withMetadata({ orientation: 6 });
    const bytes = await source.toFormat(mime, { quality: 93 }).toBuffer();
    await start(page, bytes, "ink." + mime, "image/" + mime);
    await open(page);
    await fill(page, "Hue", 120);
    await apply(page);
    const files = await exportFile(page, info.outputPath(mime + ".ox"));
    const doc = project(files);
    const result = files.get("assets/images/" + layers(doc)[0]!.assetId + ".png")!;
    expect(await sharp(result).metadata()).toMatchObject({
      width: mime === "jpeg" ? 80 : 160,
      height: mime === "jpeg" ? 160 : 80,
      channels: 4,
    });
    const color = sample(await raster(result), 0, 0);
    expect(color[3]).toBe(255);
    const reference = await sharp(bytes).removeAlpha().raw().toBuffer();
    for (let i = 0; i < 3; i++)
      expect(Math.abs(color[i]! - reference[(i + 2) % 3]!)).toBeLessThanOrEqual(3);
    expect([...files.values()].filter((b) => b.equals(bytes))).toHaveLength(1);
  });
}
test("manual fallback, brush history, reset and comparison remain usable on a small Arabic phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/ar/design-studio");
  await openTool(page, "upload");
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles({ name: "two.png", mimeType: "image/png", buffer: await patch() });
  await page.locator(".ds-preview-add").click();
  await open(page);
  const pane = editor(page);
  await expect(pane.locator("footer")).toBeInViewport();
  expect(await pane.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await tab(page, "cutout");
  await page.route("**/studio-models/*", (route) => route.abort());
  await pane.locator(".ds-pixel-auto").click();
  await expect(pane.getByRole("alert")).toBeVisible();
  const brush = pane.locator(".ds-pixel-scroll .ds-pixel-row").nth(1);
  await brush.locator("button").nth(1).click();
  const viewport = pane.locator(".ds-pixel-viewport");
  await viewport.click();
  const applyButton = pane.locator(".ds-pixel-apply");
  await expect(applyButton).toBeEnabled();
  const actions = pane.locator(".ds-pixel-scroll .ds-pixel-row").last();
  await actions.locator("button").first().click();
  await expect(applyButton).toBeDisabled();
  await actions.locator("button").last().click();
  await expect(applyButton).toBeEnabled();
  await pane.locator(".ds-compare").focus();
  await page.keyboard.down("Space");
  await expect(pane.locator(".ds-compare")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.up("Space");
  await pane.locator("footer button").first().click();
  await expect(applyButton).toBeDisabled();
  await page.keyboard.press("Escape");
  expect(await undo(page)).toBe(1);
});
