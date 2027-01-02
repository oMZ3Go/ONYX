import { test, expect, type Page } from "./browser-test";
test.use({
  launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  hasTouch: true,
  viewport: { width: 320, height: 568 },
});
async function choose(page: Page, chapter: number, name: string) {
  const t = page.locator(".ds-tour");
  await t.locator(".ds-course-index").tap();
  await t.locator("[role=group] button").nth(chapter).tap();
  await t.locator('[data-lesson="' + name + '"]').tap();
}
async function chapter(page: Page, task: string) {
  const t = page.locator('.ds-tour[data-task="' + task + '"]');
  await expect(t).toBeVisible();
  await expect(t).toHaveAttribute("data-target", /^(?!alternative).+/);
  await expect(page.locator("[data-tour-target]")).toBeVisible();
}
async function fresh(page: Page, locale = "ar") {
  await page.goto(`/${locale}/design-studio`);
  await page.locator('.ds-welcome-appearance [data-palette="dark"]').tap();
  const card = page.locator(".ds-tour[data-invite=true]");
  await expect(card).toBeVisible();
  await expect(card.getByText(locale === "ar" ? "ابدأ الجولة" : "Start tour")).toBeInViewport();
  await expect(card.getByText(locale === "ar" ? "لاحقاً" : "Maybe later")).toBeInViewport();
  return card;
}
test.describe("first choice", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("Later is remembered across reload and an ordinary language change", async ({ page }) => {
    const card = await fresh(page);
    await card.getByText("لاحقاً").tap();
    await expect(card).toHaveCount(0);
    await page.reload();
    await page.goto("/en/design-studio");
    await page.locator(".ds-rabbit").tap();
    await expect(page.locator(".ds-chat-welcome")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("onyx-tour-choice"))).toBe("seen");
    await expect(card).toHaveCount(0);
  });
  for (const locale of ["ar", "en"]) {
    test(`${locale} the first tap after a fast touch drag advances the lesson`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const invite = await fresh(page, locale);
      await invite.locator("[data-action=next]").tap();
      const card = page.locator(".ds-tour[data-task=intro]");
      const title = card.locator("strong").first();
      await title.tap({ trial: true });
      const start = (await card.boundingBox())!;
      const b = (await title.boundingBox())!;
      const cdp = await page.context().newCDPSession(page);
      const points = (step: number) => [{ x: b.x + b.width / 2, y: b.y + 8 - step * 14, id: 1 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(0) });
      for (let i = 1; i <= 9; i++)
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(i) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(start.y - 100);
      await card.locator("[data-action=next]").tap();
      await expect(page.locator(".ds-tour")).toHaveAttribute("data-task", "pan");
    });
  }

  test("minimized drag keeps its location until a new target, then follows physical side", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const invite = await fresh(page);
    await invite.locator("[data-action=next]").tap();
    const card = page.locator(".ds-tour");
    const toggle = card.locator("header button[aria-expanded]:not(.ds-course-index)");
    await toggle.tap();
    const handle = card.locator(".ds-tour-grip");
    await expect(handle).toBeVisible();
    await handle.tap({ trial: true });
    const b = (await handle.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const points = (k: number) => [{ x: b.x + 16 + k * 3, y: b.y + 20 - k * 27, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(0) });
    for (let i = 1; i <= 9; i++)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(i) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const y = (await card.boundingBox())!.y;
    expect(y).toBeLessThan(b.y - 180);
    await toggle.tap();
    await expect(handle).toHaveCount(0);
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(2);
    await card.locator("[data-action=next]").tap();
    await chapter(page, "pan");
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - y)).toBeGreaterThan(10);
    const host = page.locator(".ds-rabbit-wrap[data-teaching]");
    await expect(host).toHaveAttribute("data-side", "right");
    const face = await host.locator(".ds-fold-frame").boundingBox();
    expect(face!.height).toEqual(face!.width);
    await expect(page.locator("[data-tour-target]")).toBeInViewport();
  });
  test("completing Basics advances to Images and a single exit clears the spotlight", async ({
    page,
  }) => {
    const invite = await fresh(page);
    await invite.locator("[data-action=next]").tap();
    await choose(page, 0, "save");
    await chapter(page, "save");
    const card = page.locator(".ds-tour");
    await page.locator("[data-tour-target]").tap();
    await chapter(page, "open");
    await page.locator("[data-tour-target]").tap();
    await expect(card).toHaveAttribute("data-complete", "true");
    await chapter(page, "image");
    await expect(card).toHaveAttribute("data-chapter", "1");
    await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    await page.keyboard.press("Escape");
    await expect(
      page.locator(".ds-tour,.ds-tour-spotlight,[data-tour-inactive],[data-tour-target]"),
    ).toHaveCount(0);
    await page.locator("#ds-view-menu").tap();
    await expect(page.locator("#ds-view-menu-menu")).toBeVisible();
  });
  test("touch image exercise, revealed opacity input and isolated history at 320px", async ({
    page,
  }) => {
    test.setTimeout(65000);
    const card = await fresh(page);
    const actor = page.locator(".ds-fold");
    await actor.evaluate((el) => (el.dataset.identity = "first"));
    await card.locator("[data-action=next]").tap();
    await choose(page, 1, "images");
    await chapter(page, "image");
    await page.locator(".ds-tour [data-action=next]").tap();
    const cdp = await page.context().newCDPSession(page);
    for (const [task, selector, dx, dy] of [
      ["move", ".ds-object-hit", 22, 13],
      ["resize", "[data-handle=se]", 21, 12],
      ["rotate", "[data-handle=rotate]", 34, 11],
    ] as const) {
      await chapter(page, task);
      const original = await page.locator(".ds-object-hit").getAttribute("data-transform");
      const el = page.locator(selector).first();
      await el.tap({ trial: true });
      const b = (await el.boundingBox())!;
      const point = (k: number) => [
        { x: b.x + b.width / 2 + dx * k, y: b.y + b.height / 2 + dy * k, id: 1 },
      ];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(0) });
      for (let i = 1; i <= 8; i++)
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: point(i / 8),
        });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(page.locator(".ds-object-hit")).not.toHaveAttribute("data-transform", original!);
    }
    await chapter(page, "edit");
    await page.locator("[data-action=pencil]").first().tap();
    await chapter(page, "opacity");
    const field = page.locator("[data-exercise=opacity]");
    await expect(field).toBeInViewport({ ratio: 1 });
    await field.tap();
    await page.setViewportSize({ width: 320, height: 368 });
    await expect
      .poll(() =>
        field.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el;
        }),
      )
      .toBe(true);
    await field.fill("60");
    await field.press("Enter");
    await page.setViewportSize({ width: 320, height: 568 });
    await chapter(page, "undo");
    await page.locator(".ds-history button").first().tap();
    await chapter(page, "redo");
    await page.locator(".ds-history button").last().tap();
    await chapter(page, "imageTools");
    await expect(actor).toHaveAttribute("data-identity", "first");
    await expect(field).toHaveValue("60");
    await page.keyboard.press("Escape");
    await expect(page.locator(".ds-tour,.ds-object-hit")).toHaveCount(0);
    await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
    await expect(page.locator(".ds-page")).toHaveAttribute("data-redo-count", "0");
  });
});
test("3D options share one row, leaving no hit area in 2D", async ({ page }) => {
  test.setTimeout(55000);
  await page.goto("/ar/design-studio");
  const toolbar = page.locator(".ds-mobile-commands");
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(toolbar).toBeVisible();
    const before = await toolbar.boundingBox();
    const view = async (m: string) => {
      await page.locator("#ds-view-menu").click();
      await page.locator('#ds-view-menu-menu [data-item="' + m + '"]').click();
    };
    await view("3d");
    await page.locator(".ds-model[data-state=ready]").waitFor();
    const options = page.locator("#ds-model-options");
    await expect(options).toHaveCount(1);
    const a = (await toolbar.boundingBox())!,
      b = (await options.boundingBox())!;
    expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(2);
    expect(Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width)).toBeCloseTo(6, 0);
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(
      Math.abs((Math.min(a.x, b.x) + Math.max(a.x + a.width, b.x + b.width) - width) / 2),
    ).toBeLessThan(3);
    await options.tap();
    await expect(page.locator("#ds-model-options-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await view("2d");
    await expect(options).toHaveCount(0);
    await expect.poll(() => toolbar.boundingBox()).toEqual(before);
  }
});
test("missing WebGL leaves the tour usable and the original work untouched", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (kind: string, ...args: unknown[]) {
        return kind.startsWith("webgl") ? null : Reflect.apply(original, this, [kind, ...args]);
      },
    });
  });
  await page.goto("/en/design-studio");
  await page.locator(".ds-rabbit").tap();
  await page.locator(".ds-chat-welcome button").first().tap();
  await choose(page, 2, "model");
  await page.locator(".ds-tour [data-action=next]").tap();
  await expect(page.locator(".ds-model-status button").first()).toBeVisible();
  await choose(page, 1, "text");
  await chapter(page, "text");
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
});

test("drag a hint, restore a sample after interruption and release blocked actions", async ({
  page,
}) => {
  test.setTimeout(52000);
  await page.goto("/en/design-studio");
  const launch = async () => {
    await page.locator(".ds-rabbit").click();
    await page.locator(".ds-chat-welcome button").first().click();
    await expect(page.locator(".ds-tour")).toBeVisible();
  };
  await launch();
  const card = page.locator(".ds-tour");
  const close = () => card.locator("header button").last().click();
  const start = (await card.boundingBox())!,
    title = (await card.locator("strong").boundingBox())!;
  await page.mouse.move(title.x + 24, title.y + 6);
  await page.mouse.down();
  await page.mouse.move(title.x + 24, title.y - 108, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(start.y - 85);
  await expect(page.locator(".ds-continue")).toHaveAttribute("data-tour-inactive", "");
  await page.locator(".ds-continue").evaluate((el) => (el as HTMLButtonElement).click());
  await expect(page.locator(".ds-page")).toHaveAttribute("data-review", "false");
  await choose(page, 1, "images");
  await card.locator("[data-action=next]").click();
  await chapter(page, "move");
  await card.locator("[data-action=next]").click();
  await chapter(page, "resize");
  await close();
  await expect(page.locator("[data-tour-inactive],[data-tour-target],.ds-object-hit")).toHaveCount(
    0,
  );
  await page.locator("#ds-view-menu").click();
  await expect(page.locator("#ds-view-menu-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await launch();
  await card.locator(".ds-course-index").click();
  await card.locator("[data-action=resume]").click();
  await chapter(page, "resize");
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  await close();
  await expect(page.locator("[data-tour-inactive],[data-tour-target],.ds-object-hit")).toHaveCount(
    0,
  );
});
