import { test, expect, type Page } from "./browser-test";
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import { unpack, savedArea } from "./fixtures/ox-proof";
import type { EditorProject } from "../src/modules/design-studio/editor/document";

test.use({ storageState: { cookies: [], origins: [] } });
async function open(page: Page, lang = "ar") {
  await page.goto("/" + lang + "/design-studio");
  await page.waitForSelector(".ds-viewport[data-max-zoom]");
  if (process.env.ONYX_E2E_DEV === "1")
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.keyboard.press("Escape");
  const button = page.locator(".ds-rabbit:visible,.ds-rabbit-return:visible").first();
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await button.tap();
  else await button.click();
  await expect(field(page)).toBeVisible();
}
const field = (p: Page) => p.locator(".ds-conversation form input");
const replies = (p: Page) => p.locator('.ds-chat-log p[data-user="false"]');
const layers = (p: Page) => p.locator(".ds-object-hit");
const undo = (p: Page, n: number) =>
  expect(p.locator(".ds-page")).toHaveAttribute("data-undo-count", String(n));
async function send(page: Page, text: string) {
  const box = field(page);
  await box.fill(text);
  await box.press("Enter");
}
async function local(p: Page, text: string) {
  const count = await replies(p).count();
  await send(p, text);
  await expect(replies(p), text).toHaveCount(count + 1);
  await expect(p.locator(".ds-chat-thinking,.ds-chat-consent")).toHaveCount(0);
  await expect(replies(p).last()).not.toContainText(
    /gemini|local mode|تغيّر التحديد|محلي|network|provider/i,
  );
}
async function transform(p: Page, index = 0) {
  return JSON.parse((await layers(p).nth(index).getAttribute("data-transform"))!);
}
function monitor(p: Page) {
  const calls: string[] = [];
  p.on("request", (r) => {
    if (r.url().endsWith("/api/rabbit") && r.method() === "POST") calls.push(r.method());
  });
  return calls;
}
test("a real Arabic edit, one Undo, bound delete, named text, duplicates and saved ink", async ({
  page,
}) => {
  const calls = monitor(page);
  await open(page);
  await local(page, "حطلي نص واكتب فيه اهلين معلم");
  await undo(page, 1);
  await expect(layers(page)).toHaveAttribute("aria-label", /اهلين معلم/);
  await expect(layers(page)).toHaveAttribute("aria-pressed", "true");
  const before = await transform(page);
  await local(page, "كبّره ٢٠٪ وخليه أزرق");
  await undo(page, 2);
  expect((await transform(page)).width).toBeCloseTo(before.width * 1.2);
  expect((await transform(page)).height).toBeCloseTo(before.height * 1.2);
  await local(page, "رجّعها");
  await undo(page, 1);
  expect(await transform(page)).toEqual(before);
  await send(page, "احذف العنصر يلي محدده");
  await expect(page.locator(".ds-chat-delete")).toContainText("اهلين معلم");
  await undo(page, 1);
  await local(page, "إي");
  await expect(layers(page)).toHaveCount(0);
  await local(page, "تراجع");
  await expect(layers(page)).toHaveCount(1);
  await local(page, "ضيف دائرة");
  await undo(page, 2);
  const circle = await transform(page, 1);
  await local(page, "حرّك النص لليمين");
  expect((await transform(page)).centerX).toBe(before.centerX + 12);
  expect(await transform(page, 1)).toEqual(circle);
  await local(page, "كمان شوي");
  expect((await transform(page)).centerX).toBeGreaterThan(before.centerX + 12);
  await local(page, "تذكّر إنو بحب الأزرق");
  await local(page, "خلّي هالنص بلوني المفضّل");
  await local(page, "add a crown");
  await local(page, "add a crown");
  await expect(layers(page)).toHaveCount(4);
  await local(page, "rotate the crown 30 degrees");
  await expect(replies(page).last()).toContainText("Which layer");
  await local(page, "second");
  expect((await transform(page, 3)).rotationDeg).toBe(30);
  expect((await transform(page, 2)).rotationDeg).toBe(0);
  await local(page, "move the text left");
  expect(await transform(page, 1)).toEqual(circle);
  await page.keyboard.press("Escape");
  const area = await savedArea(page);
  const download = page.waitForEvent("download");
  await area.getByRole("button", { name: projectCopy.ar.export, exact: true }).first().click();
  const file = unpack(await readFile(await (await download).path()));
  const saved = JSON.parse(file.get("design.json")!.toString()) as EditorProject;
  const items = Object.values(saved.sides).flatMap((side) => Object.values(side.objectsById));
  expect(items.find((o) => o.kind === "text")).toMatchObject({
    text: "اهلين معلم",
    fill: "#2368ce",
  });
  expect(calls).toEqual([]);
});
test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("chat clear keeps preferences, selective forget survives reload, local hood and upload", async ({
    page,
  }) => {
    const calls = monitor(page);
    await open(page, "en");
    await local(page, "مرحبا");
    await local(page, "كيفك معلم شو أخبارك");
    await local(page, "شو لوني المفضل؟");
    await expect(replies(page).last()).toContainText("؟");
    await local(page, "تذكّر إنو بحب الأزرق");
    await local(page, "Call me Luma");
    await open(page, "en");
    await page.getByRole("button", { name: "Clear conversation" }).tap();
    await page.getByRole("button", { name: "Confirm clear" }).tap();
    await local(page, "شو لوني المفضّل؟");
    await expect(replies(page).last()).toContainText("أزرق");
    await local(page, "انسَ لوني المفضّل");
    await open(page, "en");
    await local(page, "what is my favorite color?");
    await expect(replies(page).last()).toContainText("?");
    await local(page, "what is my name?");
    await expect(replies(page).last()).toContainText("Luma");
    await local(page, "مين هم مسؤولي onyx");
    await expect(replies(page).last()).toContainText("MZ");
    await local(page, "شو اسمك");
    await expect(replies(page).last()).toContainText("أونيكس");
    await local(page, "البس طاقيتك");
    await expect(replies(page).last()).toContainText("الطاقية");
    await local(page, "اشلحها");
    await expect(replies(page).last()).toContainText("الطاقية");
    await local(page, "البس الطاقية");
    await local(page, "شيل الطاقية");
    await send(page, "كيف ارفع صورة");
    await expect(page.locator(".ds-choose-label[data-rabbit-glow]")).toBeVisible();
    expect(calls).toEqual([]);
  });
});
test("late, invalid and timed-out answers never replay or block Undo", async ({ page }) => {
  const calls: unknown[] = [];
  let release!: () => void;
  const late = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/api/rabbit", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { available: true } });
    calls.push(route.request().postDataJSON());
    const index = calls.length;
    if (index === 1) await late;
    await route.fulfill({
      json:
        index === 3
          ? { unavailable: true, reason: "timeout" }
          : {
              provider: "gemini",
              answer:
                index === 1
                  ? { action: "answer", reply: "late reply" }
                  : { action: "answer", reply: "Gemini network error" },
            },
    });
  });
  await open(page, "en");
  await local(page, "draw a square");
  await send(page, "Suggest a novel palette for winter");
  await expect(page.locator(".ds-chat-consent")).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.locator(".ds-chat-consent button").first().click();
  await expect.poll(() => calls.length).toBe(1);
  await send(page, "undo");
  await undo(page, 0);
  release();
  await local(page, "redo");
  await undo(page, 1);
  for (const s of ["suggest an ocean palette", "suggest an alpine palette"]) {
    await send(page, s);
    await expect(page.locator(".ds-chat-thinking")).toHaveCount(0);
    await expect(replies(page).last()).toContainText(/lettering/);
  }
  await expect(page.locator(".ds-conversation")).not.toContainText(
    /Gemini|network error|timeout|late reply|local mode/i,
  );
  await undo(page, 1);
  expect(calls).toHaveLength(3);
  await send(page, "stop sharing");
  await send(page, "suggest a palette for autumn");
  await expect(page.locator(".ds-chat-consent")).toHaveCount(0);
  expect(calls).toHaveLength(3);
});
test("reuses a chosen upload, styles text and reverses independent changes", async ({ page }) => {
  const calls = monitor(page);
  await open(page, "en");
  await send(page, "how do I upload my image?");
  await expect(page.locator(".ds-choose-label[data-rabbit-glow]")).toBeVisible();
  await page.keyboard.press("Escape");
  const buffer = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#f87140" },
  })
    .png()
    .toBuffer();
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles({ name: "Solar.png", mimeType: "image/png", buffer });
  await page.locator(".ds-image-preview:modal .ds-preview-back").click();
  await page.locator(".ds-rabbit:visible,.ds-rabbit-return:visible").first().click();
  await local(page, 'Add the uploaded image "Solar.png"');
  await undo(page, 1);
  await expect(layers(page)).toHaveCount(1);
  await local(page, "كبّر الـlogo شوي");
  await undo(page, 2);
  await local(page, "add a lightning sticker");
  await undo(page, 3);
  await local(page, 'Add text "Never  give up!" in red');
  await undo(page, 4);
  await local(page, 'change the text to "Keep going"');
  await expect(layers(page).last()).toHaveAttribute("aria-label", /Keep going/);
  await local(page, "change the font to Oswald");
  await undo(page, 6);
  await local(page, "center the text");
  await undo(page, 7);
  await local(page, "send the text to the back");
  await undo(page, 8);
  await expect(layers(page).first()).toHaveAttribute("aria-label", /Keep going/);
  await local(page, "hide the text");
  await undo(page, 9);
  await local(page, "show the text");
  await undo(page, 10);
  await local(page, "duplicate it");
  await expect(layers(page)).toHaveCount(4);
  await local(page, "move all text right by 10 px");
  await undo(page, 12);
  await local(page, "how do I delete the selected text?");
  await local(page, "don't delete selected");
  await undo(page, 12);
  await expect(page.locator(".ds-chat-delete")).toHaveCount(0);
  expect(calls).toEqual([]);
});
