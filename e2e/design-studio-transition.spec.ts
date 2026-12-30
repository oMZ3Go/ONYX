import { test, expect } from "./browser-test";
test("landing activation survives the route boundary and reveals a usable Studio once", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/en");
  const link = page.locator('a[href="/en/design-studio"]:visible').first();
  await link.waitFor();
  await expect(page.locator(".onyx-entrance")).toHaveAttribute("data-attached", "true");
  await link.evaluate((a: HTMLElement) => {
    a.click();
    a.click();
  });
  await expect(page.locator(".onyx-entrance")).toBeVisible();
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeVisible({ timeout: 18000 });
  await expect(page.locator(".onyx-entrance")).toBeHidden();
  const names = await page.evaluate(() =>
    performance
      .getEntriesByType("mark")
      .map((e) => e.name)
      .filter((n) => n.startsWith("onyx:") && n !== "onyx:prepared"),
  );
  expect(names).toEqual(
    ["cover", "intro", "logo", "navigate", "painted", "hold", "exit", "uncover", "removed"].map(
      (s) => "onyx:" + s,
    ),
  );
});
test("permission resolves one creative turn with no duplicate reply, then uses the local upload guide", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/rabbit", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { available: true } });
    if (route.request().postDataJSON().cloud) calls++;
    return route.fulfill({
      json: {
        provider: "gemini",
        answer:
          calls === 1
            ? {
                action: "suggest",
                reply: "A minimal design with blue fabric.",
                fabric: "blue",
                slogan: "CITY",
              }
            : { action: "guide", tool: "upload", reply: "Choose your image in Upload." },
      },
    });
  });
  await page.goto("/en/design-studio");
  await page.locator(".ds-viewport[data-max-zoom]").waitFor();
  await page.locator(".ds-rabbit:visible").first().click();
  const input = page.locator(".ds-conversation form input");
  await expect
    .poll(() =>
      page.evaluate(() =>
        performance.getEntriesByType("resource").some((r) => r.name.endsWith("/api/rabbit")),
      ),
    )
    .toBeTruthy();
  const ask = async (text: string) => {
    await input.fill(text);
    await input.press("Enter");
  };
  await ask("Can you suggest a minimal design for a city hoodie?");
  const allow = page.locator(".ds-chat-consent button").first();
  await expect(allow).toBeVisible();
  expect(calls).toBe(0);
  await allow.click();
  await expect(page.locator(".ds-chat-offer strong")).toHaveCount(1);
  await expect(page.locator(".ds-chat-log p[data-user=true]")).toHaveCount(1);
  expect(calls).toBe(1);
  await ask("How do I upload my image?");
  await expect(page.locator(".ds-choose-label[data-rabbit-glow]")).toBeInViewport();
  expect(calls).toBe(1);
});
test("transparency controls and pointer zoom leave the session and master alone", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await page.locator(".ds-viewport[data-max-zoom]").waitFor();
  await page.locator("#ds-tool-upload").click();
  await page
    .locator(".ds-upload-library:visible input[type=file]")
    .setInputFiles("public/images/landing/design-studio/prints/print-crown.png");
  await page.locator(".ds-image-preview .ds-open-pixels").click();
  const editor = page.locator(".ds-pixel-editor:modal"),
    area = editor.locator(".ds-pixel-viewport"),
    grid = editor.locator(".ds-grid-choice select");
  await expect(area).toHaveAttribute("data-check", "dark");
  await grid.selectOption("lightGrid");
  await expect(area).toHaveAttribute("data-check", "light");
  const pixels = () =>
    area
      .locator("canvas")
      .first()
      .evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const before = await pixels();
  await area.hover();
  await page.mouse.wheel(0, -95);
  await expect.poll(async () => Number(await area.getAttribute("data-zoom"))).toBeGreaterThan(1);
  await grid.selectOption("auto");
  await expect(area).toHaveAttribute("data-check", "dark");
  await editor.locator("[data-pixel-tab=effects]").click();
  await expect(editor).toHaveAttribute("data-session-undo", "0");
  expect(await pixels()).toBe(before);
  await editor.locator("[data-pixel-tab=adjust]").click();
  const slider = editor.locator('input[type="range"]').first();
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.83, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(editor).toHaveAttribute("data-session-undo", "1");
  await editor.getByRole("button", { name: "Undo edit", exact: true }).click();
  await expect(editor).toHaveAttribute("data-session-undo", "0");
  await expect.poll(pixels).toBe(before);
});
