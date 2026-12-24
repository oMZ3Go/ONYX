import { editSelection, openTool } from "./studio-panels";
import {
  selectMobileTab,
  setStudioTheme,
  setStudioView,
  toggleStudioSetting,
  openStudioSettings,
  confirmStudioSettings,
} from "./studio-controls";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

import { desktopLayoutKey, oldDesktopLayoutKey } from "../src/modules/design-studio/desktop-layout";
import { panelPreferenceKey } from "../src/modules/design-studio/panel-layout";

test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const root = ".cache/phase-03/desktop-arrangement";
const pane = (page: Page, id: "library" | "layers") => page.locator("[data-panel=" + id + "]");
const store = (page: Page, key = desktopLayoutKey) =>
  page.evaluate((key) => localStorage.getItem(key), key);
const openMenu = (page: Page) => page.locator(".ds-arrange-trigger").first().click();
const stackHandle = (page: Page) => page.locator(".ds-docks > .ds-panel-resizer");
async function checkOutlines(page: Page, onboarding = false) {
  const outlines = await page
    .locator(".ds-layout-hoodie > svg path:first-child")
    .evaluateAll((paths) =>
      paths.map((path) => {
        const r = path.getBoundingClientRect();
        return { width: r.width, ratio: r.width / r.height };
      }),
    );
  expect(outlines).toHaveLength(onboarding ? 3 : 4);
  for (const [index, outline] of outlines.entries()) {
    expect(outline.width).toBeGreaterThan(index === 3 ? 150 : 70);
    expect(outline.ratio).toBeCloseTo(1.96, 1);
  }
}
async function documentState(page: Page) {
  return page.locator(".ds-page").evaluate((el) => ({
    revision: el.getAttribute("data-document-revision"),
    undo: el.getAttribute("data-undo-count"),
    redo: el.getAttribute("data-redo-count"),
    selected: el
      .querySelector(".ds-garments .ds-object-hit")
      ?.closest("[data-editor-side]")
      ?.getAttribute("data-selected"),
    transform: el.querySelector(".ds-garments .ds-object-hit")?.getAttribute("data-transform"),
  }));
}
async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: arrange, resize, cancel and restore desktop columns independently of the project and mobile dock`, async ({
    page,
  }, info) => {
    const legacy = JSON.stringify({
      library: 330,
      inspector: 300,
      split: 0.45,
      dock: "floating",
      floatX: 0.8,
      floatY: 0.6,
      size: "medium",
      mobileWidth: 355,
    });
    await page.addInitScript(
      ({ legacy, key }) => {
        if (!localStorage.getItem(key)) {
          localStorage.removeItem("onyx-studio-desktop-v3");
          localStorage.setItem(key, legacy);
        }
      },
      { legacy, key: panelPreferenceKey },
    );
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "light" : "dark");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    const project = await documentState(page);
    await expect(pane(page, "library").locator(".ds-panel-resizer")).toHaveAttribute(
      "aria-valuenow",
      "330",
    );
    const left = stackHandle(page);
    await openMenu(page);
    const dialog = page.locator("dialog.ds-arrange-dialog");
    await expect(dialog).toBeVisible();
    await checkOutlines(page);

    const choose = (preset: string) => dialog.locator("[data-choice=" + preset + "] input");
    const plan = dialog.locator(".ds-arrange-plan");
    await choose("stacked").press("Space");
    await dialog.locator("[data-layout-action=swap]").press("Enter");
    await expect(plan.locator("[data-slot=layers]")).toHaveAttribute("data-first", "true");
    await dialog.locator("[data-layout-action=side]").click();
    await expect(plan).toHaveAttribute("data-edge", "right");
    await dialog.locator("[data-layout-action=side]").click();
    const eye = plan.locator("[data-slot=layers] button");
    await eye.click();
    await expect(plan.locator("[data-slot=layers]")).toHaveAttribute("data-collapsed", "true");
    await eye.click();
    const grip = plan.locator('[data-slot="library"] .ds-arrange-grip');
    const drag = async (zone = "split-right") => {
      const box = (await grip.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2);
      const target = dialog.locator("[data-drop=" + zone + "]");
      await expect(target).toBeVisible();
      const to = (await target.boundingBox())!;
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
      await expect(target).toHaveAttribute("data-active", "true");
    };
    const prior = await store(page);
    await drag();
    await expect(dialog.locator(".ds-arrange-ghost")).toBeVisible();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "split");
    await expect(pane(page, "library")).toHaveAttribute("data-side", "right");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
    await expect(dialog.locator(".ds-arrange-ghost")).toBeHidden();
    expect(await store(page)).toBe(prior);
    await drag();
    await page.mouse.up();
    await expect(plan).toHaveAttribute("data-preset", "split");
    await expect(plan.locator("[data-slot=library]")).toHaveAttribute("data-first", "false");
    await drag("bottom");
    await page.mouse.up();
    await expect(plan).toHaveAttribute("data-preset", "stacked");
    await expect(plan).toHaveAttribute("data-edge", "left");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
    await expect(pane(page, "layers")).toHaveAttribute("data-first", "true");
    expect(await store(page)).toBe(prior);
    await info.attach("desktop-arrangement-menu", {
      body: await dialog.screenshot(),
      contentType: "image/png",
    });
    await dialog.getByRole("button", { name: copy.arrangement.done }).click();
    await expect(left).toHaveAttribute("aria-valuenow", "320");
    const horizontal = page.locator(".ds-inspector-divider");
    const before = Number(await horizontal.getAttribute("aria-valuenow"));
    await horizontal.press("ArrowDown");
    expect(Number(await horizontal.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
    const raw = await store(page);
    const edge = (await left.boundingBox())!;
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + 36, edge.y + edge.height / 2, { steps: 6 });
    await expect(left).toHaveAttribute("aria-valuenow", "356");
    expect(await store(page)).toBe(raw);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(left).toHaveAttribute("aria-valuenow", "320");
    await left.press("ArrowRight");
    await expect(left).toHaveAttribute("aria-valuenow", "336");
    await page.locator("#ds-desktop-library").click();
    await expect(pane(page, "library")).toHaveAttribute("data-collapsed", "true");
    await page.locator("#ds-desktop-library").click();
    await settle(page);
    expect(await documentState(page)).toEqual(project);
    await mkdir(root, { recursive: true });
    const filename = `${root}/${locale}-rearranged.png`;
    await page.screenshot({ path: filename });
    await info.attach("rearranged-workspace", { path: filename, contentType: "image/png" });
    await page.reload();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
    await expect(pane(page, "layers")).toHaveAttribute("data-first", "true");
    await expect(left).toHaveAttribute("aria-valuenow", "336");
    await page.setViewportSize({ width: 390, height: 844 });
    await selectMobileTab(page, "properties");
    await expect(page.locator("#ds-mobile-tools")).toBeVisible();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-dock", "bottom");
    await expect(page.locator(".ds-arrange-trigger")).toHaveCount(0);
    await expect(page.locator("#ds-inspector-panel .ds-garment-settings")).toBeVisible();
    expect(await store(page, panelPreferenceKey)).toBe(legacy);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
    await expect(pane(page, "layers")).toHaveAttribute("data-first", "true");
    await openMenu(page);
    await dialog.getByRole("button", { name: copy.arrangement.reset }).click();
    await page.keyboard.press("Escape");
    await expect(left).toHaveAttribute("aria-valuenow", "336");
    await openMenu(page);
    await dialog.locator(".ds-arrange-reset").click();
    await dialog.locator(".ds-arrange-done").click();
    await expect(pane(page, "library")).toHaveAttribute("data-first", "true");
    await expect(pane(page, "library")).toHaveAttribute(
      "data-side",
      locale === "ar" ? "right" : "left",
    );
    await expect(left).toHaveAttribute("aria-valuenow", "320");
    expect(await store(page, panelPreferenceKey)).toBe(legacy);
  });
}
test("unknown versions and malformed local storage hydrate to the default desktop layout", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/en/design-studio")).text();
  expect(html).toContain('data-panel="library"');
  expect(html).toContain('data-panel="layers"');
  for (const bad of [
    '{"version":99}',
    '{"version":2,"columns":{"left":["library","layers"],"right":["layers"]}}',
    "bad json",
  ]) {
    await page.goto("/en/design-studio");
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key!, value!),
      [desktopLayoutKey, bad],
    );
    await page.reload();
    await expect(page.locator(".ds-arrange-dialog[data-onboarding=true]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
    await expect(pane(page, "library")).toHaveAttribute("data-first", "true");
    await expect(stackHandle(page)).toHaveAttribute("aria-valuenow", "320");
  }
});

test("artwork stays rendered in both exposed gutters through pan, zoom, clipping, rearrangement and Fit", async ({
  page,
}, info) => {
  await page.goto("/en/design-studio");
  await setStudioTheme(page, "dark");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await page.locator(".ds-garments canvas").waitFor();
  await mkdir(root, { recursive: true });
  const viewport = page.locator(".ds-viewport"),
    hand = page.locator(".ds-hand");
  const project = await documentState(page);
  const samples = [];
  for (const side of ["left", "right"] as const) {
    if (side === "right") {
      await openMenu(page);
      await page.locator("[data-layout-action=swap]").click();
      await page.getByRole("button", { name: en.designStudio.arrangement.done }).click();
      await pane(page, "library").locator(".ds-panel-resizer").press("ArrowLeft");
      await setStudioView(page, "both");
      await page
        .getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true })
        .click();
      await page
        .getByRole("button", { name: en.designStudio.workspace.zoomIn, exact: true })
        .click();
    }
    const hit = page.locator(".ds-garments .ds-object-hit");
    await expect(hit).toBeVisible();
    await settle(page);
    const view = (await viewport.boundingBox())!,
      obj = (await hit.boundingBox())!,
      panel = (await page.locator(".ds-panel-host[data-side=" + side + "]").boundingBox())!;
    const x0 = Math.ceil(side === "left" ? panel.x + panel.width + 1 : view.x + view.width + 1);
    const x1 = Math.floor(side === "left" ? view.x - 1 : panel.x - 1);
    const crop = { x: x0, y: Math.ceil(obj.y), width: x1 - x0, height: Math.floor(obj.height) };
    expect(crop.width).toBeGreaterThan(4);
    const dx = (x0 + x1) / 2 - (obj.x + obj.width / 2);
    const startX = view.x + view.width * (side === "left" ? 0.8 : 0.2),
      startY = view.y + view.height * 0.6;
    await hand.click();
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + dx, startY, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(async () => Number(await viewport.getAttribute("data-pan-x")))
      .toBeCloseTo(dx, 0);
    const readings: Record<string, number> = {};
    for (const mode of ["on", "off"]) {
      if (mode === "off") await toggleStudioSetting(page, "clip");
      await settle(page);
      const png = await page.screenshot({ clip: crop, scale: "css" });
      const { data, info: meta } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
      let white = 0;
      for (let i = 0; i < data.length; i += meta.channels)
        if (Math.min(data[i]!, data[i + 1]!, data[i + 2]!) > 160) white++;
      readings[mode] = white;
      const filename = `${root}/${side}-gutter-${mode}.png`;
      await writeFile(filename, png);
      await info.attach(`${side}-${mode}`, { path: filename, contentType: "image/png" });
      expect(white).toBeGreaterThan(35);
    }
    expect(readings.off! / readings.on!).toBeGreaterThan(0.65);
    if (side === "right") {
      const file = `${root}/both-panned-under-panel.png`;
      await page.screenshot({ path: file });
      await info.attach("both-panned-under-panel", { path: file, contentType: "image/png" });
    }
    const wins = await page.locator(".ds-panel-host[data-side=" + side + "]").evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    });
    expect(wins).toBe(true);
    samples.push({
      side,
      crop,
      readings,
      zoom: await viewport.getAttribute("data-zoom"),
      pan: await viewport.getAttribute("data-pan-x"),
    });
    await toggleStudioSetting(page, "clip");
    await hand.click();
    await page.locator(".ds-fit").click();
    await expect(viewport).toHaveAttribute("data-pan-x", "0");
    await expect(viewport).toHaveAttribute("data-zoom", "100");
    expect(await documentState(page)).toEqual(project);
  }
  const file = `${root}/occlusion.json`;
  await writeFile(file, JSON.stringify(samples, null, 2));
  await info.attach("occlusion", { body: await readFile(file), contentType: "application/json" });
});

test("a failed storage write keeps the current layout usable and another tab can reset it", async ({
  page,
  context,
}) => {
  await page.goto("/en/design-studio");
  await openMenu(page);
  await page.locator("[data-choice=adjacent]").click();
  const original = await store(page);
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException("Storage unavailable", "QuotaExceededError");
      setItem.call(this, name, value);
    };
  }, desktopLayoutKey);
  await page.locator(".ds-arrange-done").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "adjacent");
  expect(await store(page)).toBe(original);
  const other = await context.newPage();
  await other.goto("/en/design-studio");
  await other.evaluate((key) => localStorage.removeItem(key), desktopLayoutKey);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
  await other.close();
});

test("selected artwork keeps its exposed pixels above the migrated bottom tablet inspector", async ({
  page,
}) => {
  await page.addInitScript(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          dock: "floating",
          size: "medium",
          floatX: 0.93,
          floatY: 0.52,
          mobileWidth: 310,
        }),
      ),
    panelPreferenceKey,
  );
  await page.goto("/en/design-studio");
  await setStudioTheme(page, "dark");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await expect(page.locator(".ds-garments .ds-object-hit")).toHaveCount(1);
  const project = await documentState(page);
  await page.setViewportSize({ width: 820, height: 1000 });
  await selectMobileTab(page, "properties");
  const panel = page.locator("#ds-mobile-tools");
  await expect(panel).toBeVisible();
  await settle(page);
  const object = (await page.locator(".ds-garments .ds-object-hit").boundingBox())!;
  const box = (await panel.boundingBox())!;
  const viewport = page.locator(".ds-viewport");
  expect(box.y).toBeGreaterThanOrEqual(object.y + object.height);
  const crop = {
    x: Math.ceil(object.x),
    y: Math.ceil(object.y),
    width: Math.floor(object.width) - 1,
    height: Math.floor(object.height) - 1,
  };
  for (const clipped of [true, false]) {
    if (!clipped) {
      await page.locator("#ds-tools-menu").click();
      await page.locator("#ds-tools-menu-menu [data-item=clip]").click();
      await page.keyboard.press("Escape");
    }
    await settle(page);
    const { data, info } = await sharp(await page.screenshot({ clip: crop, scale: "css" }))
      .raw()
      .toBuffer({ resolveWithObject: true });
    let white = 0;
    for (let i = 0; i < data.length; i += info.channels)
      if (Math.min(data[i]!, data[i + 1]!, data[i + 2]!) > 160) white++;
    expect(white).toBeGreaterThan(35);
    expect(
      await panel.evaluate(
        (el, point) => el.contains(document.elementFromPoint(point.x, point.y)),
        { x: box.x + box.width / 2, y: box.y + 20 },
      ),
    ).toBe(true);
  }
  await page.locator(".ds-sheet-close").click();
  await expect(panel).toBeHidden();
  await page.locator(".ds-fit").click();
  await expect(viewport).toHaveAttribute("data-pan-x", "0");
  expect(await documentState(page)).toEqual(project);
});

for (const paint of ["compact", "expanded"] as const)
  test(
    paint === "expanded"
      ? "resizing a column reuses the full-width unmasked scene bitmap and decoded originals"
      : "resizing a column preserves the compact unmasked bitmap during live drag",
    async ({ page }, info) => {
      await page.goto("/en/design-studio");
      await openTool(page, "artwork");
      await page.locator(".ds-library-add").first().click();
      await editSelection(page);
      if (paint === "expanded") {
        const x = page
          .locator(".ds-properties")
          .getByRole("spinbutton", { name: en.designStudio.editor.centerX, exact: true });
        await x.fill("16");
        await x.press("Enter");
      }
      await toggleStudioSetting(page, "clip");
      await settle(page);
      const canvas = page.locator(".ds-garments canvas");
      await expect(canvas).toBeVisible();
      const monitor = await canvas.evaluateHandle((node) => {
        const target = node as HTMLCanvasElement;
        let decodes = 0,
          writes = 0,
          setterMs = 0,
          requestedBackingBytes = 0;
        const decode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function () {
          decodes++;
          return decode.call(this);
        };
        for (const key of ["width", "height"] as const) {
          const property = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, key)!;
          Object.defineProperty(target, key, {
            configurable: true,
            get: () => property.get!.call(target),
            set: (value: number) => {
              writes++;
              const start = performance.now();
              property.set!.call(target, value);
              setterMs += performance.now() - start;
              requestedBackingBytes += target.width * target.height * 4;
            },
          });
        }
        return () => ({
          width: target.width,
          height: target.height,
          cssWidth: target.getBoundingClientRect().width,
          cssHeight: target.getBoundingClientRect().height,
          garmentWidth: target.closest(".ds-garment-image")!.getBoundingClientRect().width,
          garmentHeight: target.closest(".ds-garment-image")!.getBoundingClientRect().height,
          unchanged: document.querySelector(".ds-garments canvas") === target,
          decodes,
          writes,
          setterMs,
          requestedBackingBytes,
        });
      });
      const before = await monitor.evaluate((report) => report());
      if (paint === "compact") expect(before.cssWidth).toBeCloseTo(before.garmentWidth, 0);
      else {
        expect(before.cssWidth).toBeCloseTo(1440, 0);
        expect(before.cssHeight).toBeCloseTo(900, 0);
      }
      const handle = pane(page, "library").locator(".ds-panel-resizer"),
        box = (await handle.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      const samples = [];
      for (let sample = 1; sample <= 16; sample++) {
        await page.mouse.move(box.x + box.width / 2 + (28 * sample) / 16, box.y + box.height / 2);
        // Let the split preview and the ResizeObserver publish this specific sample.
        samples.push(
          await monitor.evaluate(async (report) => {
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            );
            return report();
          }),
        );
      }
      await page.mouse.up();
      await expect(handle).toHaveAttribute("aria-valuenow", "348");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-resizing", "false");
      // Releasing the column publishes its final fit through ResizeObserver.
      // The compact renderer then commits its backing density on a later frame.
      await expect
        .poll(async () => {
          const result = await monitor.evaluate((report) => report());
          return before.garmentWidth - result.garmentWidth;
        })
        // The normal desktop fit reserves a 1.6% proportional gutter on each edge.
        .toBeCloseTo(28 * (1 - 2 * 0.016), 0);
      await expect
        .poll(async () => {
          const result = await monitor.evaluate((report) => report());
          return Math.max(
            Math.abs(result.width - result.cssWidth),
            Math.abs(result.height - result.cssHeight),
          );
        })
        .toBeLessThan(1.1);
      await settle(page);
      const after = await monitor.evaluate((report) => report());
      const file = `${root}/panel-resize-${paint}.json`;
      await mkdir(root, { recursive: true });
      await writeFile(file, JSON.stringify({ before, samples, after }, null, 2));
      await info.attach("panel-resize-bitmap", { path: file, contentType: "application/json" });
      await monitor.dispose();
      expect(Math.abs(after.garmentWidth - before.garmentWidth)).toBeGreaterThan(20);
      for (const s of samples) {
        expect(s.unchanged).toBe(true);
        expect(s.decodes).toBe(0);
        expect(s.writes).toBe(0);
        expect([s.width, s.height]).toEqual([before.width, before.height]);
        expect(s.cssWidth).toBeCloseTo(paint === "compact" ? s.garmentWidth : before.cssWidth, 0);
        expect(s.cssHeight).toBeCloseTo(
          paint === "compact" ? s.garmentHeight : before.cssHeight,
          0,
        );
      }
      expect(after.unchanged).toBe(true);
      expect(after.decodes).toBe(0);
      expect(after.writes).toBe(paint === "compact" ? 2 : 0);
      expect(Math.abs(after.width - after.cssWidth)).toBeLessThan(1.1);
      expect(Math.abs(after.height - after.cssHeight)).toBeLessThan(1.1);
    },
  );

test.describe("first workspace choice", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const locale of ["en", "ar"] as const) {
    test(
      locale + " fresh desktop shows two visible stacked panels and remembers dismissal",
      async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 640 });
        await page.goto("/" + locale + "/design-studio");
        const dialog = page.locator("#ds-arrange-dialog[data-onboarding=true]");
        await expect(dialog).toBeVisible();
        await checkOutlines(page, true);
        await expect(dialog.getByRole("radio")).toHaveCount(3);
        await expect(dialog.locator("[data-choice=stacked] input")).toBeChecked();
        const cells = dialog.locator("[data-choice=stacked] [data-slot]");
        const upper = (await cells.first().boundingBox())!,
          lower = (await cells.last().boundingBox())!;
        expect(upper.y + upper.height).toBeLessThan(lower.y);
        expect(upper.x).toBe(lower.x);
        await dialog.locator("[data-choice=adjacent]").click();
        await expect(dialog.locator("[data-choice=adjacent] input")).toBeChecked();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
        await expect(page.locator(".ds-docks")).toHaveAttribute(
          "data-edge",
          locale === "ar" ? "right" : "left",
        );
        const library = (await pane(page, "library").boundingBox())!,
          layers = (await pane(page, "layers").boundingBox())!;
        expect(library.height).toBeCloseTo(layers.height, 0);
        expect(library.width).toBe(layers.width);
        expect(library.y + library.height).toBeLessThan(layers.y);
        await page.reload();
        await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
        await expect(dialog).toHaveCount(0);
        await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "stacked");
      },
    );
  }
  test("adjacent panels change sides and order while preserving draft and preferred widths", async ({
    page,
  }) => {
    await page.goto("/en/design-studio");
    await page.locator("[data-choice=adjacent]").click();
    await page.locator(".ds-arrange-done").click();
    const editor = page.locator(".ds-page");
    await expect(editor).toHaveAttribute("data-layout", "adjacent");
    await openTool(page, "text");
    const draft = page.locator("#ds-tool-content-text textarea").first();
    await draft.fill("Draft 37");
    await openMenu(page);
    await page.locator("[data-layout-action=swap]").press("Space");
    await page.locator("[data-layout-action=side]").press("Enter");
    await page.locator(".ds-arrange-done").click();
    const library = pane(page, "library"),
      layers = pane(page, "layers");
    await expect(library).toHaveAttribute("data-side", "right");
    await expect(layers).toHaveAttribute("data-side", "right");
    await expect(layers).toHaveAttribute("data-first", "true");
    const w1 = library.locator(".ds-panel-resizer"),
      w2 = layers.locator(".ds-panel-resizer");
    await w1.press("End");
    await w2.press("ArrowLeft");
    await expect(w1).toHaveAttribute("aria-valuenow", "440");
    await expect(w2).toHaveAttribute("aria-valuenow", "336");
    const c = (await page.locator(".ds-center").boundingBox())!,
      l = (await library.boundingBox())!,
      r = (await layers.boundingBox())!;
    expect(c.x + c.width).toBeLessThan(r.x);
    expect(r.x + r.width).toBeLessThan(l.x);
    expect(l.y).toBe(r.y);
    const stored = await store(page);
    await page.setViewportSize({ width: 1024, height: 640 });
    await expect
      .poll(async () => (await page.locator(".ds-center").boundingBox())!.width)
      .toBeGreaterThanOrEqual(420);
    await expect.poll(async () => Number(await w1.getAttribute("aria-valuenow"))).toBeLessThan(440);
    expect(await store(page)).toBe(stored);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(w1).toHaveAttribute("aria-valuenow", "440");
    await expect(draft).toHaveValue("Draft 37");
    await expect(editor).toHaveAttribute("data-undo-count", "0");
    await page.reload();
    await expect(editor).toHaveAttribute("data-layout", "adjacent");
    await expect(layers).toHaveAttribute("data-first", "true");
    await expect(w2).toHaveAttribute("aria-valuenow", "336");
  });
  test("stacked scrollers, collapse and pointer resizing are independent from selection", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/en/design-studio");
    await page.locator(".ds-arrange-done").click();
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await editSelection(page);
    const initial = await documentState(page);
    const lib = page.locator("#ds-library-panel"),
      layers = page.locator("#ds-inspector-panel");
    await lib.evaluate((el) => (el.scrollTop = 80));
    await expect.poll(() => lib.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const scroll = await lib.evaluate((el) => el.scrollTop);
    await layers.evaluate((el) => (el.scrollTop = 120));
    await expect.poll(() => layers.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await lib.evaluate((el) => el.scrollTop)).toBe(scroll);
    for (const button of ["#ds-desktop-inspector", "#ds-desktop-library"])
      await page.locator(button).click();
    await expect(layers).toBeHidden();
    await expect(lib).toBeHidden();
    await page.locator("#ds-desktop-library").click();
    await expect(lib).toBeVisible();
    await expect(layers).toBeHidden();
    await page.locator("#ds-desktop-inspector").click();
    await expect(layers).toBeVisible();
    const divider = page.locator(".ds-inspector-divider");
    const box = (await divider.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 40, { steps: 5 });
    await page.mouse.up();
    await expect
      .poll(async () => Number(await divider.getAttribute("aria-valuenow")))
      .toBeGreaterThan(50);
    expect(await documentState(page)).toEqual(initial);
    const ratio = await divider.getAttribute("aria-valuenow");
    const libraryToggle = page.locator("#ds-desktop-library"),
      inspectorToggle = page.locator("#ds-desktop-inspector");
    const center = page.locator(".ds-center");
    const initialWidth = (await center.boundingBox())!.width;
    await expect(page.locator(".ds-panel-resizer")).toHaveCount(1);
    await expect(stackHandle(page)).toHaveAttribute(
      "aria-controls",
      "ds-library-panel ds-inspector-panel",
    );
    await libraryToggle.click();
    await expect(divider).toHaveCount(0);
    await expect(layers).toBeVisible();
    expect((await layers.boundingBox())!.height).toBeGreaterThan(300);
    await expect(page.locator(".ds-element-actions")).toBeInViewport();
    await expect(stackHandle(page)).toBeVisible();
    await inspectorToggle.click();
    await expect(stackHandle(page)).toHaveCount(0);
    await expect
      .poll(async () => (await center.boundingBox())!.width)
      .toBeGreaterThan(initialWidth + 210);
    await inspectorToggle.click();
    await libraryToggle.click();
    await expect(divider).toHaveAttribute("aria-valuenow", ratio!);
    expect(await documentState(page)).toEqual(initial);
    await page.reload();
    await expect(divider).toHaveAttribute("aria-valuenow", ratio!);
  });
});

for (const locale of ["en", "ar"] as const) {
  test(
    locale + " · arranging keeps the frame stable and cancellation restores the zoomed workspace",
    async ({ page }) => {
      await page.setViewportSize(
        locale === "ar" ? { width: 1024, height: 640 } : { width: 1366, height: 768 },
      );
      await page.goto("/" + locale + "/design-studio");
      await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
      const zoom = page.locator(".ds-zoom button").last();
      for (let i = 0; i < 4; i++) await zoom.click();
      const viewport = page.locator(".ds-viewport");
      await expect(viewport).toHaveAttribute("data-zoom", "200");
      await page.locator("#ds-desktop-library").click();
      await settle(page);
      const stored = await store(page),
        dimensions = await pane(page, "layers").boundingBox(),
        before = await documentState(page);
      await openMenu(page);
      const frame = () =>
        page
          .locator(
            "#ds-arrange-dialog,.ds-arrange-dialog .ds-overlay-heading,.ds-arrange-switch,.ds-arrange-dialog .ds-overlay-footer",
          )
          .evaluateAll((elements) =>
            elements.map((node) => {
              const box = node.getBoundingClientRect();
              return [box.x, box.y, box.width, box.height];
            }),
          );
      const initial = await frame();
      expect(initial).toHaveLength(4);
      await page.locator('[data-choice="stacked"]').click();
      await expect(stackHandle(page)).toBeVisible();
      await checkOutlines(page);
      await page.locator("#ds-arrange-settings").click();
      await expect(page.locator(".ds-arrange-settings")).toBeVisible();
      expect(await frame()).toEqual(initial);
      await page.locator(".ds-arrange-switch button").first().click();
      await expect(page.locator(".ds-arrange-plan")).toHaveAttribute("data-preset", "stacked");
      expect(await frame()).toEqual(initial);
      expect(await store(page)).toBe(stored);
      await page.locator(".ds-arrange-dialog .ds-overlay-footer button").nth(1).click();
      await expect(page.locator("#ds-arrange-dialog")).toHaveCount(0);
      await expect(pane(page, "library")).toHaveAttribute("data-collapsed", "true");
      expect(await pane(page, "layers").boundingBox()).toEqual(dimensions);
      await expect(viewport).toHaveAttribute("data-zoom", "200");
      expect(await documentState(page)).toEqual(before);
      expect(await store(page)).toBe(stored);
    },
  );
}

test("settings synchronize Smart Alignment and cancel live settings without affecting the project", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  const before = await documentState(page);
  const smart = page.locator(".ds-smart-toggle");
  const setting = page.locator("[data-setting=smart]");
  const shell = page.locator(".ds-page");
  await expect(smart).toHaveAttribute("aria-pressed", "false");
  await smart.click();
  await expect(smart).toHaveAttribute("aria-pressed", "true");
  await openStudioSettings(page);
  await expect(setting).toHaveAttribute("aria-pressed", "true");
  await setting.click();
  await expect(smart).toHaveAttribute("aria-pressed", "false");
  await page.locator("input[name=ds-performance][value=low]").check();
  await expect(shell).toHaveAttribute("data-performance-mode", "low");
  await page.keyboard.press("Escape");
  await expect(shell).toHaveAttribute("data-performance-mode", "auto");
  await expect(smart).toHaveAttribute("aria-pressed", "true");
  expect(await documentState(page)).toEqual(before);
  for (const mode of ["low", "balanced", "high", "auto"]) {
    await openStudioSettings(page);
    await page.locator("input[name=ds-performance][value=" + mode + "]").check();
    await confirmStudioSettings(page);
    await expect(shell).toHaveAttribute("data-performance-mode", mode);
    await page.reload();
    await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
    await expect(shell).toHaveAttribute("data-performance-mode", mode);
    expect(await documentState(page)).toEqual(before);
  }
  await toggleStudioSetting(page, "smart");
  await expect(smart).toHaveAttribute("aria-pressed", "false");
});

test.describe("layout preference recovery", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("migrates a reversed v2 stack without discarding its original preference or creating history", async ({
    page,
  }) => {
    const old = JSON.stringify({
      version: 2,
      columns: { left: [], right: ["layers", "properties", "library"] },
      widths: { right: 375 },
      weights: { library: 1, layers: 2 },
    });
    await page.addInitScript(({ key, old }) => localStorage.setItem(key, old), {
      key: oldDesktopLayoutKey,
      old,
    });
    await page.goto("/en/design-studio");
    await expect(page.locator(".ds-docks")).toHaveAttribute("data-edge", "right");
    await expect(pane(page, "layers")).toHaveAttribute("data-first", "true");
    await expect(page.locator(".ds-inspector-divider")).toHaveAttribute("aria-valuenow", "67");
    await expect(page.locator(".ds-arrange-dialog")).toHaveCount(0);
    await stackHandle(page).press("ArrowLeft");
    await page.reload();
    await expect(stackHandle(page)).toHaveAttribute("aria-valuenow", "391");
    expect(await store(page, oldDesktopLayoutKey)).toBe(old);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  });
  test("first desktop choice remains usable when browser storage is blocked", async ({ page }) => {
    await page.addInitScript((key) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException("Disabled", "SecurityError");
        write.call(this, name, value);
      };
    }, desktopLayoutKey);
    await page.goto("/en/design-studio");
    await page.locator("[data-choice=split]").click();
    await page.locator(".ds-arrange-done").click();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-layout", "split");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    expect(await store(page)).toBeNull();
  });
});
