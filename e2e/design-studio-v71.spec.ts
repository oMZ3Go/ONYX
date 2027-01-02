import sharp from "sharp";
import { test, expect, type Page } from "./browser-test";
import { openTool, showLayers, editSelection } from "./studio-panels";
import { setStudioView } from "./studio-controls";
import { exportFile, namedSave, savedArea } from "./fixtures/ox-proof";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import type { EditorProject } from "../src/modules/design-studio/editor/document";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] }, reducedMotion: "reduce" });
test.beforeEach(async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/en/design-studio");
  await page.waitForSelector(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]");
  await page.keyboard.press("Escape");
});
const root = (p: Page) => p.locator(".ds-page");
const history = async (p: Page) => Number(await root(p).getAttribute("data-undo-count"));
const grip = (p: Page, name = "move") => p.locator(".ds-cloth-handles [data-grip=" + name + "]");
const hit = (p: Page, id: string) =>
  p.locator('.ds-garments .ds-object-hit[data-object-id="' + id + '"]');
const transform = async (p: Page, id: string) =>
  JSON.parse((await hit(p, id).getAttribute("data-transform"))!);
const current = async (p: Page) =>
  (await p
    .locator(".ds-garments .ds-object-hit[aria-pressed=true]")
    .getAttribute("data-object-id"))!;
async function view(p: Page, choice: string, review = false) {
  if (choice === "playback") {
    await p.locator(".ds-playback [data-action=playback]").click();
    return;
  }
  const id = ["3d", "2d"].includes(choice)
    ? review
      ? "#ds-review-view"
      : "#ds-view-menu"
    : review
      ? "#ds-review-options-menu"
      : "#ds-model-options";
  await expect(p.locator(id)).toHaveCount(1);
  await p.locator(id).click();
  await p.locator(id + '-menu [data-item="' + choice + '"]').click();
  if (choice === "3d")
    await expect(p.locator(".ds-model")).toHaveAttribute("data-state", "ready", { timeout: 20000 });
  if (choice === "2d") await expect(p.locator(".ds-model")).toHaveCount(0);
}
async function configure(p: Page, x: number, y: number, width: number) {
  await editSelection(p);
  for (const [name, value] of [
    ["Width", width],
    ["Y · center", y],
    ["X · center", x],
  ] as const) {
    const field = p.locator('.ds-transform-controls [aria-label="' + name + '"]');
    await field.fill(String(value));
    await field.press("Enter");
  }
  await showLayers(p);
  return current(p);
}
async function insert(p: Page, star: boolean) {
  if (star) {
    await openTool(p, "shapes");
    const panel = p.locator(".ds-vector-library:visible");
    await panel.getByRole("button", { name: "Shapes", exact: true }).click();
    await panel.locator('[data-vector-id="star"]').click();
    await panel.locator(".ds-vector-add").click();
  } else {
    await openTool(p, "upload");
    const buffer = await original();
    await p
      .locator(".ds-upload-library:visible input[type=file]")
      .setInputFiles({ name: "Square.png", mimeType: "image/png", buffer });
    await p.locator(".ds-image-preview:modal .ds-preview-add").click();
  }
  return configure(p, 887, 442, star ? 92 : 290);
}
function original() {
  return sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><path fill="#de5c37" d="M0 0H640V640H0Z"/><path fill="#fff" d="M60 60H225V150H120V260H60Z"/></svg>',
    ),
  )
    .png()
    .toBuffer();
}
async function point(locator: ReturnType<Page["locator"]>) {
  await expect(locator).toBeVisible();
  const b = (await locator.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function drag(
  p: Page,
  from: { x: number; y: number },
  dx: number,
  dy: number,
  interrupt?: string,
) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(from.x + dx, from.y + dy, { steps: 10 });
  if (interrupt) await p.keyboard.press(interrupt);
  await p.mouse.up();
}
const choose = (p: Page, id: string) =>
  p.locator('[data-layer-id="' + id + '"] .ds-layer-name').click();

for (const model of [false, true]) {
  test(
    (model ? "3D" : "2D") +
      " keeps a covered star through drag and allows the next click to select its cover",
    async ({ page: p }) => {
      const star = await insert(p, true),
        cover = await insert(p, false);
      await choose(p, star);
      const before = await transform(p, star),
        over = await transform(p, cover),
        count = await history(p);
      if (model) await view(p, "3d");
      const from = await point(model ? grip(p) : hit(p, star));
      await p.mouse.move(from.x, from.y);
      await p.mouse.down();
      await p.mouse.move(from.x + 1, from.y + 1);
      expect(await current(p)).toBe(star);
      await p.mouse.move(from.x + 34, from.y + 10, { steps: 12 });
      await p.mouse.up();
      expect(await current(p)).toBe(star);
      expect((await transform(p, star)).centerX).toBeGreaterThan(before.centerX + 12);
      expect(await transform(p, cover)).toEqual(over);
      expect(await history(p)).toBe(count + 1);
      await p.keyboard.press("Control+z");
      expect(await transform(p, star)).toEqual(before);
      await choose(p, star);
      const again = await point(model ? grip(p) : hit(p, star));
      await drag(p, again, 29, 8, "Control+z");
      expect(await history(p)).toBe(count);
      expect(await transform(p, star)).toEqual(before);
      await drag(p, again, -30, 10, "Escape");
      expect(await transform(p, cover)).toEqual(over);
      await p.mouse.click(again.x, again.y);
      await expect(hit(p, cover)).toHaveAttribute("aria-pressed", "true");
      // The cover now owns the drag even though the same coordinates are used.
      await drag(p, again, -32, 7);
      expect(await transform(p, star)).toEqual(before);
      expect((await transform(p, cover)).centerX).toBeLessThan(over.centerX);
      if (model) await view(p, "2d");
      const cdp = await p.context().newCDPSession(p);
      for (const type of ["keyDown", "keyUp"] as const)
        await cdp.send("Input.dispatchKeyEvent", {
          type,
          code: "KeyZ",
          key: "ئ",
          windowsVirtualKeyCode: 90,
          modifiers: 2,
        });
      expect(await transform(p, cover)).toEqual(over);
      await p.keyboard.press("Control+Shift+z");
      expect((await transform(p, cover)).centerX).toBeLessThan(over.centerX);
      await cdp.detach();
    },
  );
}
test("walk, both articulated sleeves, rotation, Review and portable originals use one history", async ({
  page: p,
}, info) => {
  await setStudioView(p, "back");
  const id = await insert(p, false);
  await configure(p, 492, 383, 128);
  const before = await transform(p, id);
  const n = await history(p);
  await view(p, "3d");
  await drag(p, await point(grip(p)), -12, 16);
  expect((await transform(p, id)).centerX).toBeLessThan(before.centerX);
  await p.keyboard.press("Control+z");
  expect(await transform(p, id)).toEqual(before);
  await p.keyboard.press("Control+y");
  await configure(p, 1280, 393, 135);
  const right = await transform(p, id);
  await drag(p, await point(grip(p)), 11, 14);
  expect((await transform(p, id)).centerX).toBeGreaterThan(right.centerX);
  const count = await history(p);
  expect(count).toBeGreaterThan(n);
  await drag(p, await point(grip(p, "resize")), 12, 9);
  const resized = await transform(p, id);
  expect(resized.width).not.toBe(right.width);
  await drag(p, await point(grip(p, "rotate")), 10, 4);
  const rotated = await transform(p, id);
  expect(Math.abs(rotated.rotationDeg)).toBeGreaterThan(1);
  for (const pose of ["spread", "held", "hanger", "walk"]) await view(p, pose);
  const c = p.locator(".ds-model canvas");
  await expect(c).toHaveAttribute("data-motion", "still");
  await view(p, "playback");
  await expect(c).toHaveAttribute("data-motion", "walk");
  const g = await point(grip(p));
  await p.mouse.move(g.x, g.y);
  await p.mouse.down();
  await expect(p.locator(".ds-model")).toHaveAttribute("data-editing", "true");
  await expect
    .poll(async () => {
      const a = await point(grip(p));
      await p.waitForTimeout(140);
      return (await point(grip(p))).x === a.x;
    })
    .toBe(true);
  await p.mouse.move(g.x - 11, g.y + 10, { steps: 5 });
  await p.keyboard.press("Escape");
  await p.mouse.up();
  await expect(c).toHaveAttribute("data-motion", "still");
  await view(p, "playback");
  await view(p, "2d");
  expect(await history(p)).toBe(count + 2);
  expect(await transform(p, id)).toEqual(rotated);
  await p.keyboard.press("Control+z");
  expect(await transform(p, id)).toEqual(resized);
  await p.keyboard.press("Control+y");
  await p.locator(".ds-continue").click();
  await p.waitForSelector(".ds-review [data-face-proof=back] img", { state: "attached" });
  await view(p, "3d", true);
  await view(p, "walk", true);
  await expect(grip(p)).toHaveCount(0);
  await p.locator(".ds-edit-design").click();
  expect(await transform(p, id)).toEqual(rotated);
  await namedSave(p, "Sleeve");
  const path = info.outputPath("sleeve.ox"),
    data = await exportFile(p, path);
  const project: EditorProject = JSON.parse(data.get("design.json")!.toString());
  expect(project.sides.back.objectsById[id]!.transform).toEqual(rotated);
  const bytes = await original();
  expect([...data.values()].some((entry) => entry.equals(bytes))).toBe(true);
  await p.reload();
  await p.waitForSelector(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]");
  await (await savedArea(p)).locator("input[type=file]").setInputFiles(path);
  await expect(p.locator(".ds-project-notice")).toContainText(projectCopy.en.imported, {
    timeout: 30000,
  });
  await setStudioView(p, "back");
  expect(await transform(p, id)).toEqual(rotated);
});

test.describe("touch intent", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2 });
  for (const model of [true, false]) {
    test(
      (model ? "3D" : "2D") +
        " holds, cancels and then moves the lower layer without an accidental tap",
      async ({ page: p }) => {
        const star = await insert(p, true),
          cover = await insert(p, false);
        await choose(p, star);
        if (model) await view(p, "3d");
        const origin = await point(model ? grip(p) : hit(p, star));
        const baseline = await history(p),
          still = await transform(p, cover);
        const cdp = await p.context().newCDPSession(p);
        const touch = (
          type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
          ...points: number[]
        ) =>
          cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: points.map((offset, id) => ({ id, x: origin.x + offset, y: origin.y })),
          });
        for (const terminate of ["hold", "cancel", "second", "complete"]) {
          await touch("touchStart", 0);
          await touch("touchMove", 2);
          await expect(p.locator("[data-art-hold=true]")).toHaveCount(1);
          if (terminate !== "hold") await touch("touchMove", 32);
          if (terminate === "second") await touch("touchStart", 32, 90);
          await touch(terminate === "cancel" ? "touchCancel" : "touchEnd");
          await expect(p.locator("[data-art-hold=true]")).toHaveCount(0);
          expect(await current(p)).toBe(star);
          expect(await transform(p, cover)).toEqual(still);
          expect(await history(p)).toBe(baseline + Number(terminate === "complete"));
        }
        await p.keyboard.press("Control+z");
        await p.touchscreen.tap(origin.x, origin.y);
        await expect(hit(p, cover)).toHaveAttribute("aria-pressed", "true");
        await cdp.detach();
      },
    );
  }
});
test("reversed stack, multi-selection and orbit cannot replace a captured selection", async ({
  page: p,
}) => {
  const cover = await insert(p, false),
    star = await insert(p, true);
  await choose(p, cover);
  await view(p, "3d");
  const n = await history(p);
  const center = await point(grip(p));
  await drag(p, center, 26, 6);
  const fixed = await transform(p, star);
  expect(fixed.centerX).toBe(887);
  expect((await transform(p, cover)).centerX).toBeGreaterThan(887);
  await p.keyboard.press("Control+z");
  await choose(p, star);
  const box = (await p.locator(".ds-model canvas").boundingBox())!;
  await p.mouse.move(box.x + 25, box.y + 55);
  await p.mouse.down({ button: "right" });
  await p.mouse.move(box.x + 121, box.y + 63, { steps: 10 });
  await p.mouse.up({ button: "right" });
  expect(await current(p)).toBe(star);
  expect(await history(p)).toBe(n);
  await p.locator(".ds-fit").click();
  await p.locator('[data-layer-id="' + cover + '"] .ds-layer-name').click({ modifiers: ["Shift"] });
  await expect(p.locator(".ds-garments .ds-object-hit[aria-pressed=true]")).toHaveCount(2);
  await drag(p, await point(grip(p)), 15, 9);
  const a = await transform(p, star),
    b = await transform(p, cover);
  expect(a.centerX).toBeGreaterThan(887);
  expect(a.centerX).toBeCloseTo(b.centerX);
  expect(await history(p)).toBe(n + 1);
});
test("outline Arabic ink, the moving hood and the fabric underneath keep independent anchors", async ({
  page: p,
}) => {
  await setStudioView(p, "back");
  const rest = await insert(p, false);
  await p.locator("#ds-hood-view").click();
  await configure(p, 887, 206, 62);
  const under = await transform(p, rest);
  await p.locator("#ds-hood-view").click();
  await openTool(p, "text");
  const panel = p.locator(".ds-text-library:visible");
  await panel.locator("textarea").fill("دِمَشْق");
  await panel.locator(".ds-placement-select").selectOption("hood");
  await panel.locator(".ds-text-add:visible").click();
  await editSelection(p);
  await p.locator(".ds-transform-controls .ds-no-fill input").check();
  await showLayers(p);
  const hood = await current(p);
  const t = await transform(p, hood);
  await view(p, "3d");
  await drag(p, await point(grip(p)), 10, 7);
  expect(await transform(p, hood)).not.toEqual(t);
  await choose(p, rest);
  await expect(grip(p)).toBeHidden();
  await p.locator("#ds-hood-view").click();
  await expect(hit(p, rest)).toBeAttached();
  expect(await transform(p, rest)).toEqual(under);
  await drag(p, await point(grip(p)), 9, 11);
  expect(await transform(p, rest)).not.toEqual(under);
  await p.keyboard.press("Control+z");
  expect(await transform(p, rest)).toEqual(under);
  await p.keyboard.press("Control+z");
  await expect(p.locator("#ds-hood-view")).toHaveAttribute("aria-pressed", "false");
  await p.locator("#ds-hood-view").click();
  expect(await transform(p, hood)).toEqual(t);
});

test("portrait and landscape keep one reachable View trigger and clear Review camera controls", async ({
  page: p,
}) => {
  await insert(p, false);
  await p.setViewportSize({ width: 390, height: 844 });
  const dismiss = p.locator(".ds-sheet-close:visible");
  if (await dismiss.isVisible()) await dismiss.click();
  await view(p, "3d");
  await view(p, "walk");
  await expect(p.locator(".ds-model canvas")).toHaveAttribute("data-motion", "still");
  await view(p, "2d");
  await p.locator(".ds-continue:visible").click();
  await view(p, "3d", true);
  for (const [width, height] of [
    [320, 568],
    [667, 375],
    [810, 1080],
  ] as const) {
    await p.setViewportSize({ width, height });
    await view(p, "hanger", true);
    await expect
      .poll(() =>
        p
          .locator(
            ".ds-review .ds-proof-tools button:visible,#ds-review-view,#ds-review-options-menu",
          )
          .evaluateAll((buttons) =>
            buttons.every((b) => {
              const r = b.getBoundingClientRect();
              return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            }),
          ),
      )
      .toBe(true);
    await view(p, "spread", true);
  }
  await view(p, "2d", true);
});
test("native text undo, pen input, menu focus and tab return preserve document history", async ({
  page: p,
}) => {
  const id = await insert(p, false);
  const before = await transform(p, id);
  const n = await history(p);
  await openTool(p, "text");
  const text = p.locator(".ds-text-library:visible textarea");
  await text.fill("");
  await text.focus();
  await p.keyboard.insertText("sample");
  await expect(text).toHaveValue("sample");
  await text.press("Control+z");
  await expect(text).toHaveValue("");
  expect(await history(p)).toBe(n);
  await view(p, "3d");
  const origin = await point(grip(p));
  const client = await p.context().newCDPSession(p);
  for (const [type, dx] of [
    ["mousePressed", 0],
    ["mouseMoved", 30],
    ["mouseReleased", 30],
  ] as const)
    await client.send("Input.dispatchMouseEvent", {
      type,
      pointerType: "pen",
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      x: origin.x + dx,
      y: origin.y,
    });
  await client.detach();
  expect(await history(p)).toBe(n + 1);
  const after = await transform(p, id);
  expect(after.centerX).toBeGreaterThan(before.centerX);
  await view(p, "2d");
  await view(p, "3d");
  await p.locator("#ds-view-menu").click();
  await p.keyboard.press("Escape");
  const other = await p.context().newPage();
  await other.bringToFront();
  await p.bringToFront();
  await other.close();
  await p.keyboard.press("Meta+z");
  expect(await transform(p, id)).toEqual(before);
  await p.keyboard.press("Meta+Shift+z");
  expect(await transform(p, id)).toEqual(after);
});
