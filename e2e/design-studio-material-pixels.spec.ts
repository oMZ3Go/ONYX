import { editSelection, openTool } from "./studio-panels";
import { setStudioView, toggleStudioSetting } from "./studio-controls";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./browser-test";
import english from "../messages/en.json";
import { garmentPartCopy } from "../src/modules/design-studio/components/garment-part-copy";

const copy = english.designStudio;
const front = '.ds-garments [data-editor-side="front"]';

async function setNumber(page: Page, label: string, value: number) {
  const field = page
    .locator(".ds-properties:visible")
    .getByRole("spinbutton", { name: label, exact: true });
  await field.fill(String(value));
  await field.press("Enter");
}

async function addRectangle(page: Page, color: string) {
  await openTool(page, "shapes");
  const lib = page.locator(".ds-vector-library:visible");
  await lib.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
  await lib.locator('[data-vector-id="rectangle"]').click();
  await lib.locator(".ds-vector-add").click();
  await editSelection(page);
  const inspector = page.locator(".ds-properties:visible");
  const lock = inspector.getByRole("button", { name: copy.elementPanel.proportional, exact: true });
  if ((await lock.getAttribute("aria-pressed")) === "true") await lock.click();
  await setNumber(page, copy.editor.width, 760);
  await setNumber(page, copy.editor.height, 620);
  await setNumber(page, copy.editor.centerX, 887);
  await setNumber(page, copy.editor.centerY, 560);
  const ink = inspector.getByRole("textbox", {
    name: copy.vectors.fillColor + " · HEX",
    exact: true,
  });
  await ink.fill(color);
  await ink.press("Enter");
  return (await page.locator(front).getAttribute("data-selected"))!;
}

test("registered pocket and torso cuts paint and hit the same overlapping layers with master clipping on and off", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "shapes");
  const low = await addRectangle(page, "#186dd2");
  const upper = await addRectangle(page, "#f35c41");
  const surface = page.locator(front);
  const select = page.getByRole("combobox", { name: "Print area", exact: true });
  const geometry = await surface
    .locator('[data-object-id="' + upper + '"]')
    .getAttribute("data-transform");
  const sample = async (x: number, y: number) =>
    surface.evaluate(
      (el, p) => {
        const rect = el.getBoundingClientRect();
        const vx = rect.left + (rect.width * p.x) / 1774,
          vy = rect.top + (rect.height * p.y) / 887;
        const canvas = el.querySelector("canvas")!,
          box = canvas.getBoundingClientRect();
        const pixel = canvas
          .getContext("2d")!
          .getImageData(
            Math.floor(((vx - box.left) * canvas.width) / box.width),
            Math.floor(((vy - box.top) * canvas.height) / box.height),
            1,
            1,
          ).data;
        return {
          hit: document
            .elementFromPoint(vx, vy)
            ?.closest("[data-object-id]")
            ?.getAttribute("data-object-id"),
          pixel: [...pixel],
        };
      },
      { x, y },
    );
  const topPixel = [243, 92, 65, 255],
    bottomPixel = [24, 109, 210, 255];
  for (const clipped of [true, false]) {
    if (!clipped) await toggleStudioSetting(page, "clip");
    for (const part of ["pocket", "torso-full", ""]) {
      await select.selectOption(part);
      const observed = (onTop: boolean) => ({
        hit: onTop ? upper : low,
        pixel: onTop ? topPixel : bottomPixel,
      });
      // Individually inspected positions in the original XML: center of kangaroo
      // pocket and upper body interior. Their meaning is independent of our masks.
      await expect.poll(() => sample(920, 680)).toEqual(observed(part !== "torso-full"));
      await expect.poll(() => sample(930, 440)).toEqual(observed(part !== "pocket"));
      // Changing scope must leave the underlying layer interactive even at the
      // selected frame's center, just above the pocket. Recovery lives in Layers.
      await expect.poll(() => sample(887, 560)).toEqual(observed(part !== "pocket"));
      await expect(surface.locator('[data-object-id="' + upper + '"]')).toHaveAttribute(
        "data-transform",
        geometry!,
      );
    }
  }
  await select.selectOption("pocket");
  await mkdir(".cache/phase032-vector/evidence", { recursive: true });
  await page.screenshot({ path: ".cache/phase032-vector/evidence/pocket-over-torso.png" });
  const rect = (await surface.boundingBox())!;
  await page.mouse.click(rect.x + (rect.width * 930) / 1774, rect.y + (rect.height * 440) / 887);
  await expect(surface).toHaveAttribute("data-selected", low);
  await page.mouse.click(rect.x + (rect.width * 920) / 1774, rect.y + (rect.height * 680) / 887);
  await expect(surface).toHaveAttribute("data-selected", upper);
});

test("one waistband layer continues on the opposing waistband for all garment colors", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "shapes");
  const id = await addRectangle(page, "#f35c41");
  await setNumber(page, copy.editor.width, 180);
  await setNumber(page, copy.editor.height, 180);
  await setNumber(page, copy.editor.centerY, 878);
  await page.getByRole("combobox", { name: "Print area", exact: true }).selectOption("waistband");
  await page.getByRole("checkbox", { name: garmentPartCopy.en.continuePart, exact: true }).check();
  await setStudioView(page, "both");
  const opposite = page.locator('.ds-garments [data-editor-side="back"]');
  await expect(opposite.locator("[data-seam-source]")).toHaveAttribute("data-seam-source", id);
  await expect(opposite.locator("[data-object-id]")).toHaveCount(0);
  await openTool(page, "garment");
  for (const color of ["black", "white", "blue"]) {
    await page.locator('[data-hoodie-color="' + color + '"]:visible').click();
    const sample = () =>
      opposite.evaluate((el) => {
        const rect = el.getBoundingClientRect(),
          c = el.querySelector("canvas")!,
          box = c.getBoundingClientRect(),
          ctx = c.getContext("2d")!;
        return [845, 790, 135].map((y) => [
          ...ctx.getImageData(
            Math.floor(((rect.left + rect.width / 2 - box.left) * c.width) / box.width),
            Math.floor(((rect.top + (rect.height * y) / 887 - box.top) * c.height) / box.height),
            1,
            1,
          ).data,
        ]);
      });
    // At x=887 the independently read original rear hem is y=873 and the
    // ribbing begins near y=807. A continued swatch can own neither torso nor hood.
    await expect.poll(sample).toEqual([
      [243, 92, 65, 255],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    await mkdir(".cache/phase032-vector/evidence", { recursive: true });
    await page.screenshot({
      path: ".cache/phase032-vector/evidence/both-waistband-" + color + ".png",
    });
  }
});
