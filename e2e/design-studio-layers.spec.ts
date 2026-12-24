import { showLayers, openTool } from "./studio-panels";
import { setStudioView, selectMobileTab } from "./studio-controls";
import sharp from "sharp";
import { test, expect, type Page, type Locator } from "./browser-test";
import { studioImagesReady } from "./studio-images";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const copies = { en: en.designStudio, ar: ar.designStudio };
type Locale = keyof typeof copies;
const rows = (page: Page) => page.locator(".ds-layer-list > li");
const order = (page: Page) =>
  rows(page).evaluateAll((items) => items.map((el) => (el as HTMLElement).dataset.layerId!));
async function add(page: Page, locale: Locale, index: number) {
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").nth(index).click();
  await page.getByRole("button", { name: copies[locale].properties.add, exact: true }).click();
  await showLayers(page);
  await expect(rows(page).first().getByRole("checkbox")).toBeChecked();
}
async function pixels(page: Page) {
  const canvas = page.locator(".ds-garments canvas");
  let png = "";
  await expect
    .poll(async () => {
      png = await canvas.evaluate(async (canvas: HTMLCanvasElement) => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        // Showing a layer starts an asynchronous original-image decode. Wait for
        // actual ink before retaining its isolated reference bitmap.
        const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
        let painted = 0;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i]! >= 220 && ++painted > 150) return canvas.toDataURL();
        }
        return "";
      });
      return Boolean(png);
    })
    .toBe(true);
  return sharp(Buffer.from(png.split(",")[1]!, "base64"))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
}
type Bitmap = Awaited<ReturnType<typeof pixels>>;
// At overlapping, nearly opaque pixels the composite must be closer to its upper artwork.
function expectOnTop(result: Bitmap, upperReference: Bitmap, lowerReference: Bitmap) {
  for (const { info } of [upperReference, lowerReference]) {
    expect([info.width, info.height, info.channels]).toEqual([
      result.info.width,
      result.info.height,
      4,
    ]);
  }
  const composite = result.data,
    upper = upperReference.data,
    lower = lowerReference.data;
  let compared = 0,
    wrong = 0;
  for (let i = 0; i < composite.length; i += 4) {
    if (upper[i + 3]! < 220 || lower[i + 3]! < 220) continue;
    let contrast = 0,
      diffUpper = 0,
      diffLower = 0;
    for (let c = i; c < i + 3; c++) {
      contrast += Math.abs(upper[c]! - lower[c]!);
      diffUpper += Math.abs(composite[c]! - upper[c]!);
      diffLower += Math.abs(composite[c]! - lower[c]!);
    }
    if (contrast < 100) continue;
    compared++;
    if (diffUpper >= diffLower) wrong++;
  }
  expect(compared).toBeGreaterThan(150);
  expect(wrong).toBe(0);
  return compared;
}
async function point(locator: Locator, fraction = 0.5) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height * fraction };
}
async function dragTo(page: Page, from: Locator, to: Locator, fraction: number) {
  const a = await point(from.locator(".ds-layer-grip"));
  const b = await point(to, fraction);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
}

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: layer list, actual overlapping pixels, pointer and keyboard order share history`, async ({
    page,
  }) => {
    const copy = copies[locale];
    await page.goto(`/${locale}/design-studio`);
    await studioImagesReady(page);
    await add(page, locale, 0);
    await add(page, locale, 1);
    // Both prints contain sparse, translucent ink. Camera magnification increases
    // the sample density of their actual overlap without adding a document edit.
    const zoom = page.getByRole("button", { name: copy.workspace.zoomIn, exact: true });
    for (let step = 0; step < 8; step++) await zoom.click();
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-zoom", "300");
    const initial = await order(page);
    const top = page.locator(`[data-layer-id="${initial[0]}"]`);
    const bottom = page.locator(`[data-layer-id="${initial[1]}"]`);
    await top.locator(".ds-layer-button").nth(1).click();
    const lowerPixels = await pixels(page);
    await top.locator(".ds-layer-button").nth(1).click();
    await bottom.locator(".ds-layer-button").nth(1).click();
    const upperPixels = await pixels(page);
    await bottom.locator(".ds-layer-button").nth(1).click();
    const initialCoverage = expectOnTop(await pixels(page), upperPixels, lowerPixels);
    const history = Number(await page.locator(".ds-page").getAttribute("data-undo-count"));
    const revision = await page.locator(".ds-page").getAttribute("data-document-revision");
    await dragTo(page, bottom, top, 0.2);
    await expect(top).toHaveAttribute("data-insert", "before");
    await expect(bottom).toHaveAttribute("data-dragging", "true");
    const ghost = page.locator(".ds-layer-ghost:popover-open");
    await expect(ghost).toBeVisible();
    await expect(ghost).toHaveCSS("pointer-events", "none");
    await expect(ghost.locator(".ds-layer-thumbnail img")).toBeVisible();
    await expect(ghost.locator("bdi")).toHaveText(
      await bottom.locator(".ds-layer-text bdi").innerText(),
    );
    await expect(page.locator(".ds-transform-controls")).toBeHidden();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(ghost).toHaveCount(0);
    expect(await order(page)).toEqual(initial);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", revision!);
    await dragTo(page, bottom, bottom, 0.7);
    await page.mouse.up();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(history));
    await dragTo(page, bottom, top, 0.2);
    await page.mouse.up();
    await expect.poll(() => order(page)).toEqual([...initial].reverse());
    await expect(ghost).toHaveCount(0);
    await expect(page.locator(".ds-transform-controls")).toBeHidden();
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(history + 1));
    await expect(top.getByRole("checkbox")).toBeChecked();
    await expect(bottom.getByRole("checkbox")).not.toBeChecked();
    const reorderedCoverage = expectOnTop(await pixels(page), lowerPixels, upperPixels);
    await test.info().attach("layer-order-pixel-coverage", {
      contentType: "application/json",
      body: JSON.stringify({
        width: upperPixels.info.width,
        height: upperPixels.info.height,
        initialCoverage,
        reorderedCoverage,
      }),
    });
    await page.getByRole("button", { name: copy.workspace.fit, exact: true }).click();
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-zoom", "100");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(history + 1));
    await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
    expect(await order(page)).toEqual(initial);
    await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
    expect(await order(page)).toEqual([...initial].reverse());
    await expect(page.locator(".ds-layer-order-toggle")).toHaveCount(0);
    const up = page.getByRole("button", { name: copy.layers.up, exact: true });
    await up.focus();
    await up.press("Enter");
    expect(await order(page)).toEqual(initial);
    await expect(up).toBeDisabled();
    const down = page.getByRole("button", { name: copy.layers.down, exact: true });
    await down.focus();
    await down.press("Space");
    expect(await order(page)).toEqual([...initial].reverse());
    await top.locator(".ds-layer-grip").press("Home");
    expect(await order(page)).toEqual(initial);
    await top.locator(".ds-layer-button").first().click();
    await expect(top.locator(".ds-layer-grip")).toBeDisabled();
    await expect(down).toBeDisabled();
    await expect(top.locator(".ds-layer-button").nth(1)).toBeDisabled();
    await top.locator(".ds-layer-button").first().click();
    await top.locator(".ds-layer-button").nth(1).click();
    await expect(top.locator(".ds-layer-grip")).toBeDisabled();
    await expect(down).toBeDisabled();
    await top.locator(".ds-layer-button").nth(1).click();
    await expect(down).toBeEnabled();
    await setStudioView(page, "front");
    await expect(rows(page)).toHaveCount(0);
    await add(page, locale, 2);
    const front = await order(page);
    await expect(page.locator(".ds-layer-order-toggle")).toHaveCount(0);
    await expect(page.getByRole("button", { name: copy.layers.front, exact: true })).toBeDisabled();
    await setStudioView(page, "both");
    const targets = page.locator(".ds-editor-layers .ds-editor-side");
    await targets
      .getByRole("button", {
        name: `${copy.workspace.back} · ${copy.editor.layerSide}`,
        exact: true,
      })
      .click();
    await showLayers(page);
    expect(await order(page)).toEqual(initial);
    await expect(page.locator(".ds-layer-order-toggle")).toHaveCount(0);
    await page.getByRole("button", { name: copy.layers.back, exact: true }).click();
    expect(await order(page)).toEqual([...initial].reverse());
    await page.getByRole("button", { name: copy.layers.front, exact: true }).click();
    expect(await order(page)).toEqual(initial);
    await targets
      .getByRole("button", {
        name: `${copy.workspace.front} · ${copy.editor.layerSide}`,
        exact: true,
      })
      .click();
    await showLayers(page);
    expect(await order(page)).toEqual(front);
  });
}

test.describe("touch layers", () => {
  test.use({ hasTouch: true, viewport: { width: 1300, height: 900 } });
  test("Arabic layer handles reorder inside a docked panel while row content scrolls natively", async ({
    page,
    context,
  }) => {
    const copy = copies.ar;
    await page.goto("/ar/design-studio");
    for (const index of [0, 1, 2, 3, 0, 1, 2, 3]) await add(page, "ar", index);
    await page.setViewportSize({ width: 390, height: 844 });
    await selectMobileTab(page, "layers");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-dock", "bottom");
    const original = await order(page);
    const row = rows(page).nth(3);
    await row.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const client = await context.newCDPSession(page);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
      p?: { x: number; y: number },
    ) => client.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ ...p, id: 1 }] : [] });
    const scroller = page.locator("#ds-inspector-panel .ds-inspector");
    const initialScroll = await scroller.evaluate((el) => el.scrollTop);
    await selectMobileTab(page, "properties");
    await expect(page.locator(".ds-transform-controls")).toBeVisible();
    await selectMobileTab(page, "layers");
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(initialScroll);
    const start = await point(row.locator(".ds-layer-name"));
    await touch("touchStart", start);
    for (const dy of [8, 20, 36, 56]) await touch("touchMove", { x: start.x, y: start.y - dy });
    await touch("touchEnd");
    // Chromium can keep moving the panel after the finger lifts, even across an instant recenter.
    // Sample rendered positions because CDP touch gestures do not always deliver scrollend.
    const settledScroll = await scroller.evaluate(async (el, initial) => {
      let previous = el.scrollTop;
      let stableFrames = 0;
      while (stableFrames < 3) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const current = el.scrollTop;
        stableFrames = current > initial && current === previous ? stableFrames + 1 : 0;
        previous = current;
      }
      return previous;
    }, initialScroll);
    expect(settledScroll).toBeGreaterThan(initialScroll);
    expect(await order(page)).toEqual(original);
    const target = rows(page).nth(2);
    const sheet = page.locator(".ds-panel-dialog");
    const beginReorder = async () => {
      await expect(sheet).toHaveJSProperty("open", true);
      await sheet.evaluate(async (el) => {
        await Promise.allSettled(el.getAnimations().map((animation) => animation.finished));
      });
      // Native scroll and grip edge scrolling both move rows between gestures.
      await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const grip = row.locator(".ds-layer-grip");
      const { from, dest, ownsFrom, ownsDest } = await grip.evaluate((el, targetId) => {
        const destination = el
          .closest("ol")!
          .querySelector(`[data-layer-id="${CSS.escape(targetId)}"]`)!;
        const start = el.getBoundingClientRect();
        const end = destination.getBoundingClientRect();
        const from = { x: start.left + start.width / 2, y: start.top + start.height / 2 };
        const dest = { x: end.left + end.width / 2, y: end.top + end.height / 4 };
        return {
          from,
          dest,
          ownsFrom: el.contains(document.elementFromPoint(from.x, from.y)),
          ownsDest: destination.contains(document.elementFromPoint(dest.x, dest.y)),
        };
      }, original[2]!);
      expect(ownsFrom, "The drag handle owns its physical center").toBe(true);
      expect(ownsDest, "The destination row is exposed at the insertion point").toBe(true);
      await touch("touchStart", from);
      await touch("touchMove", dest);
      await expect(row).toHaveAttribute("data-dragging", "true");
      await expect(target).toHaveAttribute("data-insert", "before");
      const ghost = page.locator(".ds-layer-ghost:popover-open");
      await expect(ghost).toBeInViewport({ ratio: 0.99 });
      const rect = (await ghost.boundingBox())!;
      expect(rect.y + rect.height).toBeLessThan(dest.y - 20);
      await expect(sheet).toHaveAttribute("data-tab", "layers");
    };
    const count = Number(await page.locator(".ds-page").getAttribute("data-undo-count"));
    await beginReorder();
    await touch("touchCancel");
    await expect(page.locator(".ds-layer-ghost")).toHaveCount(0);
    await expect(row).toHaveAttribute("data-dragging", "false");
    expect(await order(page)).toEqual(original);
    await beginReorder();
    await page.keyboard.press("Escape");
    await expect(page.locator("#ds-mobile-tools")).toBeVisible();
    await expect(row).toHaveAttribute("data-dragging", "false");
    await touch("touchEnd");
    // A second input can suspend the retained panel before the first finger lifts.
    await beginReorder();
    await page.locator("#ds-fullscreen").evaluate((el: HTMLButtonElement) => el.click());
    await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "true");
    await expect(row).toHaveAttribute("data-dragging", "false");
    await page.keyboard.press("Escape");
    await expect(page.locator("#ds-mobile-tools")).toBeVisible();
    await touch("touchEnd");
    expect(await order(page)).toEqual(original);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(count));
    await beginReorder();
    await touch("touchEnd");
    const reordered = [...original];
    [reordered[2], reordered[3]] = [original[3]!, original[2]!];
    await expect.poll(() => order(page)).toEqual(reordered);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(count + 1));
    await expect(page.locator(".ds-page")).toHaveAttribute("data-panel-dock", "bottom");
    await expect(page.locator(".ds-layer-ghost")).toHaveCount(0);
    for (const [action, expected] of [
      [copy.workspace.undo, original],
      [copy.workspace.redo, reordered],
    ] as const) {
      await page.getByRole("button", { name: action, exact: true }).press("Space");
      await expect.poll(() => order(page)).toEqual(expected);
    }
    await client.detach();
  });
});
