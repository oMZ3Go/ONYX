import { switchLanguage, openTool } from "./studio-panels";
import { setStudioTheme, selectMobileTab, setStudioMode, setStudioView } from "./studio-controls";
import { mkdir } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import { fixtureStudioCatalog as catalog } from "../src/modules/design-studio/catalog/fixtures";
import { migrateProject } from "../src/modules/design-studio/editor/migration";
import { createProject } from "../src/modules/design-studio/state";

const shots = ".cache/phase-03/advanced";
async function settle(page: Page) {
  await studioImagesReady(page);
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
  // Entrance layout can select a larger responsive source after the first decode.
  await studioImagesReady(page);
}
async function capture(page: Page, name: string) {
  await settle(page);
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png` });
}
async function camera(page: Page) {
  return page.locator(".ds-viewport").evaluate((el: HTMLElement) => ({
    zoom: Number(el.dataset.zoom),
    x: Number(el.dataset.panX),
    y: Number(el.dataset.panY),
  }));
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() =>
      Math.max(
        document.documentElement.scrollWidth - innerWidth,
        document.documentElement.scrollHeight - innerHeight,
      ),
    ),
  ).toBeLessThanOrEqual(1);
  await expect(page.locator(".ds-layout")).toHaveCSS("overflow", "visible");
  await expect(page.locator(".ds-page")).toHaveCSS("overflow", "clip");
}
async function drag(page: Page, selector: string, dx: number, dy: number) {
  const b = await page.locator(selector).boundingBox();
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width / 2 + dx, b!.y + b!.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: camera zooms beyond fit, anchors the pointer and pans both sides without page scroll`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/design-studio`);
    await settle(page);
    const viewport = page.locator(".ds-viewport"),
      box = await viewport.boundingBox();
    const anchor = { x: 60, y: 20 };
    await page.mouse.move(box!.x + box!.width / 2 + anchor.x, box!.y + box!.height / 2 + anchor.y);
    const before = await camera(page);
    for (const modifier of ["ctrlKey", "metaKey"] as const) {
      expect(
        await viewport.evaluate((el, key) => {
          const event = new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            deltaY: -180,
            [key]: true,
          });
          return el.dispatchEvent(event);
        }, modifier),
      ).toBe(true);
      expect(await camera(page)).toEqual(before);
    }
    await page.mouse.wheel(0, -180);
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(150);
    const after = await camera(page);
    expect((anchor.x - after.x) / (after.zoom / 100)).toBeCloseTo(
      (anchor.x - before.x) / (before.zoom / 100),
      0,
    );
    await page.locator(".ds-hand").click();
    await expect(viewport).toHaveCSS("cursor", "grab");
    const start = await camera(page);
    await drag(page, ".ds-viewport", 60, 30);
    await expect.poll(async () => (await camera(page)).x).toBeCloseTo(start.x + 60, 0);
    await expect(viewport).toHaveCSS("cursor", "grab");
    await noOverflow(page);
    await setStudioTheme(page, "light");
    expect((await camera(page)).zoom).toBeCloseTo(after.zoom);
    await capture(page, `${locale}-camera-detail-light`);
    await page.locator(".ds-fit").click();
    await expect.poll(() => camera(page)).toEqual({ zoom: 100, x: 0, y: 0 });
    await setStudioView(page, "both");
    await settle(page);
    for (let i = 0; i < 8; i++)
      await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
    await expect(viewport).toHaveAttribute("data-zoom", "300");
    const content = await page.locator(".ds-zoom-content").boundingBox();
    expect(content!.width).toBeGreaterThan(box!.width);
    await drag(page, ".ds-viewport", -100, 40);
    await capture(page, `${locale}-camera-both-300`);
    await noOverflow(page);
    const normal = await camera(page);
    await page.locator("#ds-fullscreen").click();
    await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
    await drag(page, ".ds-viewport", 80, 20);
    await noOverflow(page);
    await page.keyboard.press("Escape");
    await expect.poll(() => camera(page)).toEqual(normal);
    await page.locator(".ds-fit").click();
    await page.locator(".ds-hand").click();
    await expect(viewport).toHaveAttribute("data-hand", "false");
    await drag(page, ".ds-viewport", 40, 20);
    await expect.poll(() => camera(page)).toEqual({ zoom: 100, x: 40, y: 20 });
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    // Temporary pan belongs to the canvas; Space on a focused button still activates it.
    await page.locator(".ds-viewport").click();
    await page.keyboard.down("Space");
    await expect(viewport).toHaveAttribute("data-hand", "true");
    await drag(page, ".ds-viewport", 40, 20);
    await page.keyboard.up("Space");
    await expect(viewport).toHaveAttribute("data-hand", "false");
    await expect.poll(() => camera(page)).toEqual({ zoom: 100, x: 80, y: 40 });
    await page.locator(".ds-fit").focus();
    await page.keyboard.press("Space");
    await expect.poll(() => camera(page)).toEqual({ zoom: 100, x: 0, y: 0 });
    await expect(page.locator(".ds-save-status")).toContainText(copy.notSaved);
  });
  test(`${locale}: panel edges resize with pointer and keyboard, preserve preferences and clamp after reflow`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/design-studio`);
    await settle(page);
    const left = page.getByRole("separator", { name: copy.resizeLibrary }),
      right = page.getByRole("separator", { name: copy.resizeInspector, exact: true });
    const previous = Number(await right.getAttribute("aria-valuenow"));
    await drag(page, ".ds-library-host > .ds-panel-resizer", 70, 0);
    await expect(left).toHaveAttribute("aria-valuenow", "390");
    expect(Number(await right.getAttribute("aria-valuenow"))).toBe(previous);
    await right.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(right).toHaveAttribute("aria-valuenow", "336");
    await left.focus();
    await page.keyboard.press("Home");
    await expect(left).toHaveAttribute("aria-valuenow", "260");
    await page.keyboard.press("End");
    await expect(left).toHaveAttribute("aria-valuenow", "440");
    await page.locator("#ds-tool-text").click();
    await page.locator("#ds-desktop-library").click();
    await page.locator("#ds-desktop-library").click();
    await expect(left).toHaveAttribute("aria-valuenow", "440");
    await expect(page.locator("#ds-tool-content-text")).toBeVisible();
    await capture(page, `${locale}-resized-panels`);
    await page.reload();
    await expect(left).toHaveAttribute("aria-valuenow", "440");
    await switchLanguage(page);
    await expect(page.locator(".ds-library-host > .ds-panel-resizer")).toHaveAttribute(
      "aria-valuenow",
      "440",
    );
    await settle(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await settle(page);
    await expect
      .poll(async () => (await page.locator(".ds-center").boundingBox())!.width)
      .toBeGreaterThanOrEqual(319);
    await noOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await selectMobileTab(page, "artwork");
    await expect(page.locator("#ds-mobile-tools")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(".ds-library-host > .ds-panel-resizer")).toHaveAttribute(
      "aria-valuenow",
      "440",
    );
  });
  test(`${locale}: shared panel fullscreen survives tab choices, close and reload`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    const sheet = page.locator("#ds-mobile-tools");
    const cameraBefore = await camera(page);
    await selectMobileTab(page, "text");
    await settle(page);
    const compactHeight = (await sheet.boundingBox())!.height;
    await expect(page.locator(".ds-workflow")).toBeHidden();
    await sheet.locator(".ds-sheet-fullscreen").click();
    await expect.poll(() => sheet.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await selectMobileTab(page, "layers");
    await expect(sheet).toHaveAttribute("data-fullscreen", "true");
    await sheet.locator(".ds-sheet-close").click();
    await expect(page.locator(".ds-workflow-actions")).toBeInViewport({ ratio: 1 });
    await selectMobileTab(page, "artwork");
    await expect(sheet).toHaveAttribute("data-fullscreen", "true");
    await page.reload();
    await selectMobileTab(page, "text");
    await expect(sheet).toHaveAttribute("data-fullscreen", "true");
    await sheet.locator(".ds-sheet-fullscreen").click();
    await selectMobileTab(page, "shapes");
    await expect(sheet).toHaveAttribute("data-fullscreen", "false");
    await settle(page);
    await expect
      .poll(async () => (await sheet.boundingBox())!.height)
      .toBeCloseTo(compactHeight, 0);
    expect(await camera(page)).toEqual(cameraBefore);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });

  test(`${locale}: bottom sheet sizing, rotation and canvas touch gestures`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/design-studio`);
    await selectMobileTab(page, "artwork");
    await settle(page);
    const sheet = page.locator("#ds-mobile-tools"),
      compact = (await sheet.boundingBox())!.height;
    await page.locator(".ds-sheet-fullscreen").click();
    await settle(page);
    expect((await sheet.boundingBox())!.height).toBeGreaterThan(compact + 50);
    await page.setViewportSize({ width: 844, height: 390 });
    await settle(page);
    await expect.poll(() => sheet.boundingBox()).toEqual({ x: 0, y: 0, width: 844, height: 390 });
    await page.locator(".ds-sheet-fullscreen").click();
    await settle(page);
    const main = (await page.locator(".ds-center").boundingBox())!;
    expect((await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(main.y + main.height);
    await expect(page.locator("#ds-arrange-workspace")).toHaveCount(0);
    await capture(page, `${locale}-bottom-landscape`);
    await noOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeCloseTo(compact, 0);
    const client = await page.context().newCDPSession(page),
      v = await page.locator(".ds-viewport").boundingBox();
    const cx = v!.x + v!.width / 2,
      cy = v!.y + v!.height / 2;
    const touches = (distance: number, dx = 0) => [
      { x: cx - distance + dx, y: cy, id: 1 },
      { x: cx + distance + dx, y: cy, id: 2 },
    ];
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touches(30) });
    for (const distance of [40, 50, 60, 70])
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: touches(distance, 20),
      });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(200);
    await expect(sheet).toBeVisible();
    await setStudioMode(page, "hand");
    const before = await camera(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: cx, y: cy, id: 1 }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: cx + 45, y: cy + 20, id: 1 }],
    });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await camera(page)).x).toBeGreaterThan(before.x + 30);
    await page.locator(".ds-fit").click();
    await expect.poll(() => camera(page)).toEqual({ zoom: 100, x: 0, y: 0 });
    await noOverflow(page);
    await capture(page, `${locale}-mobile-restored`);
    await client.detach();
  });
}
test("registered vector views retain native cotton materials across fullscreen and zoom while a notice is open", async ({
  page,
}) => {
  const rasterRequests: string[] = [];
  page.on("request", (request) => {
    if (/hoodie-black-(front|back)\.(png|webp)/.test(decodeURIComponent(request.url())))
      rasterRequests.push(request.url());
  });
  await page.goto("/en/design-studio");
  await setStudioView(page, "both");
  await openTool(page, "garment");
  const original = page.locator(".ds-garment img");
  await expect(original).toHaveCount(2);
  for (const color of ["black", "white", "blue"] as const) {
    await page.locator(`[data-hoodie-color="${color}"]`).click();
    await studioImagesReady(page);
    for (const side of ["front", "back"] as const) {
      const img = page.locator(
        `.ds-garments [data-side="${side}"] img[data-resolution="original"]`,
      );
      await expect(img).toHaveAttribute(
        "src",
        `/images/design-studio/hoodies/fleece-v2/${side}-${color}.svg`,
      );
      expect(
        await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]),
      ).toEqual([1774, 887]);
    }
  }
  const sources = () =>
    original.evaluateAll((imgs) => imgs.map((el) => (el as HTMLImageElement).currentSrc));
  const baseline = await sources();
  await page.locator("#ds-fullscreen").click();
  await page.getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true }).click();
  await studioImagesReady(page);
  expect(await sources()).toEqual(baseline);
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent("onyx-studio-notice", {
        detail: { tone: "error", text: "Review this image" },
      }),
    ),
  );
  await expect(page.getByRole("alert").filter({ hasText: "Review this image" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "false");
  expect(await sources()).toEqual(baseline);
  expect(rasterRequests).toEqual([]);
});

for (const dpr of [1, 2])
  test(`saved photographic hoodie fullscreen originals at DPR ${dpr} replace decoded previews without blanking and preserve alpha`, async ({
    browser,
    baseURL,
    browserErrors,
  }) => {
    const context = await browser.newContext({
      baseURL,
      deviceScaleFactor: dpr,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => browserErrors.push(error.stack || error.message));
    page.on("console", (message) => {
      if (message.type() === "error") browserErrors.push(message.text());
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/hoodie-black-back.png", async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto("/en/design-studio");
    // Install a pre-vector, browser-local design in this isolated profile. Its photos
    // are installed catalog resources, unlike an imported archive's embedded blobs.
    const project = migrateProject(
      createProject(catalog.revision, "onyx-hoodie", "hoodie-black"),
      catalog,
      {
        id: "original-garment",
        now: "2026-12-01T00:00:00.000Z",
      },
    );
    await page.locator("#ds-tool-saved").click();
    await expect(page.locator(".ds-project-empty")).toBeVisible();
    await page.evaluate(
      (project) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open("onyx-designs");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction(["documents", "projects"], "readwrite");
            tx.objectStore("documents").add(
              { project, originals: [], resources: [], digests: [] },
              "projects/" + project.id,
            );
            tx.objectStore("projects").add({
              id: project.id,
              name: "Original hoodie",
              version: 1,
              modified: project.updatedAt,
            });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => {
              db.close();
              reject(tx.error);
            };
          };
        }),
      project,
    );
    await page.reload();
    if (!(await page.locator(".ds-project-library:visible").count()))
      await page.locator("#ds-tool-saved").click();
    await page.locator(".ds-project-open").click();
    await expect(page.locator(".ds-save-status")).toHaveText("Saved");
    await settle(page);
    const image = page.locator(".ds-garment img");
    await expect(image).toHaveAttribute("data-resolution", "preview");
    await page.locator("#ds-fullscreen").click();
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("data-resolution", "preview");
    expect(
      await image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
    ).toBe(true);
    release();
    await expect(image).toHaveAttribute("data-resolution", "original");
    await studioImagesReady(page);
    expect(
      await image.evaluate((img: HTMLImageElement) => ({
        width: img.naturalWidth,
        height: img.naturalHeight,
        src: img.currentSrc,
      })),
    ).toMatchObject({ width: 1774, height: 887 });
    await expect(image).toHaveAttribute(
      "src",
      "/images/design-studio/hoodies/hoodie-black-back.png",
    );
    const pixels = await image.evaluate((img: HTMLImageElement) => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return {
        corner: ctx.getImageData(0, 0, 1, 1).data[3],
        middle: ctx.getImageData(887, 443, 1, 1).data[3],
      };
    });
    // The approved originals have alpha 253 at this fabric sample (verified from PNG bytes).
    expect(pixels).toEqual({ corner: 0, middle: 253 });
    await capture(page, `quality-dpr${dpr}-dark-fit`);
    for (let i = 0; i < 8; i++)
      await page
        .getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true })
        .click();
    await capture(page, `quality-dpr${dpr}-dark-300`);
    await page.keyboard.press("Escape");
    await setStudioTheme(page, "light");
    await setStudioView(page, "front");
    await settle(page);
    await page.locator("#ds-fullscreen").click();
    await expect(image).toHaveAttribute(
      "src",
      "/images/design-studio/hoodies/hoodie-black-front.png",
    );
    await capture(page, `quality-dpr${dpr}-light-fit`);
    for (let i = 0; i < 8; i++)
      await page
        .getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true })
        .click();
    await capture(page, `quality-dpr${dpr}-light-300`);
    await page.locator(".ds-fit").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, `quality-dpr${dpr}-mobile-fit`);
    expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1774);
    if (dpr === 1) {
      await page.keyboard.press("Escape");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "false");
      await selectMobileTab(page, "saved");
      await page.getByRole("button", { name: "New design", exact: true }).click();
      await expect(page.locator('.ds-garments [data-side="back"] img')).toHaveAttribute(
        "src",
        /\/fleece-v2\/back-black\.svg$/,
      );
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
      await selectMobileTab(page, "properties");
      await expect(page.locator('[data-hoodie-color="black"]')).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(page.locator("[data-hoodie-color]")).toHaveCount(3);
    }
    await context.close();
  });
