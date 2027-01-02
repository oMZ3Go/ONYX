import { openTool, switchLanguage, showLayers } from "./studio-panels";
import {
  selectMobileTab,
  setStudioView,
  toggleStudioSetting,
  clickExposedWorkspace,
  setStudioTheme,
} from "./studio-controls";
import { mkdir } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import { fixtureStudioCatalog } from "../src/modules/design-studio/catalog/fixtures";
import { gridSpacing } from "../src/modules/design-studio/grid";

const dictionaries = { en, ar };
const captures = ".cache/phase-03/motion";
async function ready(page: Page) {
  await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
  await studioImagesReady(page, ".ds-page img");
  await expect(page.locator(".ds-viewport")).toHaveAttribute("data-max-zoom", /\d+/);
}
async function contained(page: Page) {
  // Geometry/source assertions describe the settled view. The separate frame
  // regressions inspect both live groups while the local crossfade is running.
  await expect(page.locator(".ds-garments-exit")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const element = document.querySelector<HTMLElement>(".ds-viewport")!;
        const viewport = element.getBoundingClientRect();
        const boxes = [...document.querySelectorAll(".ds-garment")].map((image) =>
          image.getBoundingClientRect(),
        );
        // Fit still contains every garment. Inspection zoom intentionally clips
        // content; assert visibility and clipping at the workspace perimeter.
        if (
          Number(element.dataset.zoom) <= 100 &&
          Number(element.dataset.panX) === 0 &&
          Number(element.dataset.panY) === 0
        )
          return boxes.every(
            (b) =>
              b.width > 0 &&
              b.height > 0 &&
              b.left >= viewport.left - 1 &&
              b.right <= viewport.right + 1 &&
              b.top >= viewport.top - 1 &&
              b.bottom <= viewport.bottom + 1,
          );
        return (
          getComputedStyle(element).overflow === "visible" &&
          getComputedStyle(document.querySelector(".ds-layout")!).overflow === "visible" &&
          getComputedStyle(document.querySelector(".ds-page")!).overflow === "clip" &&
          boxes.some(
            (b) =>
              b.right > viewport.left &&
              b.left < viewport.right &&
              b.bottom > viewport.top &&
              b.top < viewport.bottom,
          )
        );
      }),
    )
    .toBe(true);
  const geometry = await page.evaluate(() => {
    const v = document.querySelector(".ds-viewport")!;
    const footer = document.querySelector(".ds-workflow")?.getBoundingClientRect();
    return {
      x: document.documentElement.scrollWidth - innerWidth,
      y: document.documentElement.scrollHeight - innerHeight,
      vx: v.scrollWidth - v.clientWidth,
      vy: v.scrollHeight - v.clientHeight,
      bottom: footer?.bottom ?? 0,
      height: innerHeight,
      footerTop: footer?.top ?? 0,
    };
  });
  await expect(page.locator(".ds-layout")).toHaveCSS("overflow", "visible");
  await expect(page.locator(".ds-page")).toHaveCSS("overflow", "clip");
  for (const value of [geometry.x, geometry.y]) expect(value).toBeLessThanOrEqual(1);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.height + 1);
  if (await page.locator(".ds-workflow").isVisible()) expect(geometry.footerTop).toBeGreaterThan(0);
  await expect(page.locator(".ds-canvas-bottom")).toBeInViewport({ ratio: 1 });
  if (await page.locator(".ds-workflow").isVisible())
    await expect(page.locator(".ds-workflow-actions")).toBeInViewport({ ratio: 1 });
}
async function capture(page: Page, name: string) {
  await ready(page);
  // Finishing CSS animations during a live native snapshot can capture the
  // temporarily hidden source. Wait for the real transition to finish first.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
  await mkdir(captures, { recursive: true });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.screenshot({
    path: `${captures}/${name}.png`,
    fullPage: true,
    animations: "allow",
  });
}
async function limit(page: Page, name: string) {
  const tools = page.locator("#ds-tools-menu");
  const compact = await tools.isVisible();
  if (compact) await tools.click();
  const button = page.getByRole(compact ? "menuitem" : "button", { name, exact: true });
  for (let i = 0; i < 30 && (await button.isEnabled()); i++) await button.click();
  await expect(button).toBeDisabled();
  if (compact) await page.keyboard.press("Escape");
  await contained(page);
}
async function readablePalette(page: Page, switchingTo?: "light" | "dark") {
  // Conservative backdrops for translucent surfaces: white beneath dark UI,
  // black beneath light UI. This checks the computed text palette, not image pixels.
  const ratios = await page.evaluate(async (switchingTo) => {
    const root = document.querySelector<HTMLElement>(".ds-page")!;
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    ctx.canvas.width = ctx.canvas.height = 1;
    const cache = new Map<string, number[]>();
    const rgba = (color: string) => {
      if (!cache.has(color)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        cache.set(color, Array.from(ctx.getImageData(0, 0, 1, 1).data));
      }
      return cache.get(color)!;
    };
    const luminance = (color: number[]) =>
      color
        .slice(0, 3)
        .map((channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const palette = () => {
      const base = root.dataset.theme === "light" ? [0, 0, 0] : [255, 255, 255];
      return [
        ".ds-library-host h2",
        ".ds-tool-trigger",
        ".ds-inspector-host h2",
        ".ds-layers .ds-empty p",
        ".ds-workflow-product p",
        ".ds-continue",
      ].map((selector) => {
        const element = root.querySelector<HTMLElement>(selector)!;
        const ancestors: HTMLElement[] = [];
        for (
          let current: HTMLElement | null = element;
          current && current !== root;
          current = current.parentElement
        )
          ancestors.unshift(current);
        let bg = base;
        for (const ancestor of ancestors) {
          const style = getComputedStyle(ancestor);
          const gradient = style.backgroundImage.match(
            /(?:rgba?|color|oklab|oklch|lab|lch)\([^)]+\)/,
          )?.[0];
          const value = rgba(gradient ?? style.backgroundColor);
          const alpha = value[3]! / 255;
          bg = bg.map((c, i) => value[i]! * alpha + c * (1 - alpha));
        }
        const foreground = luminance(rgba(getComputedStyle(element).color));
        const background = luminance(bg);
        return {
          selector,
          ratio:
            (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
        };
      });
    };
    if (!switchingTo) return palette();
    while (root.dataset.theme !== switchingTo) await new Promise(requestAnimationFrame);
    const minima = palette();
    // Include the actual switch frames, even when the browser is under load.
    const end = performance.now() + 300;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      palette().forEach(({ ratio }, i) => {
        minima[i]!.ratio = Math.min(minima[i]!.ratio, ratio);
      });
    }
    return minima;
  }, switchingTo);
  for (const { selector, ratio } of ratios) expect(ratio, selector).toBeGreaterThanOrEqual(4.5);
}

async function readableHeader(page: Page) {
  // Sample the browser's real blended header including the painting and gradient.
  const background = await page.screenshot({
    scale: "css",
    style: ".ds-header > * { visibility: hidden !important }",
    clip: {
      x: 0,
      y: 0,
      width: page.viewportSize()!.width,
      height: Math.ceil((await page.locator(".ds-header").boundingBox())!.height),
    },
  });
  const ratios = await page.evaluate(async (png) => {
    const root = document.querySelector<HTMLElement>(".ds-page")!;
    const canvas = document.createElement("canvas");
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const ctx = canvas.getContext("2d")!;
    const image = new Image();
    image.src = "data:image/png;base64," + png;
    await image.decode();
    ctx.drawImage(image, 0, 0);
    const luminance = (rgb: number[]) =>
      rgb
        .map((c) => {
          const v = c / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    return [".ds-save-status", ".ds-brand h1"].map((selector) => {
      const el = root.querySelector(selector)!;
      const b = el.getBoundingClientRect();
      const fg = luminance(
        getComputedStyle(el)
          .color.match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number),
      );
      const pixels = ctx.getImageData(
        Math.floor(b.x),
        Math.floor(b.y),
        Math.ceil(b.width),
        Math.ceil(b.height),
      ).data;
      let ratio = 21;
      for (let i = 0; i < pixels.length; i += 4) {
        const bg = luminance([pixels[i]!, pixels[i + 1]!, pixels[i + 2]!]);
        ratio = Math.min(ratio, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05));
      }
      return { selector, ratio };
    });
  }, background.toString("base64"));
  for (const { selector, ratio } of ratios) expect(ratio, selector).toBeGreaterThanOrEqual(4.5);
}
for (const locale of ["ar", "en"] as const) {
  const copy = dictionaries[locale].designStudio;
  test(`${locale}: full-page themes, grid, bounded centered zoom and fit`, async ({ page }) => {
    await page.goto(`/${locale}/design-studio`);
    await ready(page);
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    const garment = page.locator(".ds-garment img");
    await expect(garment).toHaveAttribute("src", /fleece-v2\/back-black\.svg$/);
    const grid = page.locator(".ds-position-grid");
    await expect(grid).toHaveAttribute("data-visible", "false");
    await setStudioView(page, "front");
    await ready(page);
    await expect(garment).toHaveAttribute("src", /fleece-v2\/front-black\.svg$/);
    await setStudioView(page, "both");
    await expect(garment).toHaveCount(2);
    const sources = await garment.evaluateAll((images) =>
      images.map((img) => img.getAttribute("src")),
    );
    const surfaceColors = () =>
      page.locator(".ds-panel-host, .ds-workflow, .ds-header").evaluateAll((elements) =>
        elements.map((el) => ({
          color: getComputedStyle(el).color,
          bg: el.classList.contains("ds-header")
            ? getComputedStyle(el, "::before").backgroundImage
            : getComputedStyle(el).backgroundColor,
        })),
      );
    const dark = await surfaceColors();
    await readablePalette(page);
    await expect(page.locator(".ds-header")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect(
      await page
        .locator(".ds-header")
        .evaluate((el) => getComputedStyle(el, "::before").backgroundImage),
    ).toContain("linear-gradient");
    await expect(page.locator(".ds-header")).toHaveCSS("backdrop-filter", "none");
    await Promise.all([readablePalette(page, "light"), setStudioTheme(page, "light")]);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", "light");
    await expect(page.locator(".ds-environment-light")).toHaveCSS("opacity", "1");
    const light = await surfaceColors();
    await readablePalette(page);
    expect(
      light.every(
        (entry, index) => entry.color !== dark[index]!.color && entry.bg !== dark[index]!.bg,
      ),
    ).toBe(true);
    expect(
      await garment.evaluateAll((images) => images.map((img) => img.getAttribute("src"))),
    ).toEqual(sources);
    await toggleStudioSetting(page, "grid");
    await expect(grid).toHaveAttribute("data-visible", "true");
    await expect(page.locator(".ds-position-grid")).toHaveCSS("pointer-events", "none");
    await expect(page.locator(".ds-position-grid")).toHaveCSS("opacity", "1");
    const before = await page.locator(".ds-zoom-content").boundingBox();
    await limit(page, copy.workspace.zoomIn);
    const after = await page.locator(".ds-zoom-content").boundingBox();
    const viewport = (await page.locator(".ds-viewport").boundingBox())!;
    expect(after!.width).toBeGreaterThan(before!.width);
    expect(after!.x + after!.width / 2).toBeCloseTo(before!.x + before!.width / 2, 0);
    expect(after!.y + after!.height / 2).toBeCloseTo(before!.y + before!.height / 2, 0);
    expect(after!.x + after!.width / 2).toBeCloseTo(viewport.x + viewport.width / 2, 0);
    expect(after!.y + after!.height / 2).toBeCloseTo(viewport.y + viewport.height / 2, 0);
    const zoom = Number(await page.locator(".ds-viewport").getAttribute("data-zoom"));
    const gridSize = await page
      .locator(".ds-position-grid")
      .evaluate((el) => parseFloat(getComputedStyle(el).backgroundSize));
    expect(gridSize).toBeCloseTo(gridSpacing(zoom));
    expect(gridSize).toBeGreaterThanOrEqual(20);
    expect(gridSize).toBeLessThan(40);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect
      .poll(async () =>
        page
          .locator(".ds-viewport")
          .evaluate(
            (el) =>
              Number(el.getAttribute("data-zoom")) <= Number(el.getAttribute("data-max-zoom")),
          ),
      )
      .toBe(true);
    await contained(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: copy.workspace.fit, exact: true }).click();
    await expect(page.locator(".ds-zoom output")).toHaveText("100%");
    await expect
      .poll(async () => (await page.locator(".ds-zoom-content").boundingBox())!.width)
      .toBeCloseTo(before!.width, 0);
    await limit(page, copy.workspace.zoomOut);
    await page.getByRole("button", { name: copy.workspace.fit, exact: true }).click();
    await toggleStudioSetting(page, "grid");
    await expect(page.locator(".ds-position-grid")).toHaveCSS("opacity", "0");
    for (const img of await garment.all()) {
      const bounds = await img.boundingBox();
      expect(bounds!.width / bounds!.height).toBeCloseTo(2, 1);
      await expect(img).toHaveCSS("filter", "none");
    }
    await expect(page.locator(".ds-save-status")).toHaveText(copy.notSaved);
    await expect(page.locator(".ds-layers")).toContainText("(0)");
    await contained(page);
  });

  test(`${locale}: exclusive library, catalog integrity and honest unavailable actions`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/design-studio`);
    await openTool(page, "garment");
    await expect(page.locator("[data-hoodie-color]")).toHaveCount(3);
    await page.locator('[data-hoodie-color="black"]').click();
    await expect(page.locator('[data-hoodie-color][aria-pressed="true"]')).toHaveAttribute(
      "data-hoodie-color",
      "black",
    );
    await openTool(page, "artwork");
    await expect(page.locator(".ds-artwork")).toHaveCount(fixtureStudioCatalog.artworks.length);
    const dragon = fixtureStudioCatalog.artworks.find((art) => art.id.includes("dragon"))!;
    await page
      .getByRole("button", { name: `${copy.library.inspect}: ${dragon.name[locale]}`, exact: true })
      .click();
    await expect(page.locator(".ds-artwork-detail")).toContainText(copy.properties.provisional);
    await expect(page.locator(".ds-artwork-detail")).toContainText("1122 × 1402 px");
    await expect(
      page.getByRole("button", { name: copy.properties.add, exact: true }),
    ).toBeEnabled();
    await showLayers(page);
    // Inspection remains non-mutating; placement is now an explicit M2 action.
    await expect(page.locator(".ds-layers")).toContainText("(0)");
    const category = locale === "ar" ? "مجردة" : "Abstract";
    const picker = page.locator("#ds-category-picker");
    if (await picker.isVisible()) {
      await picker.click();
      await page.getByRole("menuitemradio", { name: category, exact: true }).click();
    } else await page.getByRole("button", { name: category, exact: true }).click();
    await expect(page.locator(".ds-library-content")).toContainText(copy.library.empty);
    const panelBefore = await page.locator("#ds-library-panel").boundingBox();
    for (const section of ["text", "upload", "shapes", "saved"] as const) {
      await openTool(page, section);
      await expect(page.locator(".ds-library-host .ds-panel-back")).toHaveCount(1);
      await expect(page.locator(`#ds-tool-content-${section}`)).toBeVisible();
      for (const closed of await page.locator('.ds-tool-content[aria-hidden="true"]').all()) {
        await expect(closed).toBeHidden();
        await expect(closed).toHaveAttribute("inert", "");
      }
      await expect(page.locator(".ds-tool-content:visible")).toHaveCount(1);
      if (section === "upload")
        await expect(page.locator(".ds-tool-content:visible input[type=file]")).toHaveCount(1);
      else if (section === "text")
        await expect(page.locator(".ds-tool-content:visible .ds-text-add")).toBeEnabled();
      else if (section === "shapes") {
        await page.locator('.ds-tool-content:visible [data-vector-id="rectangle"]').click();
        await expect(page.locator(".ds-tool-content:visible .ds-vector-add")).toBeEnabled();
      } else {
        await expect(page.locator(".ds-tool-content:visible .ds-project-empty")).toBeVisible();
        await expect(page.locator(".ds-tool-content:visible .ds-project-primary")).toBeEnabled();
      }
      await expect.poll(() => page.locator("#ds-library-panel").boundingBox()).toEqual(panelBefore);
      await contained(page);
    }
    await openTool(page, "artwork");
    await expect(
      page.locator(
        ".ds-category-tabs button[aria-pressed=true]:visible, #ds-category-picker:visible",
      ),
    ).toHaveText(category);
    for (const name of [copy.workspace.undo, copy.workspace.redo])
      await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
    await expect(
      page.getByRole("button", { name: copy.workflow.continue, exact: true }),
    ).toBeEnabled();
    await expect(page.locator(".ds-save")).toBeEnabled();
    await expect(page.locator(".ds-workflow")).toContainText(copy.workflow.priceUnavailable);
    await expect(page.locator(".ds-save-status")).toHaveText(copy.notSaved);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([
      "onyx-studio-desktop-v3",
    ]);
  });

  // Each case resizes the live Studio from the preceding viewport. Keeping the
  // captures per size also bounds trace memory for the two locales and themes.
  // 1800×1125 and 1152×720 exercise the CSS space of 1440×900 at 80% and 125%.
  const sizes = [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1280, 600],
    [1440, 900],
    [1920, 1080],
    [1024, 576],
    [1800, 1125],
    [1152, 720],
  ] as const;
  for (const [index, [width, height]] of sizes.entries()) {
    test(`${locale}: viewport matrix ${width}×${height}, both modes and visual captures`, async ({
      page,
    }) => {
      test.setTimeout(90000);
      const [previousWidth, previousHeight] = sizes[index - 1] ?? [1440, 1000];
      await page.setViewportSize({ width: previousWidth, height: previousHeight });
      await page.goto(`/${locale}/design-studio`);
      await ready(page);
      await page.setViewportSize({ width, height });
      await ready(page);
      for (const theme of ["dark", "light"] as const) {
        await setStudioTheme(page, theme);
        await expect(page.locator(`.ds-environment-${theme}`)).toHaveCSS("opacity", "1");
        await setStudioView(page, theme === "dark" ? "back" : "front");
        await contained(page);
        await readableHeader(page);
        expect(
          (await page.locator(".ds-garment img").boundingBox())!.height,
        ).toBeGreaterThanOrEqual(64);
        await capture(page, `${locale}-${theme}-${width}x${height}`);
        await setStudioView(page, "both");
        await limit(page, copy.workspace.zoomIn);
        await page.getByRole("button", { name: copy.workspace.fit, exact: true }).click();
        const toggleGrid = async () => {
          if (width < 1000) {
            await page.locator("#ds-tools-menu").click();
            await page.locator("#ds-tools-menu-menu [data-item=grid]").click();
            await page.keyboard.press("Escape");
          } else await toggleStudioSetting(page, "grid");
        };
        await toggleGrid();
        await capture(page, `${locale}-${theme}-both-grid-${width}x${height}`);
        await toggleGrid();
      }
      if (width! < 1000) {
        await setStudioView(page, "back");
        await selectMobileTab(page, "text");
        await expect(page.locator("#ds-sheet-heading")).toBeFocused();
        await expect(page.locator("#ds-mobile-tools")).toHaveAttribute("open", "");
        await contained(page);
        expect(
          (await page.locator(".ds-garment img").boundingBox())!.height,
        ).toBeGreaterThanOrEqual(64);
        const sheet = await page.locator("dialog[open]").boundingBox();
        const preview = await page.locator(".ds-viewport").boundingBox();
        expect(
          preview!.y + preview!.height <= sheet!.y || preview!.x + preview!.width <= sheet!.x,
        ).toBe(true);
        await expect(page.locator("dialog[open]")).toHaveAttribute("aria-modal", "false");
        await capture(page, `${locale}-light-text-${width}x${height}`);
        await page.keyboard.press("Tab");
        expect(
          await page.locator("dialog[open]").evaluate((el) => el.contains(document.activeElement)),
        ).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.locator("#ds-toggle-library")).toBeFocused();
        await expect(page.locator(".ds-library-host")).toBeHidden();
        await selectMobileTab(page, "artwork");
        const artwork = page.locator(".ds-artwork").first();
        await artwork.click();
        const dialog = page.locator(".ds-image-preview:modal");
        await expect(dialog.locator(".ds-preview-close")).toBeFocused();
        await expect(dialog.locator(".ds-preview-image")).toBeVisible();
        await dialog.locator(".ds-preview-back").click();
        await expect(artwork).toBeFocused();
        await expect(page.locator(".ds-library-host")).toBeVisible();
        await page
          .locator("#ds-mobile-tools")
          .getByRole("button", { name: copy.closePanel })
          .click();
        await expect(page.locator("#ds-toggle-library")).toBeFocused();
      } else {
        await openTool(page, "text");
        await contained(page);
        await capture(page, `${locale}-light-text-${width}x${height}`);
        await openTool(page, "artwork");
      }
      await contained(page);
      for (const selector of [
        "#ds-view-menu",
        ".ds-appearance-toggle",
        ".ds-zoom button, .ds-mobile-commands > button",
      ]) {
        for (const button of await page.locator(selector).all()) {
          const b = await button.boundingBox();
          expect(b!.width).toBeGreaterThanOrEqual(43);
          expect(b!.height).toBeGreaterThanOrEqual(43);
        }
      }
    });
  }

  test(`${locale}: section-scroll entry, localized studio route and centered home link`, async ({
    page,
  }) => {
    await page.goto(`/${locale}`);
    for (const selector of [".header-cta", ".hero-cta"])
      await expect(page.locator(selector)).toHaveAttribute("href", "#design-studio");
    await page.locator(".header-cta").click();
    await expect(page).toHaveURL(new RegExp(`/${locale}#design-studio$`));
    await expect(page.locator("#studio-title")).toBeInViewport();
    // A cold Studio route loads its editor chunks before the App Router commits
    // history. Await the actual route change within this journey's test budget.
    await Promise.all([
      page.waitForURL(new RegExp(`/${locale}/design-studio$`), { waitUntil: "commit" }),
      page.locator(".studio-cta").click(),
    ]);
    const home = page.getByRole("link", { name: copy.backHome, exact: true });
    await expect(home).toHaveAttribute("href", `/${locale}`);
    const group = page.locator(".ds-header-workspace");
    await expect(group.getByRole("link", { name: copy.backHome })).toHaveCount(1);
    await expect(group.getByRole("button", { name: copy.arrangement.title })).toHaveCount(1);
    const box = await group.boundingBox();
    expect(box!.x + box!.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
    const other = locale === "ar" ? "en" : "ar";
    await Promise.all([
      page.waitForURL(new RegExp(`/${other}/design-studio$`), { waitUntil: "commit" }),
      switchLanguage(page),
    ]);
    await Promise.all([
      page.waitForURL(new RegExp(`/${other}$`), { waitUntil: "commit" }),
      page
        .getByRole("link", { name: dictionaries[other].designStudio.backHome, exact: true })
        .click(),
    ]);
    await expect(page.locator(".studio-scene")).toHaveCount(1);
  });
}

test("studio keyboard focus and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  const trigger = page.locator("#ds-view-menu");
  await trigger.press("Space");
  const front = page.getByRole("menuitemradio", { name: "Front", exact: true });
  await expect(front).toBeFocused();
  await page.keyboard.press("Space");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "front");
  await page.locator("#ds-tool-text").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#ds-tool-content-text")).toBeVisible();
  expect(
    await page.locator(".ds-page").evaluate((root) => root.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: theme preference survives locale navigation, reload and history without saving`, async ({
    page,
    context,
  }) => {
    const copy = dictionaries[locale].designStudio;
    const other = locale === "en" ? "ar" : "en";
    await page.goto(`/${locale}/design-studio`);
    for (const theme of ["light", "dark", "main"] as const) {
      await setStudioTheme(page, theme);
      await expect(page.locator(".ds-appearance-toggle")).toHaveCount(1);
      await expect(page.locator(".ds-appearance-toggle")).toHaveAccessibleName(
        copy.navigation.appearance + " · " + copy.navigation[theme],
      );
      await switchLanguage(page);
      await expect(page).toHaveURL(new RegExp(`/${other}/design-studio$`));
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", theme);
      // First server paint already has the preference (no client-only correction).
      const response = await context.request.get(`/${other}/design-studio`);
      expect(await response.text()).toContain(`data-theme="${theme}"`);
      await page.reload();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", theme);
      await expect(page.locator(".ds-appearance-toggle")).toHaveAccessibleName(
        dictionaries[other].designStudio.navigation.appearance +
          " · " +
          dictionaries[other].designStudio.navigation[theme],
      );
      await expect(page.locator(".ds-save-status")).toHaveText(
        dictionaries[other].designStudio.notSaved,
      );
      await page.goBack();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", theme);
    }
  });

  test(`${locale}: rapid garment switching settles on the real view and preserves zoom`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/design-studio`);
    await ready(page);
    await page
      .getByRole("button", {
        name: dictionaries[locale].designStudio.workspace.zoomOut,
        exact: true,
      })
      .click();
    const zoom = await page.locator(".ds-zoom output").textContent();
    for (const final of ["front", "back", "both"] as const) {
      await page.evaluate(async (last) => {
        const buttons = [
          ...document.querySelectorAll<HTMLButtonElement>(
            "#ds-view-menu-menu [role=menuitemradio]",
          ),
        ];
        for (const index of [0, 1, 2, 1, 0, 2, 1, ["front", "back", "both"].indexOf(last)]) {
          document.querySelector<HTMLButtonElement>("#ds-view-menu")!.click();
          buttons[index]!.click();
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
      }, final);
      await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", final);
      await page.locator("#ds-view-menu").click();
      const active = page.locator('#ds-view-menu-menu [aria-checked="true"]');
      await expect(active).toHaveCount(1);
      await expect(active).toHaveAttribute("data-item", final);
      await expect(active).toHaveAccessibleName(dictionaries[locale].designStudio.workspace[final]);
      await expect(active.locator(".ds-menu-check")).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter(
                  (a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity,
                ).length,
          ),
        )
        .toBe(0);
      await expect(page.locator(".ds-garment img")).toHaveCount(final === "both" ? 2 : 1);
      if (final !== "both")
        await expect(page.locator(".ds-garment img")).toHaveAttribute(
          "src",
          new RegExp(`fleece-v2/${final}-black\\.svg$`),
        );
      await expect(page.locator(".ds-zoom output")).toHaveText(zoom!);
      await contained(page);
    }
  });

  test(`${locale}: mobile tools keep the hoodie and controls reachable with one-tap replacement`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    const copy = dictionaries[locale].designStudio;
    for (const tab of ["upload", "text", "upload"] as const) await selectMobileTab(page, tab);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await setStudioView(page, "front");
    // Click the changing SVG itself: its old node detaches during React's handler.
    // The outside-dismiss listener must still recognize the original button path.
    for (const theme of ["light", "dark", "light"] as const) {
      await page.locator(".ds-appearance-toggle svg").click();
      await page.locator("#ds-appearance-menu [data-item=" + theme + "]").click();
      await expect(page.locator(".ds-page")).toHaveAttribute("data-theme", theme);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-open", "true");
      await expect(page.locator(".ds-sheet-pin")).toHaveAttribute("aria-pressed", "false");
    }
    await page.locator("#ds-tools-menu").click();
    await page.locator("#ds-tools-menu-menu [data-item=grid]").click();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await ready(page);
    await expect(page.locator(".ds-garment img")).toHaveAttribute(
      "src",
      /fleece-v2\/front-black\.svg$/,
    );
    await selectMobileTab(page, "layers");
    await expect(page.locator(".ds-layers")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#ds-toggle-inspector")).toBeFocused();
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-sheet-pin").click();
    await clickExposedWorkspace(page);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await page.locator("dialog[open]").getByRole("button", { name: copy.closePanel }).click();
    await expect(page.locator("#ds-toggle-library")).toBeFocused();
    await contained(page);
    const title = await page.locator(".ds-brand h1").boundingBox();
    const status = await page.locator(".ds-save-status").boundingBox();
    expect(locale === "en" ? title!.x : title!.x + title!.width).toBeCloseTo(
      locale === "en" ? status!.x : status!.x + status!.width,
      0,
    );
    const footerButtons = await page.locator(".ds-workflow").evaluate((footer) =>
      [".ds-save", ".ds-continue"].map((selector) => {
        const { y, height } = footer.querySelector(selector)!.getBoundingClientRect();
        return { y, height };
      }),
    );
    expect(footerButtons[0]).toEqual(footerButtons[1]);
    await expect(page.locator(".ds-save")).toBeEnabled();
    await expect(page.locator(".ds-continue")).toBeEnabled();
    await expect(page.locator(".ds-continue")).toHaveAccessibleDescription(copy.workflow.review);
    expect((await page.locator("#ds-workflow-note").boundingBox())!.height).toBeLessThanOrEqual(1);
  });
}

test("studio logo reuses the landing paint and keyboard focus behavior", async ({ page }) => {
  await page.goto("/en/design-studio");
  const logo = page.locator(".ds-brand .brand-logo");
  await expect(logo).toHaveAttribute("href", "/en");
  await logo.hover();
  await expect
    .poll(() =>
      logo.evaluate((el) =>
        el.getAnimations({ subtree: true }).some((a) => a.effect?.getTiming().duration === 1100),
      ),
    )
    .toBe(true);
  await page.mouse.move(500, 500);
  await page.keyboard.press("Tab");
  await logo.focus();
  await expect(logo).toBeFocused();
  await expect(logo).toHaveCSS("outline-style", "solid");
  await expect
    .poll(() =>
      logo.evaluate((el) =>
        el.getAnimations({ subtree: true }).some((a) => a.effect?.getTiming().duration === 1100),
      ),
    )
    .toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(() => logo.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
});

test("reduced-motion entry and back/forward navigation remain usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en#design-studio");
  await page.locator(".studio-cta").click();
  await expect(page).toHaveURL(/\/en\/design-studio$/);
  await ready(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
  await page.goBack();
  await expect(page.locator(".studio-cta")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".ds-viewport")).toBeVisible();
  await setStudioView(page, "front");
  await expect(page.locator(".ds-garment img")).toHaveAttribute(
    "src",
    /fleece-v2\/front-black\.svg$/,
  );
  await contained(page);
});
