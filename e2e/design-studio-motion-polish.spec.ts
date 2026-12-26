import { test, expect, type Page } from "./browser-test";
import { openTool } from "./studio-panels";
import { openStudioSettings, confirmStudioSettings, setStudioTheme } from "./studio-controls";
import sharp from "sharp";

async function start(page: Page, locale = "en") {
  await page.addInitScript(() => localStorage.setItem("onyx-studio-performance-v1", "high"));
  await page.goto("/" + locale + "/design-studio");
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
}

test("workflow lighting repeats across themes and pauses for hidden pages, disabled actions and reduced motion", async ({
  page,
}) => {
  await start(page);
  const root = page.locator(".ds-page");
  const lights = () =>
    root.evaluate((el) =>
      [".ds-steps li[aria-current] > span", ".ds-continue"].map((selector) => {
        const css = getComputedStyle(el.querySelector(selector)!, "::after");
        return [css.animationName, css.animationIterationCount, css.animationPlayState];
      }),
    );
  const active = [
    ["ds-stage-pulse", "infinite", "running"],
    ["ds-invite", "infinite", "running"],
  ];
  await expect.poll(lights).toEqual(active);
  await setStudioTheme(page, "light");
  await expect.poll(lights).toEqual(active);
  for (const hidden of [true, false]) {
    await page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    await expect
      .poll(lights)
      .toEqual(active.map(([a, b]) => [a, b, hidden ? "paused" : "running"]));
  }
  await page.locator(".ds-continue").evaluate((el: HTMLButtonElement) => {
    el.disabled = true;
  });
  expect((await lights())[1]?.[0]).toBe("none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await lights())[0]?.[0]).toBe("none");
});

test("upload border follows one path through drag, picker cancellation, import and modal pause", async ({
  page,
}) => {
  await start(page);
  await openTool(page, "upload");
  const zone = page.locator(".ds-upload-drop"),
    edge = zone.locator(".ds-drop-light");
  await expect(zone.locator(".ds-drop-border rect")).toHaveCount(1);
  await expect(edge).toHaveCSS("stroke-dasharray", "6px, 5px");
  await expect(edge).toHaveCSS("animation-play-state", "running");
  const rate = () => edge.evaluate((el) => el.getAnimations()[0]?.playbackRate);
  await expect.poll(rate).toBe(1);
  const chooser = page.waitForEvent("filechooser");
  await zone.locator(".ds-import-button").click();
  await chooser;
  await expect(zone).toHaveAttribute("data-state", "choosing");
  await expect.poll(rate).toBe(3);
  await zone.locator("input").dispatchEvent("cancel");
  await expect.poll(rate).toBe(1);
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "image.png", { type: "image/png" }));
    return data;
  });
  await zone.dispatchEvent("dragenter", { dataTransfer: transfer });
  await expect.poll(rate).toBe(5);
  await zone.dispatchEvent("dragleave", { dataTransfer: transfer });
  await transfer.dispose();
  await expect.poll(rate).toBe(1);
  const buffer = await sharp({
    create: {
      width: 1600,
      height: 1000,
      channels: 4,
      background: { r: 20, g: 140, b: 50, alpha: 0.4 },
    },
  })
    .png()
    .toBuffer();
  await zone
    .locator("input")
    .setInputFiles({ name: "transparent.png", mimeType: "image/png", buffer });
  const dialog = page.locator(".ds-image-preview");
  await expect(dialog).toBeVisible();
  await expect(edge).toHaveCSS("animation-play-state", "paused");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edge).toHaveCSS("animation-play-state", "running");
  await expect.poll(rate).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(edge).toHaveCSS("animation-name", "none");
});

for (const locale of ["ar", "en"])
  test(
    locale + " has stable tabs, quality selection, and a single panel surface",
    async ({ page }) => {
      await start(page, locale);
      await expect(page.locator(".ds-library-host .ds-library")).toHaveCSS(
        "backdrop-filter",
        "none",
      );
      await expect(page.locator(".ds-library-host .ds-library")).toHaveCSS(
        "background-color",
        "rgba(0, 0, 0, 0)",
      );
      const trigger = page.locator("#ds-tool-artwork");
      await expect(trigger).toHaveCSS("user-select", "none");
      await openStudioSettings(page);
      const dialog = page.locator("#ds-arrange-dialog");
      const box = await dialog.boundingBox();
      const first = page.locator(".ds-arrange-switch button").first();
      await first.hover();
      await expect(first).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await first.press("Enter");
      await page.locator("#ds-arrange-settings").press("Enter");
      expect(await dialog.boundingBox()).toEqual(box);
      for (const mode of ["balanced", "high", "auto"]) {
        const radio = page.locator("[name=ds-performance][value=" + mode + "]");
        await radio.check();
        const actual = await page.locator(".ds-page").getAttribute("data-performance");
        const effective = page.locator("[name=ds-performance][value=" + actual + "] + span");
        await expect(page.locator(".ds-effective-quality strong")).toHaveText(
          await effective.innerText(),
        );
        expect(await dialog.boundingBox()).toEqual(box);
      }
      await page.locator(".ds-arrange-done").hover();
      await expect(page.locator(".ds-arrange-done")).toHaveCSS("background-image", /gradient/);
      await confirmStudioSettings(page);
      await openTool(page, "text");
      await expect(page.locator(".ds-text-library textarea")).toHaveCSS("user-select", "text");
    },
  );

test("a closing artwork preview never repaints the uncovered window before unmount", async ({
  page,
}) => {
  await start(page);
  await openTool(page, "artwork");
  const preview = page.locator(".ds-library-preview").first();
  await preview.click();
  const dialog = page.locator(".ds-image-preview:modal");
  await expect(dialog).toHaveCSS("mask-image", "none");
  await dialog.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  const result = await dialog.evaluate(async (el) => {
    const image = el.querySelector("img")!;
    const source = image.currentSrc;
    const backdrop = getComputedStyle(el, "::backdrop").backdropFilter;
    const samples: number[] = [];
    const failures: string[] = [];
    (el.querySelector(".ds-preview-close") as HTMLButtonElement).click();
    while (el.isConnected) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (!el.isConnected) break;
      const css = getComputedStyle(el);
      if (css.visibility === "hidden") continue;
      const at = parseFloat(css.maskPosition);
      if (!image.isConnected || image.currentSrc !== source || !image.naturalWidth)
        failures.push("image");
      if (css.maskImage === "none" || at < (samples.at(-1) ?? 0)) failures.push("mask");
      if (getComputedStyle(el, "::backdrop").backdropFilter !== backdrop) failures.push("backdrop");
      samples.push(at);
    }
    return { samples, failures };
  });
  expect(result.failures).toEqual([]);
  expect(result.samples.some((at) => at > 0 && at < 100)).toBe(true);
  await expect(preview).toBeFocused();
});

test("High popover samples the same background throughout its first visible frames", async ({
  page,
}) => {
  await start(page);
  const frames = await page.evaluate(async () => {
    document.getElementById("ds-appearance")!.click();
    const el = document.getElementById("ds-appearance-menu")!;
    const samples: string[] = [];
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const style = getComputedStyle(el);
      if (parseFloat(style.opacity) > 0) samples.push(style.backdropFilter);
    }
    await Promise.allSettled(el.getAnimations().map((a) => a.finished));
    const final = getComputedStyle(el).backdropFilter;
    const supported =
      CSS.supports("backdrop-filter", "blur(1px)") &&
      matchMedia("(forced-colors:none)").matches &&
      !matchMedia("(prefers-reduced-transparency:reduce)").matches;
    return { samples, final, supported };
  });
  expect(frames.samples.length).toBeGreaterThan(0);
  expect(frames.final).toEqual(frames.supported ? "blur(18px)" : "none");
  expect([...new Set(frames.samples)]).toEqual([frames.final]);
});
