import { test, expect, type Page } from "./browser-test";
import { openTool, showLayers } from "./studio-panels";
import { setStudioView } from "./studio-controls";
import { savedArea, namedSave, exportFile } from "./fixtures/ox-proof";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";

async function mode(page: Page, choice: string, review = false) {
  const id = review ? "#ds-review-hood" : "#ds-hood-view";
  const trigger = page.locator(id);
  await expect(trigger).toBeVisible();
  if ((await trigger.getAttribute("aria-pressed")) !== String(choice === "natural"))
    await trigger.click();
  await expect(page.locator(id + "-menu")).toHaveCount(0);
  await expect(trigger).toHaveClass(new RegExp("ds-hood-" + choice));
}

const hit = (page: Page, part: string) =>
  page.locator('.ds-garments .ds-object-hit[data-garment-part="' + part + '"]');
const layers = (page: Page) =>
  page
    .locator(".ds-garments .ds-object-hit")
    .evaluateAll((els) =>
      els.map((el) => [
        el.getAttribute("data-object-id"),
        el.getAttribute("data-garment-part"),
        el.getAttribute("data-transform"),
      ]),
    );
// The resting hood and the mark directly beneath it are mutually occluded.
async function bothSurfaces(page: Page) {
  await mode(page, "hidden");
  const body = await layers(page);
  await mode(page, "natural");
  return [...(await layers(page)), ...body];
}
const ink = (page: Page) =>
  page.locator('.ds-garments [data-side="back"] canvas').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 50) count++;
    return count;
  });

test("back hood and concealed print retain their own coordinates through Review, Save and .ox", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(110000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "back");
  await mode(page, "natural");
  await openTool(page, "text");
  await page.locator(".ds-text-library:visible textarea").fill("ONYX");
  await page.locator(".ds-text-library:visible .ds-placement-select").selectOption("hood");
  await page.locator(".ds-text-add:visible").click();
  const text = hit(page, "hood");
  const root = page.locator(".ds-page");
  await expect(text).toBeVisible();
  const initial = await text.getAttribute("data-transform");
  const box = (await text.boundingBox())!;
  const surface = (await page
    .locator('.ds-garments [data-side="back"] .ds-garment-image')
    .boundingBox())!;
  expect(box.y).toBeGreaterThan(surface.y);
  const x = box.x + box.width * 0.36,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + surface.width * 0.012, y - surface.height * 0.04, { steps: 5 });
  await page.mouse.up();
  await expect(root).toHaveAttribute("data-undo-count", "2");
  const edited = await text.getAttribute("data-transform");
  expect(JSON.parse(edited!).centerY).toBeLessThan(JSON.parse(initial!).centerY);
  await page.locator(".ds-history button").first().click();
  await expect(text).toHaveAttribute("data-transform", initial!);
  await page.locator(".ds-history button").last().click();
  await expect(text).toHaveAttribute("data-transform", edited!);
  await mode(page, "hidden");
  await expect(text).toHaveCount(0);
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").first().click();
  await showLayers(page);
  const crown = hit(page, "torso-full");
  await expect(crown).toBeVisible();
  await expect.poll(() => ink(page)).toBeGreaterThan(0);
  const body = page.locator(".ds-back-group[data-group=body]");
  const hood = page.locator(".ds-back-group[data-group=hood]");
  await expect(body.locator(".ds-layer-name")).toContainText("Crown");
  await expect(hood.locator(".ds-layer-name")).toContainText("ONYX");
  await hood.locator("summary").click();
  await expect(hood.locator(".ds-layer-name")).toBeHidden();
  await hood.locator("summary").click();
  const target = (await crown.boundingBox())!;
  await hood.locator(".ds-layer-name").click();
  await expect(page.locator("#ds-hood-view")).toHaveClass(/ds-hood-hidden/);
  await mode(page, "natural");
  await expect(page.locator("#ds-hood-view")).toHaveClass(/ds-hood-natural/);
  const design = await bothSurfaces(page);
  await expect(crown).toHaveCount(0);
  await expect(text).toBeVisible();
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest(".ds-object-hit")
          ?.getAttribute("data-garment-part"),
      { x: target.x + target.width / 2, y: target.y + target.height / 2 },
    ),
  ).not.toBe("torso-full");
  await body.locator(".ds-layer-name").click();
  await expect(page.locator("#ds-hood-view")).toHaveClass(/ds-hood-natural/);
  await mode(page, "hidden");
  await expect(page.locator("#ds-hood-view")).toHaveClass(/ds-hood-hidden/);
  await mode(page, "natural");
  expect(await bothSurfaces(page)).toEqual(design);
  await expect(root).toHaveAttribute("data-undo-count", "3");
  await expect(root).toHaveAttribute("data-redo-count", "0");
  await page.locator(".ds-continue").click();
  const proof = page.locator(".ds-review [data-face-proof=back] img");
  await expect(proof).toBeVisible();
  const normal = await proof.getAttribute("src");
  await page.locator(".ds-proof-mark").click();
  await expect(page.locator(".ds-ink-row").last()).toContainText("2");
  await page.keyboard.press("Escape");
  await expect(page.locator(".ds-review-dialog")).toHaveCount(0);
  const price = page.locator(".ds-review-total").first();
  const quote = await price.innerText();
  for (const view of ["hidden", "natural"]) {
    const before = await proof.getAttribute("src");
    await mode(page, view, true);
    await expect(proof).not.toHaveAttribute("src", before!);
    expect(await price.innerText()).toBe(quote);
  }
  await expect(proof).toHaveAttribute("src", normal!);
  await page.locator(".ds-edit-design").click();
  await expect(page.locator("#ds-hood-view")).toHaveClass(/ds-hood-natural/);
  expect(await bothSurfaces(page)).toEqual(design);
  await expect(root).toHaveAttribute("data-undo-count", "3");
  await namedSave(page, "Hood registration");
  await mode(page, "hidden");
  await expect(page.locator(".ds-save-status").first()).toHaveText("Saved");
  await page.reload();
  await (await savedArea(page)).locator(".ds-project-card .ds-project-open").first().click();
  await expect(page.locator(".ds-project-notice")).toContainText(projectCopy.en.opened);
  await setStudioView(page, "back");
  await mode(page, "natural");
  expect(await bothSurfaces(page)).toEqual(design);
  const path = info.outputPath("hood.ox");
  const archive = await exportFile(page, path);
  const document = JSON.parse(archive.get("design.json")!.toString());
  expect(document).not.toHaveProperty("hoodView");
  expect(document.sides.back.layerOrder).toEqual(design.map((o) => o[0]));
  for (const [id, part, t] of design) {
    expect(document.sides.back.objectsById[id!]).toMatchObject({
      garmentPart: part,
      transform: JSON.parse(t!),
      locked: false,
      visible: true,
    });
  }
  const isolated = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  try {
    const clean = await isolated.newPage();
    await clean.goto(new URL("/en/design-studio", page.url()).href);
    await (await savedArea(clean)).locator("input[type=file]").setInputFiles(path);
    await expect(clean.locator(".ds-project-notice")).toContainText(projectCopy.en.imported, {
      timeout: 30000,
    });
    await setStudioView(clean, "back");
    await mode(clean, "natural");
    expect(await bothSurfaces(clean)).toEqual(design);
  } finally {
    await isolated.close();
  }
});
