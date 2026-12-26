import { editSelection, openTool, showLayers } from "./studio-panels";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import { exportFile, namedSave, raster, savedArea, verifyPreview } from "./fixtures/ox-proof";
import { setStudioView } from "./studio-controls";
import en from "../messages/en.json";
import type { EditorProject } from "../src/modules/design-studio/editor/document";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";

const labels = en.designStudio;
const subject = "Atelier · أزرق";
async function setNumber(page: Page, name: string, value: number) {
  const field = page.getByRole("spinbutton", { name, exact: true });
  await field.fill(String(value));
  await field.press("Enter");
}

async function makeDesign(page: Page, source: Buffer) {
  await page.addInitScript(() => Reflect.set(window, "ONYX_ENABLE_WRAP_TOOLS", true));
  await page.goto("/en/design-studio");
  await page.locator(".ds-arrange-done").click();
  await setStudioView(page, "front");
  await openTool(page, "garment");
  await page.locator('[data-hoodie-color="blue"]').click();
  await openTool(page, "upload");
  await page.locator(".ds-upload-library:visible input[type=file]").setInputFiles({
    name: "atelier-swatch.png",
    mimeType: "image/png",
    buffer: source,
  });
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  await editSelection(page);
  const part = page.getByRole("combobox", { name: "Print area", exact: true });
  await part.selectOption("pocket");
  await setNumber(page, labels.editor.width, 600);
  await setNumber(page, labels.editor.centerX, 887);
  await setNumber(page, labels.editor.centerY, 680);
  await openTool(page, "text");
  const text = page.locator(".ds-text-library:visible");
  await text.locator("textarea").fill("مشغل أونيكس");
  await text.locator(".ds-text-add").click();
  await editSelection(page);
  await page.locator(".ds-text-inspector select[data-font]").selectOption("amiri");
  await setNumber(page, labels.editor.centerY, 375);
  await part.selectOption("torso-full");
  await openTool(page, "shapes");
  const vectors = page.locator(".ds-vector-library:visible");
  await vectors.getByRole("button", { name: labels.vectors.stickers, exact: true }).click();
  await vectors.getByRole("combobox", { name: labels.vectors.category }).selectOption("energy");
  await vectors.getByRole("button", { name: "Afterburn", exact: true }).click();
  await vectors.locator(".ds-vector-add").click();
  await editSelection(page);
  await page.locator(".ds-vector-inspector input[type=color]").first().fill("#3dcebd");
  await setNumber(page, labels.editor.width, 240);
  await setNumber(page, labels.editor.centerX, 1189);
  await setNumber(page, labels.editor.centerY, 660);
  await part.selectOption("torso-full");
  await page.locator(".ds-seam-control input").check();
  await namedSave(page, subject);
}

test("blue pocket upload, Arabic torso text and matching wrap survive a browser restart and an independent offline-resource import", async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180_000);
  const profile = await mkdtemp(join(tmpdir(), "onyx-032-profile-"));
  const options = {
    baseURL,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce" as const,
  };
  const source = await sharp({
    create: { width: 320, height: 160, channels: 4, background: "#f34769" },
  })
    .png()
    .toBuffer();
  const referencePage = await browser.newPage();
  await referencePage.goto(baseURL + "/en/design-studio");
  const file = info.outputPath("blue-atelier.ox");
  try {
    const first = await browser.browserType().launchPersistentContext(profile, options);
    first.setDefaultTimeout(15_000);
    try {
      await makeDesign(await first.newPage(), source);
    } finally {
      await first.close();
    }
    const second = await browser.browserType().launchPersistentContext(profile, options);
    second.setDefaultTimeout(15_000);
    const files = await (async () => {
      try {
        const page = await second.newPage();
        await page.goto("/en/design-studio");
        await (
          await savedArea(page)
        )
          .getByRole("button", { name: projectCopy.en.open + " · " + subject, exact: true })
          .click();
        await expect(page.locator(".ds-save-status")).toHaveText("Saved");
        await setStudioView(page, "front");
        await expect(page.locator(".ds-editor-layer")).toHaveCount(3);
        await expect(page.locator(".ds-garment img")).toHaveAttribute(
          "src",
          /fleece-v2\/front-blue\.svg$/,
        );
        return await exportFile(page, file);
      } finally {
        await second.close();
      }
    })();
    const doc: EditorProject = JSON.parse(files.get("design.json")!.toString());
    expect(doc.garment).toMatchObject({
      color: "blue",
      registration: "onyx-hoodie-svg-v1",
      material: "fleece-v2",
    });
    const face = doc.sides.front;
    const objects = face.layerOrder.map((id) => face.objectsById[id]!);
    expect(objects.map((o) => [o.kind, o.garmentPart])).toEqual([
      ["image", "pocket"],
      ["text", "torso-full"],
      ["sticker", "torso-full"],
    ]);
    expect(objects[1]).toMatchObject({ text: "مشغل أونيكس", fontId: "amiri" });
    expect(objects[2]!.seamWrap).toBeTruthy();
    expect(doc.sides.back.layerOrder).toHaveLength(0);
    expect([...files].some(([p, b]) => p.startsWith("assets/images/") && b.equals(source))).toBe(
      true,
    );
    for (const side of ["front", "back"] as const) {
      await verifyPreview(files, side);
      const label = side === "front" ? "Front" : "Back";
      for (const dye of ["black", "white", "blue"]) {
        const material = `${side}-${dye}.svg`;
        const expected = await readFile(
          "public/images/design-studio/hoodies/fleece-v2/" + material,
        );
        expect(files.get("garment/materials/" + material)?.equals(expected)).toBe(true);
        if (dye === "blue") {
          const base = await raster(files.get(`garment/base/${side}.png`)!);
          // Use this engine's own SVG path antialiasing, independently of ProjectPaint.
          const reference = Buffer.from(
            await referencePage.evaluate(async (src) => {
              const image = new Image();
              image.src = src;
              await image.decode();
              const canvas = document.createElement("canvas");
              canvas.width = 1774;
              canvas.height = 887;
              const ctx = canvas.getContext("2d")!;
              ctx.drawImage(image, 0, 0);
              return canvas.toDataURL().split(",")[1]!;
            }, "/images/design-studio/hoodies/fleece-v2/" + material),
            "base64",
          );
          const rgba = await raster(reference);
          // Ignore RGB on partially antialiased edge pixels (Canvas unpremultiplication).
          let wrong = 0;
          for (let offset = 0; offset < rgba.length; offset += 4) {
            if (
              rgba[offset + 3] !== base[offset + 3] ||
              (rgba[offset + 3] === 255 &&
                [0, 1, 2].some((c) => rgba[offset + c] !== base[offset + c]))
            )
              wrong++;
          }
          expect(wrong).toBe(0);
        }
      }
      for (const suffix of ["", "-blue", "-white"]) {
        const name = "ONYX-Hoodie-" + label + suffix + ".svg";
        expect(
          files
            .get("garment/originals/" + name)
            ?.equals(await readFile("public/images/design-studio/hoodies/vector/" + name)),
        ).toBe(true);
      }
      const contribution = await raster(files.get(`elements/id-${objects[2]!.id}/${side}.png`)!);
      expect(contribution.filter((v, i) => i % 4 === 3 && v > 0).length).toBeGreaterThan(100);
    }
    // Independent pocket reference: rasterize the cut from the approved original at its own fabric scale.
    const svg = files.get("garment/originals/ONYX-Hoodie-Front.svg")!.toString();
    const cut = svg.match(/<path\b[^>]*\bid="pocket-cut"[^>]*\/>/)![0].match(/\bd="([^"]+)"/)![1]!;
    const ref = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1774" height="887"><path transform="scale(1.68952380952381)" d="${cut}"/></svg>`,
      ),
    )
      .ensureAlpha()
      .raw()
      .toBuffer();
    const art = await raster(files.get("artwork/front.png")!);
    let red = 0,
      interiorHoles = 0,
      exteriorLeak = 0;
    for (let y = 560; y < 810; y++)
      for (let x = 650; x < 1100; x++) {
        const i = 4 * (y * 1774 + x);
        const color =
          art[i] === 243 && art[i + 1] === 71 && art[i + 2] === 105 && art[i + 3] === 255;
        if (color) red++;
        const neighbors = [i - 4, i + 4, i - 4 * 1774, i + 4 * 1774, i];
        if (neighbors.every((p) => ref[p + 3] === 255) && !color) interiorHoles++;
        if (neighbors.every((p) => ref[p + 3] === 0) && color) exteriorLeak++;
      }
    expect(red).toBeGreaterThan(65000);
    // Native and librsvg independently antialias the boundary. All opaque interior
    // samples at least a pixel from the path must be solid, without exterior leaks.
    expect(interiorHoles).toBe(0);
    expect(exteriorLeak).toBe(0);
    const clean = await browser.newContext(options);
    clean.setDefaultTimeout(15_000);
    try {
      const page = await clean.newPage();
      await page.goto("/en/design-studio");
      const shelf = await savedArea(page);
      await expect(shelf.locator(".ds-project-empty")).toBeVisible();
      const requests: string[] = [];
      await page.route(
        /\/(?:fonts\/studio|images\/design-studio\/hoodies|images\/landing\/design-studio\/prints)\//,
        (route) => {
          requests.push(route.request().url());
          return route.abort();
        },
      );
      await shelf.locator("input[type=file]").setInputFiles(file);
      await expect(page.locator(".ds-save-status")).toHaveText("Unsaved changes", {
        timeout: 30000,
      });
      const copy = await exportFile(page, info.outputPath("blue-imported.ox"));
      const restored: EditorProject = JSON.parse(copy.get("design.json")!.toString());
      expect(restored.id).not.toBe(doc.id);
      expect(restored.garment).toEqual(doc.garment);
      expect(restored.sides).toEqual(doc.sides);
      expect(restored.assets).toEqual(doc.assets);
      expect(restored.fonts).toEqual(doc.fonts);
      for (const [path, data] of files)
        if (path.endsWith(".png")) {
          const fromArchive = copy.get(path)!;
          if (!fromArchive.equals(data))
            expect((await raster(fromArchive)).equals(await raster(data)), path).toBe(true);
        }
      await setStudioView(page, "front");
      for (const object of objects) {
        const row = page.locator(`.ds-editor-layer[data-layer-id="${object.id}"] .ds-layer-name`);
        await row.click();
        await page.locator(".ds-layer-edit").click();
        await setNumber(page, labels.editor.centerX, object.transform.centerX + 12);
        await showLayers(page);
        await row.locator("..").getByRole("checkbox").uncheck();
      }
      const edited = JSON.parse(
        (await exportFile(page, info.outputPath("blue-edited.ox"))).get("design.json")!.toString(),
      ) as EditorProject;
      for (const object of objects)
        expect(edited.sides.front.objectsById[object.id]).toEqual({
          ...object,
          transform: { ...object.transform, centerX: object.transform.centerX + 12 },
        });
      expect(requests).toEqual([]);
    } finally {
      await clean.close();
    }
    await info.attach("blue-atelier", { path: file, contentType: "application/zip" });
  } finally {
    await referencePage.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});
