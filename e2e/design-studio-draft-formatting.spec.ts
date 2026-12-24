import { editSelection, openTool } from "./studio-panels";
import { expect, test } from "./browser-test";
import { selectMobileTab } from "./studio-controls";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

for (const locale of ["ar", "en"] as const) {
  const mobile = locale === "ar";
  const copy = { ar, en }[locale].designStudio;
  const labels = copy.textTools;
  test.describe(locale + " pre-placement typography", () => {
    test.use({ hasTouch: mobile, isMobile: mobile, reducedMotion: "reduce" });
    test("the painted multilingual specimen survives placement, editing and history", async ({
      page,
      context,
    }, info) => {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}/design-studio`);
      if (mobile) {
        await selectMobileTab(page, "text");
        await page.locator(".ds-sheet-fullscreen").click();
      } else await openTool(page, "text");
      const draft = page.locator(".ds-text-library:visible");
      const field = draft.locator("textarea");
      await field.fill("");
      const cdp = await context.newCDPSession(page);
      try {
        await cdp.send("Input.imeSetComposition", {
          text: "دِمَشق",
          selectionStart: 6,
          selectionEnd: 6,
        });
        await cdp.send("Input.insertText", { text: "دِمَشق ONYX\n٢٠٢٦" });
      } finally {
        await cdp.detach();
      }
      await expect(field).toHaveValue("دِمَشق ONYX\n٢٠٢٦");
      const fontBrowser = draft.locator(".ds-font-browser summary");
      await fontBrowser.click();
      const family = draft.locator("select[data-font]");
      await family.selectOption("black-ops-one");
      const button = (name: string) => draft.getByRole("button", { name, exact: true });
      await expect(button(labels.bold)).toBeDisabled();
      await expect(button(labels.italic)).toBeDisabled();
      await family.selectOption("amiri");
      await fontBrowser.click();
      await button(labels.bold).click();
      await button(labels.italic).click();
      await button(labels.underline).click();
      await button(copy.creativeTools.layout).click();
      const proof = draft.locator(".ds-draft-proof");
      const inkBounds = () =>
        proof.evaluate((canvas: HTMLCanvasElement) => {
          const { width, height } = canvas;
          const pixels = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
          let left = width,
            right = -1;
          for (let index = 3; index < pixels.length; index += 4) {
            if (pixels[index]! < 128) continue;
            const x = ((index - 3) / 4) % width;
            left = Math.min(left, x);
            right = Math.max(right, x);
          }
          return { left, rightGap: width - right - 1 };
        });
      const size = draft.getByRole("spinbutton", { name: labels.size, exact: true });
      await size.fill("54");
      await size.press("Enter");
      const align = draft.getByRole("combobox", { name: labels.align, exact: true });
      await align.selectOption("left");
      await expect.poll(async () => (await inkBounds()).left).toBeLessThan(16);
      await align.selectOption("right");
      await expect.poll(async () => (await inkBounds()).rightGap).toBeLessThan(16);
      expect((await inkBounds()).left).toBeGreaterThan(50);
      await expect(proof).toHaveCount(1);
      const draftEffects = draft.locator(".ds-draft-effects summary");
      await draftEffects.click();
      expect(
        await draftEffects.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const panel = el.closest(".ds-text-library")!.getBoundingClientRect();
          return (
            r.left >= panel.left &&
            r.right <= panel.right &&
            r.top >= panel.top &&
            r.bottom <= panel.bottom &&
            el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          );
        }),
      ).toBe(true);
      await draft.getByRole("checkbox", { name: labels.stroke, exact: true }).check();
      await draft.getByRole("checkbox", { name: labels.shadow, exact: true }).check();
      await expect
        .poll(() =>
          proof.evaluate((canvas: HTMLCanvasElement) => {
            const pixels = canvas
              .getContext("2d")!
              .getImageData(0, 0, canvas.width, canvas.height).data;
            for (let i = 0; i < pixels.length; i += 4)
              if (pixels[i]! < 64 && pixels[i + 3]! > 100) return true;
            return false;
          }),
        )
        .toBe(true);
      const frame = await proof.evaluate((el: HTMLCanvasElement) => el.width / el.height);
      const shell = page.locator(".ds-page");
      await expect(shell).toHaveAttribute("data-undo-count", "0");
      await page.screenshot({ path: info.outputPath("formatted-draft.png") });
      await info.attach("formatted-draft", {
        path: info.outputPath("formatted-draft.png"),
        contentType: "image/png",
      });
      await draft.locator(".ds-text-add").click();
      await expect(shell).toHaveAttribute("data-undo-count", "1");
      if (mobile) await selectMobileTab(page, "properties");
      else await editSelection(page);
      const inspector = page.locator(".ds-text-inspector:visible");
      const hit = page.locator(".ds-garments .ds-object-hit");
      const transform = JSON.parse((await hit.getAttribute("data-transform"))!);
      expect(transform.width / transform.height).toBeCloseTo(frame, 1);
      await expect(
        inspector.getByRole("spinbutton", { name: labels.size, exact: true }),
      ).toHaveValue("54");
      await expect(
        inspector.getByRole("combobox", { name: labels.align, exact: true }),
      ).toHaveValue("right");
      for (const name of [labels.bold, labels.italic, labels.underline])
        await expect(inspector.getByRole("button", { name, exact: true })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      const effects = inspector.locator(".ds-type-details");
      await expect(effects).toHaveJSProperty("open", true);
      await expect(
        effects.getByRole("checkbox", { name: labels.stroke, exact: true }),
      ).toBeChecked();
      await expect(
        effects.getByRole("checkbox", { name: labels.shadow, exact: true }),
      ).toBeChecked();
      await expect(
        effects.getByRole("spinbutton", { name: copy.elementPanel.opacity, exact: true }),
      ).toHaveValue("100");
      await page.screenshot({ path: info.outputPath("selected-text-effects.png") });
      await info.attach("selected-text-effects", {
        path: info.outputPath("selected-text-effects.png"),
        contentType: "image/png",
      });
      await effects.locator("summary").click();
      await inspector.getByRole("button", { name: copy.textEditing.edit }).click();
      const edit = page.locator(".ds-native-text-dialog textarea");
      await edit.fill("ONYX\nدِمَشق 2");
      await edit.press("Control+Enter");
      await expect(hit).toHaveAttribute("aria-label", /دِمَشق 2/);
      await expect(effects).toHaveJSProperty("open", false);
      if (mobile) await page.locator(".ds-sheet-close:visible").click();
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      await expect(hit).toHaveAttribute("aria-label", /٢٠٢٦/);
      await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
      await expect(hit).toHaveAttribute("aria-label", /دِمَشق 2/);
    });
  });
}
