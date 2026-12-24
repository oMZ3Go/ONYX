import { editSelection, openTool } from "./studio-panels";
import { selectMobileTab } from "./studio-controls";
import { expect, test, type Page } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const initial = "مُحَمَّد لا ONYX ١٢٣";
async function library(page: Page, locale: "en" | "ar", compact = false) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/" + locale + "/design-studio");
  if (compact) await selectMobileTab(page, "text");
  else await openTool(page, "text");
  return page.locator(".ds-text-library:visible");
}
const ink = (page: Page) =>
  page
    .locator(".ds-garments canvas")
    .first()
    .evaluate((element: HTMLCanvasElement) => {
      const data = element.getContext("2d")!.getImageData(0, 0, element.width, element.height).data;
      let max = 0,
        visible = 0;
      for (let i = 3; i < data.length; i += 4) {
        max = Math.max(max, data[i]!);
        if (data[i]! > 0) visible++;
      }
      return { max, visible };
    });
test("a native mixed-script edit owns composition, caret shortcuts, cancellation and one history entry", async ({
  page,
  context,
}, info) => {
  const lib = await library(page, "en");
  await lib.locator("textarea").fill(initial);
  await lib.locator(".ds-text-add").click();
  const hit = page.locator(".ds-garments .ds-object-hit"),
    shell = page.locator(".ds-page");
  await expect(hit).toHaveCount(1);
  await expect.poll(async () => (await ink(page)).visible).toBeGreaterThan(20);
  await expect(shell).toHaveAttribute("data-undo-count", "1");
  await hit.dblclick();
  const dialog = page.locator(".ds-native-text-dialog[open]"),
    field = dialog.locator("textarea");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(initial);
  const desktopCapture = info.outputPath("native-en-desktop.png");
  await page.screenshot({ path: desktopCapture });
  await info.attach("native-en-desktop", { path: desktopCapture, contentType: "image/png" });
  await field.press("Control+a");
  await field.press("Backspace");
  const client = await context.newCDPSession(page);
  try {
    await client.send("Input.imeSetComposition", {
      text: "سوريا",
      selectionStart: 5,
      selectionEnd: 5,
    });
    await field.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(shell).toHaveAttribute("data-undo-count", "1");
    await client.send("Input.insertText", { text: "نص" });
  } finally {
    await client.detach();
  }
  await field.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(hit).toHaveAttribute("aria-label", new RegExp("ONYX"));
  await expect(shell).toHaveAttribute("data-undo-count", "1");
  await editSelection(page);
  await page
    .locator(".ds-text-inspector")
    .getByRole("button", { name: en.designStudio.textEditing.edit })
    .click();
  const changed = "نَصّ 2026\nONYX edition";
  await field.fill(changed);
  await field.press("Control+Enter");
  await expect(dialog).toHaveCount(0);
  await expect(shell).toHaveAttribute("data-undo-count", "2");
  await expect(hit).toHaveAttribute("aria-label", /ONYX edition/);
  await page.keyboard.press("Control+z");
  await expect(hit).toHaveAttribute("aria-label", /١٢٣/);
  await page.keyboard.press("Control+Shift+z");
  await expect(hit).toHaveAttribute("aria-label", /ONYX edition/);
});
test("an integrity failure keeps the canvas empty and a same-origin font retry restores placement", async ({
  page,
}) => {
  const requests: string[] = [];
  let reject = true;
  await page.route("**/fonts/studio/inter-latin-wght-normal.woff2", async (route) => {
    requests.push(route.request().url());
    if (reject) {
      reject = false;
      await route.fulfill({ status: 200, contentType: "font/woff2", body: "wrong bytes" });
    } else await route.continue();
  });
  const lib = await library(page, "en"),
    add = lib.locator(".ds-text-add");
  await expect(lib.getByRole("button", { name: en.designStudio.textEditing.retry })).toBeVisible();
  await expect(add).toBeDisabled();
  await expect(page.locator(".ds-object-hit")).toHaveCount(0);
  await lib.getByRole("button", { name: en.designStudio.textEditing.retry }).click();
  await add.click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  expect(requests).toHaveLength(2);
});
test.describe("compact native typography", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test("Arabic mobile editing exposes a readable sheet and preserves a draft across keyboard-sized viewport changes", async ({
    page,
  }, info) => {
    const lib = await library(page, "ar", true);
    await lib.locator("textarea").fill(initial);
    await lib.locator(".ds-text-add").click();
    await expect(page.locator(".ds-sheet-close:visible")).toHaveCount(0);
    await expect(page.locator('.ds-object-hit[aria-pressed="true"]')).toHaveCount(1);
    await page.locator("#ds-object-more").tap();
    await page.locator("#ds-object-more-menu [data-item=editText]").tap();
    const modal = page.locator(".ds-native-text-dialog[open]"),
      field = modal.locator("textarea");
    await expect(modal).toHaveAttribute("data-sheet", "true");
    await expect(field).toBeFocused();
    await field.fill("ONYX / أُونِكْس\n2026");
    await page.setViewportSize({ width: 375, height: 460 });
    await expect(field).toBeInViewport({ ratio: 1 });
    expect(
      await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(16);
    await expect(field).toHaveValue("ONYX / أُونِكْس\n2026");
    const capture = info.outputPath("native-arabic-mobile-input.png");
    await page.screenshot({ path: capture });
    await info.attach("native-arabic-mobile-input", {
      path: capture,
      contentType: "image/png",
    });
    await modal.getByRole("button", { name: ar.designStudio.textEditing.apply }).tap();
    await expect(modal).toHaveCount(0);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
  });
});
