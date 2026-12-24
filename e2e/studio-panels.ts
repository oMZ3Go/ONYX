import { expect, type Page } from "./browser-test";
import { selectMobileTab } from "./studio-controls";
export async function openTool(
  page: Page,
  tool: "artwork" | "upload" | "shapes" | "text" | "saved" | "garment",
) {
  // The server-rendered tool list is visible before the editor binds its handlers.
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  if (await page.evaluate(() => matchMedia("(max-width:999px)").matches)) {
    await selectMobileTab(page, tool === "garment" ? "properties" : tool);
    return;
  }
  const pane = page.locator('[data-panel="library"]');
  const target = pane.locator(tool === "garment" ? ".ds-color-panel" : "#ds-tool-content-" + tool);
  await expect(pane).toBeVisible();
  if (!(await target.isVisible())) {
    const back = pane.locator(".ds-panel-back");
    if (await back.isVisible()) await back.click();
    await pane.locator("#ds-tool-" + tool).click();
  }
  await expect(target).toBeVisible();
}
export async function showLayers(page: Page) {
  if (await page.evaluate(() => matchMedia("(max-width:999px)").matches))
    return selectMobileTab(page, "layers");
  const back = page.locator('[data-panel="layers"] .ds-panel-back');
  if (await back.isVisible()) await back.click();
  await expect(page.locator('[data-panel="layers"] .ds-layers')).toBeVisible();
}
/** Deliberately enter Edit Element. Placement alone leaves Layers available. */
export async function editSelection(page: Page) {
  const form = page.locator(".ds-transform-controls");
  if (await form.isVisible()) return;
  if (await page.evaluate(() => matchMedia("(max-width:999px)").matches)) {
    await selectMobileTab(page, "properties");
  } else {
    const toggle = page.locator("#ds-desktop-inspector");
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    await page.locator(".ds-layer-edit").click();
  }
  await expect(form).toBeVisible();
}
export async function elementAction(page: Page, name: string | RegExp) {
  await editSelection(page);
  const direct = page.locator(".ds-element-actions").getByRole("button", { name, exact: true });
  if (await direct.isVisible()) return direct.click();
  await page.locator("#ds-element-more").click();
  await page.locator("#ds-element-more-menu").getByRole("menuitem", { name, exact: true }).click();
}
export async function switchLanguage(page: Page) {
  const locale = await page.locator(".ds-page").getAttribute("data-locale");
  const next = locale === "ar" ? "en" : "ar";
  await page.locator("#ds-language").click();
  await page.locator("#ds-language-menu [data-item=" + next + "]").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-locale", next);
}
