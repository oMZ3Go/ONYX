import { test, expect, type Page, type Locator } from "./browser-test";
import { openTool, showLayers } from "./studio-panels";
import { setStudioView } from "./studio-controls";
import { exportFile, namedSave, savedArea } from "./fixtures/ox-proof";

async function start(p: Page, lang = "en") {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.goto("/" + lang + "/design-studio");
  await p.waitForSelector(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]");
  if (process.env.ONYX_E2E_DEV === "1")
    await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await p.keyboard.press("Escape");
}
async function drag(p: Page, handle: Locator, target: Locator, at: number) {
  const a = (await handle.boundingBox())!,
    b = (await target.boundingBox())!;
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height * at, { steps: 10 });
  await p.mouse.up();
}
async function addText(p: Page, t: string, hood = false) {
  await openTool(p, "text");
  await p.locator(".ds-text-library:visible textarea").fill(t);
  if (hood) await p.locator(".ds-text-library:visible .ds-placement-select").selectOption("hood");
  await p.locator(".ds-text-add:visible").click();
}
const undo = (p: Page, n: number) =>
  expect(p.locator(".ds-page")).toHaveAttribute("data-undo-count", String(n));
const hit = (p: Page) => p.locator(".ds-garments .ds-object-hit");

test("V5 moves one layer at a precise index, undoes geometry and order, and drops into empty Rest", async ({
  page: p,
}) => {
  await start(p);
  await setStudioView(p, "back");
  await openTool(p, "artwork");
  await p.locator(".ds-library-add:visible").first().click();
  await expect(hit(p)).toHaveAttribute("data-garment-part", "torso-full");
  const crown = await hit(p).getAttribute("data-object-id");
  const t = await hit(p).getAttribute("data-transform");

  await expect(hit(p)).toHaveCount(1);
  await addText(p, "ONYX", true);
  await addText(p, "WAVE", true);
  const hood = p.locator(".ds-back-group[data-group=hood]"),
    rest = p.locator(".ds-back-group[data-group=body]");
  const rows = hood.locator(".ds-editor-layer"),
    body = rest.locator(".ds-editor-layer");
  const ids = () => rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-layer-id")));
  await expect(rows).toHaveCount(2);
  const [first, last] = await ids();
  const source = p.locator('.ds-object-hit[data-object-id="' + crown + '"]');
  await drag(p, body.locator(".ds-layer-grip"), rows.last(), 0.16);
  await expect.poll(ids).toEqual([first, crown, last]);
  await undo(p, 4);
  await expect(source).toHaveAttribute("data-garment-part", "hood");
  const moved = await source.getAttribute("data-transform");
  await rows.nth(1).locator(".ds-layer-name").click();
  await source.press("ArrowRight");
  await expect(source).not.toHaveAttribute("data-transform", moved!);
  const back = p.locator(".ds-history button").first(),
    redo = p.locator(".ds-history button").last();
  await back.click();
  await expect(source).toHaveAttribute("data-transform", moved!);
  await back.click();
  await expect(source).toHaveAttribute("data-transform", t!);
  await expect.poll(ids).toEqual([first, last]);
  await expect(body).toHaveCount(1);
  await redo.click();
  await expect(source).toHaveAttribute("data-transform", moved!);
  await drag(p, rows.nth(1).locator(".ds-layer-grip"), rows.first(), 0.1);
  await expect.poll(ids).toEqual([crown, first, last]);
  await drag(p, rows.first().locator(".ds-layer-grip"), rows.last(), 0.85);
  await expect.poll(ids).toEqual([first, last, crown]);
  await drag(p, rows.last().locator(".ds-layer-grip"), rows.nth(1), 0.2);
  await expect.poll(ids).toEqual([first, crown, last]);
  await drag(p, rows.nth(1).locator(".ds-layer-grip"), rest.locator("summary"), 0.5);
  await expect.poll(ids).toEqual([first, last]);
  await expect(body).toHaveAttribute("data-layer-id", crown!);
  await expect(source).toHaveAttribute("data-garment-part", "torso-full");
  await undo(p, 8);
  await body.locator(".ds-layer-name").click();
  await p.locator(".ds-layer-move").click();
  await expect.poll(ids).toEqual([crown, first, last]);
  await undo(p, 9);
  await expect(p.locator(".ds-transform-controls")).toHaveCount(0);
});

test("V5 explicit properties, empty taps and pan, live panel edge, Arabic outline text in .ox", async ({
  page: p,
  browser,
}, info) => {
  await start(p);
  const pane = p.locator('[data-panel="library"]:visible'),
    edge = p.locator(".ds-panel-resizer:visible").first();
  const box = (await edge.boundingBox())!,
    width = async () => (await pane.boundingBox())!.width;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2,
    before = await width();
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 24, y, { steps: 4 });
  await expect.poll(width).toBeGreaterThan(before + 15);
  const mid = await width();
  await p.mouse.move(x + 50, y, { steps: 4 });
  await expect.poll(width).toBeGreaterThan(mid + 10);
  const final = await width();
  await p.mouse.up();
  expect(await width()).toBeCloseTo(final, 0);
  console.log("live panel", before, mid, final);
  await setStudioView(p, "front");
  await addText(p, "نور");
  const form = p.locator(".ds-transform-controls"),
    row = p.locator(".ds-layer-name");
  await expect(form).toHaveCount(0);
  await hit(p).click();
  await expect(form).toHaveCount(0);
  await p.locator(".ds-hand:visible").click();
  const vp = p.locator(".ds-viewport"),
    v = (await vp.boundingBox())!;
  await p.mouse.move(v.x + v.width * 0.33, v.y + v.height * 0.24);
  await p.mouse.down();
  await p.mouse.move(v.x + v.width * 0.37, v.y + v.height * 0.29, { steps: 6 });
  await p.mouse.up();
  await expect(vp).not.toHaveAttribute("data-pan-x", "0");
  await p.locator(".ds-select-tool:visible").click();
  await expect(hit(p)).toHaveAttribute("aria-pressed", "true");
  await vp.click({ position: { x: v.width * 0.36, y: v.height * 0.16 } });
  await expect(hit(p)).toHaveAttribute("aria-pressed", "false");
  await row.click();
  await expect(form).toHaveCount(0);
  const panel = (await p.locator('[data-panel="layers"]:visible').boundingBox())!;
  await p.mouse.click(panel.x + panel.width / 2, panel.y + panel.height - 32);
  await expect(hit(p)).toHaveAttribute("aria-pressed", "false");
  await undo(p, 1);
  const tabs = p.locator(".ds-layer-heading button").first();
  const stable = await tabs.boundingBox();
  await expect(p.locator(".ds-layer-edit")).toHaveCount(0);
  await row.click();
  await expect(p.locator(".ds-layer-edit")).toHaveText("Edit");
  expect(await tabs.boundingBox()).toEqual(stable);
  await p.locator(".ds-layer-edit").press("Enter");
  await expect(form).toBeVisible();
  await showLayers(p);
  await p.locator("#ds-object-more").click();
  await expect(p.locator("#ds-object-more-menu [data-item=properties]")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await p.locator(".ds-context-toolbar [data-action=pencil]").click();
  await expect(form).toBeVisible();
  await form.locator(".ds-no-fill input").check();
  await form.locator(".ds-text-stretch .ds-text-segments").first().locator("button").last().click();
  const nums = form.locator(".ds-scale-fields input");
  for (const [i, n] of ["750", "1000"].entries()) {
    await nums.nth(i).fill(n);
    await nums.nth(i).press("Enter");
    await expect(nums.nth(i)).toHaveValue(n);
  }
  const transform = await hit(p).getAttribute("data-transform");
  await p.locator(".ds-continue").click();
  await expect(p.locator(".ds-review-preview img:visible").first()).toBeVisible();
  await p.locator(".ds-edit-design").click();
  await expect(hit(p)).toHaveAttribute("data-transform", transform!);
  await namedSave(p, "Outline");
  const path = info.outputPath("outline.ox");
  const doc = JSON.parse((await exportFile(p, path)).get("design.json")!.toString());
  expect(doc.sides.front.objectsById[doc.sides.front.layerOrder[0]].typography).toMatchObject({
    noFill: true,
    scaleX: 750,
    scaleY: 1000,
    stroke: { width: 2 },
  });
  const isolated = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  try {
    const clean = await isolated.newPage();
    await clean.goto(new URL("/en/design-studio", p.url()).href);
    await (await savedArea(clean)).locator("input[type=file]").setInputFiles(path);
    await expect(hit(clean)).toHaveAttribute("data-transform", transform!, { timeout: 15000 });
    await showLayers(clean);
    await clean.locator(".ds-layer-name").click();
    await clean.locator(".ds-layer-edit").click();
    await expect(clean.locator(".ds-transform-controls .ds-no-fill input")).toBeChecked();
  } finally {
    await isolated.close();
  }
});

async function ask(p: Page, text: string) {
  const field = p.locator(".ds-conversation form input");
  if (!(await field.isVisible()))
    await p.locator(".ds-rabbit:visible,.ds-rabbit-return:visible").first().click();
  await field.fill(text);
  await field.press("Enter");
}
test("V5 Rabbit highlights live settings and checkout steps with prices off", async ({
  page: p,
}) => {
  await p.route("**/api/rabbit", (r) => r.fulfill({ json: { available: false } }));
  await start(p, "ar");
  const glow = p.locator("[data-rabbit-glow]");
  await ask(p, "كيف بحط الوضع الفاتح؟");
  await expect(glow).toHaveAttribute("data-item", "light");
  await glow.click();
  await ask(p, "كيف بغيّر لغة الموقع؟");
  await expect(glow).toHaveAttribute("data-item", "en");
  await glow.click();
  await ask(p, "كيف بغيّر ترتيب اللوحات؟");
  await expect(glow).toHaveClass(/ds-arrange-grip/);
  await glow.click({ trial: true });
  await p.locator(".ds-arrange-done").click();
  await ask(p, "السعر ٤٥ دولار؟");
  await expect(p.locator(".ds-chat-log p[data-user=false]").last()).toContainText(
    /غير متاح|available/,
  );
  await expect(p.locator(".ds-chat-log")).not.toContainText(/٤٥|45/);
  await ask(p, "كيف بكمل للشراء؟");
  await expect(glow).toHaveClass(/ds-continue/);
  await glow.click();
  await expect(glow).toHaveAttribute("data-size", /.+/);
  await p.locator(".ds-size-list [data-size=M]").click();
  await expect(glow).toHaveClass(/ds-review-next/);
  await glow.click();
  await expect(p.locator(".ds-review-dialog")).toBeVisible();
});
test("V5 Rabbit waits at the properties pencil, preserves 750%, and blocks an invented provider quote", async ({
  page: p,
}) => {
  let calls = 0;
  await p.route("**/api/rabbit", (route) => {
    if (route.request().method() === "POST") {
      calls++;
      return route.fulfill({
        json: { answer: { action: "answer", reply: "This hoodie will cost $123.45." } },
      });
    }
    return route.fulfill({ json: { available: true } });
  });
  await start(p);
  await addText(p, "WAVE");
  const glow = p.locator("[data-rabbit-glow]");
  await ask(p, "How do I stretch this text vertically?");
  await expect(glow).toHaveClass(/ds-layer-edit/);
  await expect(p.locator(".ds-transform-controls")).toHaveCount(0);
  await glow.click();
  await expect(glow).toHaveText(/stretch/i);
  await glow.click();
  await ask(p, "stretch horizontally to 750%");
  await undo(p, 2);
  await expect(p.locator(".ds-chat-log p[data-user=false]").last()).toContainText("750%");
  expect(calls).toBe(0);
  await ask(p, "Suggest a creative hoodie design inspired by misty forests and moonlight");
  await p.locator(".ds-chat-consent button").first().click();
  await expect.poll(() => calls).toBe(1);
  await expect(p.locator(".ds-chat-thinking")).toHaveCount(0);
  await expect(p.locator(".ds-chat-log")).not.toContainText("123.45");
});
test.describe("V5 compact controls", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("touch cancellation, deliberate transfer and guidance inside overflow", async ({
    page: p,
  }) => {
    await p.route("**/api/rabbit", (route) => route.fulfill({ json: { available: false } }));
    await start(p, "ar");
    await setStudioView(p, "back");
    await openTool(p, "artwork");
    await p.locator(".ds-library-add:visible").first().tap();
    await showLayers(p);
    const grip = p.locator(".ds-layer-grip:visible");
    const from = (await grip.boundingBox())!,
      to = (await p.locator(".ds-back-group[data-group=hood] summary:visible").boundingBox())!;
    const client = await p.context().newCDPSession(p);
    const touch = async (type: "touchStart" | "touchMove" | "touchCancel", box?: typeof from) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: box ? [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] : [],
      });
    await touch("touchStart", from);
    await touch("touchMove", to);
    await expect(p.locator("[data-group=hood][data-drop=true]")).toBeVisible();
    await touch("touchCancel");
    await expect(p.locator("[data-drop=true]")).toHaveCount(0);
    await undo(p, 1);
    await p.locator(".ds-layer-move:visible").tap();
    await undo(p, 2);
    await expect(p.locator(".ds-back-group[data-group=hood] .ds-layer-name:visible")).toHaveCount(
      1,
    );
    await p.locator(".ds-sheet-close:visible").tap();
    await ask(p, "شلون بظهر حدود الهودي؟");
    const glow = p.locator("[data-rabbit-glow]");
    await expect(glow).toHaveAttribute("data-item", "outline");
    await glow.tap();
    await p.keyboard.press("Escape");
    await ask(p, "Where is the mask for my image?");
    await expect(glow).toHaveClass(/ds-layer-edit/);
    await glow.tap();
    await expect(glow).toHaveClass(/ds-image-edit/);
    await glow.tap();
    await expect(glow).toHaveAttribute("data-tool", "mask");
    await glow.tap();
    await expect(p.locator(".ds-image-editor [data-mask]").first()).toBeVisible();
  });
});
