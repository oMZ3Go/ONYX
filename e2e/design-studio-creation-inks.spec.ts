import { editSelection, openTool } from "./studio-panels";
import { expect, test } from "./browser-test";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import { stickerCatalog } from "../src/modules/design-studio/editor/vector-catalog";

for (const kind of ["text", "shape"] as const) {
  test(`the first custom ${kind} ink commits on blur without moving Add out from under the pointer`, async ({
    page,
  }) => {
    await page.goto("/en/design-studio");
    const text = kind === "text";
    await page.locator(text ? "#ds-tool-text" : "#ds-tool-shapes").click();
    const library = page.locator(text ? ".ds-text-library:visible" : ".ds-vector-library:visible");
    if (!text) await library.locator('[data-vector-id="rectangle"]').click();
    const hex = library.getByLabel(text ? "Custom color · HEX" : "Fill color · HEX");
    await hex.fill("#3976aa");
    await expect(page.getByRole("group", { name: "Recent colors", exact: true })).toHaveCount(0);
    await library.locator(text ? ".ds-text-add" : ".ds-vector-add").click();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    await expect(page.locator(".ds-object-hit")).toHaveCount(1);
    await openTool(page, text ? "text" : "shapes");
    await expect(
      library
        .getByRole("group", { name: "Recent colors", exact: true })
        .locator('[data-tooltip="#3976aa"]'),
    ).toBeVisible();
    await editSelection(page);
    if (text)
      await expect(
        page
          .locator(".ds-text-inspector")
          .getByRole("group", { name: "Recent colors", exact: true })
          .locator('[data-tooltip="#3976aa"]'),
      ).toBeVisible();
    if (text)
      await expect(page.locator(".ds-text-inspector .ds-type-details")).toHaveJSProperty(
        "open",
        true,
      );
    const placed = page.locator(text ? ".ds-text-inspector" : ".ds-vector-inspector");
    await expect(placed.getByLabel(text ? "Text color · HEX" : "Fill color · HEX")).toHaveValue(
      "#3976aa",
    );
  });
}

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale} committed inks follow a draft from Text to an editable shape and sticker`, async ({
    page,
  }) => {
    const family = locale === "ar" ? "aref-ruqaa" : "caveat";
    const previewFile =
      locale === "ar" ? "aref-ruqaa-arabic-400-normal.woff2" : "caveat-latin-wght-normal.woff2";
    const requested: string[] = [];
    page.on("request", (request) => {
      const file = new URL(request.url()).pathname.split("/").pop()!;
      if (file.startsWith(family + "-") && file.endsWith(".woff2")) requested.push(file);
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/design-studio`);
    const root = page.locator(".ds-page");
    expect(requested).toEqual([]);
    await openTool(page, "text");
    const library = page.locator(".ds-text-library:visible");
    const recent = page.getByRole("group", { name: copy.textTools.recentColors, exact: true });
    const hex = library.getByRole("textbox", { name: copy.textTools.customColor + " · HEX" });
    const picker = library.locator("input[type=color]");
    await expect(picker).toBeVisible();
    const quick = library.locator(".ds-text-presets").first();
    const lettering = quick.getByRole("button", { name: copy.creativeTools.lettered, exact: true });
    await lettering.scrollIntoViewIfNeeded();
    await expect.poll(() => requested).toEqual([previewFile]);
    await openTool(page, "artwork");
    await openTool(page, "text");
    const field = library.locator("textarea");
    const plainFamily = await field.evaluate((el) => getComputedStyle(el).fontFamily);
    await lettering.click();
    await expect(lettering).toHaveAttribute("aria-pressed", "true");
    const sample = lettering.locator("span");
    await expect(sample).toHaveText(locale === "ar" ? "خط" : "Aa");
    await expect(sample).toHaveCSS("font-family", new RegExp(family));
    await expect
      .poll(() =>
        page.evaluate(
          (id) =>
            [...document.fonts].some(
              (face) => face.family.includes(id) && face.status === "loaded",
            ),
          family,
        ),
      )
      .toBe(true);
    // Only the canonical bitmap is styled. The text editor remains legible
    // even when the design ink matches the current interface background.
    await expect(field).toHaveCSS("font-family", plainFamily);
    const proof = library.locator(".ds-draft-proof");
    await expect(proof).toHaveCount(1);
    await expect(proof).toHaveAttribute("data-font", family);
    await expect(library.locator(".ds-text-add")).toBeEnabled();
    expect(requested.filter((file) => file === previewFile)).toHaveLength(1);
    expect(new Set(requested).size).toBe(requested.length);
    await picker.evaluate((input: HTMLInputElement) => {
      for (const value of ["#123345", "#456789", "#abcdef"]) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await expect(proof).toHaveAttribute("data-ink", "#abcdef");
    await expect
      .poll(() =>
        proof.evaluate((canvas: HTMLCanvasElement) => {
          if (!canvas.width || !canvas.height) return false;
          const pixels = canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height).data;
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i] === 171 &&
              pixels[i + 1] === 205 &&
              pixels[i + 2] === 239 &&
              pixels[i + 3] === 255
            )
              return true;
          }
          return false;
        }),
      )
      .toBe(true);
    await expect(recent).toHaveCount(0);
    await expect(library.locator(".ds-recent-inks")).toHaveCount(0);
    await picker.dispatchEvent("change");
    await expect(recent.getByRole("button")).toHaveCount(1);
    await hex.fill("#gggggg");
    await expect(hex).toHaveAttribute("aria-invalid", "true");
    await hex.press("Escape");
    await expect(hex).toHaveValue("#abcdef");
    const inks = ["#117799", "#348855", "#762233", "#5522aa", "#234567", "#113355", "#781234"];
    for (const color of inks) {
      await hex.fill(color);
      await hex.press("Enter");
    }
    await expect(recent.locator("button")).toHaveCount(6);
    const titles = () =>
      recent
        .locator("button")
        .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-tooltip")));
    await expect.poll(titles).toEqual(inks.slice(-6).reverse());
    const ink = inks[2]!;
    await recent.locator('[data-tooltip="' + ink + '"]').click();
    await expect.poll(titles).toEqual([
      ink,
      ...inks
        .slice(-6)
        .reverse()
        .filter((c) => c !== ink),
    ]);
    await expect(root).toHaveAttribute("data-undo-count", "0");
    await page.reload();
    await openTool(page, "shapes");
    const vectors = page.locator(".ds-vector-library:visible");
    await vectors.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
    await vectors.locator('[data-vector-id="rounded-rectangle"]').click();
    await vectors.getByRole("button", { name: copy.vectors.stroke, exact: true }).click();
    await expect(recent.locator("button").first()).toHaveAttribute("data-tooltip", ink);
    await recent.locator('[data-tooltip="' + ink + '"]').click();
    await vectors.locator(".ds-vector-preview").click();
    const dialog = page.locator(".ds-image-preview[open]");
    const path = dialog.locator(".ds-preview-image svg path");
    await expect(path).toHaveAttribute("fill", "none");
    await expect(path).toHaveAttribute("stroke", ink);
    await expect(root).toHaveAttribute("data-undo-count", "0");
    await dialog.locator(".ds-preview-add").click();
    await editSelection(page);
    const inspector = page.locator(".ds-vector-inspector");
    await expect(
      inspector.getByRole("checkbox", { name: copy.vectors.fill, exact: true }),
    ).not.toBeChecked();
    await expect(inspector.getByLabel(copy.vectors.strokeColor + " · HEX")).toHaveValue(ink);
    await expect(
      inspector.getByRole("slider", { name: copy.vectors.radius, exact: true }),
    ).toHaveValue("16");
    await expect(root).toHaveAttribute("data-undo-count", "1");
    await openTool(page, "shapes");
    await vectors.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
    const sticker = stickerCatalog.find((s) => s.id === "afterburn")!;
    const card = vectors
      .locator(".ds-sticker-card")
      .filter({ has: page.locator('[data-vector-id="afterburn"]') });
    await card.locator(".ds-vector-card").click();
    const configuration = vectors.locator(".ds-vector-placement");
    await expect(configuration).toHaveAccessibleName(sticker.name[locale]);
    await expect(configuration).toBeFocused();
    await expect(
      vectors.locator(".ds-vector-placement ~ .ds-sticker-grid > :not(article)"),
    ).toHaveCount(0);
    await expect(vectors.locator(".ds-vector-placement ~ .ds-sticker-grid > article")).toHaveCount(
      stickerCatalog.length,
    );
    const region = vectors.locator(".ds-sticker-ink");
    await region
      .getByRole("button", { name: sticker.colorLabels[1]![locale], exact: true })
      .click();
    await region.locator('[data-tooltip="' + ink + '"]').click();
    await expect(configuration.locator(`svg path[fill="${ink}"]`).first()).toBeVisible();
    await configuration.getByRole("button", { name: copy.vectors.browse, exact: true }).click();
    await expect(card.locator(".ds-vector-card")).toBeFocused();
    await expect(configuration).toHaveCount(0);
    await card.locator(".ds-library-preview").click();
    await expect(dialog.locator(`path[fill="${ink}"]`).first()).toBeVisible();
    await dialog.press("Escape");
    await expect(root).toHaveAttribute("data-undo-count", "1");
    await card.locator(".ds-library-add").click();
    await editSelection(page);
    await expect(inspector.getByLabel(sticker.colorLabels[1]![locale] + " · HEX")).toHaveValue(ink);
    await expect(inspector.getByLabel(sticker.colorLabels[0]![locale] + " · HEX")).toHaveValue(
      sticker.palette[0]!,
    );
    await expect(root).toHaveAttribute("data-undo-count", "2");
    await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
    await expect(page.locator(".ds-object-hit")).toHaveCount(1);
    await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
    await expect(page.locator(".ds-object-hit")).toHaveCount(2);
  });
}
