import { readFile, mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import { selectMobileTab, setStudioTheme } from "./studio-controls";
import { desktopLayoutKey } from "../src/modules/design-studio/desktop-layout";
import { panelPreferenceKey } from "../src/modules/design-studio/panel-layout";

test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const root = ".cache/phase-03/desktop-arrangement";
const column = (page: Page, side: "left" | "right") =>
  page.locator(side === "left" ? ".ds-library-host" : ".ds-inspector-host");
const panels = (page: Page, side: "left" | "right") =>
  column(page, side)
    .locator("[data-pane]")
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.pane));
const store = (page: Page, key = desktopLayoutKey) =>
  page.evaluate((key) => localStorage.getItem(key), key);
const openMenu = (page: Page) => page.locator(".ds-arrange-trigger").first().click();
const action = (page: Page, id: string, name: string) =>
  page.locator(`[data-layout-row="${id}"] [data-layout-action="${name}"]`);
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
        if (!localStorage.getItem(key)) localStorage.setItem(key, legacy);
      },
      { legacy, key: panelPreferenceKey },
    );
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "light" : "dark");
    await page.locator(".ds-library-add").first().click();
    const project = await documentState(page);
    const left = column(page, "left").locator(".ds-panel-resizer");
    await expect(left).toHaveAttribute("aria-valuenow", "330");
    await openMenu(page);
    const dialog = page.locator("dialog.ds-arrange-dialog");
    await expect(dialog).toBeVisible();
    // Keyboard-only move, reorder, and inspect the arranged layout.
    await action(page, "layers", "side").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => panels(page, "left")).toEqual(["library", "layers"]);
    await action(page, "layers", "up").press("Space");
    await expect.poll(() => panels(page, "left")).toEqual(["layers", "library"]);
    await action(page, "properties", "side").click();
    await expect.poll(() => panels(page, "left")).toEqual(["layers", "library", "properties"]);
    await action(page, "layers", "visible").click();
    await expect.poll(() => panels(page, "left")).toEqual(["library", "properties"]);
    await action(page, "layers", "visible").click();
    const grip = dialog.locator('[data-layout-row="library"] .ds-arrange-grip'),
      target = dialog.locator('[data-layout-dock="right"]');
    const box = (await grip.boundingBox())!,
      to = (await target.boundingBox())!;
    const drag = async () => {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
      await expect(target).toHaveAttribute("data-destination", "true");
    };
    const prior = await store(page);
    await drag();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    expect(await store(page)).toBe(prior);
    await drag();
    await page.mouse.up();
    await expect.poll(() => panels(page, "right")).toEqual(["library"]);
    await info.attach("desktop-arrangement-menu", {
      body: await dialog.screenshot(),
      contentType: "image/png",
    });
    await dialog.getByRole("button", { name: copy.arrangement.done }).click();
    const horizontal = column(page, "left").locator(".ds-inspector-divider");
    const before = Number(await horizontal.getAttribute("aria-valuenow"));
    await horizontal.press("ArrowDown");
    expect(Number(await horizontal.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
    const raw = await store(page);
    const edge = (await left.boundingBox())!;
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + 36, edge.y + edge.height / 2, { steps: 6 });
    await expect(left).toHaveAttribute("aria-valuenow", "366");
    expect(await store(page)).toBe(raw);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(left).toHaveAttribute("aria-valuenow", "330");
    await left.press("ArrowRight");
    await expect(left).toHaveAttribute("aria-valuenow", "346");
    await page.locator("#ds-desktop-library").click();
    await expect(column(page, "left")).toHaveAttribute("data-collapsed", "true");
    await page.locator("#ds-desktop-library").click();
    await settle(page);
    expect(await documentState(page)).toEqual(project);
    await mkdir(root, { recursive: true });
    const filename = `${root}/${locale}-rearranged.png`;
    await page.screenshot({ path: filename });
    await info.attach("rearranged-workspace", { path: filename, contentType: "image/png" });
    await page.reload();
    await expect.poll(() => panels(page, "left")).toEqual(["layers", "properties"]);
    await expect(left).toHaveAttribute("aria-valuenow", "346");
    await page.setViewportSize({ width: 390, height: 844 });
    await selectMobileTab(page, "properties");
    await expect(page.locator("#ds-mobile-tools")).toBeVisible();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-dock", "bottom");
    await expect(page.locator(".ds-arrange-trigger")).toHaveCount(0);
    await expect(page.locator("#ds-inspector-panel .ds-garment-settings")).toBeVisible();
    expect(await store(page, panelPreferenceKey)).toBe(legacy);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => panels(page, "right")).toEqual(["library"]);
    await openMenu(page);
    await dialog.getByRole("button", { name: copy.arrangement.reset }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => panels(page, "left")).toEqual(["library"]);
    await expect.poll(() => panels(page, "right")).toEqual(["properties", "layers"]);
    await expect(left).toHaveAttribute("aria-valuenow", "320");
    expect(await store(page, panelPreferenceKey)).toBe(legacy);
  });
}
test("unknown versions and malformed local storage hydrate to the default desktop layout", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/en/design-studio")).text();
  expect(html).toContain('data-pane="library"');
  expect(html).toContain('data-pane="layers"');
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
    await expect.poll(() => panels(page, "left")).toEqual(["library"]);
    await expect.poll(() => panels(page, "right")).toEqual(["properties", "layers"]);
    await expect(column(page, "left").locator(".ds-panel-resizer")).toHaveAttribute(
      "aria-valuenow",
      "320",
    );
  }
});

test("artwork stays rendered in both exposed gutters through pan, zoom, clipping, rearrangement and Fit", async ({
  page,
}, info) => {
  await page.goto("/en/design-studio");
  await setStudioTheme(page, "dark");
  await page.locator(".ds-library-add").first().click();
  await page.locator(".ds-garments canvas").waitFor();
  await mkdir(root, { recursive: true });
  const viewport = page.locator(".ds-viewport"),
    hand = page.locator(".ds-hand"),
    clip = page.locator(".ds-clip-toggle");
  const project = await documentState(page);
  const samples = [];
  for (const side of ["left", "right"] as const) {
    if (side === "right") {
      await openMenu(page);
      await action(page, "layers", "side").click();
      await page.getByRole("button", { name: en.designStudio.arrangement.done }).click();
      await column(page, "right").locator(".ds-panel-resizer").press("ArrowLeft");
      await page.locator(".ds-view-control button").nth(2).click();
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
      panel = (await column(page, side).boundingBox())!;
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
      if (mode === "off") await clip.click();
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
    const wins = await column(page, side).evaluate((el) => {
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
    await clip.click();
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
  await action(page, "layers", "side").click();
  const original = await store(page);
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException("Storage unavailable", "QuotaExceededError");
      setItem.call(this, name, value);
    };
  }, desktopLayoutKey);
  await action(page, "library", "side").click();
  await expect.poll(() => panels(page, "left")).toEqual(["layers"]);
  expect(await store(page)).toBe(original);
  const other = await context.newPage();
  await other.goto("/en/design-studio");
  await other.evaluate((key) => localStorage.removeItem(key), desktopLayoutKey);
  await expect.poll(() => panels(page, "left")).toEqual(["library"]);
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
      await page.locator(".ds-library-add").first().click();
      if (paint === "expanded") {
        const x = page
          .locator(".ds-properties")
          .getByRole("spinbutton", { name: en.designStudio.editor.centerX, exact: true });
        await x.fill("16");
        await x.press("Enter");
      }
      await page.locator(".ds-clip-toggle").click();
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
      const handle = column(page, "left").locator(".ds-panel-resizer"),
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
        .toBeCloseTo(28, 0);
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
