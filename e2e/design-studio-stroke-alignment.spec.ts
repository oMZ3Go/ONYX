import sharp from "sharp";
import { expect, test } from "./browser-test";
import { editSelection, openTool } from "./studio-panels";
import { exportFile, verifyPreview } from "./fixtures/ox-proof";
import type { EditorProject } from "../src/modules/design-studio/editor/document";
import en from "../messages/en.json";
test("contour alignment on both boundaries of a ring and editable text survives the package", async ({
  page,
}, info) => {
  await page.goto("/en/design-studio");
  await openTool(page, "shapes");
  const lib = page.locator(".ds-vector-library:visible");
  await lib.locator('[data-vector-id="ring"]').click();
  await lib.getByRole("button", { name: en.designStudio.vectors.stroke, exact: true }).click();
  await lib.locator(".ds-stroke-position").getByText("Outside").click();
  await lib.locator(".ds-vector-add").click();
  await editSelection(page);
  const pane = page.locator(".ds-vector-inspector:visible .ds-stroke-position");
  await expect(pane.locator("[aria-pressed=true]")).toHaveText("Outside");
  const selected = page.locator(".ds-garments .ds-object-hit").first(),
    initial = await selected.getAttribute("data-transform");
  await pane.getByText("Inside").click();
  await page.keyboard.press("Control+z");
  await expect(pane.locator("[aria-pressed=true]")).toHaveText("Outside");
  await page.keyboard.press("Control+Shift+z");
  await expect(pane.locator("[aria-pressed=true]")).toHaveText("Inside");
  expect(await selected.getAttribute("data-transform")).toEqual(initial);
  for (const position of ["center", "outer"] as const) {
    await openTool(page, "shapes");
    await lib
      .locator(".ds-stroke-position")
      .getByText(en.designStudio.strokeAlignment[position])
      .click();
    await lib.locator(".ds-vector-add").click();
  }
  await openTool(page, "text");
  const text = page.locator(".ds-text-library:visible");
  await text.locator("textarea").fill("O8");
  await text.locator(".ds-draft-effects summary").click();
  await text.getByRole("checkbox", { name: en.designStudio.textTools.stroke, exact: true }).check();
  await text.locator(".ds-stroke-position").getByText("Inside").click();
  await text.locator(".ds-text-add").click();
  const files = await exportFile(page, info.outputPath("strokes.ox"));
  expect(JSON.parse(files.get("manifest.json")!.toString()).requirements).toContain(
    "strokeAlignment v1",
  );
  const doc: EditorProject = JSON.parse(files.get("design.json")!.toString());
  const items = Object.values(doc.sides.back.objectsById);
  expect(items.find((o) => o.kind === "text")?.typography?.stroke?.alignment).toBe("inner");
  const rings = items.filter((o) => o.kind === "shape");
  expect(rings.map((o) => o.stroke?.alignment).sort()).toEqual(["center", "inner", "outer"]);
  for (const o of rings) {
    const { source } = JSON.parse(files.get("elements/id-" + o.id + "/element.json")!.toString());
    const { data, info: meta } = await sharp(files.get(source.path)!)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const t = o.transform,
      alignment = o.stroke!.alignment!;
    const pad = { inner: 0, center: 1.5, outer: 3 }[alignment];
    let ink = 0,
      empty = 0,
      bad = 0;
    for (let y = 0; y < meta.height; y++)
      for (let x = 0; x < meta.width; x++) {
        const u = (x + 0.5 + source.origin.x - t.centerX) / t.width,
          v = (y + 0.5 + source.origin.y - t.centerY) / t.height;
        const distance = Math.min(
          50 - Math.hypot(u, v) * (100 + 2 * pad),
          Math.hypot(u, v) * (100 + 2 * pad) - 31,
        );
        const alpha = data[(x + y * meta.width) * 4 + 3]!;
        if (distance > 1 - pad && distance < 2 - pad) {
          ink++;
          if (alpha < 215) bad++;
        }
        if (distance < -pad - 1 || distance > 4 - pad) {
          empty++;
          if (alpha > 40) bad++;
        }
      }
    expect(ink).toBeGreaterThan(300);
    expect(empty).toBeGreaterThan(1000);
    expect(bad).toBe(0);
  }
  await verifyPreview(files, "back");
});
