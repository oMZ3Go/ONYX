import { editSelection, openTool, showLayers } from "./studio-panels";
import { mkdir, writeFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "./browser-test";
import {
  openStudioSettings,
  confirmStudioSettings,
  setStudioView,
  toggleStudioSetting,
  selectMobileTab,
  setStudioTheme,
  showEditingTools,
} from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import type { Transform } from "../src/modules/design-studio/editor/document";

const output = ".cache/phase-03/studio-guides";
const viewport = (p: Page) => p.locator(".ds-viewport");
async function center(el: Locator) {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function t(el: Locator): Promise<Transform> {
  return JSON.parse((await el.getAttribute("data-transform"))!);
}
async function frames(p: Page) {
  await p.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}
const residual = (v: number, origin: number, step: number) =>
  Math.abs((v - origin) / step - Math.round((v - origin) / step)) * step;

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: selection appearance uses stationary hits and releases old controls when switched rapidly`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "en" ? "dark" : "light");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").nth(1).click();
    await editSelection(page);
    const xInput = page.getByRole("spinbutton", {
      name: { en, ar }[locale].designStudio.editor.centerX,
      exact: true,
    });
    await xInput.fill("1200");
    await xInput.press("Enter");
    const surface = page.locator(".ds-garments .ds-editor-surface"),
      hits = surface.locator(".ds-object-hit");
    const first = (await hits.first().getAttribute("data-object-id"))!,
      last = (await hits.last().getAttribute("data-object-id"))!;
    await hits.first().focus();
    await page.keyboard.press("Enter");
    await expect(surface).toHaveAttribute("data-selected", first);
    const frame = surface.locator(".ds-selection-box"),
      toolbar = page.locator(".ds-context-toolbar"),
      handle = frame.locator('[data-handle="ne"]');
    const snapshot = await page.evaluate(() => {
      const f = document.querySelector<HTMLElement>(".ds-selection-box")!,
        tb = document.querySelector<HTMLElement>(".ds-context-toolbar")!,
        h = f.querySelector<HTMLElement>('[data-handle="ne"]')!;
      const animations = [
        ...f.getAnimations({ subtree: true }),
        ...tb.getAnimations({ subtree: true }),
      ].filter((a) => a instanceof CSSAnimation);
      const geometry = () => {
        const p = h.getBoundingClientRect(),
          q = tb.querySelector("button")!.getBoundingClientRect();
        return { x: p.x + p.width / 2, y: p.y + p.height / 2, toolbarX: q.x, toolbarY: q.y };
      };
      for (const anim of animations) {
        anim.pause();
        anim.currentTime = 0;
      }
      const before = geometry();
      const hit = document.elementFromPoint(before.x, before.y) === h;
      for (const anim of animations) anim.currentTime = 80;
      const during = geometry();
      return {
        before,
        during,
        hit,
        names: [...new Set(animations.map((a) => (a as CSSAnimation).animationName))],
        markerOpacity: Number(getComputedStyle(h, "::after").opacity),
      };
    });
    expect(snapshot.during).toEqual(snapshot.before);
    expect(snapshot.hit).toBe(true);
    expect(snapshot.names).toEqual(
      expect.arrayContaining(["ds-select-reveal", "ds-marker-reveal", "ds-toolbar-enter"]),
    );
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: `${output}/${locale}-selection.png` });
    await page
      .locator(".ds-canvas")
      .screenshot({ path: `${output}/${locale}-selection-detail.png` });
    await info.attach("selection-midpoint", {
      path: `${output}/${locale}-selection.png`,
      contentType: "image/png",
    });
    await hits.last().focus();
    await page.keyboard.press("Enter");
    await expect(surface).toHaveAttribute("data-selected", last);
    await expect(frame).toHaveCount(1);
    await expect(toolbar).toHaveCount(1);
    await showLayers(page);
    await page.locator(`.ds-editor-layer[data-layer-id="${last}"] input`).uncheck();
    await expect(handle).toHaveCount(0);
    await expect(toolbar).toHaveCount(0);
  });
}

test("magnetic movement of a wrapped source updates the same linked artwork on the opposite side", async ({
  page,
}) => {
  const copy = en.designStudio;
  // Keep the wrapped torso large enough to hit its visible artwork directly, outside recovery grips.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await editSelection(page);
  const number = async (label: string, value: number) => {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value));
    await input.press("Enter");
  };
  await number(copy.editor.width, 300);
  await number(copy.editor.centerX, 588);
  await setStudioView(page, "both");
  await toggleStudioSetting(page, "grid", "snap");
  const source = page.locator('.ds-garments [data-editor-side="back"]'),
    target = page.locator('.ds-garments [data-editor-side="front"]');
  const rect = (await source.boundingBox())!,
    v = (await page.locator(".ds-position-grid").boundingBox())!;
  const targetY = v.y + 32 * Math.round((rect.y + (660 * rect.height) / 887 - v.y) / 32);
  // Start 12 screen pixels off the lattice. The ordinary numeric edit remains exact.
  const precise = ((targetY + 12 - rect.y) * 887) / rect.height;
  await number(copy.editor.centerY, precise);
  await source.locator(".ds-object-hit").focus();
  const native = source.locator(".ds-object-hit"),
    original = await t(native);
  expect(original.centerY).toBe(precise);
  await page.locator(".ds-seam-control input").check();
  const id = (await native.getAttribute("data-object-id"))!;
  const linked = target.locator(`[data-seam-source="${id}"]`);
  await expect(linked.first()).toBeAttached();
  const before = Number(await page.locator(".ds-page").getAttribute("data-undo-count")),
    start = await center(native);
  // The object's center can lie beyond the silhouette here. Grab its visible torso portion.
  const gripX = start.x + (65 * rect.width) / 1774;
  expect(
    await page.evaluate(
      ([x, y]) =>
        document
          .elementFromPoint(x!, y!)
          ?.closest("[data-object-id]")
          ?.getAttribute("data-object-id"),
      [gripX, start.y],
    ),
  ).toBe(id);
  await page.mouse.move(gripX, start.y);
  await page.mouse.down();
  await page.mouse.move(gripX, targetY + 2, { steps: 4 });
  await page.mouse.up();
  expect(Math.abs((await center(native)).y - targetY)).toBeLessThan(0.7);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(before + 1));
  await expect(linked.first()).toBeAttached();
  await expect(target.locator(".ds-object-hit")).toHaveCount(0);
  await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
  expect(await t(native)).toEqual(original);
  await expect(linked.first()).toBeAttached();
});

test.describe("magnetic touch gestures", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("compact controls stay on one row, and touch snap stays independent of pinch and wheel", async ({
    page,
    context,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en/design-studio");
    const view = viewport(page),
      grid = page.locator("#ds-tools-menu-menu [data-item=grid]"),
      magnet = page.locator("#ds-tools-menu-menu [data-item=snap]");
    const sizes = [];
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await frames(page);
      const height = (await view.boundingBox())!.height;
      await showEditingTools(page);
      await grid.tap();
      const m = (await magnet.boundingBox())!,
        g = (await grid.boundingBox())!;
      expect(m.width).toBeGreaterThanOrEqual(44);
      expect(m.height).toBeGreaterThanOrEqual(44);
      expect(m.y).toBeGreaterThanOrEqual(g.y + g.height);
      expect((await view.boundingBox())!.height).toBeCloseTo(height, 0);
      sizes.push({
        width,
        magnetWidth: m.width,
        magnetHeight: m.height,
        verticalOffset: m.y - g.y,
        viewportHeightChange: (await view.boundingBox())!.height - height,
      });
      await grid.tap();
      await expect(magnet).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await showEditingTools(page);
    await grid.tap();
    await magnet.tap();
    await page.keyboard.press("Escape");
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-library-add").first().tap();
    await expect(page.locator(".ds-sheet-close")).toBeHidden();
    await frames(page);
    const art = page.locator(".ds-garments .ds-object-hit"),
      start = await center(art),
      v = await center(view),
      origin = (await page.locator(".ds-position-grid").boundingBox())!,
      original = await t(art);
    const line = {
      x: origin.x + 32 * (Math.round((start.x - origin.x) / 32) + 1),
      y: origin.y + 32 * (Math.round((start.y - origin.y) / 32) + 1),
    };
    const client = await context.newCDPSession(page);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      points: { x: number; y: number; id: number }[],
    ) => client.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    try {
      await touch("touchStart", [{ ...start, id: 1 }]);
      await touch("touchMove", [{ x: line.x + 3, y: line.y + 3, id: 1 }]);
      await touch("touchEnd", []);
      expect(await t(art)).not.toEqual(original);
      const now = await center(art);
      expect(residual(now.x, origin.x, 32)).toBeLessThan(0.8);
      expect(residual(now.y, origin.y, 32)).toBeLessThan(0.8);
      const hand = page.locator(".ds-mode-toggle");
      await hand.scrollIntoViewIfNeeded();
      const handCenter = await center(hand);
      await touch("touchStart", [{ ...handCenter, id: 2 }]);
      await touch("touchEnd", []);
      await expect(view).toHaveAttribute("data-hand", "true");
      await touch("touchStart", [{ ...v, id: 1 }]);
      await touch("touchMove", [{ x: v.x + 35, y: v.y, id: 1 }]);
      await touch("touchEnd", []);
      await expect(view).toHaveAttribute("data-pan-x", "32");
      const pair = (d: number) => [
        { x: v.x - d, y: v.y, id: 1 },
        { x: v.x + d, y: v.y, id: 2 },
      ];
      await touch("touchStart", pair(30));
      await touch("touchMove", pair(57));
      await touch("touchEnd", []);
      await expect
        .poll(async () => Number(await view.getAttribute("data-zoom")))
        .toBeGreaterThan(175);
      const before = Number(await view.getAttribute("data-zoom"));
      await page.mouse.move(v.x, v.y);
      await page.mouse.wheel(0, 40);
      await expect
        .poll(async () => Number(await view.getAttribute("data-zoom")))
        .toBeLessThan(before);
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
      await mkdir(output, { recursive: true });
      await writeFile(`${output}/compact-grid.json`, JSON.stringify(sizes, null, 2));
    } finally {
      await client.detach();
    }
  });
});

test("unmasked pan keeps the painted pixels registered and flushes pointerup without final drift", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await toggleStudioSetting(page, "clip");
  await page.locator(".ds-hand").click();
  await frames(page);
  const track = await page.evaluateHandle(() => {
    const v = document.querySelector<HTMLElement>(".ds-viewport")!,
      image = document.querySelector(".ds-garments .ds-garment-image")!,
      canvas = document.querySelector<HTMLCanvasElement>(".ds-garments canvas")!,
      ctx = canvas.getContext("2d")!;
    const rows: { pan: number; garment: number; ink: number }[] = [];
    let stopped = false,
      writes = 0;
    const observer = new MutationObserver((m) => (writes += m.length));
    observer.observe(canvas, { attributes: true, attributeFilter: ["width", "height"] });
    const record = () => {
      const g = image.getBoundingClientRect(),
        c = canvas.getBoundingClientRect(),
        w = canvas.width,
        h = canvas.height,
        d = ctx.getImageData(0, 0, w, h).data;
      let min = w,
        max = -1;
      for (let y = 0; y < h; y += 3)
        for (let x = 0; x < w; x++)
          if (d[(y * w + x) * 4 + 3]! > 40) {
            min = Math.min(min, x);
            max = Math.max(max, x);
          }
      if (max >= 0)
        rows.push({
          pan: Number(v.dataset.panX),
          garment: g.x,
          ink: c.x + (((min + max) / 2) * c.width) / w,
        });
      if (!stopped) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
    return {
      rows,
      finish: () => {
        stopped = true;
        observer.disconnect();
        return { rows, writes };
      },
    };
  });
  await expect.poll(() => track.evaluate((o) => o.rows.length)).toBeGreaterThan(0);
  const p = await center(viewport(page));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) {
    await page.mouse.move(p.x + 8 * i, p.y);
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
  }
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    button: "left",
    x: p.x + 125,
    y: p.y,
  });
  await session.detach();
  await expect(viewport(page)).toHaveAttribute("data-pan-x", "125");
  await frames(page);
  const result = await track.evaluate((o) => o.finish());
  await track.dispose();
  const first = result.rows[0]!,
    slips = result.rows.map((r) => Math.abs(r.ink - first.ink - (r.garment - first.garment)));
  const summary = {
    pointerDistance: 125,
    lastMove: 112,
    finalPan: result.rows.at(-1)!.pan,
    frames: result.rows.length,
    peakArtworkRegistrationDrift: Math.max(...slips),
    framesAbove2px: slips.filter((d) => d > 2).length,
    backingAttributeWrites: result.writes,
  };
  expect(summary.peakArtworkRegistrationDrift).toBeLessThanOrEqual(1);
  expect(result.rows.every((r, i) => !i || r.pan >= result.rows[i - 1]!.pan)).toBe(true);
  expect(result.writes).toBe(0);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
  await mkdir(output, { recursive: true });
  await writeFile(
    `${output}/pan-after.json`,
    JSON.stringify({ summary, rows: result.rows }, null, 2),
  );
  await info.attach("camera-samples", {
    path: `${output}/pan-after.json`,
    contentType: "application/json",
  });
});

for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio;
  test(`${locale}: magnetic workspace and per-side artwork lattice, cancellation, history and presentation`, async ({
    page,
  }, info) => {
    test.setTimeout(70000);
    await page.goto(`/${locale}/design-studio`);
    await setStudioTheme(page, locale === "ar" ? "light" : "dark");
    const view = viewport(page),
      grid = page.locator("#ds-arrange-dialog [data-setting=grid]"),
      magnet = page.locator("#ds-arrange-dialog [data-setting=snap]");
    await openStudioSettings(page);
    await expect(magnet).toBeDisabled();
    await grid.click();
    await expect(magnet).toHaveAttribute("aria-pressed", "false");
    await magnet.click();
    await grid.click();
    await expect(magnet).toBeDisabled();
    await grid.click();
    await expect(magnet).toHaveAttribute("aria-pressed", "true");
    await confirmStudioSettings(page);
    await page.reload();
    await openStudioSettings(page);
    await expect(magnet).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    await confirmStudioSettings(page);
    const side = locale === "en" ? "front" : "back";
    await setStudioView(page, side);
    if (locale === "ar") await setStudioView(page, "both");
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
    const surface = page.locator(`.ds-garments [data-editor-side="${side}"]`),
      hit = surface.locator(".ds-object-hit");
    await expect(hit).toHaveCount(1);
    await frames(page);
    const start = await center(hit),
      v = await center(view);
    const origin = (await page.locator(".ds-position-grid").boundingBox())!;
    const spacing = await page
      .locator(".ds-position-grid")
      .evaluate((e) => parseFloat(getComputedStyle(e).backgroundSize));
    const line = {
      x: origin.x + (Math.round((start.x - origin.x) / spacing) + 1) * spacing,
      y: origin.y + (Math.round((start.y - origin.y) / spacing) - 1) * spacing,
    };
    const original = await t(hit);
    const drag = async (bypass = false) => {
      await page.mouse.move(start.x, start.y);
      if (bypass) await page.keyboard.down("Alt");
      await page.mouse.down();
      await page.mouse.move(line.x + 3, line.y - 3, { steps: 5 });
      await frames(page);
    };
    await page.mouse.click(start.x, start.y);
    expect(await t(hit)).toEqual(original);
    await drag();
    await expect(surface).toHaveAttribute("data-snap-x", "");
    await expect(surface).toHaveAttribute("data-snap-y", "");
    await mkdir(output, { recursive: true });
    await page.locator(".ds-canvas").screenshot({ path: `${output}/${locale}-snapped-detail.png` });
    expect(residual((await center(hit)).x, origin.x, spacing)).toBeLessThan(0.7);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await t(hit)).toEqual(original);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
    await drag();
    await page.mouse.up();
    const snapped = await t(hit),
      landed = await center(hit);
    expect(residual(landed.x, origin.x, spacing)).toBeLessThan(0.7);
    expect(residual(landed.y, origin.y, spacing)).toBeLessThan(0.7);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "2");
    const undo = page.getByRole("button", { name: copy.workspace.undo, exact: true });
    await undo.click();
    expect(await t(hit)).toEqual(original);
    await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
    expect(await t(hit)).toEqual(snapped);
    await undo.click();
    await drag(true);
    await page.mouse.up();
    await page.keyboard.up("Alt");
    expect(residual((await center(hit)).x, v.x, spacing)).toBeGreaterThan(1.5);
    await undo.click();
    await toggleStudioSetting(page, "snap");
    await drag();
    await page.mouse.up();
    expect(residual((await center(hit)).x, v.x, spacing)).toBeGreaterThan(1.5);
    await toggleStudioSetting(page, "snap");
    const art = await t(hit),
      revision = await page.locator(".ds-page").getAttribute("data-document-revision");
    await page.locator(".ds-hand").click();
    await page.mouse.move(v.x, v.y);
    await page.mouse.down();
    await page.mouse.move(v.x + spacing + 3, v.y + spacing + 3);
    await frames(page);
    expect(Number(await view.getAttribute("data-pan-x"))).toBeCloseTo(spacing + 3, 0);
    await page.mouse.up();
    await expect(view).toHaveAttribute("data-pan-x", String(spacing));
    await toggleStudioSetting(page, "grid");
    await page.mouse.move(v.x, v.y);
    await page.mouse.down();
    await page.mouse.move(v.x + 3, v.y + 3);
    await page.mouse.up();
    await expect(view).toHaveAttribute("data-pan-x", String(spacing + 3));
    await page.locator(".ds-hand").click();
    expect(await t(hit)).toEqual(art);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", revision!);
    await toggleStudioSetting(page, "grid");
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: `${output}/${locale}-grid.png` });
    await info.attach("grid", { path: `${output}/${locale}-grid.png`, contentType: "image/png" });
  });
}
