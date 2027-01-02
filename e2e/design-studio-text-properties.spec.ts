import { editSelection, openTool, showLayers } from "./studio-panels";
import { expect, test } from "./browser-test";
import { setStudioView, setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio,
    labels = copy.textTools;
  test(
    locale + " explicit text placement, typography, ink, layer operations and history",
    async ({ page }, info) => {
      const phrase =
        locale === "ar" ? "أُونِكْس 42 — Studio\nمن دمشق" : "STUDIO 042\nMade in Damascus";
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "ar" ? "light" : "dark");
      const revision = () => page.locator(".ds-page").getAttribute("data-document-revision");
      await openTool(page, "text");
      const library = page.locator(".ds-text-library");
      await library.locator("textarea").fill(phrase);
      if (locale === "ar")
        await library.locator("summary").filter({ hasText: labels.morePresets }).click();
      await library.getByRole("button", { name: labels.display, exact: true }).click();
      await expect(library.locator(".ds-draft-specimen")).toHaveValue(phrase);
      await expect(library.locator(".ds-text-add")).toBeEnabled();
      expect(await revision()).toBe("0");
      await info.attach("text-library", {
        body: await library.screenshot(),
        contentType: "image/png",
      });
      await library.locator(".ds-text-add").click();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
      await editSelection(page);
      const props = page.locator(".ds-text-inspector"),
        hit = page.locator(".ds-garments .ds-object-hit");
      await expect(hit).toHaveCount(1);
      await expect(props.getByRole("button", { name: copy.textEditing.edit })).toBeEnabled();
      await expect(props.locator("select[data-font]")).toHaveValue(
        locale === "ar" ? "alexandria" : "oswald",
      );
      const original = await hit.getAttribute("data-transform");
      const size = props.getByRole("spinbutton", { name: labels.size, exact: true });
      await size.focus();
      await size.press("Tab");
      expect(await revision()).toBe("1");
      await size.fill("88");
      await size.press("Enter");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
      const styled = await hit.getAttribute("data-transform");
      expect(styled).not.toBe(original);
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      expect(await hit.getAttribute("data-transform")).toBe(original);
      await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
      expect(await hit.getAttribute("data-transform")).toBe(styled);
      await props.locator("select[data-font]").selectOption(locale === "ar" ? "amiri" : "inter");
      await expect(props.getByRole("button", { name: labels.italic })).toBeEnabled();
      await props.getByRole("button", { name: labels.italic }).click();
      await expect(props.getByRole("button", { name: labels.italic })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await props.getByRole("button", { name: labels.underline }).click();
      await props.getByRole("button", { name: labels.strike }).click();
      for (const [label, value] of [
        [labels.direction, locale === "ar" ? "rtl" : "ltr"],
        [labels.align, "right"],
      ])
        await props.getByRole("combobox", { name: label, exact: true }).selectOption(value!);
      const tracking = props.getByRole("spinbutton", { name: labels.tracking });
      if (locale === "ar") await expect(tracking).toBeDisabled();
      else {
        await tracking.fill("3");
        await tracking.press("Enter");
      }
      await expect(props.locator(".ds-type-details")).toHaveJSProperty("open", true);
      const hex = props.getByRole("textbox", { name: labels.ink + " · HEX", exact: true });
      const before = Number(await revision());
      await hex.fill("#f3f7fa");
      await hex.fill("#92aacc");
      expect(Number(await revision())).toBe(before);
      await hex.press("Enter");
      expect(Number(await revision())).toBe(before + 1);
      await props.getByRole("checkbox", { name: labels.stroke, exact: true }).check();
      await props.getByRole("checkbox", { name: labels.shadow, exact: true }).check();
      const blur = props.getByRole("spinbutton", { name: labels.blur });
      await blur.fill("8");
      await blur.press("Enter");
      await expect(blur).toHaveValue("8");
      await info.attach("text-appearance", {
        body: await props.screenshot(),
        contentType: "image/png",
      });
      const toolbar = page.locator(".ds-context-toolbar");
      await toolbar.getByRole("button", { name: copy.editor.duplicate, exact: true }).click();
      await expect(hit).toHaveCount(2);
      await showLayers(page);
      const selected = page.locator('.ds-editor-layer[data-selected="true"]');
      await selected.locator('button[aria-label^="' + copy.editor.lock + '"]').click();
      await expect(page.locator(".ds-layer-edit")).toHaveCount(0);
      await expect(toolbar.locator("[data-action=pencil]")).toBeDisabled();
      await expect(props.locator("select[data-font]")).toHaveCount(0);
      await showLayers(page);
      await selected.locator('button[aria-label^="' + copy.editor.unlock + '"]').click();
      await toolbar.getByRole("button", { name: copy.editor.delete, exact: true }).click();
      await expect(hit).toHaveCount(1);
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      await expect(hit).toHaveCount(2);
    },
  );
}

test("Both view keeps wrapped text authoritative on its placement side and snaps its center", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  const c = en.designStudio;
  await setStudioView(page, "both");
  await openTool(page, "text");
  const library = page.locator(".ds-text-library");
  await library
    .getByRole("button", { name: c.workspace.front + " · " + c.textTools.target, exact: true })
    .click();
  await library.locator("textarea").fill("ONYX / نادي");
  await library.locator(".ds-text-add").click();
  await editSelection(page);
  const front = page.locator('.ds-garments [data-editor-side="front"]'),
    back = page.locator('.ds-garments [data-editor-side="back"]');
  const hit = front.locator(".ds-object-hit"),
    id = await hit.getAttribute("data-object-id");
  const input = async (label: string, value: string) => {
    const n = page.getByRole("spinbutton", { name: label, exact: true });
    await n.fill(value);
    await n.press("Enter");
  };
  await input(c.editor.centerX, "588");
  await input(c.editor.centerY, "650");
  await page.locator(".ds-seam-control input").check();
  await expect(back.locator('[data-seam-source="' + id + '"]').first()).toBeAttached();
  await expect(back.locator(".ds-object-hit")).toHaveCount(0);
  await expect(front.locator("[data-wrap-source]")).toHaveCount(1);
  await page.locator(".ds-seam-control input").uncheck();
  await input(c.editor.centerX, "960");
  await input(c.editor.centerY, "490");
  await page.getByRole("button", { name: c.workspace.smartAlignment, exact: true }).click();
  const rect = (await front.boundingBox())!,
    b = (await hit.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 2, rect.y + (rect.height * 443) / 887 + 2, {
    steps: 3,
  });
  await expect(front).toHaveAttribute("data-smart-x", "");
  await expect(front).toHaveAttribute("data-smart-y", "");
  await page.mouse.up();
  const t = JSON.parse((await hit.getAttribute("data-transform"))!);
  expect(t.centerX).toBeCloseTo(887, 6);
  expect(t.centerY).toBeCloseTo(443, 6);
});
