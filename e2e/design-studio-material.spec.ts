import { expect, test } from "./browser-test";
import { selectMobileTab, setStudioTheme, setStudioView } from "./studio-controls";
import { exportFile, savedArea, unpack, verifyPreview } from "./fixtures/ox-proof";
import { readFile } from "node:fs/promises";

test("cotton color changes wait for both faces, handle late decodes and move focus with the keyboard", async ({
  page,
}) => {
  await page.goto("/en/design-studio");
  await setStudioView(page, "both");
  const dyes = page.locator(".ds-dyes");
  const black = dyes.locator("[data-hoodie-color=black]");
  const white = dyes.locator("[data-hoodie-color=white]");
  const blue = dyes.locator("[data-hoodie-color=blue]");
  const displayed = () =>
    page
      .locator(".ds-garments img")
      .evaluateAll((images) =>
        images.map((img) => (img as HTMLImageElement).currentSrc.split("/").pop()),
      );
  await expect.poll(displayed).toEqual(["front-black.webp", "back-black.webp"]);
  const slow = Promise.withResolvers<void>();
  const arrived = Promise.withResolvers<void>();
  await page.route("**/cotton-v1/back-white.webp", async (route) => {
    arrived.resolve();
    await slow.promise;
    await route.continue();
  });
  try {
    await black.press("ArrowRight");
    await expect(white).toBeFocused();
    await arrived.promise;
    expect(await displayed()).toEqual(["front-black.webp", "back-black.webp"]);
    await white.press("End");
    await expect(blue).toBeFocused();
    await expect.poll(displayed).toEqual(["front-blue.webp", "back-blue.webp"]);
  } finally {
    slow.resolve();
  }
  await page.unrouteAll({ behavior: "wait" });
  await expect(blue).toHaveAttribute("aria-pressed", "true");
  await expect.poll(displayed).toEqual(["front-blue.webp", "back-blue.webp"]);
  await blue.press("Home");
  await expect(black).toBeFocused();
  await expect.poll(displayed).toEqual(["front-black.webp", "back-black.webp"]);
  await page.keyboard.press("Control+z");
  await expect.poll(displayed).toEqual(["front-blue.webp", "back-blue.webp"]);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(displayed).toEqual(["front-black.webp", "back-black.webp"]);
});

test("Arabic cotton swatches keep touch targets and physical sides with reduced motion", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.goto("/ar/design-studio");
    await setStudioTheme(page, "light");
    await setStudioView(page, "front");
    await selectMobileTab(page, "properties");
    const group = page.locator(".ds-dyes:visible");
    await expect(group.locator("button")).toHaveCount(3);
    for (const button of await group.locator("button").all()) {
      const box = (await button.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    const white = group.locator("[data-hoodie-color=white]");
    await white.tap();
    const garment = page.locator(".ds-garments img");
    await expect(garment).toHaveAttribute("src", /front-white\.webp$/);
    expect(await garment.evaluate((img) => img.getAnimations().length)).toBe(0);
    await white.press("ArrowLeft");
    await expect(group.locator("[data-hoodie-color=blue]")).toBeFocused();
    await expect(garment).toHaveAttribute("src", /front-blue\.webp$/);
  } finally {
    await context.close();
  }
});

test("pre-cotton blue-atelier retains its vector materials, masks and originals", async ({
  page,
}, info) => {
  const file = "docs/spikes/evidence/studio-vector/blue-atelier.ox";
  const originals = unpack(await readFile(file));
  await page.goto("/en/design-studio");
  await (await savedArea(page)).locator("input[type=file]").setInputFiles(file);
  await expect(page.locator(".ds-save-status")).toHaveText("Unsaved changes", { timeout: 30000 });
  const copy = await exportFile(page, info.outputPath("legacy.ox"));
  const input = JSON.parse(originals.get("design.json")!.toString());
  const output = JSON.parse(copy.get("design.json")!.toString());
  expect(output.garment).toEqual(input.garment);
  expect(output.sides).toEqual(input.sides);
  expect(output.assets).toEqual(input.assets);
  for (const [path, data] of originals)
    if (path.startsWith("garment/originals/") || path.startsWith("assets/images/"))
      expect(copy.get(path)?.equals(data)).toBe(true);
  expect([...copy.keys()].some((path) => path.startsWith("garment/materials/"))).toBe(false);
  for (const side of ["front", "back"] as const) await verifyPreview(copy, side);
});
