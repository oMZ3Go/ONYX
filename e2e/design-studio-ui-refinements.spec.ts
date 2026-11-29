import sharp from "sharp";
import { createHash } from "node:crypto";
import { test, expect, type Page } from "./browser-test";
import { setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

async function studio(page: Page, locale: "ar" | "en", width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/" + locale + "/design-studio");
  await expect(page.locator(".ds-viewport")).toHaveAttribute("data-max-zoom", /\d+/);
  await setStudioTheme(page, locale === "en" ? "light" : "dark");
}

async function originalPng() {
  // Transparent corner, semitransparent middle and fully opaque right edge.
  const w = 93,
    h = 45,
    pixels = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    pixels[i * 4] = 160;
    pixels[i * 4 + 1] = x;
    pixels[i * 4 + 2] = 74;
    pixels[i * 4 + 3] = x < 9 ? 0 : x < 45 ? 128 : 255;
  }
  return {
    name: "نقشة - preview.png",
    mimeType: "image/png",
    buffer: await sharp(pixels, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toBuffer(),
  };
}

for (const locale of ["en", "ar"] as const) {
  const copy = { ar, en }[locale].designStudio;
  test(
    locale + " catalog preview inspects the full original before an explicit side placement",
    async ({ page }, info) => {
      await studio(page, locale);
      const shell = page.locator(".ds-page"),
        card = page.locator(".ds-library-card").nth(1),
        opener = card.locator(".ds-library-preview");
      const resize = page.locator('.ds-panel-resizer[aria-controls="ds-library-panel"]');
      for (const key of ["Home", "ArrowRight", "End", "Home"]) {
        await resize.press(key);
        const metrics = await card.evaluate((el) => {
          const button = el.querySelector(".ds-artwork")!.getBoundingClientRect(),
            image = el.querySelector(".ds-artwork-image")!.getBoundingClientRect();
          return {
            edges: [Math.abs(button.left - image.left), Math.abs(button.right - image.right)],
            fit: getComputedStyle(el.querySelector("img")!).objectFit,
          };
        });
        expect(Math.max(...metrics.edges)).toBeLessThanOrEqual(1);
        expect(metrics.fit).toBe("contain");
      }
      const side = page.locator(".ds-view-control button");
      await side.nth(0).click();
      await side.nth(2).click();
      const selected = await card.locator(".ds-artwork").getAttribute("aria-pressed");
      const name = await card.locator(".ds-library-artwork-name").innerText();
      await opener.focus();
      await opener.press("Enter");
      const viewer = page.locator(".ds-image-preview:modal");
      await expect(viewer).toHaveAccessibleName(name);
      await expect(viewer.locator(".ds-preview-close")).toBeFocused();
      const source = await viewer.locator("img").evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        return {
          src: new URL(image.currentSrc).pathname,
          w: image.naturalWidth,
          h: image.naturalHeight,
          sourceWidth: Number(image.getAttribute("width")),
          sourceHeight: Number(image.getAttribute("height")),
          fit: getComputedStyle(image).objectFit,
        };
      });
      expect(source.src).toBe("/images/landing/design-studio/prints/print-dragon.png");
      expect(source.w).toBeGreaterThan(1000);
      expect(source.w).toBe(source.sourceWidth);
      expect(source.h).toBe(source.sourceHeight);
      expect(source.fit).toBe("contain");
      await expect(shell).toHaveAttribute("data-undo-count", "0");
      await page.keyboard.press("Delete");
      await viewer.locator(".ds-preview-add").focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      expect(await viewer.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      await info.attach("catalog-preview", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.keyboard.press("Escape");
      await expect(viewer).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(card.locator(".ds-artwork")).toHaveAttribute("aria-pressed", selected!);
      await opener.click();
      await viewer.locator(".ds-preview-add").click();
      await expect(shell).toHaveAttribute("data-undo-count", "1");
      await expect(page.locator('[data-editor-side="front"] .ds-object-hit')).toHaveCount(1);
      await expect(page.locator('[data-editor-side="back"] .ds-object-hit')).toHaveCount(0);
    },
  );

  test(
    locale + " small-screen upload preview retains original bytes, alpha, focus and history",
    async ({ page }, info) => {
      const width = locale === "ar" ? 320 : 375;
      await studio(page, locale, width, locale === "ar" ? 568 : 812);
      await page.locator("#ds-toggle-library").click();
      await page.locator("#ds-tool-upload").click();
      const file = await originalPng();
      await page.locator(".ds-upload-library:visible input[type=file]").setInputFiles(file);
      const opener = page.locator(".ds-upload-preview:visible"),
        viewer = page.locator(".ds-image-preview:modal");
      await expect(opener).toBeVisible();
      const baseline = await page.evaluateHandle(() => {
        const created: string[] = [];
        const create = URL.createObjectURL;
        URL.createObjectURL = (...args) => {
          const url = create.apply(URL, args);
          created.push(url);
          return url;
        };
        return created;
      });
      const thumb = await opener.locator("img").getAttribute("src");
      await opener.click();
      await expect(viewer).toHaveAccessibleName(file.name);
      const data = await viewer.locator("img").evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        const bytes = await (await fetch(img.src)).arrayBuffer();
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (v) =>
          v.toString(16).padStart(2, "0"),
        ).join("");
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        return {
          src: img.src,
          hash,
          w: c.width,
          h: c.height,
          alpha: [0, 25, 70].map((x) => g.getImageData(x, 0, 1, 1).data[3]),
        };
      });
      expect(data.src).not.toBe(thumb);
      expect(data.src).toMatch(/^blob:/);
      expect(data).toMatchObject({
        w: 93,
        h: 45,
        hash: createHash("sha256").update(file.buffer).digest("hex"),
        alpha: [0, 128, 255],
      });
      await expect(viewer.locator("footer")).toContainText("PNG");
      const box = (await viewer.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
      await info.attach("mobile-upload-preview", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.keyboard.press("Escape");
      await expect(viewer).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(page.locator("#ds-mobile-tools")).toBeVisible();
      await opener.click();
      expect(await baseline.evaluate((urls) => urls.length)).toBe(0);
      await viewer.locator(".ds-preview-add").click();
      await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(1);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    },
  );

  test(
    locale + " toolbar hints and camera modes preserve document state and keyboard access",
    async ({ page }, info) => {
      await studio(page, locale, locale === "ar" ? 820 : 1440, locale === "ar" ? 1180 : 900);
      const select = page.locator(".ds-select-tool"),
        hand = page.locator(".ds-hand"),
        tip = page.getByRole("tooltip");
      await hand.hover();
      await expect(tip).toContainText(copy.hand);
      expect(await hand.getAttribute("aria-describedby")).toContain(await tip.getAttribute("id"));
      await expect(tip).toHaveCSS("pointer-events", "none");
      const bounds = (await tip.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      await hand.click();
      await expect(tip).toHaveCount(0);
      await expect(select).toHaveAttribute("aria-pressed", "false");
      await select.click();
      await expect(hand).toHaveAttribute("aria-pressed", "false");
      const fit = page.locator(".ds-camera-controls .ds-fit"),
        full = page.locator("#ds-fullscreen");
      await fit.focus();
      await page.keyboard.press("Tab");
      await expect(full).toBeFocused();
      await expect(full).toHaveAccessibleName(copy.fullscreen);
      await expect(tip).toHaveText(copy.fullscreen);
      await page.keyboard.press("Enter");
      await expect(full).toHaveAttribute("aria-pressed", "true");
      await expect(full).toHaveAccessibleName(copy.exitFullscreen);
      await page.locator(".ds-view-control button").first().click();
      await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "front");
      await full.hover();
      await expect(tip).toContainText("Escape");
      await info.attach("fullscreen-tools", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.keyboard.press("Escape");
      await expect(full).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    },
  );

  test(
    locale + " outline retains silhouette coordinates and native checkbox interactions",
    async ({ page }, info) => {
      await studio(page, locale);
      const checkbox = page.locator(".ds-outline-option input"),
        layers = page.locator(".ds-garments .ds-hoodie-outline");
      await expect(checkbox).toHaveAccessibleName(copy.seams.outline);
      await checkbox.focus();
      await checkbox.press("Space");
      await expect(checkbox).toBeChecked();
      await expect(checkbox).toHaveCSS("appearance", "none");
      await expect(checkbox).toHaveCSS("outline-width", "2px");
      await page.locator(".ds-view-control button").nth(2).click();
      await expect(layers).toHaveCount(2);
      const shapes = await layers
        .locator("path")
        .evaluateAll((els) => els.map((el) => el.getAttribute("d")));
      expect(shapes[0]).not.toBe(shapes[1]);
      const outline = layers.locator("path").first(),
        style = await outline.evaluate((el) => ({
          color: getComputedStyle(el).stroke,
          width: parseFloat(getComputedStyle(el).strokeWidth),
        }));
      expect(style.color).toBe(locale === "en" ? "rgb(24, 60, 73)" : "rgb(147, 203, 214)");
      expect(style.width).toBeCloseTo(locale === "en" ? 2.6 : 1.35);
      const stage = page.locator(".ds-stage");
      const painted = await sharp(await stage.screenshot())
        .removeAlpha()
        .raw()
        .toBuffer();
      await checkbox.uncheck();
      const clear = await sharp(await stage.screenshot())
        .removeAlpha()
        .raw()
        .toBuffer();
      await checkbox.check();
      expect(painted.length).toBe(clear.length);
      const linear = Array.from({ length: 256 }, (_, v) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      const lum = (buffer: Buffer, i: number) =>
        linear[buffer[i]!]! * 0.2126 +
        linear[buffer[i + 1]!]! * 0.7152 +
        linear[buffer[i + 2]!]! * 0.0722;
      const ratios: number[] = [];
      for (let i = 0; i < clear.length; i += 3) {
        const a = lum(clear, i),
          b = lum(painted, i);
        if (Math.abs(a - b) > 0.05) ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      expect(ratios.length).toBeGreaterThan(200);
      const strongestQuartile = ratios[Math.floor(ratios.length * 0.75)]!;
      expect(strongestQuartile).toBeGreaterThan(3);
      await info.attach("outline-contrast", {
        body: JSON.stringify({
          theme: locale === "en" ? "light" : "dark",
          stroke: style,
          measuredEdgePixels: ratios.length,
          strongestQuartile,
        }),
        contentType: "application/json",
      });
      await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
      expect(await outline.getAttribute("d")).toBe(shapes[0]);
      await info.attach("outline-and-checkbox", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.emulateMedia({ forcedColors: "active" });
      await expect(checkbox).toHaveCSS("appearance", "auto");
      await checkbox.press("Space");
      await expect(checkbox).not.toBeChecked();
      await expect(layers).toHaveCount(0);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
      await page.emulateMedia({ forcedColors: "none" });
      await checkbox.evaluate((input: HTMLInputElement) => {
        input.indeterminate = true;
      });
      await expect(checkbox).toBeChecked({ indeterminate: true });
      expect(await checkbox.evaluate((input) => getComputedStyle(input, "::before").height)).toBe(
        "2px",
      );
      await checkbox.evaluate((input: HTMLInputElement) => {
        input.indeterminate = false;
      });
      await page.locator(".ds-library-add").first().click();
      await page
        .locator(".ds-transform-controls")
        .getByRole("button", { name: copy.editor.lock, exact: true })
        .click();
      await expect(page.locator(".ds-seam-control input")).toBeDisabled();
      await expect(page.locator(".ds-seam-control input")).toHaveCSS("opacity", "0.48");
    },
  );
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(
    locale +
      " native Layers scrolling keeps mixed content, controls and footer on one surface across docks",
    async ({ page }, info) => {
      await studio(page, locale);
      const viewport = { width: 375, height: 812 },
        shell = page.locator(".ds-page");
      async function layerCoverage(count: number) {
        const panel = page.locator(".ds-panel-dialog .ds-layers:visible");
        const rows = panel.locator(".ds-editor-layer");
        await expect(rows).toHaveCount(count);
        const cover = () =>
          panel.evaluate((el) => {
            const surface = el.getBoundingClientRect();
            const children = [
              ...el.querySelectorAll(".ds-editor-layer, .ds-empty, .ds-layer-footnote"),
            ]
              .map((child) => child.getBoundingClientRect())
              .filter((r) => r.height);
            return children.every(
              (r) =>
                r.top >= surface.top - 1 &&
                r.bottom <= surface.bottom + 1 &&
                r.left >= surface.left - 1 &&
                r.right <= surface.right + 1,
            );
          });
        expect(await cover()).toBe(true);
        if (count > 1) {
          await rows.last().scrollIntoViewIfNeeded();
          expect(await cover()).toBe(true);
        }
      }
      const mobileLayers = async () => {
        await page.setViewportSize(viewport);
        await page.locator("#ds-toggle-layers").click();
        await expect(page.locator(".ds-panel-dialog .ds-layers")).toBeVisible();
      };
      await mobileLayers();
      await layerCoverage(0);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator(".ds-library-add:visible").first().click();
      await page.locator(".ds-seam-control input").check();
      await mobileLayers();
      await layerCoverage(1);
      await page.setViewportSize({ width: 1440, height: 900 });
      for (let i = 0; i < 5; i++)
        await page
          .locator(".ds-library-add:visible")
          .nth(i % 4)
          .click();
      await page.locator("#ds-tool-upload").click();
      await page
        .locator(".ds-upload-library:visible input[type=file]")
        .setInputFiles(await originalPng());
      await page.locator(".ds-upload-add:visible").click();
      await page.locator("#ds-tool-text").click();
      await page.locator(".ds-text-library textarea").fill("ONYX ألوان");
      await page.locator(".ds-text-add").click();
      await mobileLayers();
      const rows = page.locator(".ds-panel-dialog .ds-editor-layer");
      await rows.nth(1).locator(".ds-layer-button").nth(1).click();
      await expect(rows.nth(1)).toHaveAttribute("data-visible", "false");
      await rows.nth(2).locator(".ds-layer-button").first().click();
      await expect(rows.nth(2)).toHaveAttribute("data-locked", "true");
      await expect(rows.first().locator("input")).toBeChecked();
      await expect(rows).toHaveCount(8);
      await expect(rows.first()).toContainText("ONYX");
      for (const [index, dock] of (
        ["top", "bottom", "left", "right", "floating"] as const
      ).entries()) {
        await page.locator("#ds-arrange-workspace").click();
        await page.locator(".ds-panel-dock-options button").nth(index).click();
        await expect(shell).toHaveAttribute("data-panel-dock", dock);
        if ((await shell.getAttribute("data-panel-rail")) === "true")
          await page.locator("#ds-toggle-layers").click();
        await layerCoverage(8);
        if (dock === "bottom")
          await info.attach("mixed-layers-scrolled", {
            body: await page.screenshot(),
            contentType: "image/png",
          });
      }
      await expect(page.locator(".ds-panel-dialog")).toHaveAccessibleName(copy.properties.title);
      await expect(page.locator("#ds-toggle-layers")).toHaveAttribute("aria-pressed", "true");
    },
  );
}

test("floating panel preserves garment access and view controls after sizing, dragging and fullscreen", async ({
  page,
}, info) => {
  const checks: Array<Record<string, number | string | boolean[]>> = [];
  for (const [width, height, locale] of [
    [320, 568, "ar"],
    [390, 844, "en"],
    [768, 1024, "ar"],
    [844, 390, "en"],
    [700, 390, "ar"],
  ] as const) {
    await studio(page, locale, width, height);
    await page.locator("#ds-toggle-library").click();
    await page.locator("#ds-arrange-workspace").click();
    await page.locator(".ds-panel-dock-options button").last().click();
    const panel = page.locator("#ds-mobile-tools");
    await expect(panel).toHaveAttribute("data-floating", "true");
    if ((await page.locator(".ds-sheet-pin").getAttribute("aria-pressed")) === "false")
      await page.locator(".ds-sheet-pin").click();
    const controls = page.locator(".ds-view-control button");
    const measure = async (phase: string) => {
      const state = await panel.evaluate((sheet) => {
        const stage = document.querySelector(".ds-stage")!.getBoundingClientRect(),
          bounds = sheet.getBoundingClientRect();
        const buttons = [...document.querySelectorAll(".ds-view-control button")];
        const accessible = buttons.map((button) => {
          const r = button.getBoundingClientRect();
          return button.contains(
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
          );
        });
        return {
          stageTop: stage.top,
          stageBottom: stage.bottom,
          sheetTop: bounds.top,
          sheetBottom: bounds.bottom,
          stageLeft: stage.left,
          stageRight: stage.right,
          sheetLeft: bounds.left,
          sheetRight: bounds.right,
          accessible,
        };
      });
      if (height < width) {
        expect(state.sheetRight <= state.stageLeft || state.sheetLeft >= state.stageRight).toBe(
          true,
        );
      } else {
        expect(state.sheetTop).toBeGreaterThanOrEqual(state.stageTop);
        expect(state.sheetBottom).toBeLessThanOrEqual(state.stageBottom);
      }
      expect(state.accessible).toEqual([true, true, true]);
      checks.push({ width, height, locale, phase, ...state });
      return state.sheetTop;
    };
    const original = await measure("open");
    await controls.first().click();
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "front");
    const garmentSamples = await page
      .locator(".ds-garments img")
      .first()
      .evaluate((image) => {
        const r = image.getBoundingClientRect();
        let exposed = 0;
        for (let y = 1; y < 10; y++)
          for (let x = 1; x < 10; x++)
            if (
              document.elementFromPoint(
                r.left + (r.width * x) / 10,
                r.top + (r.height * y) / 10,
              ) === image
            )
              exposed++;
        return exposed;
      });
    expect(garmentSamples).toBeGreaterThanOrEqual(height < width ? 81 : 36);
    await page.locator("#ds-arrange-workspace").click();
    let previousHeight = 0;
    for (const [index, size] of (["compact", "medium", "expanded"] as const).entries()) {
      await page.locator(".ds-panel-height-presets button").nth(index).click();
      const current = (await panel.boundingBox())!.height;
      expect(current).toBeGreaterThan(previousHeight);
      await measure(size);
      previousHeight = current;
    }
    await page.locator(".ds-panel-height-presets button").first().click();
    await page.locator("#ds-arrange-workspace").click();
    const handle = page.locator(".ds-sheet-position"),
      box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 80, { steps: 5 });
    await page.mouse.up();
    const moved = await measure("dragged");
    expect(moved).toBeLessThan(original - 12);
    await page.locator("#ds-fullscreen").click();
    await expect(panel).toBeHidden();
    await controls.nth(2).click();
    await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "both");
    await page.keyboard.press("Escape");
    await expect(panel).toBeVisible();
    expect(await measure("restored")).toBeCloseTo(moved, 0);
    await handle.focus();
    for (let i = 0; i < 15; i++) await handle.press("Shift+ArrowDown");
    await measure("lower-bound");
    await handle.focus();
    for (let i = 0; i < 15; i++) await handle.press("Shift+ArrowUp");
    await measure("upper-bound");
    if (height < width) {
      for (const side of ["left", "right"] as const) {
        await handle.press(side === "left" ? "ArrowLeft" : "ArrowRight");
        await expect(panel).toHaveAttribute("data-floating-edge", side);
        await measure(side);
        for (const button of await page.locator(".ds-workspace-actions button:visible").all()) {
          await button.scrollIntoViewIfNeeded();
          expect(
            await button.evaluate((el) => {
              const box = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
              );
            }),
          ).toBe(true);
        }
      }
    }
    await page.evaluate(() => localStorage.removeItem("onyx-studio-panels-v1"));
  }
  await info.attach("floating-and-view-geometry", {
    body: JSON.stringify(checks),
    contentType: "application/json",
  });
});
