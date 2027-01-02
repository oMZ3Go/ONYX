import { editSelection, openTool, showLayers } from "./studio-panels";
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import { expect, test, type Locator } from "./browser-test";
import {
  openStudioSettings,
  confirmStudioSettings,
  setStudioView,
  toggleStudioSetting,
  setStudioTheme,
} from "./studio-controls";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

const folder = ".cache/phase-03/edge-wrap";
const quadrants = [
  [242, 11, 11],
  [19, 215, 57],
  [24, 72, 242],
  [255, 189, 16],
];
// Asymmetric L and dot landmarks plus a clear window in the green quadrant.
async function diagnostic() {
  const pixels = Buffer.alloc(364 * 368 * 4);
  for (let y = 0; y < 368; y++)
    for (let x = 0; x < 364; x++) {
      const quadrant = (x >= 182 ? 1 : 0) + (y >= 184 ? 2 : 0);
      const mark =
        (x >= 16 && x < 63 && y >= 17 && y < 32) ||
        (x >= 16 && x < 31 && y >= 17 && y < 71) ||
        (x - 299) ** 2 + (y - 287) ** 2 < 18 ** 2;
      const color = mark ? [10, 10, 12] : quadrants[quadrant]!;
      const i = 4 * (y * 364 + x);
      for (let c = 0; c < 3; c++) pixels[i + c] = color[c]!;
      pixels[i + 3] = x >= 245 && x < 289 && y >= 80 && y < 127 ? 0 : 255;
    }
  return sharp(pixels, { raw: { width: 364, height: 368, channels: 4 } })
    .png()
    .toBuffer();
}
async function pixel(surface: Locator, x: number, y: number) {
  return surface.evaluate(
    (host, [x, y]) => {
      const c = host.querySelector("canvas")!,
        cb = c.getBoundingClientRect(),
        hb = host.getBoundingClientRect();
      const sx = Math.floor(((hb.x + (hb.width * x!) / 1774 - cb.x) * c.width) / cb.width);
      const sy = Math.floor(((hb.y + (hb.height * y!) / 887 - cb.y) * c.height) / cb.height);
      return Array.from(c.getContext("2d")!.getImageData(sx, sy, 1, 1).data);
    },
    [x, y],
  );
}
for (const locale of ["en", "ar"] as const) {
  const copy = { en, ar }[locale].designStudio,
    side = locale === "en" ? "back" : "front",
    dest = side === "back" ? "front" : "back";
  test(
    locale + " asymmetric markers cross every hoodie edge and the lower corner",
    async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1440, height: 900 });
      const image = await diagnostic();
      await page.route("**/prints/print-crown.png", (route) =>
        route.fulfill({ contentType: "image/png", body: image }),
      );
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "en" ? "dark" : "light");
      await setStudioView(page, side);
      await openTool(page, "artwork");
      await page.locator(".ds-artwork").first().click();
      await page.locator(".ds-placement .ds-part-field select:visible").selectOption("");
      const inspector = page.locator(".ds-properties");
      await inspector.getByRole("button", { name: copy.properties.add, exact: true }).click();
      await editSelection(page);
      await setStudioView(page, "both");
      const source = page.locator('.ds-garments [data-editor-side="' + side + '"]');
      const target = page.locator('.ds-garments [data-editor-side="' + dest + '"]');
      const wrap = page
        .locator(".ds-context-toolbar")
        .getByRole("button", { name: copy.seams.toggle, exact: true });
      await wrap.focus();
      await wrap.press("Space");
      await expect(inspector.getByRole("checkbox", { name: copy.seams.toggle })).toBeChecked();
      await expect(source.locator(".ds-selected-wrap")).toHaveAccessibleName(copy.seams.enabled);
      const limits = inspector.locator(".ds-edge-limit");
      const number = async (label: string, value: number) => {
        const input = inspector.getByRole("spinbutton", { name: label, exact: true });
        await input.fill(String(value));
        await input.press("Enter");
      };
      const move = async (x: number, y: number) => {
        await number(copy.editor.centerX, x);
        await number(copy.editor.centerY, y);
      };
      const save = async (label: string) => {
        await mkdir(folder, { recursive: true });
        const path = folder + "/" + locale + "-" + label + ".png";
        await page.screenshot({ path });
        await info.attach(label, { path, contentType: "image/png" });
      };
      await number(copy.editor.width, 240);
      const links = target.locator("[data-seam-source]");
      const mark = async (x: number, y: number, quadrant: number, alpha = 255) => {
        const expected = quadrants[quadrant]!;
        await expect(async () => {
          const actual = await pixel(target, x, y);
          expect(
            Math.max(
              ...expected.map((c, i) => Math.abs(c - actual[i]!)),
              Math.abs(actual[3]! - alpha),
            ),
            "Target " +
              x +
              "," +
              y +
              " produced " +
              actual.join(",") +
              " for " +
              [...expected, alpha].join(","),
          ).toBeLessThan(14);
        }).toPass({ timeout: 4500 });
      };
      for (const [name, x, y, qx, qy, quadrant] of [
        ["left", 586, 660, 1155, 630, 0],
        ["right", 1189, 660, 615, 630, 1],
        ["top", 887, 25, 860, side === "back" ? 835 : 832, 0],
        ["bottom", 887, 857, 920, side === "back" ? 50 : 47, 3],
      ] as const) {
        await move(x, y);
        await expect(links).toHaveAttribute("data-seam-edges", new RegExp(name));
        await mark(qx, qy, quadrant);
        await save(name);
      }
      await move(586, 660);
      const flipX = page
        .locator(".ds-element-actions")
        .getByRole("button", { name: copy.elementPanel.flipX, exact: true });
      await flipX.click();
      // The transparent window remains clear beside an opaque green sample on the
      // same continuation. A rectangular substitute would fill the window.
      await mark(1155, 630, 1);
      await expect.poll(async () => (await pixel(target, 1135, 610))[3]).toBeLessThan(8);
      await flipX.click();
      await number(copy.editor.width, 380);
      await move(685, 785);
      await expect(links).toHaveAttribute("data-seam-edges", /left/);
      await expect(links).toHaveAttribute("data-seam-edges", /bottom/);
      await mark(1152, 705, 0);
      await mark(800, 51, 3);
      await showLayers(page);
      await expect(page.locator(".ds-layers:visible .ds-editor-layer")).toHaveCount(1);
      await save("corner");
      await page.locator(".ds-layer-edit").click();
      await toggleStudioSetting(page, "clip");
      await mark(1152, 705, 0);
      await mark(800, 51, 3);
      // Transferred red source pixels are absent from the source when the mask is off.
      await expect.poll(async () => (await pixel(source, 550, 705))[3]).toBeLessThan(16);
      await move(586, 660);
      await number(copy.editor.width, 280);
      await inspector
        .getByRole("button", { name: copy.elementPanel.proportional, exact: true })
        .click();
      await number(copy.editor.height, 140);
      await number(copy.editor.rotationDeg, 30);
      await page
        .locator(".ds-element-actions")
        .getByRole("button", { name: copy.elementPanel.flipX, exact: true })
        .click();
      await page
        .locator(".ds-element-actions")
        .getByRole("button", { name: copy.elementPanel.flipY, exact: true })
        .click();
      await number(copy.elementPanel.opacity, 65);
      await mark(1155, 630, 3, 166);
      await move(887, -2000);
      await expect(limits).toHaveText(copy.seams.limit);
      await expect(links).toHaveCount(0);
    },
  );
  test(
    locale + " hoodie outline follows both original masks without editing the design",
    async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioTheme(page, locale === "en" ? "dark" : "light");
      const root = page.locator(".ds-page");
      const revision = await root.getAttribute("data-document-revision");
      await openStudioSettings(page);
      const outline = page.locator("[data-setting=outline]");
      await expect(outline).toHaveAccessibleName(copy.seams.outline);
      await expect(outline).toHaveAttribute("aria-pressed", "true");
      await outline.click();
      await expect(outline).toHaveAttribute("aria-pressed", "false");
      await outline.click();
      await confirmStudioSettings(page);
      await setStudioView(page, "front");
      await expect(page.locator(".ds-garments .ds-hoodie-outline")).toHaveAttribute(
        "data-outline-side",
        "front",
      );
      await setStudioView(page, "back");
      await expect(page.locator(".ds-garments .ds-hoodie-outline")).toHaveAttribute(
        "data-outline-side",
        "back",
      );
      await setStudioView(page, "both");
      const outlines = page.locator(".ds-garments .ds-hoodie-outline");
      const paths = await outlines
        .locator("path")
        .evaluateAll((ps) => ps.map((p) => p.getAttribute("d")));
      expect(paths).toHaveLength(2);
      expect(paths[0]).not.toBe(paths[1]);
      await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
      await page.locator(".ds-hand").click();
      const vb = (await page.locator(".ds-viewport").boundingBox())!;
      await page.mouse.move(vb.x + vb.width * 0.5, vb.y + vb.height * 0.6);
      await page.mouse.down();
      await page.mouse.move(vb.x + vb.width * 0.5 + 20, vb.y + vb.height * 0.6 + 15, { steps: 4 });
      await page.mouse.up();
      for (const o of await outlines.all()) {
        const errors = await o.evaluate((el) => {
          const r = el.getBoundingClientRect(),
            g = el.parentElement!.getBoundingClientRect();
          return Math.max(
            Math.abs(r.x - g.x),
            Math.abs(r.y - g.y),
            Math.abs(r.width - g.width),
            Math.abs(r.height - g.height),
          );
        });
        expect(errors).toBeLessThan(1.1);
      }
      await page.getByRole("button", { name: copy.workspace.fit, exact: true }).click();
      await mkdir(folder, { recursive: true });
      const path = folder + "/" + locale + "-outline.png";
      await page.screenshot({ path });
      await info.attach("outline", { path, contentType: "image/png" });
      await page.locator("#ds-fullscreen").click();
      await expect(outlines).toHaveCount(2);
      await page.keyboard.press("Escape");
      await toggleStudioSetting(page, "outline");
      await expect(outlines).toHaveCount(0);
      await expect(root).toHaveAttribute("data-document-revision", revision!);
      await expect(root).toHaveAttribute("data-undo-count", "0");
    },
  );
}
