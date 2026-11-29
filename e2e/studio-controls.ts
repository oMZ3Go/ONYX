import { expect, type Page } from "./browser-test";

export async function showEditingTools(page: Page) {
  const trigger = page.locator(".ds-tools-trigger");
  if (await trigger.isVisible()) {
    if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
    await expect(page.locator(".ds-command-bank")).toBeVisible();
  }
}

export async function setStudioTheme(page: Page, theme: string) {
  if ((await page.locator(".ds-page").getAttribute("data-theme")) !== theme)
    await page.locator(".ds-appearance-toggle").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", theme);
  await expect(page.locator(".ds-theme-options")).toHaveCount(0);
}

export async function clickExposedWorkspace(page: Page) {
  const point = await page.locator(".ds-viewport").evaluate((viewport) => {
    const bounds = viewport.getBoundingClientRect();
    for (let y = bounds.top + 8; y < bounds.bottom; y += 16) {
      for (let x = bounds.left + 8; x < bounds.right; x += 16) {
        const hit = document.elementFromPoint(x, y);
        if (hit && viewport.contains(hit) && !hit.closest("button,[role=toolbar]")) return { x, y };
      }
    }
    return null;
  });
  expect(point, "The sheet must leave an exposed workspace target").not.toBeNull();
  await page.mouse.click(point!.x, point!.y);
}
