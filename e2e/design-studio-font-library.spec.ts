import { expect, test } from "./browser-test";
import { editSelection, openTool } from "./studio-panels";
import { selectMobileTab } from "./studio-controls";
import ar from "../messages/ar.json";

test("the font browser loads visible samples only and reuses a bilingual family across panels", async ({
  page,
}) => {
  const downloads: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/fonts/studio/")) downloads.push(path);
  });
  await page.goto("/en/design-studio");
  const root = page.locator(".ds-page");
  await expect(root).toHaveAttribute("data-document-revision", "0");
  expect(downloads).toEqual([]);
  await openTool(page, "text");
  const draft = page.locator(".ds-text-library:visible");
  const sample = "دِمَشق ONYX 2026";
  await draft.locator("textarea").fill(sample);
  await draft.locator(".ds-font-browser summary").press("Enter");
  const query = draft.locator("input[type=search]");
  await query.fill("القاهرة");
  const cairo = draft.locator('.ds-font-results button[aria-label="Cairo"]');
  const proof = cairo.locator(".ds-font-example");
  await cairo.scrollIntoViewIfNeeded();
  await expect(proof).toHaveAttribute("data-loaded", "ready");
  await expect(proof).toHaveText(sample);
  await expect(root).toHaveAttribute("data-undo-count", "0");
  expect(downloads.some((path) => path.includes("/kalam-"))).toBe(false);
  await cairo.press("Enter");
  await expect(cairo).toHaveAttribute("aria-pressed", "true");
  await expect(draft.locator("select[data-font]")).toHaveValue("cairo");
  await draft.locator(".ds-text-add").click();
  await editSelection(page);
  const inspector = page.locator(".ds-text-inspector");
  await expect(inspector.locator("select[data-font]")).toHaveValue("cairo");
  await inspector.locator(".ds-font-browser summary").click();
  await inspector.locator(".ds-font-filters select").selectOption("recent");
  const recent = inspector.locator(".ds-font-results button");
  await expect(recent).toHaveCount(1);
  await recent.scrollIntoViewIfNeeded();
  await expect(recent.locator(".ds-font-example")).toHaveAttribute("data-loaded", "ready");
  await expect(recent).toHaveAccessibleName("Cairo");
  await expect(root).toHaveAttribute("data-undo-count", "1");
  expect(downloads.filter((path) => path.includes("/cairo-")).sort()).toEqual([
    "/fonts/studio/cairo-arabic-wght-normal.woff2",
    "/fonts/studio/cairo-latin-wght-normal.woff2",
  ]);
});

test.describe("Arabic touch font browser", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 }, reducedMotion: "reduce" });
  test("an invalid face is discarded, then a verified preview can be selected", async ({
    page,
  }) => {
    await page.route(
      "**/fonts/studio/kalam-latin-700-normal.woff2",
      (route) => route.fulfill({ status: 200, body: "bad bytes" }),
      { times: 1 },
    );
    await page.goto("/ar/design-studio");
    await selectMobileTab(page, "text");
    const library = page.locator(".ds-text-library:visible");
    await library.locator("textarea").fill("Lettering");
    await library.locator("select[data-font]").selectOption("inter");
    await library
      .getByRole("combobox", { name: ar.designStudio.textTools.weight, exact: true })
      .selectOption("700");
    await library.locator(".ds-font-browser summary").tap();
    const query = library.locator("input[type=search]");
    await query.fill("Kalam");
    const row = library.locator('.ds-font-results button[aria-label="Kalam"]');
    await row.scrollIntoViewIfNeeded();
    const proof = row.locator(".ds-font-example");
    await expect(proof).toHaveAttribute("data-loaded", "failed");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    await query.fill("Cairo");
    await expect(row).toHaveCount(0);
    await query.fill("Kalam");
    await row.scrollIntoViewIfNeeded();
    await expect(proof).toHaveAttribute("data-loaded", "ready");
    await expect(proof).toHaveText("Lettering");
    await expect(proof).toHaveCSS("font-weight", "700");
    await row.tap();
    await expect(library.locator("select[data-font]")).toHaveValue("kalam");
    expect(
      await library
        .locator(".ds-font-browser")
        .evaluate((browser) => browser.scrollWidth - browser.clientWidth),
    ).toBe(0);
    await library.locator(".ds-text-add").tap();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  });
});
