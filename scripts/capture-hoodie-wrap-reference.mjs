/* global document, requestAnimationFrame */
import { Buffer } from "node:buffer";
import { URL } from "node:url";
import { resolve } from "node:path";
import sharp from "sharp";
import * as fs from "node:fs/promises";
import process from "node:process";
import console from "node:console";
import { existsSync } from "node:fs";
import enMessages from "../messages/en.json" with { type: "json" };
const en = enMessages.designStudio;
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(".cache/ms-playwright"))
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(".cache/ms-playwright");
const { chromium } = await import("playwright");
// Cross the boundary along its normal. These landmarks come from the native
// photos and are independent of the renderer's atlas, contacts and transforms.
function movementPoses(side) {
  const front = side === "front";
  const rows = [
    ["left-flank", front ? 582 : 587, 650, -1, 0],
    ["right-flank", front ? 1191 : 1187, 650, 1, 0],
    ["hem", 887, front ? 880 : 873, 0, 1],
    ["crown", 887, front ? 6 : 11, 0, -1],
    ["left-hood", front ? 693 : 709, 85, -0.91, -0.41],
    ["right-hood", front ? 1080 : 1065, 85, 0.91, -0.41],
    ["left-shoulder", front ? 412 : 451, 320, -0.54, -0.84],
    ["right-shoulder", front ? 1360 : 1321, 320, 0.54, -0.84],
    ["left-underarm", front ? 357 : 431, 560, 0.34, 0.94],
    ["right-underarm", front ? 1417 : 1336, 560, -0.34, 0.94],
    ["left-cuff", front ? 48 : 60, front ? 626 : 686, -0.85, 0.52],
    ["right-cuff", front ? 1723 : 1711, front ? 628 : 688, 0.85, 0.52],
  ];
  const sweep = rows.flatMap(([name, x, y, dx, dy]) =>
    [-105, -55, 0, 55, 105].map((depth, i) => [
      name + "-" + i,
      Math.round(x + depth * dx),
      Math.round(y + depth * dy),
    ]),
  );
  const [x, y] = front ? [1322, 714] : [457, 719];
  return [...sweep, ...[2, 1, 0, -1, -2].map((dx, i) => ["flank-detach-" + i, x + dx, y])];
}
(async () => {
  const origin = process.argv[2],
    out = process.argv[3];
  if (!origin || !out) throw new Error("Provide the Studio origin and a capture directory");
  await fs.mkdir(out, { recursive: true });
  const png = await sharp("e2e/fixtures/wrap-registration.svg").png().toBuffer();
  await fs.writeFile(out + "/diagnostic.png", png);
  const b = await chromium.launch();
  try {
    const page = await b.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    await page.route("**/prints/print-crown.png", (r) =>
      r.fulfill({ contentType: "image/png", body: png }),
    );
    for (const side of ["front", "back"]) {
      await page.goto(new URL("/en/design-studio", origin).href);
      await page
        .locator(".ds-view-control button")
        .nth(side === "front" ? 0 : 1)
        .click();
      await page.locator(".ds-artwork").first().click();
      await page
        .locator(".ds-properties")
        .getByRole("button", { name: en.properties.add, exact: true })
        .click();
      await page.getByRole("checkbox", { name: en.seams.toggle, exact: true }).check();
      await page.locator(".ds-view-control button").nth(2).click();
      const field = async (k, v) => {
        let el = page
          .locator(".ds-properties")
          .getByRole("spinbutton", { name: en.editor[k], exact: true });
        await el.fill(String(v));
        await el.press("Enter");
      };
      const motion = process.argv.includes("--motion");
      if (motion) {
        const link = page
          .locator(".ds-properties")
          .getByRole("button", { name: en.elementPanel.proportional, exact: true });
        if ((await link.getAttribute("aria-pressed")) === "true") await link.click();
      }
      await field("width", motion ? 260 : 320);
      if (motion) await field("height", 230);
      const poses = motion
        ? movementPoses(side)
        : [
            ["outer-sleeve", 440, 335],
            ["cuff", 95, 610],
            ["upper-left", 725, 35],
            ["upper-right", 1045, 35],
            ["lower-left", 626, 810],
            ["lower-right", 1148, 810],
            ["hood", 887, 20],
            ["hem", 887, 859],
            ["left", 586, 650],
            ["right", 1189, 650],
          ];
      for (const [name, x, y] of poses) {
        await field("centerX", x);
        await field("centerY", y);
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))),
            ),
        );
        if (
          motion &&
          ["flank-detach-2", "flank-detach-3", "left-cuff-2", "right-shoulder-2"].includes(name)
        ) {
          // Native page pixels include the CSS exterior-decoration mask, the
          // actual rendered source, destination, view framing and guides.
          await page
            .locator(".ds-viewport")
            .screenshot({ path: out + "/" + side + "-" + name + "-workspace.png" });
        }
        for (const face of ["front", "back"]) {
          const data = await page
            .locator('.ds-garments [data-editor-side="' + face + '"]')
            .evaluate((el) => {
              const c = el.querySelector("canvas"),
                a = el.getBoundingClientRect(),
                b = c.getBoundingClientRect(),
                out = document.createElement("canvas");
              out.width = 1774;
              out.height = 887;
              const ctx = out.getContext("2d");
              ctx.drawImage(
                c,
                ((b.x - a.x) * 1774) / a.width,
                ((b.y - a.y) * 887) / a.height,
                (b.width * 1774) / a.width,
                (b.height * 887) / a.height,
              );
              return out.toDataURL().split(",")[1];
            });
          await fs.writeFile(
            out + "/" + side + "-" + name + "-" + face + ".png",
            Buffer.from(data, "base64"),
          );
        }
      }
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
