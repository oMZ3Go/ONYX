import { test, expect } from "./browser-test";
import {
  confirmStudioSettings,
  openStudioSettings,
  setStudioTheme,
  setStudioView,
  toggleStudioSetting,
} from "./studio-controls";
import { openTool } from "./studio-panels";

test.describe("fresh workspace", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const locale of ["en", "ar"])
    test(
      locale + " starts on Front and retains intentional view and outline choices",
      async ({ page }) => {
        const assets = new Set<string>();
        page.on("request", (r) => {
          if (r.url().includes("/web/backgrounds/canvas-")) assets.add(new URL(r.url()).pathname);
        });
        await page.goto("/" + locale + "/design-studio");
        await page.locator(".ds-arrange-done").click();
        await expect(page.locator("#ds-arrange-dialog")).toHaveCount(0);
        const surface = page.locator(".ds-garments");
        await expect(surface).toHaveAttribute("data-view", "front");
        await expect(surface.locator(".ds-hoodie-outline")).toHaveAttribute(
          "data-outline-side",
          "front",
        );
        await expect(page.locator(".ds-viewport")).toHaveAttribute("data-zoom", "100");
        await expect(page.locator(".ds-header-workspace :is(a,button)")).toHaveCount(2);
        await expect(page.locator(".ds-canvas-bottom")).not.toContainText("Preview placement only");
        await expect(page.locator(".ds-environment")).toHaveCSS("filter", "none");
        expect([...assets]).toEqual(["/images/design-studio/web/backgrounds/canvas-petrol.webp"]);
        await toggleStudioSetting(page, "outline");
        await setStudioView(page, "back");
        await page.reload();
        await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
        await expect(surface).toHaveAttribute("data-view", "back");
        await expect(surface.locator(".ds-hoodie-outline")).toHaveCount(0);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
      },
    );
});

test("glass, motion and dedicated paintings follow quality without changing the registered layer", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  const hit = page.locator(".ds-object-hit");
  const transform = await hit.getAttribute("data-transform");
  const canvas = await page.locator(".ds-artwork-render canvas").elementHandle();
  const panel = page.locator(".ds-library-host");
  for (const [quality, blur, theme, asset] of [
    ["high", "blur(18px)", "dark", "canvas-charcoal"],
    ["balanced", "blur(6px)", "light", "canvas-light"],
    ["low", "none", "main", "canvas-petrol"],
  ] as const) {
    await openStudioSettings(page);
    await page.locator("[name=ds-performance][value=" + quality + "]").check();
    await confirmStudioSettings(page);
    await setStudioTheme(page, theme);
    const bg = page.locator(".ds-environment:not([data-incoming])");
    await expect(bg).toHaveAttribute("src", new RegExp(asset + "\\.webp$"));
    await expect(page.locator(".ds-environment")).toHaveCount(1);
    await expect(bg).toHaveCSS("opacity", "1");
    await expect(bg).toHaveCSS("filter", "none");
    await expect(panel).toHaveCSS("backdrop-filter", blur);
    const pulse = await page
      .locator(".ds-steps li[aria-current] > span")
      .first()
      .evaluate((el) => getComputedStyle(el, "::after").animationName);
    expect(pulse).toBe(quality === "low" ? "none" : "ds-stage-pulse");
    await expect(hit).toHaveAttribute("data-transform", transform!);
    expect(
      await canvas!.evaluate((el) => el === document.querySelector(".ds-artwork-render canvas")),
    ).toBe(true);
  }
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
});

test("focus mode and Escape restore the zoom, object, panel and unsent draft", async ({ page }) => {
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await openTool(page, "text");
  const draft = page.locator(".ds-text-library textarea");
  await draft.fill("ONYX دمشق");
  const layer = page.locator(".ds-object-hit[aria-pressed=true]");
  const transform = await layer.getAttribute("data-transform");
  const viewport = page.locator(".ds-viewport");
  await page.locator('.ds-zoom button[aria-label="Zoom in"]').click();
  const zoom = await viewport.getAttribute("data-zoom");
  expect(Number(zoom)).toBeGreaterThan(100);
  const panel = page.locator(".ds-library-host");
  const before = await panel.boundingBox();
  const toggle = page.locator("#ds-fullscreen");
  for (const escape of [true, false]) {
    await toggle.click();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "true");
    await expect(viewport).toHaveAttribute("data-zoom", "100");
    await expect(page.locator(".ds-context-toolbar")).toBeInViewport();
    await expect(toggle).toBeInViewport();
    if (escape) await page.keyboard.press("Escape");
    else await toggle.click();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "false");
    await expect(viewport).toHaveAttribute("data-zoom", zoom!);
    await expect(draft).toHaveValue("ONYX دمشق");
    await expect(layer).toHaveAttribute("data-transform", transform!);
    await expect.poll(() => panel.boundingBox()).toEqual(before);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  }
});

test("a background warning waits for Arrange and pauses its timer on interaction", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await openStudioSettings(page);
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent("onyx-studio-notice", {
        detail: { tone: "warning", text: "Recovery available", action: "View saved designs" },
      }),
    ),
  );
  const card = page.locator(".ds-project-notice");
  await expect(card).toHaveCount(0);
  await confirmStudioSettings(page);
  await expect(card).toHaveText(/Recovery available/);
  await card.hover();
  const timer = card.locator(".ds-notice-timer");
  await expect(timer).toHaveCSS("animation-play-state", "paused");
  await card.getByRole("button").last().focus();
  await page.mouse.move(0, 0);
  await expect(timer).toHaveCSS("animation-play-state", "paused");
  await page.locator("#ds-arrange-workspace").focus();
  await expect(timer).toHaveCSS("animation-play-state", "running");
  await card.getByRole("button").last().click();
  await expect(card).toHaveCount(0);
});

test("reversing a theme choice keeps the previous painting and reuses decoded assets", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  const painted = page.locator(".ds-environment:not([data-incoming])");
  const original = await painted.elementHandle();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/canvas-charcoal.webp", async (route) => {
    await gate;
    await route.continue();
  });
  await setStudioTheme(page, "dark");
  await expect(page.locator(".ds-environment-dark")).toHaveAttribute("data-incoming", "pending");
  await expect(painted).toHaveCSS("opacity", "1");
  await setStudioTheme(page, "main");
  release();
  await expect(page.locator(".ds-environment")).toHaveCount(1);
  await setStudioTheme(page, "light");
  await expect(painted).toHaveAttribute("src", /canvas-light/);
  await setStudioTheme(page, "main");
  await expect(painted).toHaveAttribute("src", /canvas-petrol/);
  expect(await original!.evaluate((el) => el === document.querySelector(".ds-environment"))).toBe(
    true,
  );
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
});
