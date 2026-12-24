import { openTool, showLayers } from "./studio-panels";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  unpack,
  raster,
  savedArea,
  namedSave,
  exportFile,
  verifyPreview,
} from "./fixtures/ox-proof";
import sharp from "sharp";
import { expect, test } from "./browser-test";
import { composePortableDesign } from "./fixtures/portable-design";
import type { EditorProject } from "../src/modules/design-studio/editor/document";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import { selectMobileTab, setStudioView } from "./studio-controls";
import english from "../messages/en.json";

async function verifyClipSamples(files: Map<string, Buffer>, doc: EditorProject) {
  const mask = await raster(
    files.get("garment/masks/back.png") ?? files.get("garment/masks/hoodie-black-back.png")!,
  );
  const art = await raster(files.get("artwork/back.png")!);
  for (const [x, y, expected, fullyOutside] of [
    [590, 750, [39, 189, 119], false],
    [480, 130, [196, 101, 238], true],
  ] as const) {
    const shape = Object.values(doc.sides.back.objectsById).find(
      (o) => o.transform.centerX === x && o.transform.centerY === y,
    );
    expect(shape).toMatchObject({ kind: "shape", transform: { width: 72 }, visible: true });
    const source = await sharp(files.get(`elements/id-${shape!.id}/rendered.png`)!)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const center =
      4 *
      (Math.floor(source.info.height / 2) * source.info.width + Math.floor(source.info.width / 2));
    expect([...source.data.subarray(center, center + 4)]).toEqual([...expected, 255]);
    let opaque = 0,
      outside = 0,
      mismatches = 0;
    const halfHeight = Math.floor(shape!.transform.height / 2) - 2;
    for (let py = y - halfHeight; py <= y + halfHeight; py++) {
      for (let px = x - 34; px <= x + 34; px++) {
        const i = 4 * (1774 * py + px);
        if (mask[i + 3] === 255) {
          opaque++;
          if (art[i + 3] !== 255 || expected.some((ink, c) => art[i + c] !== ink)) mismatches++;
        } else if (mask[i + 3] === 0) {
          outside++;
          if (art[i + 3] !== 0) mismatches++;
        }
      }
    }
    expect(outside).toBeGreaterThan(200);
    if (fullyOutside) expect(opaque).toBe(0);
    else expect(opaque).toBeGreaterThan(200);
    expect(mismatches, `swatch at (${x},${y}) compared to the supplied garment mask`).toBe(0);
  }
}
const copy = projectCopy.en,
  name = "مشغل أونيكس · Studio 032";
test("a bilingual two-sided design keeps its editable sources and registered renders", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(210_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const original = await composePortableDesign(page);
  await showLayers(page);
  await expect(page.locator(".ds-editor-layer")).toHaveCount(6);
  await namedSave(page, name);
  await page.reload();
  await (
    await savedArea(page)
  )
    .getByRole("button", { name: copy.open + " · " + name, exact: true })
    .click();
  await expect(page.locator(".ds-save-status")).toHaveText("Saved");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  await showLayers(page);
  await expect(page.locator(".ds-editor-layer")).toHaveCount(6);
  const samplePath = info.outputPath("atelier-032.ox");
  const files = await exportFile(page, samplePath);
  const doc: EditorProject = JSON.parse(files.get("design.json")!.toString());
  expect(doc.sides.front.layerOrder).toHaveLength(5);
  expect(doc.sides.back.layerOrder).toHaveLength(6);
  const elements = Object.values(doc.sides).flatMap((s) => Object.values(s.objectsById));
  expect(elements.filter((o) => o.seamWrap)).toHaveLength(2);
  expect(elements.some((o) => o.locked)).toBe(true);
  expect(elements.some((o) => !o.visible)).toBe(true);
  expect(
    elements.some((o) => o.kind === "text" && o.typography?.stroke && o.typography.shadow),
  ).toBe(true);
  expect(elements.some((o) => o.transform.flipX && o.transform.rotationDeg !== 0)).toBe(true);
  expect([...files.keys()].filter((x) => x.endsWith("/element.json"))).toHaveLength(11);
  await verifyClipSamples(files, doc);
  await verifyPreview(files, "front");
  await verifyPreview(files, "back");
  const crown = files.get("assets/images/print-crown.png")!;
  expect(createHash("sha256").update(crown).digest("hex")).toBe(
    "f1b1fa26e3d72d36652db5d4cf4142a048080f6bafdd6eac4774f9d334445010",
  );
  expect(
    [...files].some(([path, data]) => path.startsWith("assets/images/") && data.equals(original)),
  ).toBe(true);
  const front = files.get("artwork/front.png")!,
    back = files.get("artwork/back.png")!;
  for (const png of [front, back]) {
    const { data, info: meta } = await sharp(png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([meta.width, meta.height]).toEqual([1774, 887]);
    expect(data[3]).toBe(0);
    expect(data.some((v, i) => i % 4 === 3 && v > 100)).toBe(true);
  }
  await info.attach("example-project", { path: samplePath, contentType: "application/zip" });
  const isolated = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  try {
    const clean = await isolated.newPage();
    await clean.goto(new URL("/en/design-studio", page.url()).href);
    const shelf = await savedArea(clean);
    await expect(shelf.locator(".ds-project-empty")).toBeVisible();
    // The application JS stays available. Require the package to supply all design resources.
    const requested: string[] = [];
    await clean.route(
      /\/(?:fonts\/studio|images\/design-studio\/hoodies|images\/landing\/design-studio\/prints)\//,
      (route) => {
        requested.push(new URL(route.request().url()).pathname);
        return route.abort();
      },
    );
    await shelf.locator("input[type=file]").setInputFiles(samplePath);
    await expect(clean.locator(".ds-save-status")).toHaveText("Unsaved changes", {
      timeout: 30000,
    });
    await expect(clean.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    await setStudioView(clean, "front");
    const rows = clean.locator(".ds-editor-layer");
    await expect(rows).toHaveCount(5);
    const again = await exportFile(clean, info.outputPath("clean-import.ox"));
    const recovered: EditorProject = JSON.parse(again.get("design.json")!.toString());
    expect(recovered.id).not.toBe(doc.id);
    expect(recovered.sides).toEqual(doc.sides);
    expect(recovered.assets).toEqual(doc.assets);
    expect(recovered.fonts).toEqual(doc.fonts);
    for (const path of [...files.keys()].filter(
      (p) => p.endsWith(".png") && /^(previews|artwork|elements)\//.test(p),
    )) {
      const decoded = (b: Buffer) => sharp(b).ensureAlpha().raw().toBuffer();
      const digest = (b: Buffer) => createHash("sha256").update(b).digest("hex");
      expect(digest(await decoded(again.get(path)!)), path).toBe(
        digest(await decoded(files.get(path)!)),
      );
    }
    expect(requested).toEqual([]);
    // Exercise each restored native object type through the normal inspector.
    // A changed transform must survive the second save and portable export.
    const expectedObjects = {
      front: { ...doc.sides.front.objectsById },
      back: { ...doc.sides.back.objectsById },
    };
    const editedKinds = new Set<string>();
    for (const side of ["front", "back"] as const) {
      await setStudioView(clean, side);
      for (const id of doc.sides[side].layerOrder) {
        const object = expectedObjects[side][id]!;
        if (!object.visible || object.locked || editedKinds.has(object.kind)) continue;
        const layer = clean.locator(`.ds-editor-layer[data-layer-id="${id}"] .ds-layer-name`);
        await layer.click();
        await clean.locator(".ds-layer-edit").click();
        const value = object.transform.centerX + 7;
        const position = clean.getByRole("spinbutton", {
          name: english.designStudio.editor.centerX,
          exact: true,
        });
        await position.fill(String(value));
        await position.press("Enter");
        const transform = { ...object.transform, centerX: value };
        expectedObjects[side][id] = { ...object, transform };
        const hit = clean.locator(`.ds-garments [data-object-id="${id}"]`);
        await expect
          .poll(async () => JSON.parse((await hit.getAttribute("data-transform"))!))
          .toEqual(transform);
        await showLayers(clean);
        await layer.locator("..").getByRole("checkbox").uncheck();
        editedKinds.add(object.kind);
      }
    }
    expect([...editedKinds].sort()).toEqual(["artwork", "image", "shape", "sticker", "text"]);
    const clipped = Object.values(expectedObjects.back).find(
      (object) => object.kind === "shape" && object.transform.centerY === 130,
    )!;
    const backSurface = clean.locator('.ds-garments [data-editor-side="back"]');
    const frame = (await backSurface.boundingBox())!;
    const point = {
      x: frame.x + (clipped.transform.centerX / 1774) * frame.width,
      y: frame.y + (clipped.transform.centerY / 887) * frame.height,
    };
    expect(
      await clean.evaluate(
        ({ x, y }) =>
          document
            .elementFromPoint(x, y)
            ?.closest(".ds-object-hit")
            ?.getAttribute("data-object-id"),
        point,
      ),
    ).toBeFalsy();
    await clean.mouse.click(point.x, point.y);
    await expect(backSurface).toHaveAttribute("data-selected", "");
    await showLayers(clean);
    await clean.locator('.ds-editor-layer[data-layer-id="' + clipped.id + '"] input').check();
    await expect(backSurface.locator(".ds-selection-recovery")).toBeVisible();
    await expect(backSurface).toHaveAttribute("data-selected", clipped.id);
    await clean.locator(".ds-layer-edit").click();
    await clean
      .locator(".ds-properties")
      .getByRole("button", { name: "Design Placement", exact: true })
      .click();
    await clean
      .getByRole("button", { name: "Mirror selection · Top ↔ bottom", exact: true })
      .click();
    const mirrored = {
      ...clipped.transform,
      centerY: 2 * 442 - 130,
      flipY: !clipped.transform.flipY,
    };
    expectedObjects.back[clipped.id] = { ...clipped, transform: mirrored };
    const restoredHit = backSurface.locator(`[data-object-id="${clipped.id}"]`);
    await expect
      .poll(async () => JSON.parse((await restoredHit.getAttribute("data-transform"))!))
      .toEqual(mirrored);
    await setStudioView(clean, "front");
    await openTool(clean, "shapes");
    const vector = clean.locator(".ds-vector-library:visible");
    await vector.locator('[data-vector-id="ring"]').click();
    await vector.locator(".ds-vector-add").click();
    await showLayers(clean);
    await expect(rows).toHaveCount(6);
    await namedSave(clean, name + " · II");
    const edited = await exportFile(clean, info.outputPath("edited.ox"));
    const editedDoc: EditorProject = JSON.parse(edited.get("design.json")!.toString());
    expect(editedDoc.sides.front.layerOrder).toHaveLength(6);
    for (const [id, expected] of Object.entries(expectedObjects.front)) {
      expect(editedDoc.sides.front.objectsById[id]).toEqual(expected);
    }
    expect(editedDoc.sides.back).toEqual({ ...doc.sides.back, objectsById: expectedObjects.back });
    expect(editedDoc.assets).toEqual(doc.assets);
  } finally {
    await isolated.close();
  }
});

test.describe("portable sample on a touch phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });

  test("an Arabic editor can import the reviewed sample, add a shape, save and export an independent copy", async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const ar = projectCopy.ar;
    const source = "docs/spikes/evidence/studio-projects/atelier-032.ox";
    const initial: EditorProject = JSON.parse(
      unpack(await readFile(source))
        .get("design.json")!
        .toString(),
    );
    await page.goto("/ar/design-studio");
    const library = page.locator(".ds-project-library:visible");
    await selectMobileTab(page, "saved");
    await expect(library.locator(".ds-project-empty")).toBeVisible();
    await library.locator("input[type=file]").setInputFiles(source);
    const notice = page.locator(".ds-project-notice");
    await expect(notice).toContainText(ar.imported, { timeout: 30_000 });
    await notice.getByRole("button", { name: ar.close }).tap();
    await setStudioView(page, "front");
    await selectMobileTab(page, "shapes");
    const sheet = page.locator(".ds-mobile-sheet[open]");
    await sheet.locator('[data-vector-id="ring"]').tap();
    await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator(".ds-workflow")).toBeVisible();
    await selectMobileTab(page, "saved");
    await library.locator(".ds-project-primary").tap();
    const modal = page.locator(".ds-project-dialog:modal");
    const designName = "تجربة الهاتف";
    await modal.getByRole("textbox").fill(designName);
    await modal.getByRole("button", { name: ar.save, exact: true }).tap();
    await expect(library.locator(".ds-project-card strong")).toHaveText(designName);
    const pendingDownload = page.waitForEvent("download");
    await library
      .locator(".ds-project-tools")
      .getByRole("button", { name: ar.export, exact: true })
      .tap();
    const download = await pendingDownload;
    const target = info.outputPath("phone-export.ox");
    await download.saveAs(target);
    const edited: EditorProject = JSON.parse(
      unpack(await readFile(target))
        .get("design.json")!
        .toString(),
    );
    expect(edited.id).not.toBe(initial.id);
    expect(edited.sides.back).toEqual(initial.sides.back);
    expect(edited.sides.front.layerOrder.slice(0, -1)).toEqual(initial.sides.front.layerOrder);
    const ring = edited.sides.front.objectsById[edited.sides.front.layerOrder.at(-1)!]!;
    expect(ring.kind).toBe("shape");
    expect(edited.assets).toEqual(initial.assets);
  });
});
