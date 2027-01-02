import { editSelection, openTool, showLayers } from "./studio-panels";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import { expect, test, type Page } from "./browser-test";
import { selectMobileTab, setStudioMode, setStudioView } from "./studio-controls";

async function number(page: Page, name: string, value: number) {
  const field = page.getByRole("spinbutton", { name, exact: true });
  await field.fill(String(value));
  await field.press("Enter");
}
const directory = ".cache/phase032/reflection";
const edits =
  ".ds-context-toolbar,.ds-selection-box,.ds-selected-wrap,.ds-center-guide,.ds-selection-recovery";
const surface = (page: Page, side: "front" | "back") =>
  page.locator(`.ds-garments [data-editor-side="${side}"]`);

async function openPosition(page: Page) {
  await page.locator("#ds-object-more").click();
  await page.locator("[data-item=garmentPlacement]").click();
  await expect(page.locator(".ds-place-position")).toBeVisible();
}

test("numbered sleeve and torso pixels follow both hoodie mirror axes through Undo and Redo", async ({
  page,
}) => {
  const c = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "upload");
  await page
    .locator(".ds-upload-library input")
    .setInputFiles("e2e/fixtures/wrap-registration.png");
  await page.locator(".ds-image-preview:modal .ds-part-field select:visible").selectOption("");
  await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  await editSelection(page);
  await page.getByRole("button", { name: c.elementPanel.proportional, exact: true }).click();
  const width = 158,
    height = 98,
    angle = (17 * Math.PI) / 180;
  await number(page, c.editor.width, width);
  await number(page, c.editor.height, height);
  await number(page, c.editor.rotationDeg, 17);
  const back = surface(page, "back"),
    hit = back.locator(".ds-object-hit");
  const transform = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
  const field = page.locator(".ds-page");
  // Flat, opaque source landmarks from the numbered PNG, all in distinct quadrants.
  const swatches = [
    { u: 127 / 364, v: 115 / 368, rgb: [239, 183, 77] },
    { u: 333 / 364, v: 113 / 368, rgb: [231, 112, 131] },
    { u: 127 / 364, v: 299 / 368, rgb: [121, 189, 219] },
  ];
  for (const [direction, cx, cy] of [
    ["Left ↔ right", 1454, 518],
    ["Top ↔ bottom", 887, 266],
  ] as const) {
    const horizontal = direction === "Left ↔ right";
    await number(page, c.editor.centerX, cx);
    await number(page, c.editor.centerY, cy);
    const start = await transform();
    expect(start).toMatchObject({
      centerX: cx,
      centerY: cy,
      width,
      height,
      rotationDeg: 17,
      flipX: false,
      flipY: false,
    });
    const h = Number(await field.getAttribute("data-undo-count"));
    // Sample the final composited garment, independently of the editor transform and renderer.
    async function checkPixels(mirrored: boolean) {
      const { data, info } = await sharp(
        await back.screenshot({ style: edits + "{visibility:hidden!important}" }),
      )
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      for (const { u, v, rgb } of swatches) {
        const dx = (u - 0.5) * width,
          dy = (v - 0.5) * height;
        const sourceX = cx + dx * Math.cos(angle) - dy * Math.sin(angle);
        const sourceY = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
        const x = mirrored && horizontal ? 1774 - sourceX : sourceX;
        const y = mirrored && !horizontal ? 884 - sourceY : sourceY;
        const i =
          (Math.floor((y * info.height) / 887) * info.width + Math.floor((x * info.width) / 1774)) *
          3;
        expect(
          Math.max(...rgb.map((channel, k) => Math.abs(data[i + k]! - channel))),
          JSON.stringify({ direction, mirrored, x, y, rgb, actual: [...data.subarray(i, i + 3)] }),
        ).toBeLessThanOrEqual(8);
      }
    }
    await checkPixels(false);
    await openPosition(page);
    await page
      .getByRole("button", { name: "Mirror selection · " + direction, exact: true })
      .click();
    const end = {
      ...start,
      centerX: horizontal ? 320 : 887,
      centerY: horizontal ? 518 : 618,
      rotationDeg: -17,
      flipX: horizontal,
      flipY: !horizontal,
    };
    expect(await transform()).toEqual(end);
    await expect(field).toHaveAttribute("data-undo-count", String(h + 1));
    await checkPixels(true);
    await page.getByRole("button", { name: c.workspace.undo, exact: true }).click();
    expect(await transform()).toEqual(start);
    await page.getByRole("button", { name: c.workspace.redo, exact: true }).click();
    expect(await transform()).toEqual(end);
    await openPosition(page);
    await page
      .getByRole("button", { name: "Mirror selection · " + direction, exact: true })
      .click();
    expect(await transform()).toEqual(start);
    await checkPixels(false);
  }
});

test("oriented off-fabric layers respect stacking, locks, visibility and camera ownership", async ({
  page,
}) => {
  const c = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  const back = surface(page, "back"),
    rows = page.locator(".ds-layer-list>li");
  for (let n = 0; n < 2; n++) {
    await openTool(page, "artwork");
    await page.locator(".ds-library-add").nth(n).click();
    await editSelection(page);
    await number(page, c.editor.width, 185);
    await number(page, c.editor.centerX, 430);
    await number(page, c.editor.centerY, 150);
    await number(page, c.editor.rotationDeg, 32);
  }
  await showLayers(page);
  const [top, bottom] = await rows.evaluateAll((nodes) =>
    nodes.map((n) => (n as HTMLElement).dataset.layerId!),
  );
  const upper = rows.first(),
    check = upper.getByRole("checkbox");
  await check.uncheck();
  const hits = back.locator(".ds-selection-recovery");
  await expect(hits).toHaveCount(0);
  const target = back.locator('.ds-object-hit[data-object-id="' + top + '"]');
  const b = (await target.boundingBox())!;
  const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const pointed = () =>
    page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest(".ds-object-hit,.ds-move-grip")?.className ?? null,
      p,
    );
  expect(await pointed()).toBeNull();
  for (const button of [
    upper.locator(".ds-layer-button").first(),
    upper.locator(".ds-layer-button").nth(1),
  ]) {
    await check.check();
    await expect(hits).toBeVisible();
    await button.click();
    await expect(hits).toHaveCount(0);
    await expect(target).toHaveCount(0);
    await expect(back.locator('.ds-object-hit[data-object-id="' + bottom + '"]')).toHaveCSS(
      "pointer-events",
      "none",
    );
    expect(await pointed()).toBeNull();
    await button.click();
    await expect(target).toHaveCount(1);
  }
  await check.check();
  const viewport = page.locator(".ds-viewport");
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  await setStudioMode(page, "hand");
  await expect(hits).toHaveCount(0);
  await drag(p.x, p.y, 25, 17);
  await expect(viewport).toHaveAttribute("data-pan-x", "25");
  await setStudioMode(page, "select");
  await expect(hits).toBeVisible();
  // The documented camera moved; use current screen coordinates for this native drag.
  const bounds = (await hits.last().boundingBox())!;
  const start = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const frame = (await back.boundingBox())!;
  const before = Number(await page.locator(".ds-page").getAttribute("data-undo-count"));
  await drag(
    start.x,
    start.y,
    ((887 - 430) * frame.width) / 1774,
    ((442 - 150) * frame.height) / 887,
  );
  await expect(back).toHaveAttribute("data-selected", top!);
  await expect(hits).toHaveCount(0);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", String(before + 1));
  const canonical = JSON.parse(
    (await back.locator(`.ds-object-hit[data-object-id="${top}"]`).getAttribute("data-transform"))!,
  );
  expect(Math.abs(canonical.centerX - 887)).toBeLessThan(12);
  expect(Math.abs(canonical.centerY - 442)).toBeLessThan(12);
  expect(canonical.rotationDeg).toBe(32);
  // A front hood aperture is inside the exterior silhouette. Both view must use that side's hole.
  await setStudioView(page, "front");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await editSelection(page);
  await number(page, c.editor.width, 42);
  await number(page, c.editor.centerX, 887);
  await number(page, c.editor.centerY, 106);
  await number(page, c.editor.rotationDeg, 23);
  const front = surface(page, "front");
  await expect(front.locator(".ds-selection-recovery")).toHaveCount(1);
  await setStudioView(page, "both");
  await expect(front.locator(".ds-selection-recovery")).toHaveCount(1);
  await expect(back.locator(".ds-selection-recovery")).toHaveCount(0);
  await setStudioView(page, "front");
  await number(page, c.editor.centerX, 771);
  // The rectangle now touches the fabric, but its centre is still in the opening.
  await expect(front.locator(".ds-selection-recovery")).toBeVisible();
  await expect(front.locator(".ds-logical-hit")).toHaveCount(0);
  await number(page, c.editor.centerY, 400);
  await expect(front.locator(".ds-selection-recovery")).toHaveCount(0);
  await expect(front.locator(".ds-object-hit")).not.toHaveCSS("pointer-events", "none");
  await expect(front.locator(".ds-object-hit")).toHaveCount(1);
});

test("a wide clipped strip leaves empty space available for camera gestures in fullscreen", async ({
  page,
}) => {
  const c = en.designStudio;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await editSelection(page);
  await page.locator(".ds-part-control select").selectOption("");
  await expect(page.locator(".ds-project-notice")).toHaveCount(0);
  await page.getByRole("button", { name: c.elementPanel.proportional, exact: true }).click();
  await number(page, c.editor.width, 2800);
  await number(page, c.editor.height, 45);
  await number(page, c.editor.centerX, 887);
  await number(page, c.editor.centerY, 80);
  await showLayers(page);
  const layer = page.locator(".ds-editor-layer input");
  await layer.uncheck();
  const canvas = surface(page, "back");
  // Both points are inside the same oversized editing rectangle. Only the center is on the hood.
  const acrossHood = await canvas.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return [565, 887].map((x) =>
      Boolean(
        document
          .elementFromPoint(b.x + (x * b.width) / 1774, b.y + (80 * b.height) / 887)
          ?.closest(".ds-object-hit"),
      ),
    );
  });
  expect(acrossHood).toEqual([false, true]);
  await layer.check();
  await page.locator(".ds-layer-edit").click();
  await number(page, c.editor.centerY, -45);
  await showLayers(page);
  await layer.uncheck();
  await page.locator("#ds-fullscreen").click();
  const fallback = canvas.locator(".ds-object-hit");
  const viewport = page.locator(".ds-viewport");
  for (let n = 0; n < 2; n++) {
    const b = (await fallback.boundingBox())!;
    await expect(fallback).toHaveCSS("pointer-events", "none");
    const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const empty = await page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x + 110, y);
      return !!hit?.closest(".ds-viewport") && !hit.closest(".ds-logical-hit,.ds-object-hit");
    }, center);
    expect(empty).toBe(true);
    if (n === 0) await page.getByRole("button", { name: c.workspace.zoomIn, exact: true }).click();
    else {
      const history = await page.locator(".ds-page").getAttribute("data-undo-count");
      const old = Number(await viewport.getAttribute("data-pan-x"));
      await page.mouse.move(center.x + 110, center.y);
      await page.mouse.down();
      await page.mouse.move(center.x + 142, center.y + 12, { steps: 5 });
      await page.mouse.up();
      await expect(viewport).toHaveAttribute("data-pan-x", String(old + 32));
      await expect(canvas).toHaveAttribute("data-selected", "");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", history!);
    }
  }
});

test("sleeve artwork reflects its painted pixels and copies across registered garment sides", async ({
  page,
}, info) => {
  const c = en.designStudio,
    open = async () => openPosition(page);
  await mkdir(directory, { recursive: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add").first().click();
  await editSelection(page);
  await page.locator(".ds-part-control select").selectOption("");
  await number(page, c.editor.width, 195);
  await number(page, c.editor.rotationDeg, 23);
  await number(page, c.editor.centerX, 320);
  await number(page, c.editor.centerY, 514);
  const back = surface(page, "back"),
    undo = page.locator(".ds-page");
  const before = Number(await undo.getAttribute("data-undo-count"));
  await open();
  await page.getByRole("checkbox", { name: "Keep artwork orientation" }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-garment-actions")).toHaveCount(0);
  await expect(undo).toHaveAttribute("data-undo-count", String(before));
  await open();
  await page.getByRole("button", { name: "Create mirrored copy · Left ↔ right" }).click();
  await expect(back.locator(".ds-object-hit")).toHaveCount(2);
  await expect(undo).toHaveAttribute("data-undo-count", String(before + 1));
  const copies = await back
    .locator(".ds-object-hit")
    .evaluateAll((nodes) => nodes.map((el) => JSON.parse((el as HTMLElement).dataset.transform!)));
  expect(copies[1]).toMatchObject({ centerX: 1454, centerY: 514, rotationDeg: -23, flipX: true });
  // Read the composited browser pixels independently of the DOM transform records.
  const path = directory + "/sleeve-reflection.png";
  const bytes = await back.screenshot({ path, style: edits + "{visibility:hidden!important}" });
  await info.attach("mirrored artwork on the sleeves", { path, contentType: "image/png" });
  const { data, info: bitmap } = await sharp(bytes)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const bright = (x: number, y: number) =>
    data[(y * bitmap.width + x) * 3]! > 125 && data[(y * bitmap.width + x) * 3 + 1]! > 125;
  let pixels = 0,
    corresponding = 0;
  for (let y = Math.ceil((456 * bitmap.height) / 887); y < (570 * bitmap.height) / 887; y++)
    for (let x = Math.ceil((245 * bitmap.width) / 1774); x < (397 * bitmap.width) / 1774; x++) {
      if (!bright(x, y)) continue;
      pixels++;
      if (
        [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => bright(bitmap.width - 1 - x + dx, y + dy)))
      )
        corresponding++;
    }
  expect(pixels).toBeGreaterThan(12);
  expect(corresponding / pixels).toBeGreaterThan(0.94);
  await setStudioView(page, "both");
  await open();
  await page.getByRole("button", { name: "Copy to front" }).click();
  const front = surface(page, "front");
  await expect(front.locator(".ds-object-hit")).toHaveCount(1);
  await expect(back.locator(".ds-object-hit")).toHaveCount(2);
  const placed = JSON.parse(
    (await front.locator(".ds-object-hit").getAttribute("data-transform"))!,
  );
  expect(placed).toMatchObject({ ...copies[1], centerX: 320, centerY: 471 });
  await expect(undo).toHaveAttribute("data-undo-count", String(before + 2));
  await page.locator(".ds-viewport").screenshot({
    path: directory + "/opposite-registered.png",
    style: edits + "{visibility:hidden!important}",
  });
  await page.getByRole("button", { name: c.workspace.undo, exact: true }).click();
  await expect(front.locator(".ds-object-hit")).toHaveCount(0);
  await page.getByRole("button", { name: c.workspace.redo, exact: true }).click();
  await expect(front.locator(".ds-object-hit")).toHaveCount(1);
});

for (const mobile of [false, true])
  test.describe(mobile ? "Arabic touch recovery" : "desktop recovery", () => {
    test.use(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true } : {});
    test("layers restore clipped editing handles and the center command retrieves offscreen artwork", async ({
      page,
      context,
      browserName,
    }) => {
      const locale = mobile ? "ar" : "en",
        c = mobile ? ar.designStudio : en.designStudio;
      await mkdir(directory, { recursive: true });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      if (mobile) await selectMobileTab(page, "artwork");
      await openTool(page, "artwork");
      await page.locator(".ds-library-add").first().click();
      if (mobile) await selectMobileTab(page, "properties");
      else await editSelection(page);
      await page.locator(".ds-part-control select:visible").selectOption("");
      await number(page, c.editor.width, 110);
      await number(page, c.editor.centerX, 600);
      await number(page, c.editor.centerY, 200);
      // Move into open space just outside the cloth, then deselect and reselect in Layers.
      await number(page, c.editor.centerX, 480);
      await number(page, c.editor.centerY, 130);
      await showLayers(page);
      const checkbox = page.locator(".ds-editor-layer input");
      await checkbox.uncheck();
      await expect(page.locator(".ds-selection-recovery")).toHaveCount(0);
      if (mobile) await page.getByRole("button", { name: c.closePanel, exact: true }).click();
      const logical = surface(page, "back").locator(".ds-object-hit");
      await expect(logical).toHaveCSS("pointer-events", "none");
      const at = await logical.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const x = r.x + r.width * 0.53,
          y = r.y + r.height * 0.5;
        return { x, y, hit: document.elementFromPoint(x, y) === el };
      });
      expect(at.hit).toBe(false);
      const undo = await page.locator(".ds-page").getAttribute("data-undo-count");
      if (mobile) await page.touchscreen.tap(at.x, at.y);
      else await page.mouse.click(at.x, at.y);
      await expect(surface(page, "back")).toHaveAttribute("data-selected", "");
      await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", undo!);
      if (mobile) await selectMobileTab(page, "layers");
      await checkbox.uncheck();
      await checkbox.check();
      if (mobile) await page.getByRole("button", { name: c.closePanel, exact: true }).click();
      const grip = page.locator(".ds-selection-recovery");
      const canvas = surface(page, "back");
      await expect(canvas.locator(".ds-selection-box")).toBeVisible();
      const p = await grip.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const x = b.x + b.width / 2,
          y = b.y + b.height / 2;
        return { x, y, hit: el.contains(document.elementFromPoint(x, y)) };
      });
      expect(p.hit).toBe(true);
      await page.screenshot({ path: directory + "/" + locale + "-recovery.png" });
      const rect = (await canvas.boundingBox())!,
        dx = ((887 - 480) * rect.width) / 1774,
        dy = ((442 - 130) * rect.height) / 887;
      if (mobile && browserName === "chromium") {
        const cdp = await context.newCDPSession(page);
        for (const [type, x, y] of [
          ["touchStart", p.x, p.y],
          ["touchMove", p.x + dx / 2, p.y + dy / 2],
          ["touchMove", p.x + dx, p.y + dy],
          ["touchEnd", 0, 0],
        ] as const)
          await cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
          });
      } else {
        if (mobile)
          test.info().annotations.push({
            type: "input coverage",
            description:
              "Native touchscreen taps select the clipped layer and mirror the design. The grip drag uses the mouse because Playwright exposes native touch dragging only through Chromium CDP.",
          });
        await page.mouse.move(p.x, p.y);
        await page.mouse.down();
        await page.mouse.move(p.x + dx, p.y + dy, { steps: 5 });
        await page.mouse.up();
      }
      await expect(grip).toHaveCount(0);
      const moved = JSON.parse(
        (await canvas.locator(".ds-object-hit").getAttribute("data-transform"))!,
      );
      expect(Math.abs(moved.centerX - 887)).toBeLessThan(12);
      expect(Math.abs(moved.centerY - 442)).toBeLessThan(12);
      if (mobile) await selectMobileTab(page, "properties");
      if (!mobile) await page.locator(".ds-layer-edit").click();
      await number(page, c.editor.centerX, -4000);
      if (mobile) {
        await page.getByRole("button", { name: c.closePanel, exact: true }).click();
        await page.locator("#ds-object-more").tap();
        await page.locator('[data-item="garmentPlacement"]').tap();
        await page.locator(".ds-place-tabs button").last().tap();
      } else
        await page
          .locator(".ds-transform-controls [aria-haspopup=dialog]")
          .filter({ hasText: "Placement" })
          .click();
      await page
        .getByRole("button", { name: mobile ? "نقل إلى مركز الهودي" : "Bring to hoodie center" })
        .click();
      await expect(grip).toHaveCount(0);
      expect(
        JSON.parse((await canvas.locator(".ds-object-hit").getAttribute("data-transform"))!),
      ).toMatchObject({ centerX: 887, centerY: 442 });
      if (mobile) {
        await selectMobileTab(page, "properties");
        await number(page, c.editor.centerX, 320);
        await number(page, c.editor.centerY, 518);
        await number(page, c.editor.rotationDeg, 23);
        await page.getByRole("button", { name: c.closePanel, exact: true }).tap();
        await page.locator("#ds-object-more").tap();
        await page.locator('[data-item="garmentPlacement"]').tap();
        await page.locator(".ds-place-tabs button").last().tap();
        await page.getByRole("checkbox", { name: "الاحتفاظ باتجاه الرسم" }).tap();
        await page.getByRole("button", { name: "عكس التحديد · يمين ↔ يسار", exact: true }).tap();
        expect(
          JSON.parse((await canvas.locator(".ds-object-hit").getAttribute("data-transform"))!),
        ).toMatchObject({
          centerX: 1454,
          centerY: 518,
          rotationDeg: 23,
          flipX: false,
          flipY: false,
        });
      }
    });
  });
