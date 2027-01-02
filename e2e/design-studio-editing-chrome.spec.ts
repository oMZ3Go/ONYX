import { test, expect } from "./browser-test";
import { openTool } from "./studio-panels";
import en from "../messages/en.json";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
for (const width of [320, 1440])
  test("notice does not alter registration " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await page.goto("/ar/design-studio");
    const canvas = page.locator(".ds-garments canvas").first();
    await expect(canvas).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sample = () =>
      canvas.evaluate((c: HTMLCanvasElement) => {
        const v = document.querySelector<HTMLElement>(".ds-viewport")!;
        return {
          camera: { ...v.dataset },
          backing: [c.width, c.height],
          bounds: c.getBoundingClientRect().toJSON(),
          hoodie: document.querySelector(".ds-garment")!.getBoundingClientRect().toJSON(),
        };
      });
    await expect.poll(async () => (await sample()).camera.zoom).toBe("100");
    await page.evaluate(async () => {
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map((a) => a.finished),
      );
    });
    const before = await sample();
    await page.evaluate(() =>
      document.dispatchEvent(
        new CustomEvent("onyx-studio-notice", {
          detail: {
            tone: "warning",
            text: "مسودة متاحة للاسترداد ضمن التصاميم المحفوظة على هذا الجهاز",
            action: "المحفوظات",
          },
        }),
      ),
    );
    const notice = page.locator(".ds-project-notice");
    await expect(notice).toBeVisible();
    await notice.hover();
    const during = await sample();
    await page.screenshot({ path: info.outputPath("notice.png") });
    await notice.locator("button").last().click();
    await expect(notice).toHaveCount(0);
    const after = await sample();
    expect(during).toEqual(before);
    expect(after).toEqual(before);
    await info.attach("coordinates", {
      contentType: "application/json",
      body: JSON.stringify({ before, during, after }),
    });
  });
test("raw drafts, placement, range validation and safe switching", async ({ page }, info) => {
  await page.goto("/en/design-studio");
  await openTool(page, "text");
  const root = page.locator(".ds-page");
  const library = page.locator(".ds-text-library");
  await library
    .getByRole("button", { name: en.designStudio.textTools.stretch, exact: true })
    .click();
  const input = library.locator(".ds-scale-fields input").last();
  await input.scrollIntoViewIfNeeded();
  const bar = library.locator(".ds-creation-bar");
  await expect(bar).toBeInViewport({ ratio: 0.99 });
  const b = library.locator(".ds-scale-fields button").last();
  await input.focus();
  const start = await b.boundingBox();
  for (const val of ["-495", "1001", "1600", "", "-", "1.5.2"]) {
    await input.fill(val);
    await input.press("Enter");
    await expect(input).toHaveAttribute("aria-invalid", "true");
    expect(await b.boundingBox()).toEqual(start);
    if (val === "-495") await page.screenshot({ path: info.outputPath("number.png") });
  }
  await input.press("Escape");
  await expect(input).toHaveValue("100");
  for (const [raw, expected] of [
    ["10", "10"],
    ["500", "500"],
    ["600", "600"],
    ["1000", "1000"],
    ["١٢٥٫٥", "125.5"],
    ["123,4", "123.4"],
  ] as const) {
    await input.fill(raw);
    await input.blur();
    await expect(input).toHaveValue(expected);
  }
  await library.locator(".ds-text-add").click();
  await expect(page.locator(".ds-library-nav")).toBeVisible();
  await expect(root).toHaveAttribute("data-undo-count", "1");
  await openTool(page, "shapes");
  const selected = page.locator(".ds-layer-list input:checked");
  await expect(selected).toHaveCount(1);
  for (const id of ["rectangle", "ring"]) {
    await page.locator('[data-vector-id="' + id + '"]').click();
    await expect(selected).toHaveCount(1);
    await expect(page.locator(".ds-layer-edit")).toBeVisible();
    await expect(root).toHaveAttribute("data-undo-count", "1");
  }
  await page.locator(".ds-vector-placement .ds-vector-modes button").last().click();
  await page.getByRole("button", { name: "Outside", exact: true }).click();
  await expect(page.locator(".ds-vector-add")).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: info.outputPath("shape.png") });
  await page.locator(".ds-vector-add").click();
  await expect(root).toHaveAttribute("data-undo-count", "2");
  await expect(
    page.locator(".ds-layer-order-tools,.ds-seam-control,[data-action=seamWrap]"),
  ).toHaveCount(0);
  await openTool(page, "saved");
  const create = page.getByRole("button", { name: projectCopy.en.create, exact: true });
  await create.click();
  const dialog = page.locator(".ds-project-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("button").first()).toBeFocused();
  await dialog.evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: info.outputPath("dialog.png") });
  await page.keyboard.press("Escape");
  await expect(create).toBeFocused();
  await expect(root).toHaveAttribute("data-undo-count", "2");
});
