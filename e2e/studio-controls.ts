import { expect, type Page } from "./browser-test";

export async function showEditingTools(page: Page) {
  const tools = page.locator("#ds-tools-menu");
  if (await page.evaluate(() => matchMedia("(max-width: 999px)").matches)) {
    if ((await tools.getAttribute("aria-expanded")) !== "true") await tools.click();
    await expect(page.locator("#ds-tools-menu-menu")).toBeVisible();
    return;
  }
  await expect(page.locator(".ds-command-bank button:not([data-item], #ds-hood-view)")).toHaveCount(
    4,
  );
  await expect(page.locator(".ds-command-bank")).toBeVisible();
}

export async function selectMobileTab(
  page: Page,
  tab: "artwork" | "upload" | "text" | "shapes" | "saved" | "properties" | "layers",
) {
  const sheet = page.locator("#ds-mobile-tools");
  // The closing sheet remains painted for its exit animation, but its title is already inert.
  const fullscreenTitle = page.locator("#ds-mobile-tools[open]:not([inert]) #ds-sheet-tabs");
  const trigger = (await fullscreenTitle.isVisible())
    ? fullscreenTitle
    : page.locator(
        tab === "properties" || tab === "layers" ? "#ds-toggle-inspector" : "#ds-toggle-library",
      );
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  const menuId = await trigger.getAttribute("aria-controls");
  await page.locator(`#${menuId} [data-item="${tab}"]`).click();
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute("data-tab", tab);
}

export async function setStudioMode(page: Page, mode: "select" | "hand") {
  const toggle = page.locator(".ds-mode-toggle");
  if (await page.evaluate(() => matchMedia("(max-width: 999px)").matches)) {
    if ((await toggle.getAttribute("data-mode")) !== mode) await toggle.click();
    await expect(toggle).toHaveAttribute("data-mode", mode);
  } else {
    await page.locator(mode === "select" ? ".ds-select-tool" : ".ds-hand").click();
  }
}

export async function setStudioView(page: Page, view: "front" | "back" | "both") {
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  await page.locator("#ds-view-menu").click();
  await page.locator("#ds-view-menu-menu [data-item=" + view + "]").click();
  await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", view);
}

export async function openStudioSettings(page: Page) {
  await page.locator("#ds-arrange-workspace").click();
  await page.locator("#ds-arrange-settings").click();
  await expect(page.locator(".ds-arrange-settings")).toBeVisible();
}

export async function confirmStudioSettings(page: Page) {
  await page.locator(".ds-arrange-done").click();
  await expect(page.locator("#ds-arrange-dialog")).toHaveCount(0);
}

export async function toggleStudioSetting(
  page: Page,
  ...settings: ("clip" | "outline" | "grid" | "snap" | "smart")[]
) {
  await openStudioSettings(page);
  for (const setting of settings) {
    const button = page.locator("#ds-arrange-dialog [data-setting=" + setting + "]");
    const on = (await button.getAttribute("aria-pressed")) === "true";
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", String(!on));
  }
  await confirmStudioSettings(page);
}

export async function setStudioTheme(page: Page, theme: string) {
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  if ((await page.locator(".ds-page").getAttribute("data-theme")) !== theme) {
    await page.locator(".ds-appearance-toggle").click();
    await page.locator("#ds-appearance-menu [data-item=" + theme + "]").click();
  }
  await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("#ds-appearance-menu")).toBeHidden();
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

export type MotionProbe = HTMLElement & { brush?: Animation };

export async function observeBrush(page: Page, { once = false } = {}) {
  await page.evaluate((once) => {
    new MutationObserver((records, observer) => {
      for (const { target } of records) {
        const surface = target as MotionProbe;
        if (surface.dataset.brushing !== "true") continue;
        const track = surface
          .getAnimations()
          .find(
            (animation) =>
              animation.effect instanceof KeyframeEffect &&
              animation.effect.getKeyframes().some((frame) => frame.maskPosition !== undefined),
          );
        if (track) {
          surface.brush = track;
          track.pause();
          track.currentTime = 100;
          if (once) {
            observer.disconnect();
            break;
          }
        }
      }
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-brushing"],
    });
  }, once);
}
