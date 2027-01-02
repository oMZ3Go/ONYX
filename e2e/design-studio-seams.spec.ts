import { editSelection, openTool, showLayers } from "./studio-panels";
import { vectorMaskURL } from "../src/modules/design-studio/editor/vector-hoodie";
import { mkdir } from "node:fs/promises";
import { expect, test, type Locator } from "./browser-test";
import { toggleStudioSetting, setStudioView, setStudioTheme } from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

async function ink(surface: Locator) {
  return surface.locator("canvas").evaluate((node) => {
    const c = node as HTMLCanvasElement;
    const p = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let alpha = 0,
      moment = 0;
    for (let i = 3; i < p.length; i += 4) {
      alpha += p[i]!;
      moment += p[i]! * (((i - 3) / 4) % c.width);
    }
    return { alpha, x: alpha ? moment / alpha / c.width : 0 };
  });
}
for (const locale of ["en", "ar"] as const) {
  const side = locale === "en" ? "back" : "front";
  const dest = side === "back" ? "front" : "back";
  test(
    locale +
      " previews one linked artwork from " +
      side +
      " in Both, with independent clip and history",
    async ({ page }, info) => {
      const copy = { en, ar }[locale].designStudio;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "en" ? "dark" : "light");
      await setStudioView(page, side);
      await openTool(page, "artwork");
      await page.locator(".ds-artwork").first().click();
      await page.locator(".ds-placement .ds-part-field select:visible").selectOption("");
      await page
        .locator(".ds-properties")
        .getByRole("button", { name: copy.properties.add, exact: true })
        .click();
      await editSelection(page);
      const controls = page.locator(".ds-properties .ds-transform-controls");
      async function number(label: string, value: string) {
        const input = controls.getByRole("spinbutton", { name: label, exact: true });
        await input.fill(value);
        await input.press("Enter");
      }
      const wrap = controls.getByRole("checkbox", { name: copy.seams.toggle, exact: true });
      await expect(wrap).not.toBeChecked();
      await number(copy.editor.width, "192");
      await number(copy.editor.centerX, side === "back" ? "588" : "1189");
      await number(copy.editor.centerY, "660");
      await setStudioView(page, "both");
      const surface = (which: string) =>
        page.locator('.ds-garments [data-editor-side="' + which + '"]');
      const source = surface(side),
        target = surface(dest);
      const native = source.locator(".ds-object-hit");
      const id = (await native.getAttribute("data-object-id"))!;
      const continuation = target.locator("[data-seam-source]");
      await expect.poll(async () => (await ink(source)).alpha).toBeGreaterThan(1000);
      await expect.poll(async () => (await ink(target)).alpha).toBe(0);
      const ordinary = (await ink(source)).alpha;
      await wrap.check();
      await expect(continuation).toHaveAttribute("data-seam-source", id);
      await expect(continuation).toHaveAttribute(
        "data-seam-edge",
        side === "back" ? "left" : "right",
      );
      await expect(target.locator(".ds-object-hit")).toHaveCount(0);
      await showLayers(page);
      await expect(page.locator(".ds-layers:visible .ds-editor-layer")).toHaveCount(1);
      await expect(page.locator(".ds-layers:visible .ds-seam-badge")).toHaveAccessibleName(
        copy.seams.enabled,
      );
      await page.locator(".ds-layer-edit").click();
      await expect.poll(async () => (await ink(source)).alpha).toBeLessThan(ordinary * 0.9);
      await expect.poll(async () => (await ink(target)).alpha).toBeGreaterThan(1000);
      const transferred = await ink(target);
      expect(transferred.x).toBeGreaterThan(side === "back" ? 0.57 : 0.31);
      expect(transferred.x).toBeLessThan(side === "back" ? 0.69 : 0.43);
      // Both halves preserve coverage while the view-specific shear and edge antialiasing
      // permit a small difference in pixel sums.
      const total = ((await ink(source)).alpha + transferred.alpha) / ordinary;
      expect(total).toBeGreaterThan(0.93);
      expect(total).toBeLessThan(1.07);
      await expect(source.locator(".ds-artwork-render")).toHaveCSS(
        "mask-image",
        `url("${vectorMaskURL(side)}")`,
      );
      await expect(target.locator(".ds-artwork-render")).toHaveCSS(
        "mask-image",
        `url("${vectorMaskURL(dest)}")`,
      );
      const directory = ".cache/phase-03/advanced-seams";
      await mkdir(directory, { recursive: true });
      const save = async (suffix: string) => {
        const path = directory + "/" + locale + "-" + side + "-to-" + dest + "-" + suffix + ".png";
        await page.screenshot({ path });
        await info.attach("seams-" + suffix, { path, contentType: "image/png" });
      };
      await save("both-clipped");
      const undo = page.getByRole("button", { name: copy.workspace.undo, exact: true });
      const redo = page.getByRole("button", { name: copy.workspace.redo, exact: true });
      await undo.click();
      await expect(continuation).toHaveCount(0);
      await expect.poll(async () => (await ink(source)).alpha).toBe(ordinary);
      await redo.click();
      await expect(continuation).toHaveCount(1);
      await toggleStudioSetting(page, "clip");
      for (const s of [source, target])
        await expect(s.locator(".ds-artwork-render")).toHaveAttribute("data-mask-active", "false");
      await expect(continuation).toHaveCount(1);
      await expect.poll(async () => (await ink(target)).alpha).toBeGreaterThan(1000);
      await save("both-unclipped");
      await toggleStudioSetting(page, "clip");
      await number(copy.editor.rotationDeg, "25");
      await page
        .locator(".ds-element-actions")
        .getByRole("button", { name: copy.elementPanel.flipX, exact: true })
        .click();
      await number(copy.elementPanel.opacity, "40");
      await expect
        .poll(async () => (await ink(target)).alpha)
        .toBeLessThan(transferred.alpha * 0.7);
      await setStudioView(page, dest);
      await expect(page.locator(".ds-layers:visible .ds-editor-layer")).toHaveCount(0);
      await expect(
        page.locator(".ds-layers:visible .ds-linked-layers button"),
      ).toHaveAccessibleName(new RegExp(copy.seams.edit));
      if (locale === "en") {
        await continuation.focus();
        await continuation.press("Enter");
      } else {
        // Several disconnected projected regions can share one accessible hit target.
        // Choose a real hit-tested point in its painted extent.
        const point = await continuation.evaluate((el) => {
          const box = el.getBoundingClientRect();
          for (let y = Math.ceil(box.top) + 2; y < box.bottom - 2; y += 2)
            for (let x = Math.ceil(box.left) + 2; x < box.right - 2; x += 2)
              if (
                [
                  [0, 0],
                  [-2, 0],
                  [2, 0],
                  [0, -2],
                  [0, 2],
                ].every(([dx, dy]) => document.elementFromPoint(x + dx!, y + dy!) === el)
              )
                return { x, y };
          throw new Error("No pointer-accessible continuation");
        });
        await page.mouse.click(point.x, point.y);
      }
      await expect(source).toBeVisible();
      await expect(source).toHaveAttribute("data-selected", id);
      await editSelection(page);
      await expect(wrap).toBeChecked();
      await setStudioView(page, "both");
      await page
        .locator(".ds-element-actions")
        .getByRole("button", { name: copy.editor.delete, exact: true })
        .click();
      await expect(continuation).toHaveCount(0);
      await expect.poll(async () => (await ink(target)).alpha).toBe(0);
      await undo.click();
      await expect(continuation).toHaveAttribute("data-seam-source", id);
      await expect.poll(async () => (await ink(target)).alpha).toBeGreaterThan(1000);
    },
  );
}
