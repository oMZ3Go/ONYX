import { editSelection, openTool, showLayers } from "./studio-panels";
import { setStudioView, selectMobileTab } from "./studio-controls";
import { createHash } from "node:crypto";
import { test, expect, type Page } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import sharp from "sharp";
import { shapeCatalog, stickerCatalog } from "../src/modules/design-studio/editor/vector-catalog";

async function inkPixels(page: Page, color: readonly number[]) {
  return page
    .locator(".ds-garments canvas")
    .first()
    .evaluate((canvas: HTMLCanvasElement, rgb) => {
      const ctx = canvas.getContext("2d")!;
      const p = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 0; i < p.length; i += 4)
        if (p[i] === rgb[0] && p[i + 1] === rgb[1] && p[i + 2] === rgb[2] && p[i + 3]! > 225)
          count++;
      return count;
    }, color);
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(
    locale + " stickers inspect without placement, recolor independently and share history",
    async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await openTool(page, "shapes");
      const library = page.locator(".ds-vector-library"),
        root = page.locator(".ds-page");
      await library.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
      const category = library.getByRole("combobox", { name: copy.vectors.category, exact: true });
      await category.selectOption("energy");
      await expect(library.locator(".ds-vector-card")).toHaveCount(4);
      const sticker = stickerCatalog.find((x) => x.id === "afterburn")!;
      await library.getByRole("button", { name: sticker.name[locale], exact: true }).click();
      await library.locator(".ds-vector-preview").click();
      const dialog = page.locator(".ds-image-preview");
      await expect(dialog.locator(".ds-preview-image svg")).toHaveCount(1);
      await expect(root).toHaveAttribute("data-document-revision", "0");
      await dialog.press("Escape");
      await expect(library.locator(".ds-vector-preview")).toBeFocused();
      await library.locator(".ds-vector-add").click();
      await openTool(page, "shapes");
      await library.locator(".ds-vector-add").click();
      await expect(page.locator(".ds-object-hit")).toHaveCount(2);
      await showLayers(page);
      const ids = await page
        .locator(".ds-editor-layer")
        .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-layer-id")));
      expect(new Set(ids).size).toBe(2);
      await page.locator(".ds-layer-edit").click();
      const regions = page.locator(".ds-vector-inspector .ds-ink-fields > legend");
      await expect(regions).toHaveText(sticker.colorLabels.map((label) => label[locale]));
      for (const legend of await regions.all()) {
        expect(await legend.evaluate((el) => getComputedStyle(el).clipPath)).toBe("none");
        expect((await legend.boundingBox())!.height).toBeGreaterThan(10);
      }
      await expect
        .poll(() =>
          page.locator("#ds-inspector-panel").evaluate((el) => el.scrollWidth - el.clientWidth),
        )
        .toBe(0);
      const hex = page.locator(".ds-vector-inspector").getByRole("textbox", {
        name: sticker.colorLabels[0]![locale] + " · HEX",
        exact: true,
      });
      await hex.fill("#fa1fbb");
      await expect.poll(() => inkPixels(page, [250, 31, 187])).toBeGreaterThan(10);
      await expect(root).toHaveAttribute("data-undo-count", "2");
      await hex.press("Enter");
      await expect(root).toHaveAttribute("data-undo-count", "3");
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      await expect.poll(() => inkPixels(page, [250, 31, 187])).toBe(0);
      await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
      await expect.poll(() => inkPixels(page, [250, 31, 187])).toBeGreaterThan(10);
      const picker = page.locator(".ds-vector-inspector input[type=color]").first();
      await picker.fill("#238b76");
      await expect(root).toHaveAttribute("data-undo-count", "4");
      await expect.poll(() => inkPixels(page, [35, 139, 118])).toBeGreaterThan(10);
      await openTool(page, "shapes");
      await category.selectOption("symbols");
      await library.locator('[data-vector-id="broken-heart"]').click();
      await expect(library.locator(".ds-vector-placement input[type=color]")).toHaveCount(0);
      await library.locator(".ds-vector-preview").click();
      await dialog.locator(".ds-preview-add").click();
      await editSelection(page);
      await expect(page.locator(".ds-vector-inspector")).toContainText(copy.vectors.fixed);
      await expect(page.locator(".ds-vector-inspector input[type=color]")).toHaveCount(0);
      await info.attach("sticker-collection-" + locale, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    },
  );
  test(
    locale + " editable shape ink, exact numeric frames, one change per gesture and target side",
    async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioView(page, "both");
      await openTool(page, "shapes");
      const lib = page.locator(".ds-vector-library");
      await openTool(page, "shapes");
      await lib.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
      await lib
        .getByRole("button", { name: copy.workspace.front + " · " + copy.editor.placementSide })
        .click();
      await expect(lib.locator(".ds-vector-card")).toHaveCount(shapeCatalog.length);
      await lib.locator('[data-vector-id="star"]').click();
      await lib.locator(".ds-vector-add").click();
      await editSelection(page);
      const hit = page.locator('[data-editor-side="front"] .ds-object-hit');
      await expect(hit).toHaveCount(1);
      await expect(page.locator('[data-editor-side="back"] .ds-object-hit')).toHaveCount(0);
      const props = page.locator(".ds-vector-inspector"),
        root = page.locator(".ds-page");
      const star = props.getByRole("slider", { name: copy.vectors.points, exact: true });
      await star.focus();
      await star.press("ArrowUp");
      await expect(star).toHaveValue("6");
      await expect(root).toHaveAttribute("data-undo-count", "2");
      const toggle = page.getByRole("button", {
        name: copy.elementPanel.proportional,
        exact: true,
      });
      const number = (label: string) => page.getByRole("spinbutton", { name: label, exact: true });
      const set = async (label: string, n: number) => {
        const input = number(label);
        await input.fill(String(n));
        await input.press("Enter");
      };
      await toggle.click();
      await set(copy.editor.width, 200);
      await set(copy.editor.height, 100);
      await set(copy.editor.rotationDeg, 27);
      await page.getByRole("button", { name: copy.elementPanel.flipX, exact: true }).click();
      const geometry = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
      const before = await geometry(),
        rev = await root.getAttribute("data-document-revision");
      await toggle.click();
      expect(await geometry()).toEqual(before);
      expect(await root.getAttribute("data-document-revision")).toBe(rev);
      await set(copy.editor.width, 300);
      expect(await geometry()).toEqual({ ...before, width: 300, height: 150 });
      await set(copy.editor.height, 50);
      expect(await geometry()).toEqual({ ...before, width: 100, height: 50 });
      await toggle.click();
      await set(copy.editor.width, 275);
      expect(await geometry()).toEqual({ ...before, width: 275, height: 50 });
      await props.getByRole("checkbox", { name: copy.vectors.fill, exact: true }).uncheck();
      await props.getByRole("checkbox", { name: copy.vectors.stroke, exact: true }).check();
      await props.locator("summary").click();
      const style = props.getByRole("combobox", { name: copy.vectors.style, exact: true });
      const cap = props.getByRole("combobox", { name: copy.vectors.cap, exact: true });
      const thumbnail = page.locator(".ds-editor-layer .ds-vector-thumb path");
      const nativeInk = () =>
        page
          .locator('[data-editor-side="front"] canvas')
          .evaluate(async (canvas: HTMLCanvasElement) => {
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            );
            return canvas.toDataURL();
          })
          .then((image) => createHash("sha256").update(image).digest("hex"));
      await expect(cap).toHaveCount(0);
      await style.selectOption("dash");
      await cap.selectOption("square");
      await showLayers(page);
      await expect(thumbnail).toHaveAttribute("stroke-linecap", "square");
      await page.locator(".ds-layer-edit").click();
      await props.locator("summary").click();
      const squareDashes = await nativeInk();
      await style.selectOption("dot");
      await expect(cap).toHaveCount(0);
      await showLayers(page);
      await expect(thumbnail).toHaveAttribute("stroke-linecap", "round");
      await page.locator(".ds-layer-edit").click();
      await props.locator("summary").click();
      const roundDots = await nativeInk();
      expect(roundDots).not.toBe(squareDashes);
      await style.selectOption("dash");
      await expect(cap).toHaveValue("square");
      await cap.selectOption("butt");
      await style.selectOption("dot");
      expect(await nativeInk()).toBe(roundDots);
      await style.selectOption("dash");
      await expect(cap).toHaveValue("butt");
      await props
        .getByRole("combobox", { name: copy.vectors.join, exact: true })
        .selectOption("bevel");
      await props.getByRole("checkbox", { name: copy.textTools.shadow, exact: true }).check();
      const blur = props.getByRole("slider", { name: copy.textTools.blur, exact: true });
      await blur.focus();
      await blur.press("ArrowUp");
      await expect(blur).toHaveValue("4");
      await expect(props.getByRole("slider", { name: copy.vectors.radius })).toHaveCount(0);
      await page.locator(".ds-seam-control input").check();
      await showLayers(page);
      await expect(page.locator(".ds-editor-layer .ds-seam-badge")).toHaveCount(1);
      await info.attach("shape-properties-" + locale, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    },
  );
}
test.describe("compact vector library", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });
  test("Arabic touch placement keeps target, layer selection and native scrolling", async ({
    page,
  }) => {
    const copy = ar.designStudio;
    await page.goto("/ar/design-studio");
    await selectMobileTab(page, "shapes");
    const lib = page.locator(".ds-vector-library:visible");
    await openTool(page, "shapes");
    await lib.getByRole("button", { name: copy.vectors.shapes, exact: true }).tap();
    await lib.locator('[data-vector-id="ring"]').tap();
    await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
    await selectMobileTab(page, "layers");
    const row = page.locator(".ds-editor-layer:visible");
    await expect(row).toHaveAttribute("data-selected", "true");
    await expect(row).toContainText("حلقة");
    await expect(row.getByRole("img", { name: copy.vectors.shape })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
});

test("the same dimension link applies to catalog artwork, uploads, text, stickers and shapes", async ({
  page,
}) => {
  test.setTimeout(90000);
  const copy = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  const root = page.locator(".ds-page"),
    link = page.getByRole("button", { name: copy.elementPanel.proportional, exact: true });
  const width = page.getByRole("spinbutton", { name: copy.editor.width, exact: true });
  const height = page.getByRole("spinbutton", { name: copy.editor.height, exact: true });
  const set = async (field: typeof width, n: number) => {
    await field.fill(String(n));
    await field.press("Enter");
  };
  const checkFrame = async () => {
    await editSelection(page);
    const hit = page.locator(".ds-garments .ds-object-hit").last();
    const read = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
    const original = await read();
    if ((await link.getAttribute("aria-pressed")) === "true") await link.click();
    await set(width, 200);
    await set(height, 100);
    await link.click();
    const before = Number(await root.getAttribute("data-undo-count"));
    await set(width, 300);
    expect(await read()).toEqual({ ...original, width: 300, height: 150 });
    await set(height, 50);
    expect(await read()).toEqual({ ...original, width: 100, height: 50 });
    await expect(root).toHaveAttribute("data-undo-count", String(before + 2));
    await link.click();
    await set(height, 70);
    expect(await read()).toEqual({ ...original, width: 100, height: 70 });
  };
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  await checkFrame();
  await openTool(page, "upload");
  await page.locator(".ds-upload-library input[type=file]").setInputFiles({
    name: "dimension-sample.png",
    mimeType: "image/png",
    buffer: await sharp({ create: { width: 70, height: 40, channels: 4, background: "#567b9c" } })
      .png()
      .toBuffer(),
  });
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  await checkFrame();
  await openTool(page, "text");
  await page.locator(".ds-text-library textarea").fill("TYPE 012");
  await page.locator(".ds-text-add").click();
  await checkFrame();
  await openTool(page, "shapes");
  const lib = page.locator(".ds-vector-library");
  await lib.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
  await lib.locator(".ds-vector-card").first().click();
  await lib.locator(".ds-vector-add").click();
  await checkFrame();
  await openTool(page, "shapes");
  await lib.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
  await lib.locator('[data-vector-id="rectangle"]').click();
  await lib.locator(".ds-vector-add").click();
  await checkFrame();
});
