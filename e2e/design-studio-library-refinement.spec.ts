import sharp from "sharp";
import en from "../messages/en.json";
import { test, expect } from "./browser-test";
import { openTool } from "./studio-panels";
import { fixtureStudioCatalog } from "../src/modules/design-studio/catalog/fixtures";

test.use({ reducedMotion: "reduce", viewport: { width: 1366, height: 768 } });

test("image drop validates bytes, keeps nested feedback stable and never places a preview", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  await openTool(page, "upload");
  const zone = page.locator(".ds-upload-drop");
  const studio = page.locator(".ds-page");
  const before = await studio.getAttribute("data-document-revision");
  const fixture = await sharp({
    create: {
      width: 92,
      height: 46,
      channels: 4,
      background: { r: 10, g: 190, b: 204, alpha: 0.4 },
    },
  })
    .png()
    .toBuffer();
  const file = { name: "sample.png", mimeType: "image/png", buffer: fixture };
  const transfer = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "sample.png", { type: "image/png" }));
      return data;
    },
    [...fixture],
  );
  const blocked = await page
    .locator(".ds-viewport")
    .evaluate(
      (el, data) =>
        ["dragover", "drop"].map(
          (type) =>
            !el.dispatchEvent(
              new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }),
            ),
        ),
      transfer,
    );
  expect(blocked).toEqual([true, true]);
  await zone.dispatchEvent("dragenter", { dataTransfer: transfer });
  await zone.locator(".ds-choose-label").dispatchEvent("dragenter", { dataTransfer: transfer });
  await zone.dispatchEvent("dragleave", { dataTransfer: transfer });
  await expect(zone).toHaveAttribute("data-state", "ready");
  await zone.locator(".ds-choose-label").dispatchEvent("dragleave", { dataTransfer: transfer });
  await expect(zone).toHaveAttribute("data-state", "idle");
  await transfer.dispose();
  await zone.drop({ files: { ...file, buffer: Buffer.from("not a PNG") } });
  await expect(zone).toHaveAttribute("data-state", "error");
  await expect(page.locator(".ds-upload-card,.ds-image-preview:modal")).toHaveCount(0);
  await zone.drop({ files: file });
  await expect(zone).toHaveAttribute("data-state", "success");
  const preview = page.locator(".ds-image-preview:modal");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("sample.png");
  await expect(studio).toHaveAttribute("data-document-revision", before!);
  await expect(page.locator(".ds-object-hit")).toHaveCount(0);
  await preview.locator(".ds-preview-back").click();
  await expect(page.locator(".ds-upload-card")).toHaveCount(1);
  const chooser = page.waitForEvent("filechooser");
  await zone.locator(".ds-import-button").press("Enter");
  await (await chooser).setFiles(file);
  await expect(preview).toBeVisible();
  await expect(page.locator(".ds-upload-card")).toHaveCount(1);
  await expect(page.locator(".ds-upload-feedback")).toContainText(
    en.designStudio.uploads.duplicate,
  );
  await preview.locator(".ds-preview-add").click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  await expect(studio).toHaveAttribute("data-undo-count", "1");
});

for (const count of [3, 6, 12, 25]) {
  const locale = count === 3 || count === 12 ? "en" : "ar";
  test(`${locale}: ${count} artwork categories adapt to the narrowest column`, async ({ page }) => {
    const original = fixtureStudioCatalog.categories;
    const categories = [
      ...original,
      ...Array.from({ length: count - original.length }, (_, i) => ({
        id: "set-" + i,
        name: {
          en: "Independent design and illustration · دمشق " + i,
          ar: "الرسومات والتصاميم المستقلة · Studio " + i,
        },
      })),
    ];
    // Supply a local catalog to the client navigation only. No dashboard fixtures
    // are registered with the application or its persisted project format.
    if (count === original.length) await page.goto("/" + locale + "/design-studio");
    else {
      const catalogRows = JSON.stringify(original);
      await page.route("**/" + locale + "/design-studio?*", async (route) => {
        const response = await route.fetch();
        const content = await response.text();
        await route.fulfill({
          response,
          body: content.replace(catalogRows, JSON.stringify(categories)),
        });
      });
      await page.goto("/" + locale);
      await page
        .locator('a[href="/' + locale + '/design-studio"]:visible')
        .first()
        .click();
    }
    await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
    await openTool(page, "artwork");
    await page.locator('.ds-panel-resizer[aria-controls="ds-library-panel"]').press("Home");
    const trigger = page.locator("#ds-category-picker");
    await expect(trigger).toBeVisible();
    const buttons = page.locator(".ds-artwork-grid :is(.ds-library-add,.ds-library-preview)");
    await expect(buttons.first()).toBeVisible();
    expect(
      await buttons.evaluateAll((items) =>
        items.every((b) => {
          const icon = b.querySelector("svg")!.getBoundingClientRect();
          const rect = b.getBoundingClientRect();
          return (
            icon.width >= 14 &&
            icon.left >= rect.left &&
            icon.right <= rect.right &&
            b.scrollWidth <= b.clientWidth + 1
          );
        }),
      ),
    ).toBe(true);
    const height = (await trigger.boundingBox())!.height;
    await trigger.click();
    const choices = page.locator("#ds-category-picker-menu [role=menuitemradio]");
    await expect(choices).toHaveCount(count);
    await choices.first().press("End");
    await expect(choices.last()).toBeFocused();
    await expect(choices.last()).toBeInViewport();
    await choices.last().press("Enter");
    await expect(trigger).toHaveText(categories.at(-1)!.name[locale]);
    await expect(trigger).toBeFocused();
    expect((await trigger.boundingBox())!.height).toBe(height);
    expect(
      await page.locator("#ds-library-panel").evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBe(0);
    await page.locator(".ds-library-empty button").click();
    await expect(page.locator(".ds-artwork-grid")).toBeVisible();
    await expect(trigger).toHaveText(categories[0]!.name[locale]);
  });
}
