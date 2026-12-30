import { editSelection, openTool } from "./studio-panels";
import { selectMobileTab } from "./studio-controls";
import { expect, test } from "./browser-test";
import sharp from "sharp";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;

  test(
    locale +
      " font browser loads real specimens, filters styles and inserts the mixed-script draft once",
    async ({ page }) => {
      const fontRequests: string[] = [];
      page.on("request", (req) => {
        if (req.url().includes("/fonts/studio/")) fontRequests.push(req.url());
      });
      await page.goto("/" + locale + "/design-studio");
      const root = page.locator(".ds-page");
      await expect(root).toHaveAttribute("data-document-revision", "0");
      expect(fontRequests).toHaveLength(0);
      await openTool(page, "text");
      const library = page.locator(".ds-text-library:visible");
      const draft = "ليالي ONYX · 042";
      await library.locator("textarea").fill(draft);
      await library.locator(".ds-font-browser summary").click();
      await library.getByLabel(copy.creativeTools.classification).selectOption("display");
      await library.getByLabel(copy.creativeTools.fontSearch).fill("Reem");
      const face = library.getByRole("button", { name: "Reem Kufi", exact: true });
      await expect(library.locator(".ds-font-results button")).toHaveCount(1);
      await face.scrollIntoViewIfNeeded();
      await expect(face.locator(".ds-font-example")).toHaveAttribute("data-loaded", "ready");
      expect(
        await face.locator(".ds-font-example").evaluate((el) => getComputedStyle(el).fontFamily),
      ).toContain("ONYX Studio reem-kufi");
      await face.click();
      await expect(face).toHaveAttribute("aria-pressed", "true");
      await expect(library.locator(".ds-draft-specimen")).toHaveValue(draft);
      await expect(root).toHaveAttribute("data-undo-count", "0");
      await library.locator(".ds-text-add").click();
      await editSelection(page);
      const properties = page.locator(".ds-text-inspector");
      await expect(properties.locator("select[data-font]")).toHaveValue("reem-kufi");
      await expect(properties.locator(".ds-content-excerpt")).toHaveText(draft);
      await expect(root).toHaveAttribute("data-undo-count", "1");
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      await expect(page.locator(".ds-object-hit")).toHaveCount(0);
    },
  );

  test(
    locale + " Element previews inspected catalog, local and vector sources before placement",
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      const root = page.locator(".ds-page");
      await openTool(page, "artwork");
      await page.locator(".ds-artwork").first().click();
      const inspected = page.locator(".ds-placement");
      await expect(inspected).toHaveAttribute("data-inspection-kind", "artwork");
      const imageBounds = await inspected.locator(".ds-placement-proof img").boundingBox();
      const proofBounds = await inspected.locator(".ds-placement-proof").boundingBox();
      expect(imageBounds!.height).toBeLessThanOrEqual(proofBounds!.height);
      expect(imageBounds!.width).toBeLessThanOrEqual(proofBounds!.width);
      await inspected.locator(".ds-placement-proof").click();
      await expect(page.locator("dialog[open] .ds-preview-image img")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(inspected.locator(".ds-placement-proof")).toBeFocused();
      await openTool(page, "upload");
      await page.locator('input[type="file"]').setInputFiles({
        name: "studio-proof.png",
        mimeType: "image/png",
        buffer: await sharp({
          create: { width: 60, height: 40, channels: 4, background: "#6295b0" },
        })
          .png()
          .toBuffer(),
      });
      await page.locator(".ds-image-preview:modal .ds-preview-back").click();
      await page.locator(".ds-upload-inspect-name").click();
      await expect(inspected).toHaveAttribute("data-inspection-kind", "upload");
      await expect(inspected).toContainText("studio-proof.png");
      await openTool(page, "shapes");
      const library = page.locator(".ds-vector-library:visible");
      await library.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
      await library.locator(".ds-vector-card").first().click();
      await expect(inspected).toHaveAttribute("data-inspection-kind", "upload");
      await expect(library.locator(".ds-vector-placement svg").first()).toBeVisible();
      await library.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
      await library.locator('[data-vector-id="rectangle"]').click();
      await expect(inspected).toHaveAttribute("data-inspection-kind", "upload");
      await expect(library.locator(".ds-vector-card[aria-pressed=true]")).toHaveAttribute(
        "data-vector-id",
        "rectangle",
      );
      await expect(root).toHaveAttribute("data-undo-count", "0");
      await library.locator(".ds-vector-add").click();
      await expect(root).toHaveAttribute("data-undo-count", "1");
      await editSelection(page);
      await expect(page.locator(".ds-vector-inspector")).toBeVisible();
      await expect(inspected).toHaveCount(0);
    },
  );
}

test("only the top modal blurs the workspace, including with reduced motion", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-preview").first().click();
  const dialog = page.locator(".ds-overlay[open]");
  await expect(dialog).toBeVisible();
  const blur = () => dialog.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter);
  await expect.poll(blur).toBe("blur(2.5px)");
  await expect(dialog).toHaveCSS("backdrop-filter", "blur(14px)");
  await expect(dialog).toHaveCSS("filter", "none");
  await expect(dialog.locator(".ds-preview-image")).toHaveCSS("filter", "none");
  expect(
    await dialog
      .locator(".ds-overlay-heading")
      .evaluate((el) => getComputedStyle(el, "::before").maskImage),
  ).toContain("brush-stroke.webp");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(blur).toBe("blur(2.5px)");
  await dialog.locator(".ds-image-edit").click();
  const top = page.locator(".ds-image-editor:modal");
  await expect(top).toBeVisible();
  expect(await top.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter)).toBe(
    "blur(2.5px)",
  );
  await expect(page.locator(".ds-image-preview:modal")).toHaveAttribute("data-covered", "");
  expect(
    await page
      .locator(".ds-image-preview:modal")
      .evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter),
  ).toBe("none");
  await page.keyboard.press("Escape");
  await expect(top).toHaveCount(0);
  await expect.poll(blur).toBe("blur(2.5px)");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test.describe("touch text editing", () => {
  test.use({ hasTouch: true });
  for (const locale of ["ar", "en"] as const) {
    test(
      locale + " phone inserts a design font, edits composed text and returns to the garment",
      async ({ page }) => {
        const copy = { ar, en }[locale].designStudio;
        await page.setViewportSize({ width: locale === "ar" ? 390 : 375, height: 844 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/" + locale + "/design-studio");
        await selectMobileTab(page, "text");
        const library = page.locator(".ds-text-library:visible");
        await library.locator("textarea").fill("دمشق • ONYX 42");
        await library.locator(".ds-font-browser summary").tap();
        await library.locator("select[data-font]").selectOption("aref-ruqaa");
        await expect(library.locator(".ds-draft-specimen")).toHaveValue("دمشق • ONYX 42");
        await library.locator(".ds-text-add").tap();
        const panel = page.locator(".ds-panel-dialog");
        await selectMobileTab(page, "properties");
        await panel.getByRole("button", { name: copy.textEditing.edit, exact: true }).tap();
        const native = page.locator(".ds-native-text-dialog[open]"),
          field = native.locator("textarea");
        await expect(native).toHaveAttribute("data-sheet", "true");
        await field.dispatchEvent("compositionstart", { data: "س" });
        await field.press("Escape");
        await expect(native).toBeVisible();
        await field.dispatchEvent("compositionend", { data: "س" });
        const revised = "سَلام ONYX 42\nDamascus";
        await field.fill(revised);
        await native.getByRole("button", { name: copy.textEditing.apply }).tap();
        await expect(native).toHaveCount(0);
        await expect(panel.locator(".ds-content-excerpt")).toHaveText(revised);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
        await panel.getByRole("button", { name: copy.closePanel, exact: true }).tap();
        await expect(panel).toBeHidden();
        await expect(page.locator(".ds-context-toolbar")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(
          0,
        );
      },
    );
  }
});
