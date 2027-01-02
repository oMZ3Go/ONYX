import { test, expect, type Page } from "./browser-test";
import { openTool } from "./studio-panels";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });
async function open(page: Page, lang = "en") {
  await page.goto("/" + lang + "/design-studio");
  await page.locator(".ds-page[data-restoring=false] .ds-viewport[data-max-zoom]").waitFor();
  await page.keyboard.press("Escape");
}
const ready = ".ds-model[data-state=ready][data-active=true]";
async function view(page: Page, mode: string) {
  await page.locator("#ds-view-menu").click();
  await page.locator('#ds-view-menu-menu [data-item="' + mode + '"]').click();
}
test("cold cancel, cache reuse, first visible Walk and reverse transition", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  let requests = 0,
    release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/hoodie-v6.bin", async (route) => {
    requests++;
    await wait;
    await route.continue();
  });
  const previous = page.locator(".ds-stage");
  await view(page, "3d");
  await expect.poll(() => requests).toBe(1);
  await expect(page.locator(".ds-model-status")).toBeVisible();
  await expect(previous).toHaveCSS("opacity", "1");
  await view(page, "2d");
  await expect(page.locator(".ds-model")).toHaveCount(0);
  release();
  await view(page, "3d");
  await expect(page.locator(ready)).toHaveAttribute("data-playing", "true");
  await expect(previous).toHaveCSS("opacity", "0");
  await page.locator(".ds-playback [data-action=stop]").click();
  await view(page, "2d");
  await expect(previous).toHaveCSS("opacity", "1");
  await expect(page.locator(".ds-model")).toHaveCount(0);
  await view(page, "3d");
  await expect(page.locator(ready)).toHaveAttribute("data-pose", "relaxed");
  await expect(previous).toHaveCSS("opacity", "0");
  expect(requests).toBe(1);
});
test("fetch failure and context loss keep 2D and allow a fresh canvas", async ({ page }) => {
  await open(page);
  await page.route("**/hoodie-v6.bin", (r) => r.fulfill({ status: 200, body: "invalid pattern" }), {
    times: 1,
  });
  await view(page, "3d");
  const retry = page.locator(".ds-model-status button").first();
  await expect(retry).toBeVisible();
  await expect(page.locator(".ds-stage")).toBeVisible();
  await retry.click();
  const canvas = page.locator(ready + " canvas");
  await canvas.waitFor();
  await canvas.evaluate((el) => el.dispatchEvent(new Event("webglcontextlost")));
  await expect(retry).toBeVisible();
  await expect(page.locator(".ds-stage")).toBeVisible();
  await retry.click();
  await expect(canvas).toBeVisible();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
});
test("Space drags across selected ink, chrome remains on top, fullscreen preserves zoom", async ({
  page,
}) => {
  await open(page);
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  await view(page, "3d");
  const c = page.locator(ready + " canvas"),
    options = page.locator("#ds-model-options");
  const grip = page.locator(".ds-cloth-handles [data-grip=move]");
  const hit = page.locator(".ds-garments .ds-object-hit").first(),
    initial = await hit.getAttribute("data-transform");
  await grip.waitFor();
  await c.focus();
  await page.keyboard.down("Space");
  const b = (await grip.boundingBox())!;
  await page.mouse.move(b.x + 22, b.y + 22);
  await page.mouse.down();
  await page.mouse.move(b.x + 54, b.y + 40, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  expect(
    JSON.parse((await c.getAttribute("data-camera"))!)
      .slice(0, 2)
      .map(Math.round),
  ).toEqual([32, 18]);
  await expect(hit).toHaveAttribute("data-transform", initial!);
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  await expect(options).toHaveCount(1);
  expect(await options.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    "rgba(0, 0, 0, 0)",
  );
  const area = (await page.locator(".ds-canvas").boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.wheel(0, -Math.log(5.2) / 0.0016);
  for (const id of [
    "ds-desktop-library",
    "ds-desktop-inspector",
    "ds-fullscreen",
    "ds-fullscreen",
  ]) {
    await page.locator("#" + id).click();
    await expect(page.locator(".ds-canvas-bottom")).toContainText("520%");
    await expect.poll(() => c.boundingBox()).toEqual(await page.locator(".ds-page").boundingBox());
  }
});
for (const [width, height, lang] of [
  [320, 568, "ar"],
  [390, 844, "en"],
  [768, 1024, "ar"],
  [1366, 820, "en"],
] as const) {
  test("tour and conversation retain the draft " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, lang);
    if (width > 1000) {
      await openTool(page, "artwork");
      await page.locator(".ds-library-add:visible").first().click();
    }
    const state = () =>
      page
        .locator(".ds-page")
        .evaluate((el) => [
          el.getAttribute("data-undo-count"),
          el.querySelector(".ds-object-hit")?.getAttribute("data-transform"),
          localStorage.getItem("onyx-studio-desktop-v3"),
        ]);
    const before = await state();
    const rabbit = page.locator(".ds-rabbit"),
      intro = page.locator(".ds-chat-welcome"),
      tour = page.locator(".ds-tour");
    await rabbit.click();
    await expect(intro.locator("h2")).toHaveText(
      lang === "ar" ? "أهلاً! أنا أونيكس" : "Hi! I'm ONYX",
    );
    await intro.locator("button").first().click();
    await expect(tour).toBeVisible();
    for (const [chapter, id, task] of [
      [1, "images", "image"],
      [2, "motion", "3d"],
      [0, "workspace", "intro"],
    ] as const) {
      await tour.locator(".ds-course-index").click();
      await tour.locator("[role=group] button").nth(chapter).click();
      await tour.locator('[data-lesson="' + id + '"]').click();
      await expect(tour).toHaveAttribute("data-task", task);
      await expect(tour).toBeVisible();
      if (task !== "intro") await expect(page.locator("[data-tour-target]")).toBeVisible();
      expect(
        await tour.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.left >= 0 &&
            b.top >= 0 &&
            b.right <= innerWidth &&
            b.bottom <= innerHeight &&
            document.documentElement.scrollHeight <= innerHeight
          );
        }),
      ).toBe(true);
    }
    if (width === 320) await page.setViewportSize({ width: 667, height: 375 });
    await tour.locator("footer button").last().click();
    await expect(tour).toHaveAttribute("data-task", "pan");
    await page.keyboard.press("Escape");
    await expect(rabbit).toBeFocused();
    expect(await state()).toEqual(before);
    await rabbit.click();
    await intro.locator("button").last().click();
    const thread = page.locator(".ds-chat-log [data-user]");
    await expect(thread).toHaveCount(2);
    await page
      .getByRole("button", { name: lang === "ar" ? "جولة سريعة" : "Quick tour", exact: true })
      .click();
    await tour.locator("header button").last().click();
    await rabbit.click();
    await expect(thread).toHaveCount(2);
    await expect(intro).toHaveCount(0);
    expect(await state()).toEqual(before);
  });
}
