import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

async function sampleGrid(page: Page) {
  const grid = page.locator(".ds-position-grid");
  const snapshot = await grid.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const camera = document.querySelector<HTMLElement>(".ds-viewport")!;
    return {
      origin: [rect.left, rect.top],
      spacing: parseFloat(getComputedStyle(node).backgroundSize),
      camera: [camera.dataset.zoom, camera.dataset.panX, camera.dataset.panY],
    };
  });
  // Isolate the existing CSS paint behind the docks. Actual line positions and tile
  // size come from production styles; monochrome ink makes point sampling exact.
  const image = await page.screenshot({
    clip: { x: snapshot.origin[0]!, y: snapshot.origin[1]!, width: 96, height: 96 },
    style:
      ".ds-grid-plane { z-index:9999!important; background:black!important } .ds-position-grid{ --ds-grid:white; }",
  });
  const pixels = await sharp(image).removeAlpha().raw().toBuffer();
  // Theme and compositing can tint white. Locate high-contrast lines against the
  // measured background and require the same three intersections on both axes.
  for (const stride of [1, 96]) {
    const offset = stride === 1 ? 96 * 15 : 15;
    const samples = Array.from({ length: 96 }, (_, i) => pixels[(offset + i * stride) * 3]!);
    const background = samples[15]!;
    expect(samples.flatMap((color, i) => (color > background + 64 ? [i] : []))).toEqual([
      0, 32, 64,
    ]);
  }
  return snapshot;
}

test("docked column resize, stack split, relocation and restoration reveal the same grid pixels", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await page.locator(".ds-grid-toggle").click();
  const initial = await sampleGrid(page);
  const revision = await page.locator(".ds-page").getAttribute("data-document-revision");
  await page.locator(".ds-library-host .ds-panel-resizer").press("ArrowRight");
  expect(await sampleGrid(page)).toEqual(initial);
  await page.locator(".ds-inspector-divider").press("ArrowUp");
  expect(await sampleGrid(page)).toEqual(initial);
  await page.locator("#ds-desktop-library").click();
  expect(await sampleGrid(page)).toEqual(initial);
  await page.locator("#ds-desktop-library").click();
  await page.locator(".ds-arrange-trigger").click();
  await page.locator('[data-layout-row="layers"] [data-layout-action="side"]').click();
  await page
    .locator(".ds-arrange-dialog")
    .getByRole("button", { name: en.designStudio.arrangement.done, exact: true })
    .click();
  expect(await sampleGrid(page)).toEqual(initial);
  await page.reload();
  await expect(page.locator(".ds-grid-toggle")).toHaveAttribute("aria-pressed", "true");
  expect(await sampleGrid(page)).toEqual(initial);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", revision!);
});

test("mobile sheets and all five docks retain the physical grid origin and pitch", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ar/design-studio");
  await page.locator(".ds-grid-toggle").click();
  const baseline = await sampleGrid(page);
  await page.locator("#ds-toggle-library").click();
  expect(await sampleGrid(page)).toEqual(baseline);
  const copy = ar.designStudio;
  for (const label of [
    copy.dockLeft,
    copy.dockRight,
    copy.dockTop,
    copy.floating,
    copy.dockBottom,
  ]) {
    await page.locator(".ds-sheet-settings").click();
    await page.getByRole("button", { name: label, exact: true }).click();
    if (label === copy.floating) {
      const handle = page.locator(".ds-sheet-position");
      for (let step = 0; step < 12; step++) await handle.press("Shift+ArrowUp");
      const reachable = await page
        .locator(".ds-editing-rail button:visible, .ds-view-control button:visible")
        .evaluateAll((buttons) =>
          buttons.map((button) => {
            const rect = button.getBoundingClientRect();
            const hit = document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2,
            );
            return { name: button.getAttribute("aria-label"), reachable: button.contains(hit) };
          }),
        );
      expect(reachable.length).toBeGreaterThan(1);
      expect(reachable.filter((target) => !target.reachable)).toEqual([]);
    }
    expect(await sampleGrid(page)).toEqual(baseline);
  }
  await page.locator(".ds-sheet-close").click();
  expect(await sampleGrid(page)).toEqual(baseline);
  await page.locator("#ds-fullscreen").click();
  expect((await sampleGrid(page)).spacing).toBe(baseline.spacing);
  await page.keyboard.press("Escape");
  expect(await sampleGrid(page)).toEqual(baseline);
});
