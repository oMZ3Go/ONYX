import { openTool, switchLanguage } from "./studio-panels";
import { test, expect, type Locator } from "./browser-test";
import { selectMobileTab, setStudioView } from "./studio-controls";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

for (const mobile of [false, true])
  test.describe(mobile ? "touch" : "desktop", () => {
    test.use({
      hasTouch: mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    });
    test("restoring alternate designs keeps a single usable library scrollport and live language drafts", async ({
      page,
    }) => {
      await page.goto("/en/design-studio");
      const shell = page.locator(".ds-page");
      await expect(page.locator(".ds-canvas")).toHaveAttribute("data-mobile", String(mobile));
      const press = (button: Locator) => (mobile ? button.tap() : button.click());
      async function select(tab: "artwork" | "text" | "shapes" | "upload" | "saved") {
        const area = page.locator("#ds-tool-content-" + tab);
        if (!(await area.isVisible()) || (await area.getAttribute("aria-hidden")) !== "false") {
          if (mobile) await selectMobileTab(page, tab);
          else await openTool(page, tab);
        }
        await expect(area).toHaveAttribute("aria-hidden", "false");
        await expect(area).toBeVisible();
        await expect(page.locator(".ds-tool-content[aria-hidden=false]")).toHaveCount(1);
        return area;
      }
      const modal = page.locator(".ds-project-dialog:modal");
      const field = page.locator(".ds-text-library textarea");
      const list = page.locator(mobile ? ".ds-library-tools:visible" : "#ds-library-panel");
      async function end() {
        await list.evaluate(async (node) => {
          // A wheel gesture during the panel transition only sees its
          // intermediate extent. Measure the settled, expanded section.
          await Promise.allSettled(
            [...node.querySelectorAll(".ds-tool-content")].flatMap((e) =>
              e.getAnimations().map((a) => a.finished),
            ),
          );
        });
        await list.hover();
        await page.mouse.wheel(0, 3200);
        await expect
          .poll(() => list.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight))
          .toBeLessThan(2);
        expect(
          await list.evaluate((e) => [
            e.parentElement!.scrollTop,
            e.querySelectorAll(".ds-tool-reveal").length,
          ]),
        ).toEqual([0, 5]);
      }
      async function save(name: string) {
        const shelf = await select("saved");
        await press(shelf.locator(".ds-project-save-actions button").last());
        await modal.getByRole("textbox").fill(name);
        await press(modal.locator("button[type=submit]"));
        await expect(shelf.locator(".ds-project-current strong")).toHaveText(name);
        await expect(shelf.locator(".ds-project-card").filter({ hasText: name })).toHaveCount(1);
      }
      const open = async (name: string, locale: "en" | "ar", dirty = false) => {
        const shelf = await select("saved");
        await press(
          shelf.locator(".ds-project-card").filter({ hasText: name }).locator(".ds-project-open"),
        );
        if (dirty)
          await press(
            modal.getByRole("button", { name: projectCopy[locale].discard, exact: true }),
          );
        await expect(shell).toHaveAttribute("data-undo-count", "0");
        if (mobile) await expect(page.locator("#ds-mobile-tools[open]")).toHaveCount(0);
        else {
          await expect(shelf.locator(".ds-project-current strong")).toHaveText(name);
          await expect(list).toHaveJSProperty("scrollTop", 0);
          await expect(page.locator('[data-panel="library"] .ds-panel-back')).toBeInViewport();
        }
      };
      await select("text");
      await field.fill("A دمشق");
      await press(page.locator(".ds-text-add"));
      await save("Studio A");
      await select("text");
      await field.fill("B ٢٠٢٦");
      await press(page.locator(".ds-text-add"));
      await save("Studio B");
      for (const locale of ["en", "ar"] as const) {
        await open("Studio A", locale);
        await select("artwork");
        await end();
        await select("text");
        await field.fill("تعديل 2026");
        await press(page.locator(".ds-text-add"));
        await expect(shell).toHaveAttribute("data-undo-count", "1");
        await open("Studio B", locale, true);
        const uploads = await select("upload");
        await expect(uploads.locator("input[type=file]").first()).toBeAttached();
        await select("shapes");
        await end();
        if (mobile) await selectMobileTab(page, "layers");
        await expect(page.locator(".ds-editor-layer:visible")).toHaveCount(2);
        await page.setViewportSize(
          mobile ? { width: 430, height: 870 } : { width: 1366, height: 768 },
        );
        await select("text");
        await field.fill("مسودة ONYX " + locale);
        const other = locale === "ar" ? "en" : "ar";
        await switchLanguage(page);
        await expect(shell).toHaveAttribute("data-locale", other);
        await expect(field).toHaveValue("مسودة ONYX " + locale);
        await expect(shell.locator("h1")).toHaveText({ en, ar }[other].designStudio.title);
        await expect(page.locator("#ds-language")).toHaveCount(1);
        await expect(page.locator("html")).toHaveAttribute("dir", other === "ar" ? "rtl" : "ltr");
      }
      await open("Studio A", "en");
    });
  });
test("Save As shows current face pixels from the same immutable revision as its shelf pair", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  const modal = page.locator(".ds-project-dialog:modal");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await openTool(page, "saved");
  const proof = modal.locator(".ds-project-side img");
  const samples = (images: Locator) =>
    images.evaluateAll(async (nodes) =>
      Promise.all(
        nodes.map(async (n) => {
          const i = n as HTMLImageElement;
          await i.decode();
          const c = document.createElement("canvas");
          c.width = i.naturalWidth;
          c.height = i.naturalHeight;
          c.getContext("2d")!.drawImage(i, 0, 0);
          return Array.from(
            new Uint8Array(
              await crypto.subtle.digest(
                "SHA-256",
                c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data,
              ),
            ),
          );
        }),
      ),
    );
  const hashes: number[][] = [];
  for (const view of ["front", "back", "both"] as const) {
    await setStudioView(page, view);
    await page.locator(".ds-project-save-actions button").last().click();
    await expect(proof).toHaveCount(view === "both" ? 2 : 1);
    if (view !== "both") {
      await expect(proof).toHaveAttribute("alt", projectCopy.en[view]);
      hashes.push(...(await samples(proof)));
      await page.keyboard.press("Escape");
      await expect(modal).toHaveCount(0);
    } else {
      expect(hashes[0]).not.toEqual(hashes[1]);
      expect(await samples(proof)).toEqual(hashes);
      await modal.getByRole("textbox").fill("Both proofs");
      await modal.locator("button[type=submit]").click();
      const shelf = page.locator(".ds-project-card .ds-project-side img");
      await expect(shelf).toHaveCount(2);
      expect(await samples(shelf)).toEqual(hashes);
    }
  }
});
