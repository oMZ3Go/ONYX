import sharp from "sharp";
import { test, expect, type Page } from "./browser-test";
import { setStudioView } from "./studio-controls";
import { openTool, showLayers, editSelection } from "./studio-panels";
import { exportFile, namedSave, savedArea } from "./fixtures/ox-proof";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import type { EditorProject } from "../src/modules/design-studio/editor/document";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] }, reducedMotion: "reduce" });
async function start(p: Page, lang = "en") {
  await p.goto("/" + lang + "/design-studio");
  await p.waitForSelector(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]");
  await p.keyboard.press("Escape");
}
async function text(p: Page, word: string, part = "torso-full") {
  await openTool(p, "text");
  const panel = p.locator(".ds-text-library:visible");
  await panel.locator("textarea").fill(word);
  await panel.locator(".ds-placement-select").selectOption(part);
  await panel.locator(".ds-text-add:visible").click();
}
async function mode(p: Page, three: boolean, review = false) {
  const area = p.locator(review ? ".ds-review-stage" : ".ds-canvas");
  await expect(p.locator(".ds-dimension")).toHaveCount(0);
  const trigger = review ? "#ds-review-view" : "#ds-view-menu";
  await area.locator(trigger).click();
  await p.locator(trigger + '-menu [data-item="' + (three ? "3d" : "2d") + '"]').click();
  if (three)
    await expect(area.locator(".ds-model")).toHaveAttribute("data-state", "ready", {
      timeout: 18000,
    });
  else await expect(area.locator(".ds-model")).toHaveCount(0);
}
const selected = (p: Page) => p.locator(".ds-garments .ds-object-hit[aria-pressed=true]");
const field = (p: Page, label: string) =>
  p.locator('.ds-transform-controls [aria-label="' + label + '"]');
async function value(p: Page, label: string, v: string) {
  const input = field(p, label);
  await input.fill(v);
  await input.press("Enter");
}
test("V7 selects rendered ink, edits, renames, saves and reopens the same object through Review and ox", async ({
  page: p,
  browser,
}, info) => {
  test.setTimeout(110000);
  await start(p);
  await setStudioView(p, "back");
  await text(p, "24 R");
  const id = await selected(p).getAttribute("data-object-id");
  const t = await selected(p).getAttribute("data-transform");
  await text(p, "37", "hood");
  await mode(p, true);
  const canvas = p.locator(".ds-model canvas");
  const box = (await canvas.boundingBox())!;
  const white = async () => {
    const { data, info } = await sharp(await canvas.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    for (let y = Math.floor(info.height * 0.5); y < info.height * 0.7; y++) {
      for (let x = Math.floor(info.width * 0.38); x < info.width * 0.62; x++) {
        const i = (y * info.width + x) * 3;
        if (data[i]! > 158 && data[i + 1]! > 158 && data[i + 2]! > 158)
          return { x: x + 0.5, y: y + 0.5, offset: x - info.width / 2 };
      }
    }
    return null;
  };
  await expect.poll(white).toBeTruthy();
  const mark = (await white())!;
  await p.mouse.click(box.x + mark.x, box.y + mark.y);
  await expect(selected(p)).toHaveAttribute("data-object-id", id!);
  await expect(p.locator(".ds-model-edit")).toHaveCount(0);
  await expect(p.locator(".ds-transform-controls")).toHaveCount(0);
  await editSelection(p);
  const label = "R24 · نور";
  await p.getByRole("button", { name: "Rename layer" }).click();
  const input = p.getByRole("textbox", { name: "Rename layer" });
  await input.fill("   ");
  await expect(p.getByRole("button", { name: "Save name" })).toBeDisabled();
  await input.press("Escape");
  await expect(p.locator(".ds-element-summary h3")).toHaveText("24 R");
  await p.getByRole("button", { name: "Rename layer" }).click();
  await input.fill("  " + label + " ");
  await input.press("Enter");
  await expect(p.locator(".ds-element-summary h3")).toHaveText(label);
  const root = p.locator(".ds-page");
  await expect(root).toHaveAttribute("data-undo-count", "3");
  await p.locator(".ds-history button").first().click();
  await showLayers(p);
  await expect(p.locator('[data-layer-id="' + id + '"] .ds-layer-name')).toContainText("24 R");
  await p.locator(".ds-history button").last().click();
  await showLayers(p);
  await expect(p.locator('[data-layer-id="' + id + '"] .ds-layer-name')).toContainText(label);
  if (!(await field(p, "X · center").isVisible())) await editSelection(p);
  await value(p, "X · center", "988");
  await expect
    .poll(async () => (await white())?.offset ?? -Infinity)
    .toBeGreaterThan(mark.offset + 15);
  await mode(p, false);
  await expect(selected(p)).toHaveAttribute("data-object-id", id!);
  await expect(selected(p)).not.toHaveAttribute("data-transform", t!);
  const transform = JSON.parse((await selected(p).getAttribute("data-transform"))!);
  expect(transform.centerX).toBe(988);
  await showLayers(p);
  await expect(p.locator(".ds-layer-name").filter({ hasText: label })).toBeVisible();
  await p.locator(".ds-continue").click();
  await expect(p.locator(".ds-review [data-face-proof=back] img")).toBeVisible();
  await mode(p, true, true);
  await expect(p.locator(".ds-review .ds-model-edit")).toHaveCount(0);
  await p.locator("#ds-review-hood").click();
  await p.locator(".ds-edit-design").click();
  await expect(p.locator("#ds-hood-view")).toHaveAttribute("aria-pressed", "false");
  await namedSave(p, "Sleeve study");
  const path = info.outputPath("v7.ox");
  const data = await exportFile(p, path);
  const project = JSON.parse(data.get("design.json")!.toString()) as EditorProject;
  expect(project.sides.back.objectsById[id!]).toMatchObject({
    name: label,
    text: "24 R",
    transform,
  });
  await p.reload();
  await (await savedArea(p)).locator(".ds-project-card .ds-project-open").first().click();
  await expect(p.locator(".ds-project-notice")).toContainText(projectCopy.en.opened);
  await setStudioView(p, "back");
  await showLayers(p);
  await expect(p.locator(".ds-layer-name").filter({ hasText: label })).toBeVisible();
  const fresh = await browser.newContext({ reducedMotion: "reduce" });
  try {
    const clean = await fresh.newPage();
    await clean.goto(p.url());
    await clean.waitForSelector(".ds-viewport[data-max-zoom]");
    await clean.keyboard.press("Escape");
    await (await savedArea(clean)).locator("input[type=file]").setInputFiles(path);
    await expect(clean.locator(".ds-project-notice")).toContainText(projectCopy.en.imported, {
      timeout: 30000,
    });
    await setStudioView(clean, "back");
    await expect(clean.locator('.ds-object-hit[data-object-id="' + id + '"]')).toHaveAttribute(
      "data-transform",
      JSON.stringify(transform),
    );
    await showLayers(clean);
    await expect(clean.locator(".ds-layer-name").filter({ hasText: label })).toBeVisible();
  } finally {
    await fresh.close();
  }
});

test("Rest crosses a sleeve seam once, and only the toggle changes occlusion", async ({
  page: p,
}) => {
  await start(p);
  await setStudioView(p, "back");
  await openTool(p, "artwork");
  await p.locator(".ds-library-add:visible").first().click();
  const id = await selected(p).getAttribute("data-object-id");
  await p.locator(".ds-layer-edit").click();
  await value(p, "Y · center", "407");
  await value(p, "X · center", "620");
  const counts = () =>
    p.locator('.ds-garments [data-side="back"] canvas').evaluate((c: HTMLCanvasElement) => {
      const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let left = 0,
        right = 0;
      for (let i = 3; i < pixels.length; i += 4)
        if (pixels[i]! > 50) {
          const x = ((Math.floor(i / 4) % c.width) * 1774) / c.width;
          if (x < 600) left++;
          if (x > 650) right++;
        }
      return [left, right];
    });
  await expect.poll(async () => Math.min(...(await counts()))).toBeGreaterThan(30);
  await value(p, "X · center", "503");
  await expect.poll(async () => (await counts())[0]).toBeGreaterThan(80);
  await value(p, "X · center", "1270");
  await expect.poll(async () => (await counts())[1]).toBeGreaterThan(80);
  await showLayers(p);
  for (const visible of [true, false]) {
    const toggle = p.locator("#ds-hood-view");
    if (!visible) await toggle.click();
    for (const [step, group] of ["hood", "body", "hood", "body"].entries()) {
      const before = Number(await p.locator(".ds-page").getAttribute("data-undo-count"));
      if (step < 2) await p.locator(".ds-layer-move").click();
      else {
        const grip = (await p.locator(".ds-layer-grip").boundingBox())!;
        const box = (await p.locator('[data-group="' + group + '"] summary').boundingBox())!;
        await p.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
        await p.mouse.down();
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
        await p.mouse.up();
      }
      await expect(
        p.locator('[data-group="' + group + '"] [data-layer-id="' + id + '"]'),
      ).toHaveCount(1);
      await expect(p.locator(".ds-page")).toHaveAttribute("data-undo-count", String(before + 1));
      await expect(toggle).toHaveAttribute("aria-pressed", String(visible));
      for (const n of [0, 1]) {
        await p.locator(".ds-history button").nth(n).click();
        await expect(toggle).toHaveAttribute("aria-pressed", String(visible));
      }
    }
  }
  await expect(p.locator(".ds-editor-layer")).toHaveCount(1);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  const toggle = p.locator("#ds-hood-view");
  await toggle.click();
  await toggle.click();
  await toggle.click();
  await expect(p.locator(".ds-garments [data-side=back]")).toHaveAttribute(
    "data-hood-view",
    "natural",
  );
  await expect(p.locator(".ds-garments .ds-hood-fold")).toBeHidden();
});

test("unsupported WebGL, retry and context loss preserve the editor", async ({ page: p }) => {
  await p.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Reflect.set(
      HTMLCanvasElement.prototype,
      "getContext",
      function (this: HTMLCanvasElement, ...args: unknown[]) {
        if (
          args[0] === "webgl2" &&
          this.closest(".ds-model") &&
          !localStorage.getItem("test-ready")
        )
          return null;
        return Reflect.apply(original, this, args);
      },
    );
  });
  await start(p);
  await text(p, "71");
  const id = await selected(p).getAttribute("data-object-id");
  await p.locator("#ds-view-menu").click();
  await p.locator('#ds-view-menu-menu [data-item="3d"]').click();
  await expect(p.locator(".ds-model")).toHaveAttribute("data-state", "failed", { timeout: 15000 });
  await p.evaluate(() => localStorage.setItem("test-ready", "yes"));
  await p.getByRole("button", { name: "Try again" }).click();
  await expect(p.locator(".ds-model")).toHaveAttribute("data-state", "ready", { timeout: 15000 });
  await p
    .locator(".ds-model canvas")
    .evaluate((el: HTMLCanvasElement) =>
      el.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext(),
    );
  await expect(p.locator(".ds-model")).toHaveAttribute("data-state", "failed");
  await p.getByRole("button", { name: "Return to 2D" }).click();
  await expect(selected(p)).toHaveAttribute("data-object-id", id!);
});

for (const lang of ["en", "ar"])
  test(lang + " dock, keyboard hints and reversible chat confirmation", async ({ page: p }) => {
    await p.route("**/api/rabbit", (route) => route.fulfill({ json: { available: false } }));
    await p.addInitScript(() => {
      localStorage.removeItem("onyx-studio-desktop-v3");
    });
    await start(p, lang);
    for (const pane of ["library", "inspector"]) await p.locator("#ds-desktop-" + pane).click();
    const measure = async () => {
      const dock = (await p.locator(".ds-pane-toggle").last().boundingBox())!;
      const tools = (await p.locator("#ds-command-bank").boundingBox())!;
      return [
        Math.abs(tools.x + tools.width / 2 - dock.x - dock.width / 2),
        Math.round(tools.y - dock.y - dock.height),
      ];
    };
    await expect.poll(measure).toEqual([0, expect.any(Number)]);
    const gap = (await measure())[1]!;
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThanOrEqual(12);
    await p.locator(".ds-select-tool").focus();
    await p.keyboard.press("Tab");
    const tip = p.getByRole("tooltip");
    await expect(tip).toBeVisible();
    const rect = (await tip.boundingBox())!;
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(1440);
    await p.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await p.locator(".ds-rabbit").click();
    const entry = p.locator(".ds-conversation input");
    await entry.fill("القَاهِرَة ONYX");
    await p.locator(".ds-conversation header button").first().click();
    await expect(p.locator(".ds-chat-clear button").first()).toBeFocused();
    await p.keyboard.press("Escape");
    await expect(entry).toHaveValue("القَاهِرَة ONYX");
    await p.locator(".ds-conversation header button").first().click();
    await p.locator(".ds-chat-clear button").last().click();
    await expect(entry).toHaveValue("");
  });
test("clear during a reply prevents a late answer from returning to the thread", async ({
  page: p,
}) => {
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let sent = false;
  await p.route("**/api/rabbit", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { available: true } });
    sent = true;
    await wait;
    await route
      .fulfill({
        json: { provider: "gemini", answer: { action: "answer", reply: "Late winter palette" } },
      })
      .catch(() => {});
  });
  await start(p);
  await p.locator(".ds-rabbit").click();
  const entry = p.locator(".ds-conversation input");
  await entry.fill("Suggest a novel palette for winter");
  await entry.press("Enter");
  await p.locator(".ds-chat-consent button").first().click();
  await expect.poll(() => sent).toBe(true);
  await p.locator(".ds-conversation header button").first().click();
  await p.locator(".ds-chat-clear button").last().click();
  resume();
  await expect(p.locator(".ds-chat-thinking")).toHaveCount(0);
  await expect(p.locator(".ds-chat-log [data-line]")).toHaveCount(0);
  await entry.fill("hello");
  await entry.press("Enter");
  await expect(p.locator('.ds-chat-log [data-user="false"]')).toHaveCount(1);
  await expect(p.locator(".ds-chat-log")).not.toContainText(/winter/i);
});
test("the wait ring keeps the original deadline through clear, reload and a suspended tab", async ({
  page: p,
}) => {
  await p.route("**/api/rabbit", (r) => r.fulfill({ json: { available: false } }));
  await p.clock.install();
  await p.addInitScript(() => {
    if (!localStorage.getItem("onyx-rabbit-expiry-v2"))
      localStorage.setItem("onyx-rabbit-expiry-v2", String(Date.now() + 104000));
  });
  await start(p, "ar");
  const open = p.locator(".ds-rabbit");
  await open.click();
  const getDeadline = () => p.evaluate(() => localStorage.getItem("onyx-rabbit-expiry-v2"));
  const deadline = await getDeadline();
  const ring = p.getByRole("timer");
  await expect(ring).toHaveText(/^01:\d\d$/);
  await expect(ring).toHaveAttribute("aria-live", "off");
  const fraction = () =>
    ring
      .locator("circle")
      .last()
      .evaluate((el) => Number(el.getAttribute("stroke-dashoffset")));
  const first = await fraction();
  await p.locator(".ds-conversation header button").first().click();
  await p.locator(".ds-chat-clear button").last().click();
  await expect(ring).toBeVisible();
  await p.locator(".ds-conversation header .ds-dismiss").click();
  await p.clock.fastForward(25000);
  await p.reload();
  await p.waitForSelector(".ds-viewport[data-max-zoom]");
  await open.click();
  await expect(ring).toBeVisible();
  expect(await getDeadline()).toEqual(deadline);
  expect(await fraction()).toBeGreaterThan(first);
  const form = p.locator(".ds-conversation form");
  await form.locator("input").fill("القَاهِرَة ONYX");
  await expect(form.locator("button[type=submit]")).toBeDisabled();
  await p.clock.fastForward(100000);
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(ring).toHaveCount(0);
  await expect(form.locator("button[type=submit]")).toBeEnabled();
});
