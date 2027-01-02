import { test, expect, type Page, type Locator } from "./browser-test";
import sharp from "sharp";
import { openStudioSettings, confirmStudioSettings } from "./studio-controls";
import { editSelection, openTool, showLayers } from "./studio-panels";

test.use({
  launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  reducedMotion: "no-preference",
});
test.beforeEach(async ({ page }) => {
  test.setTimeout(75000);
  await page.goto("/en/design-studio");
  await page.locator(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]").waitFor();
  await page.keyboard.press("Escape");
});

const ready = ".ds-model[data-state=ready]";
async function choose(page: Page, id: string) {
  const menu = ["3d", "2d"].includes(id) ? "#ds-view-menu" : "#ds-model-options";
  await page.locator(menu).click();
  await page.locator(menu + '-menu [data-item="' + id + '"]').click();
  if (id === "3d") await page.locator(ready).waitFor();
  if (id === "physics") await page.keyboard.press("Escape");
}
async function print(page: Page, x = 887) {
  await openTool(page, "shapes");
  await page.locator(".ds-vector-library:visible [data-vector-id=rectangle]").click();
  await page.locator(".ds-vector-add:visible").click();
  await editSelection(page);
  for (const [field, value] of [
    ["Width", 170],
    ["X · center", x],
    ["Y · center", 359],
  ] as const) {
    const input = page.locator('.ds-transform-controls [aria-label="' + field + '"]');
    await input.fill(String(value));
    await input.press("Enter");
  }
  await showLayers(page);
}
async function center(handle: Locator) {
  await handle.waitFor();
  const box = (await handle.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
test("first visible model starts Walk once, selection freezes, explicit play and stop retain history", async ({
  page,
}) => {
  const model = page.locator(ready),
    c = model.locator("canvas"),
    root = page.locator(".ds-page");
  const player = page.locator(".ds-playback:visible"),
    toggle = player.locator("[data-action=playback]"),
    stop = player.locator("[data-action=stop]");
  const hit = page.locator(".ds-garments .ds-object-hit").first();
  await print(page);
  const before = await hit.getAttribute("data-transform"),
    count = await root.getAttribute("data-undo-count");
  await choose(page, "3d");
  await expect(model).toHaveAttribute("data-pose", "walk");
  await expect(toggle).toHaveAccessibleName("Pause");
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  const grip = page.locator(".ds-cloth-handles [data-grip=move]");
  await grip.waitFor();
  await page.waitForTimeout(470);
  const point = await center(grip);
  const area = (await page.locator(".ds-canvas").boundingBox())!;
  await page.mouse.click(area.x + 70, area.y + 84);
  await expect(hit).toHaveAttribute("aria-pressed", "false");
  await expect(model).toHaveAttribute("data-playing", "true");
  await page.mouse.click(point.x, point.y);
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAccessibleName("Resume");
  const phase = await c.getAttribute("data-paused-at");
  expect(Number(phase)).toBeGreaterThan(0);
  const frame = page.locator(".ds-screen-frame");
  const box = await frame.boundingBox();
  await page.waitForTimeout(380);
  expect(await frame.boundingBox()).toEqual(box);
  await page.mouse.click(area.x + 70, area.y + 84);
  await expect(model).toHaveAttribute("data-playing", "false");
  await expect(c).toHaveAttribute("data-paused-at", phase!);
  await toggle.click();
  await expect(c).toHaveAttribute("data-motion", "walk");
  await page.waitForTimeout(230);
  await toggle.click();
  await expect(c).not.toHaveAttribute("data-paused-at", phase!);
  await stop.click();
  await expect(player).toHaveCount(0);
  await expect(model).toHaveAttribute("data-pose", "relaxed");
  await choose(page, "hanger");
  await choose(page, "physics");
  await choose(page, "wave");
  await expect(toggle).toHaveAccessibleName("Pause");
  await page.locator(".ds-layer-name:visible").first().click();
  await expect(toggle).toHaveAccessibleName("Resume");
  await expect(model).toHaveAttribute("data-pose", "wave");
  await stop.click();
  await expect(model).toHaveAttribute("data-pose", "hanger");
  await expect(hit).toHaveAttribute("data-transform", before!);
  await expect(root).toHaveAttribute("data-undo-count", count!);
  await choose(page, "walk");
  await expect(toggle).toHaveAccessibleName("Pause");
  await choose(page, "2d");
  await choose(page, "3d");
  await expect(model).toHaveAttribute("data-playing", "false");
  await page.reload();
  await page.locator(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]").waitFor();
  await page.keyboard.press("Escape");
  await choose(page, "3d");
  await expect(c).toHaveAttribute("data-motion", "walk");
});

test("screen controls use the print pivot, snap in garment space and keep camera gestures separate", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await print(page, 845);
  const root = page.locator(".ds-page"),
    hit = page.locator(".ds-garments .ds-object-hit").first();
  const count = Number(await root.getAttribute("data-undo-count"));
  const data = async () => JSON.parse((await hit.getAttribute("data-transform"))!);
  const base = await data();
  const smart = page.locator(".ds-smart-toggle:visible");
  if ((await smart.getAttribute("aria-pressed")) === "false") await smart.click();
  await choose(page, "3d");
  const model = page.locator(ready),
    c = model.locator("canvas"),
    frame = page.locator(".ds-screen-frame");
  await expect(model).toHaveAttribute("data-pose", "relaxed");
  await expect(page.locator(".ds-playback")).toBeHidden();
  await expect(frame).toBeVisible();
  const move = page.locator(".ds-cloth-handles [data-grip=move]");
  await expect(move.locator("span")).toBeHidden();
  const start = await center(move);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const guide = page.locator(".ds-model-guides path");
  for (let i = 5; i < 72; i += 3) {
    await page.mouse.move(start.x + i, start.y);
    await page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    const path = await guide.getAttribute("d");
    if (path) {
      const ys = Array.from(path.matchAll(/[ML][^ ]+ ([\d.]+)/g), (m) => Number(m[1]));
      if (Math.max(...ys) - Math.min(...ys) > 100) break;
    }
  }
  await expect(guide).toHaveAttribute("d", /^M.*L/);
  await page.keyboard.down("Alt");
  await expect(guide).not.toHaveAttribute("d", /^M/);
  await page.keyboard.up("Alt");
  await expect(guide).toHaveAttribute("d", /^M/);
  await page.mouse.up();
  await expect.poll(async () => (await data()).centerX).toBe(887);
  await expect(root).toHaveAttribute("data-undo-count", String(count + 1));
  const pivot = await center(move),
    rotate = await center(page.locator(".ds-cloth-handles [data-grip=rotate]"));
  await page.mouse.move(rotate.x, rotate.y);
  await page.mouse.down();
  const angle = page.locator(".ds-model-angle");
  for (let step = -14; step <= 14; step += 2) {
    await page.mouse.move(pivot.x + 96, pivot.y + step);
    await page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    if (
      (await angle.getAttribute("data-snapped")) === "true" &&
      (await angle.textContent()) === "90°"
    )
      break;
  }
  await expect(angle).toHaveText("90°");
  await page.keyboard.down("Alt");
  await expect(angle).toHaveAttribute("data-snapped", "false");
  await page.keyboard.up("Alt");
  await expect(angle).toHaveAttribute("data-snapped", "true");
  await page.mouse.up();
  await expect.poll(async () => (await data()).rotationDeg).toBe(90);
  const rotated = await data();
  const cam = async () => JSON.parse((await c.getAttribute("data-camera"))!);
  const at = await cam(),
    b = (await page.locator(".ds-canvas").boundingBox())!;
  await page.mouse.move(b.x + 108, b.y + 100);
  await page.mouse.down();
  await page.mouse.move(b.x + 132, b.y + 121, { steps: 5 });
  await page.mouse.up();
  const pan = await cam();
  expect(pan.slice(2)).toEqual(at.slice(2));
  expect(pan[0]).toBeCloseTo(at[0] + 24);
  expect(pan[1]).toBeCloseTo(at[1] + 21);
  const target = await center(move);
  await page.mouse.move(target.x, target.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(target.x + 63, target.y + 28, { steps: 6 });
  await page.mouse.up({ button: "right" });
  const orbit = await cam();
  expect(orbit.slice(0, 2)).toEqual(pan.slice(0, 2));
  expect(orbit[2]).not.toEqual(pan[2]);
  expect(orbit[3]).not.toEqual(pan[3]);
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  const next = await center(move);
  await page.mouse.move(next.x, next.y);
  await page.mouse.down();
  await page.mouse.move(next.x + 11, next.y + 13, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await choose(page, "2d");
  expect(await data()).toEqual(rotated);
  await expect(root).toHaveAttribute("data-undo-count", String(count + 2));
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect.poll(data).toEqual(base);
});

test("a deliberate selection before geometry arrives takes priority over startup", async ({
  page,
}) => {
  await print(page);
  await page.locator(".ds-viewport").click({ position: { x: 70, y: 58 } });
  let release!: () => void;
  const pending = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/studio-3d/hoodie-v6.bin", async (route) => {
    await pending;
    await route.continue();
  });
  await page.locator("#ds-view-menu").click();
  await page.locator('#ds-view-menu-menu [data-item="3d"]').click();
  await expect(page.locator(".ds-model")).toHaveAttribute("data-state", "loading");
  await page.locator(".ds-layer-name:visible").first().click();
  release();
  await expect(page.locator(ready)).toHaveAttribute("data-playing", "false");
  await expect(page.locator(ready)).toHaveAttribute("data-pose", "relaxed");
  await choose(page, "wave");
  await expect(page.locator(ready)).toHaveAttribute("data-playing", "true");
});

test("the existing outline setting follows the deformed silhouette without changing ink or history", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await choose(page, "3d");
  await choose(page, "spread");
  const root = page.locator(".ds-page"),
    count = await root.getAttribute("data-undo-count");
  const c = page.locator(ready + " canvas");
  async function pixels() {
    const buf = await c.screenshot();
    return sharp(buf).removeAlpha().raw().toBuffer();
  }
  const a = await pixels();
  await openStudioSettings(page);
  const outline = page.locator("[data-setting=outline]");
  await expect(outline).toHaveAttribute("aria-pressed", "true");
  await outline.click();
  await confirmStudioSettings(page);
  await page.mouse.move(1, 1);
  await expect
    .poll(async () => {
      const b = await pixels();
      if (a.length !== b.length) return 0;
      let changed = 0;
      for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i]! - b[i]!) > 40) changed++;
      return changed;
    })
    .toBeGreaterThan(300);
  await expect(root).toHaveAttribute("data-undo-count", count!);
  await expect(page.locator(ready)).toHaveAttribute("data-pose", "spread");
});
test("a deferred placement focus cannot blur the first custom shape color", async ({ page }) => {
  await openTool(page, "shapes");
  const library = page.locator(".ds-vector-library:visible");
  await library.locator('[data-vector-id="rectangle"]').evaluate((el) => {
    // Hold just the callbacks enqueued synchronously by this activation.
    const original = window.requestAnimationFrame,
      queue: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (fn) => queue.push(fn);
    try {
      (el as HTMLElement).click();
    } finally {
      window.requestAnimationFrame = original;
    }
    Reflect.set(window, "flushPlacement", () => {
      queue.forEach((fn) => fn(performance.now()));
      return queue.length;
    });
  });
  const hex = library.getByLabel("Fill color · HEX");
  await hex.fill("#3976aa");
  const queued = await page.evaluate(() => Reflect.get(window, "flushPlacement")());
  expect(queued).toBeGreaterThan(0);
  await expect(hex).toBeFocused();
  await expect(page.getByRole("group", { name: "Recent colors", exact: true })).toHaveCount(0);
  await library.locator(".ds-vector-add").click();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "1");
});

test("a hidden Studio model leaves the first visible Walk for read-only Review", async ({
  page,
}) => {
  await print(page);
  const style = await page.addStyleTag({ content: ".ds-canvas .ds-model {visibility:hidden}" });
  await page.locator("#ds-view-menu").click();
  await page.locator('#ds-view-menu-menu [data-item="3d"]').click();
  await page.locator(ready).waitFor({ state: "attached" });
  await expect(page.locator(ready)).toHaveAttribute("data-pose", "relaxed");
  await choose(page, "2d");
  await style.evaluate((el) => el.parentNode?.removeChild(el));
  await page.locator(".ds-continue").click();
  await page.locator("#ds-review-view").click();
  await page.locator('#ds-review-view-menu [data-item="3d"]').click();
  await expect(page.locator(".ds-review .ds-model canvas")).toHaveAttribute("data-motion", "walk");
  await expect(page.locator(".ds-cloth-handles")).toHaveCount(0);
  await page.locator(".ds-edit-design").click();
  await choose(page, "3d");
  await expect(page.locator(ready)).toHaveAttribute("data-pose", "relaxed");
  await expect(page.locator(ready)).toHaveAttribute("data-playing", "false");
});
