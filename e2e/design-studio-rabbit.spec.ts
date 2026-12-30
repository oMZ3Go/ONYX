import { test, expect, type Page } from "./browser-test";
import { readFile } from "node:fs/promises";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import { unpack, savedArea } from "./fixtures/ox-proof";
import type { EditorProject } from "../src/modules/design-studio/editor/document";

const chat = (p: Page) => p.locator(".ds-conversation");
const undo = (p: Page) => p.locator(".ds-page").getAttribute("data-undo-count");
async function open(p: Page) {
  await p.locator(".ds-rabbit:visible,.ds-rabbit-return:visible").first().click();
  await expect(chat(p)).toBeVisible();
}
async function send(p: Page, text: string) {
  const input = chat(p).locator("form input");
  await input.fill(text);
  // Navigation can unmount the composer before Playwright re-queries it.
  const composer = await input.elementHandle();
  await input.press("Enter");
  await expect.poll(() => composer.inputValue()).toBe("");
  await composer.dispose();
  const local = p.locator(".ds-chat-consent button").last();
  if (await local.isVisible()) await local.click();
}
async function start(p: Page, lang = "en") {
  await p.goto("/" + lang + "/design-studio");
  await p.waitForSelector(".ds-viewport[data-max-zoom]");
  await p.keyboard.press("Escape");
}
for (const [width, height, locale] of [
  [320, 568, "en"],
  [390, 844, "ar"],
  [667, 375, "ar"],
  [768, 1024, "en"],
  [1280, 720, "en"],
] as const) {
  test("real upload destination with no automatic picker " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const requests: string[] = [];
    let picked = 0;
    page.on("filechooser", () => picked++);
    page.on("request", (r) => {
      if (r.url().includes("/onyx/v8/")) requests.push(r.url());
    });
    await start(page, locale);
    expect(requests).toHaveLength(0);
    const boxes = () =>
      page
        .locator(".ds-save,.ds-continue,.ds-garments")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => Number(a.effect?.getTiming().iterations) < Infinity)
          .map((a) => a.finished),
      );
    });
    const initial = await boxes();
    await open(page);
    expect(await boxes()).toEqual(initial);
    await send(page, locale === "ar" ? "وين فيني ارفع صورتي؟" : "How do I upload my image?");
    const button = page.locator(".ds-import-button:visible");
    const target = button.locator(".ds-choose-label[data-rabbit-glow]");
    await expect(target).toBeInViewport();
    expect(await undo(page)).toBe("0");
    expect(picked).toBe(0);
    const picker = page.waitForEvent("filechooser");
    await target.click();
    await picker;
    expect(picked).toBe(1);
    await expect(page.locator("[data-rabbit-glow]")).toHaveCount(0);
    expect(requests.filter((u) => u.endsWith(".glb")).length).toBeLessThanOrEqual(1);
  });
}
test("a suggestion survives help, changes only requested fields, applies once, then undoes", async ({
  page,
}, info) => {
  await start(page, "ar");
  await open(page);
  await send(page, "كيفككك معلم");
  await expect(chat(page).getByText(/تمام! شو رأيك/)).toBeVisible();
  await send(page, "عطيني تصميم من عندك");
  const choice = chat(page).locator(".ds-chat-offer");
  await expect(choice).toBeVisible();
  const details = await choice.locator("small").innerText();
  await send(page, "وين بضيف صورة؟");
  await expect(page.locator(".ds-choose-label[data-rabbit-glow]")).toBeVisible();
  await page.keyboard.press("Escape");
  await open(page);
  await expect(choice.locator("small")).toHaveText(details);
  await send(page, "غيّر الكلمة لشام");
  await expect(choice.locator("strong")).toHaveText("شام");
  await expect(choice.locator("small")).toHaveText(details);
  await send(page, "خليها عالضهر");
  await expect(choice.locator("small")).toContainText("الظهر");
  expect(await undo(page)).toBe("0");
  await send(page, "طبّقها");
  await expect.poll(() => undo(page)).toBe("1");
  await expect(choice).toHaveCount(0);
  await send(page, "طبّقها");
  await expect(chat(page).getByText(/ما في اقتراح/)).toBeVisible();
  expect(await undo(page)).toBe("1");
  await send(page, "تراجع");
  await expect.poll(() => undo(page)).toBe("0");
  await send(page, "اكتب لي عبارة مرحبا");
  await expect.poll(() => undo(page)).toBe("1");
  await page.keyboard.press("Escape");
  await expect(chat(page)).toHaveCount(0);
  const area = await savedArea(page);
  const dl = page.waitForEvent("download");
  await area.getByRole("button", { name: projectCopy.ar.export, exact: true }).first().click();
  const path = info.outputPath("literal.ox");
  await (await dl).saveAs(path);
  const file = unpack(await readFile(path));
  const project = JSON.parse(file.get("design.json")!.toString()) as EditorProject;
  const objects = Object.values(project.sides.back.objectsById);
  expect(objects).toHaveLength(1);
  expect(objects[0]).toMatchObject({ kind: "text", text: "مرحبا" });
});
test("no WebGL, long chat, missing provider, pause and draft retention", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (kind: string, ...args: unknown[]) {
        return kind === "webgl2" ? null : Reflect.apply(original, this, [kind, ...args]);
      },
    });
  });
  await start(page);
  await open(page);
  await expect(page.locator(".ds-fold")).toHaveAttribute("data-viewer", "poster");
  const input = chat(page).locator("form input");
  await input.fill("draft");
  await chat(page).getByRole("button", { name: "Close" }).click();
  await expect(chat(page)).toHaveCount(0);
  await open(page);
  await expect(input).toHaveValue("draft");
  await expect(
    chat(page).getByRole("button", { name: /Minimize|Privacy and memory|Hood up/ }),
  ).toHaveCount(0);
  await page.route("**/api/rabbit", (route) => route.fulfill({ json: { unavailable: true } }));
  await send(page, "help me with this tool");
  // The visitor's question contains "tool" too. Wait for the reply before sending again.
  await expect(chat(page).locator(".ds-chat-log p[data-user=false]").last()).toContainText(
    /ONYX|tool/i,
  );
  await expect(chat(page).locator("form button[type=submit]")).toBeAttached();
  for (let i = 0; i < 8; i++) {
    await send(page, "thank you");
    await expect(chat(page).getByText("Any time!")).toHaveCount(i + 1);
  }
  await send(page, "you are an idiot");
  await expect(chat(page).getByText("الله يسامحك خلص زعلت")).toBeVisible();
  await input.fill("continue after pause");
  await expect(chat(page).locator("form button")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(chat(page)).toHaveCount(0);
  expect(await undo(page)).toBe("0");
});

test("literal text, selected ink, group-safe sizing, move and confirmation are real undoable commands", async ({
  page,
}) => {
  await start(page);
  await open(page);
  const count = async (n: number) => expect.poll(() => undo(page)).toBe(String(n));
  await send(page, "show front");
  await expect(chat(page).locator("[role=log] p").last()).toContainText("Done");
  await send(page, "اكتب لي عبارة مرحبا");
  await count(1);
  await send(page, "خلي لونه ذهبي");
  await count(2);
  await send(page, "كبّر هاد شوي");
  await count(3);
  await send(page, "حطه عالضهر");
  await count(4);
  await send(page, "«احذف المحدد»");
  await expect(chat(page).locator(".ds-chat-delete")).toHaveCount(0);
  await send(page, "احذف المحدد");
  const question = chat(page).locator(".ds-chat-delete");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Cancel" }).click();
  await count(4);
  await send(page, "delete selected");
  await question.getByRole("button", { name: "Confirm deletion" }).click();
  await count(5);
  await expect(page.locator(".ds-object-hit")).toHaveCount(0);
  await send(page, "undo");
  await count(4);
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
});
