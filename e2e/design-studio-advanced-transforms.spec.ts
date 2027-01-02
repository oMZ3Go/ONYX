import { editSelection, showLayers, openTool } from "./studio-panels";
import { setStudioView, selectMobileTab } from "./studio-controls";
import { mkdir, writeFile } from "node:fs/promises";
import { test, expect, type Page, type Locator } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import type { Transform } from "../src/modules/design-studio/editor/document";
import { setStudioTheme } from "./studio-controls";

const evidence = ".cache/phase-03/advanced-transforms";
const directions = {
  nw: [-1, -1, "se"],
  n: [0, -1, "s"],
  ne: [1, -1, "sw"],
  e: [1, 0, "w"],
  se: [1, 1, "nw"],
  s: [0, 1, "n"],
  sw: [-1, 1, "ne"],
  w: [-1, 0, "e"],
} as const;
const surfaceFor = (page: Page, side: "front" | "back") =>
  page.locator(`.ds-garments [data-editor-side="${side}"]`);
async function current(surface: Locator): Promise<Transform> {
  return JSON.parse((await surface.locator(".ds-object-hit").getAttribute("data-transform"))!);
}
async function center(locator: Locator) {
  const b = (await locator.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
async function number(page: Page, label: string, n: number) {
  const input = page.getByRole("spinbutton", { name: label, exact: true });
  await input.fill(String(n));
  await input.press("Enter");
}
async function pixels(surface: Locator) {
  return surface.locator(".ds-artwork-render canvas").evaluate(async (node) => {
    const c = node as HTMLCanvasElement;
    const rgba = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rgba.buffer)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
  });
}

// Sample coverage on a regular grid aligned to the unmirrored, rotated object.
// Averaging a 3x3 neighborhood tolerates subpixel rasterization of the dragon's fine lines.
async function coverage(surface: Locator, t: Transform) {
  return surface.locator(".ds-artwork-render canvas").evaluate((node, transform) => {
    const canvas = node as HTMLCanvasElement;
    const { width, height } = canvas;
    const rgba = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    const a = (transform.rotationDeg * Math.PI) / 180;
    return Array.from({ length: 17 }, (_, row) =>
      Array.from({ length: 17 }, (_, column) => {
        const x = ((column - 8) / 18) * transform.width,
          y = ((row - 8) / 18) * transform.height;
        const px = Math.round(
          ((transform.centerX + x * Math.cos(a) - y * Math.sin(a)) * width) / 1774,
        );
        const py = Math.round(
          ((transform.centerY + x * Math.sin(a) + y * Math.cos(a)) * height) / 887,
        );
        let alpha = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) alpha += rgba[((py + dy) * width + px + dx) * 4 + 3]!;
        return alpha / 9;
      }),
    );
  }, t);
}

for (const locale of ["ar", "en"] as const)
  for (const side of ["front", "back"] as const) {
    const copy = { en, ar }[locale].designStudio;
    test(`${locale} ${side}: eight physical resize anchors, stationary press, mirrored history and numeric linkage`, async ({
      page,
    }, info) => {
      test.setTimeout(90000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/${locale}/design-studio`);
      await setStudioTheme(page, locale === "en" ? "dark" : "light");
      await setStudioView(page, side);
      await openTool(page, "artwork");
      await page.locator(".ds-artwork").nth(1).click();
      await page.getByRole("button", { name: copy.properties.add, exact: true }).click();
      await editSelection(page);
      const surface = surfaceFor(page, side),
        controls = page.locator(".ds-transform-controls");
      const pageState = page.locator(".ds-page");
      const undo = page.getByRole("button", { name: copy.workspace.undo, exact: true });
      const redo = page.getByRole("button", { name: copy.workspace.redo, exact: true });
      const link = controls.getByRole("button", {
        name: copy.elementPanel.proportional,
        exact: true,
      });
      await expect(link).toHaveAttribute("aria-pressed", "true");
      await link.click();
      const placed = await current(surface);
      await number(page, copy.editor.width, 270);
      expect(await current(surface)).toEqual({ ...placed, width: 270 });
      await number(page, copy.editor.height, 180);
      await link.click();
      const angle = side === "front" ? 31 : -54;
      await number(page, copy.editor.rotationDeg, angle);
      if (side === "back")
        await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
      await expect(surface.locator(".ds-transform-handle")).toHaveCount(9);
      const mirror = page.locator(".ds-element-actions").getByRole("button", {
        name: side === "front" ? copy.elementPanel.flipX : copy.elementPanel.flipY,
        exact: true,
      });
      const unflipped = await current(surface);
      await settle(page);
      const originalPixels = await pixels(surface);
      const originalCoverage = await coverage(surface, unflipped);
      await mirror.click();
      await settle(page);
      const mirroredPixels = await pixels(surface);
      expect(mirroredPixels).not.toBe(originalPixels);
      const reflected = await coverage(surface, unflipped);
      const difference = (horizontal: boolean, vertical: boolean) =>
        reflected.reduce(
          (total, row, y) =>
            total +
            row.reduce(
              (sum, value, x) =>
                sum +
                Math.abs(
                  value - originalCoverage[vertical ? 16 - y : y]![horizontal ? 16 - x : x]!,
                ),
              0,
            ),
          0,
        ) / 289;
      const mirrorError = difference(side === "front", side === "back");
      const otherAxisError = difference(side === "back", side === "front");
      expect(mirrorError).toBeLessThan(otherAxisError * 0.6);
      expect(mirrorError).toBeLessThan(difference(false, false) * 0.6);
      const original = await current(surface);
      expect(original).toEqual({ ...unflipped, [side === "front" ? "flipX" : "flipY"]: true });
      await undo.click();
      await settle(page);
      expect(await pixels(surface)).toBe(originalPixels);
      await redo.click();
      await settle(page);
      expect(await pixels(surface)).toBe(mirroredPixels);
      const measurements = [];
      for (const [key, [x, y, opposite]] of Object.entries(directions)) {
        const handle = surface.getByRole("button", {
          name: copy.editor.handles[key as keyof typeof directions],
          exact: true,
        });
        const fixed = surface.locator(`[data-handle="${opposite}"]`);
        const anchor = await center(fixed),
          start = await center(handle);
        const box = (await surface.boundingBox())!;
        const rad = (angle * Math.PI) / 180;
        const ideal = {
          x:
            box.x +
            (box.width / 1774) *
              (original.centerX +
                (x * original.width * Math.cos(rad) - y * original.height * Math.sin(rad)) / 2),
          y:
            box.y +
            (box.height / 887) *
              (original.centerY +
                (x * original.width * Math.sin(rad) + y * original.height * Math.cos(rad)) / 2),
        };
        expect(distance(start, ideal), `${key} overlay on the rotated artwork`).toBeLessThan(0.6);
        // Deliberately grab a little off-center. Pointer-down cannot snap the geometry to that point.
        await page.mouse.move(start.x + 1, start.y - 2);
        const revision = await pageState.getAttribute("data-document-revision");
        const history = Number(await pageState.getAttribute("data-undo-count"));
        await page.mouse.down();
        await settle(page);
        const stationary = distance(start, await center(handle));
        expect(stationary, `${key} stationary press`).toBeLessThan(0.1);
        await page.mouse.up();
        expect(await current(surface)).toEqual(original);
        await expect(pageState).toHaveAttribute("data-document-revision", revision!);
        await expect(pageState).toHaveAttribute("data-undo-count", String(history));
        await page.mouse.down();
        await page.mouse.move(
          start.x + 1 + (start.x - anchor.x) * 0.24,
          start.y - 2 + (start.y - anchor.y) * 0.24,
          { steps: 5 },
        );
        await settle(page);
        const anchorDrift = distance(anchor, await center(fixed));
        expect(anchorDrift, `${key} opposite anchor during gesture`).toBeLessThan(0.65);
        expect(distance(start, await center(handle))).toBeGreaterThan(4);
        await page.mouse.up();
        const result = await current(surface);
        expect(result.width / original.width).toBeCloseTo(x ? 1.24 : 1, 1);
        expect(result.height / original.height).toBeCloseTo(y ? 1.24 : 1, 1);
        if (!x) expect(result.width).toBe(original.width);
        if (!y) expect(result.height).toBe(original.height);
        if (x && y)
          expect(result.width / result.height).toBeCloseTo(original.width / original.height, 9);
        expect(result).toMatchObject({
          rotationDeg: angle,
          flipX: original.flipX,
          flipY: original.flipY,
        });
        await expect(
          controls.getByRole("spinbutton", { name: copy.editor.width, exact: true }),
        ).toHaveValue(String(Number(result.width.toFixed(3))));
        await expect(pageState).toHaveAttribute("data-undo-count", String(history + 1));
        await undo.click();
        expect(await current(surface)).toEqual(original);
        if (key === "ne") {
          await redo.click();
          expect(await current(surface)).toEqual(result);
          await undo.click();
        }
        measurements.push({
          handle: key,
          stationaryCssPixels: stationary,
          oppositeAnchorDriftCssPixels: anchorDrift,
        });
      }
      await mkdir(evidence, { recursive: true });
      const base = `${evidence}/${locale}-${side}`;
      await page.screenshot({ path: `${base}.png` });
      const data = {
        locale,
        side,
        angle,
        zoom: await page.locator(".ds-viewport").getAttribute("data-zoom"),
        originalPixels,
        mirroredPixels,
        mirrorError,
        otherAxisError,
        measurements,
      };
      await writeFile(`${base}.json`, JSON.stringify(data, null, 2));
      await info.attach("transforms", { path: `${base}.json`, contentType: "application/json" });
    });
  }

test("Both keeps mirror on the active garment, honors lock, and explains a mixed-axis selection", async ({
  page,
}) => {
  const copy = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").nth(1).click();
  await page.getByRole("button", { name: copy.properties.add, exact: true }).click();
  await setStudioView(page, "front");
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").first().click();
  await page.getByRole("button", { name: copy.properties.add, exact: true }).click();
  await editSelection(page);
  const controls = page.locator(".ds-transform-controls");
  await number(page, copy.editor.rotationDeg, 45);
  await setStudioView(page, "both");
  const front = surfaceFor(page, "front"),
    back = surfaceFor(page, "back");
  const frontBefore = await current(front),
    backBefore = await current(back);
  const mirror = page
    .locator(".ds-element-actions")
    .getByRole("button", { name: copy.elementPanel.flipX, exact: true });
  await mirror.click();
  expect(await current(front)).toEqual({ ...frontBefore, flipX: true });
  expect(await current(back)).toEqual(backBefore);
  await page
    .locator(".ds-element-actions")
    .getByRole("button", { name: copy.editor.lock, exact: true })
    .click();
  await expect(mirror).toBeDisabled();
  await expect(front.locator(".ds-transform-handle")).toHaveCount(0);
  await page
    .locator(".ds-element-actions")
    .getByRole("button", { name: copy.editor.unlock, exact: true })
    .click();
  await page
    .locator(".ds-element-actions")
    .getByRole("button", { name: copy.editor.duplicate, exact: true })
    .click();
  await editSelection(page);
  await number(page, copy.editor.rotationDeg, 10);
  await showLayers(page);
  await page.locator(".ds-editor-layer input").last().check();
  await page.locator(".ds-layer-edit").click();
  await expect(controls.getByText(copy.elementPanel.mixedAxes, { exact: true })).toBeVisible();
  await expect(front.locator(".ds-transform-handle")).toHaveCount(5);
  await expect(front.locator('[data-handle="n"]')).toHaveCount(0);
});

test("the rotation grip remains reachable at quarter and half turns near the selection controls", async ({
  page,
}) => {
  const copy = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").first().click();
  await page.getByRole("button", { name: copy.properties.add, exact: true }).click();
  await editSelection(page);
  const surface = surfaceFor(page, "back");
  await expect(page.locator(".ds-context-toolbar button:visible")).toHaveCount(8);
  for (const degrees of [90, 180, -90, 0]) {
    if (degrees === -90) {
      const viewport = (await page.locator(".ds-viewport").boundingBox())!,
        registration = (await surface.boundingBox())!;
      await number(
        page,
        copy.editor.centerY,
        ((viewport.y + viewport.height - 90 - registration.y) * 887) / registration.height,
      );
    }
    await number(page, copy.editor.rotationDeg, degrees);
    await settle(page);
    const handle = surface.locator('[data-handle="rotate"]');
    const position = await center(handle);
    if (degrees === 0)
      expect((await page.locator(".ds-context-toolbar").boundingBox())!.x).toBeGreaterThan(
        position.x,
      );
    expect(
      await handle.evaluate((node, p) => document.elementFromPoint(p.x, p.y) === node, position),
      `rotation handle reachable at ${degrees}°`,
    ).toBe(true);
    const count = await page.locator(".ds-page").getAttribute("data-undo-count");
    await page.mouse.click(position.x, position.y);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", count!);
  }
});

test("physical grip centers own their drag at minimum zoom and on thin rotated artwork", async ({
  page,
}) => {
  const copy = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").first().click();
  await page.getByRole("button", { name: copy.properties.add, exact: true }).click();
  await editSelection(page);
  const surface = surfaceFor(page, "back"),
    undo = page.getByRole("button", { name: copy.workspace.undo, exact: true });
  const zoomOut = page.getByRole("button", { name: copy.workspace.zoomOut, exact: true });
  await number(page, copy.editor.rotationDeg, 27);
  await page.getByRole("button", { name: copy.elementPanel.flipX, exact: true }).click();
  for (let clicks = 0; clicks < 9 && (await zoomOut.isEnabled()); clicks++) await zoomOut.click();
  await expect(page.locator(".ds-viewport")).toHaveAttribute("data-zoom", "25");
  for (const shape of ["minimum zoom", "thin at fit"]) {
    if (shape === "thin at fit") {
      await page.locator(".ds-fit").click();
      await page.getByRole("button", { name: copy.elementPanel.proportional, exact: true }).click();
      await number(page, copy.editor.width, 120);
      await number(page, copy.editor.height, 40);
    }
    const original = await current(surface);
    for (const [key, [x, y, opposite]] of Object.entries(directions)) {
      const locator = surface.locator(`[data-handle="${key}"]`),
        start = await center(locator);
      const fixed = surface.locator(`[data-handle="${opposite}"]`),
        anchor = await center(fixed);
      const real = await page.evaluate(
        (p) => document.elementFromPoint(p.x, p.y)?.closest("button")?.dataset.handle,
        start,
      );
      expect(real, `${shape}: physical center of ${key}`).toBe(key);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(
        start.x + (start.x - anchor.x) * 0.6,
        start.y + (start.y - anchor.y) * 0.6,
        { steps: 4 },
      );
      await page.mouse.up();
      const after = await current(surface);
      expect(distance(anchor, await center(fixed))).toBeLessThan(0.5);
      expect(after.width / original.width).toBeCloseTo(x ? 1.6 : 1, 1);
      expect(after.height / original.height).toBeCloseTo(y ? 1.6 : 1, 1);
      if (!x) expect(after.width).toBe(original.width);
      if (!y) expect(after.height).toBe(original.height);
      await undo.click();
      expect(await current(surface)).toEqual(original);
    }
    const body = surface.locator(".ds-object-hit"),
      middle = await center(body);
    expect(
      await body.evaluate((node, p) => document.elementFromPoint(p.x, p.y) === node, middle),
    ).toBe(true);
  }
});

test.describe("touch transform handles", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("a rotated edge stretches one dimension, touch cancellation restores the last committed shape", async ({
    page,
    context,
  }) => {
    const copy = en.designStudio;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en/design-studio");
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-artwork").first().tap();
    await page.locator(".ds-image-preview:modal .ds-preview-add").tap();
    await selectMobileTab(page, "properties");
    await number(page, copy.editor.rotationDeg, 28);
    await page.locator(".ds-sheet-close").click();
    await page.locator("#ds-tools-menu").click();
    const out = page.locator("#ds-tools-menu-menu [data-item=zoomOut]");
    for (let clicks = 0; clicks < 9 && (await out.isEnabled()); clicks++) await out.click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-zoom", "25");
    await settle(page);
    const surface = surfaceFor(page, "back"),
      edge = surface.locator('[data-handle="e"]'),
      opposite = surface.locator('[data-handle="w"]');
    expect(
      await surface.locator(".ds-transform-handle").evaluateAll((handles) =>
        handles.every((handle) => {
          const b = handle.getBoundingClientRect();
          return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === handle;
        }),
      ),
    ).toBe(true);
    const before = await current(surface),
      start = await center(edge),
      fixed = await center(opposite);
    const history = Number(await page.locator(".ds-page").getAttribute("data-undo-count"));
    const client = await context.newCDPSession(page);
    try {
      for (const end of ["touchCancel", "touchEnd"] as const) {
        await client.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ ...start, id: 1 }],
        });
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            {
              x: start.x + (start.x - fixed.x) * 0.85,
              y: start.y + (start.y - fixed.y) * 0.85,
              id: 1,
            },
          ],
        });
        await settle(page);
        expect(distance(start, await center(edge))).toBeGreaterThan(5);
        expect(distance(fixed, await center(opposite))).toBeLessThan(0.65);
        await client.send("Input.dispatchTouchEvent", { type: end, touchPoints: [] });
        if (end === "touchCancel") {
          expect(await current(surface)).toEqual(before);
          await expect(page.locator(".ds-page")).toHaveAttribute(
            "data-undo-count",
            String(history),
          );
        }
      }
      const after = await current(surface);
      expect(after.width).toBeGreaterThan(before.width);
      expect(after.height).toBe(before.height);
      await expect(page.locator(".ds-page")).toHaveAttribute(
        "data-undo-count",
        String(history + 1),
      );
    } finally {
      await client.detach();
    }
  });
});
