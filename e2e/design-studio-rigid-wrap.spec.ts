import { editSelection, openTool } from "./studio-panels";
import { setStudioView } from "./studio-controls";
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { test, expect, type Page } from "./browser-test";
import en from "../messages/en.json";

const copy = en.designStudio;
const evidence = ".cache/phase-03/rigid-wrap/reference";
const fixture = "e2e/fixtures/wrap-registration.svg";
type Kind = "catalog" | "png" | "jpeg" | "webp" | "ring" | "sticker" | "text";
const surface = (page: Page, side: string) =>
  page.locator('.ds-garments [data-editor-side="' + side + '"]');
async function spin(page: Page, name: string, value: number) {
  const field = page
    .locator(".ds-properties:visible")
    .getByRole("spinbutton", { name, exact: true });
  await field.fill(String(value));
  await field.press("Enter");
}
async function place(page: Page, kind: Kind) {
  if (kind === "catalog") {
    await openTool(page, "artwork");
    await page.locator(".ds-artwork").first().click();
    await page.locator(".ds-placement .ds-part-field select:visible").selectOption("");
    await page
      .locator(".ds-properties")
      .getByRole("button", { name: copy.properties.add, exact: true })
      .click();
  } else if (kind === "text") {
    await openTool(page, "text");
    await page.locator(".ds-text-library:visible textarea").fill("يمين / R7\nONYX");
    await page.locator(".ds-text-library:visible .ds-part-field select:visible").selectOption("");
    await page.locator(".ds-text-library:visible .ds-text-add").click();
  } else if (kind === "ring" || kind === "sticker") {
    await openTool(page, "shapes");
    const library = page.locator(".ds-vector-library:visible");
    if (kind === "sticker")
      await library.getByRole("button", { name: copy.vectors.stickers, exact: true }).click();
    await library
      .locator('[data-vector-id="' + (kind === "ring" ? "ring" : "afterburn") + '"]')
      .click();
    await library.locator(".ds-part-field select:visible").selectOption("");
    await library.locator(".ds-vector-add").click();
  } else {
    await openTool(page, "upload");
    const input = page.locator(".ds-upload-library:visible input[type=file]");
    await input.setInputFiles({
      name: "registered." + kind,
      mimeType: "image/" + kind,
      buffer: await sharp(fixture).toFormat(kind).toBuffer(),
    });
    await page.locator(".ds-image-preview:modal .ds-part-field select:visible").selectOption("");
    await page.locator(".ds-image-preview:modal .ds-preview-add").click();
  }
}
async function snapshot(page: Page, side: string) {
  return surface(page, side).evaluate(async (el) => {
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    const c = el.querySelector("canvas")!,
      a = el.getBoundingClientRect(),
      b = c.getBoundingClientRect();
    const native = document.createElement("canvas");
    native.width = 1774;
    native.height = 887;
    native
      .getContext("2d")!
      .drawImage(
        c,
        ((b.x - a.x) * 1774) / a.width,
        ((b.y - a.y) * 887) / a.height,
        (b.width * 1774) / a.width,
        (b.height * 887) / a.height,
      );
    return native.toDataURL("image/png");
  });
}
const bytes = (url: string) => Buffer.from(url.split(",")[1]!, "base64");
const rgba = async (url: string) => sharp(bytes(url)).ensureAlpha().raw().toBuffer();
function premult(buf: Buffer, x: number, y: number) {
  const i = 4 * (Math.round(y) * 1774 + Math.round(x)),
    a = buf[i + 3]!;
  return [(buf[i]! * a) / 255, (buf[i + 1]! * a) / 255, (buf[i + 2]! * a) / 255, a];
}
const difference = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
const cases = [
  ["catalog", 1, "front"],
  ["png", 2, "back"],
  ["jpeg", 3, "front"],
  ["webp", 1, "back"],
  ["ring", 2, "front"],
  ["sticker", 3, "back"],
  ["text", 2, "back"],
] as const;
for (const [kind, dpr, side] of cases)
  test.describe(kind + " rigid registration at DPR " + dpr, () => {
    test.use({ deviceScaleFactor: dpr });
    test(
      "matches uncropped native paint at independently registered " +
        (kind === "png" ? "crown" : "hem") +
        " pixels",
      async ({ page }, info) => {
        test.setTimeout(100000);
        await page.emulateMedia({ reducedMotion: "reduce" });
        const dest = side === "front" ? "back" : "front";
        if (kind === "catalog") {
          const png = await sharp(fixture).png().toBuffer();
          await page.route("**/prints/print-crown.png", (r) =>
            r.fulfill({ contentType: "image/png", body: png }),
          );
        }
        await page.goto("/en/design-studio");
        await setStudioView(page, side);
        await place(page, kind);
        await editSelection(page);
        if (kind === "text") {
          await spin(page, copy.textTools.size, 110);
          await expect(page.locator(".ds-text-inspector .ds-type-details")).toHaveJSProperty(
            "open",
            true,
          );
          const properties = page.locator(".ds-properties");
          await properties
            .getByRole("checkbox", { name: copy.textTools.stroke, exact: true })
            .check();
          await spin(page, copy.textTools.strokeWidth, 7);
        }
        if (kind === "ring" || kind === "sticker") {
          const controls = page.locator(".ds-vector-inspector");
          if (kind === "ring")
            await controls
              .getByRole("checkbox", { name: copy.vectors.stroke, exact: true })
              .check();
          const inks = controls.getByRole("textbox");
          for (const [i, value] of ["#27c4bd", "#fa3278"].entries()) {
            await inks.nth(i).fill(value);
            await inks.nth(i).press("Enter");
          }
        }
        await setStudioView(page, "both");
        if (dpr > 1)
          await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
        // Full-size letter stems leave a solid interior beyond the eight 4px
        // antialias guards; the smaller mixed-script specimen had none.
        await spin(page, copy.editor.width, kind === "text" ? 620 : 340);
        if (kind !== "text") {
          const link = page
            .locator(".ds-properties")
            .getByRole("button", { name: copy.elementPanel.proportional, exact: true });
          if ((await link.getAttribute("aria-pressed")) === "true") await link.click();
          await spin(page, copy.editor.height, 236);
        }
        await spin(page, copy.editor.rotationDeg, 19);
        if (kind !== "ring")
          await page
            .locator(".ds-element-actions")
            .getByRole("button", { name: copy.elementPanel.flipX, exact: true })
            .click();
        if (kind === "png" || kind === "sticker")
          await page
            .locator(".ds-element-actions")
            .getByRole("button", { name: copy.elementPanel.flipY, exact: true })
            .click();
        await spin(page, copy.elementPanel.opacity, 73);
        await spin(page, copy.editor.centerX, 887);
        await spin(page, copy.editor.centerY, 445);
        const reference = await snapshot(page, side);
        const top = kind === "png";
        const centerY = top ? 25 : kind === "sticker" || kind === "text" ? 918 : 859;
        await spin(page, copy.editor.centerY, centerY);
        const checkbox = page
          .locator(".ds-properties")
          .getByRole("checkbox", { name: copy.seams.toggle, exact: true });
        await checkbox.check();
        await expect(surface(page, dest).locator("[data-seam-source]")).toHaveAttribute(
          "data-seam-edges",
          top ? /top/ : /bottom/,
        );
        const actual = await snapshot(page, dest);
        const [original, painted] = await Promise.all([rgba(reference), rgba(actual)]);
        // The two native alpha edges at the specimen center establish the translation,
        // independently of the application profile, fragment polygons and renderer.
        const garment = async (face: string) =>
          sharp("public/images/design-studio/hoodies/hoodie-black-" + face + ".png")
            .extractChannel("alpha")
            .raw()
            .toBuffer();
        const [sourceMask, destMask] = await Promise.all([garment(side), garment(dest)]);
        let hem = 445,
          crown = 0;
        while ((top ? destMask : sourceMask)[hem * 1774 + 887]! >= 128) hem++;
        while ((top ? sourceMask : destMask)[crown * 1774 + 887]! < 128) crown++;
        const dy = top ? hem - crown : crown - hem;
        let stable = 0,
          clear = 0,
          colored = 0,
          intermediate = 0,
          errors = 0,
          unexpected = 0;
        const colors = new Set<string>();
        for (let y = top ? 735 : 18; y < (top ? 870 : 150); y += 2)
          for (let x = 742; x < 1033; x += 2) {
            const sourceY = y - dy,
              referenceY = sourceY - centerY + 445;
            if (destMask[y * 1774 + x]! < 245 || (top ? sourceY > crown - 3 : sourceY < hem + 3))
              continue;
            const expected = premult(original, x, referenceY),
              pixel = premult(painted, x, y);
            const neighborhood = [
              [-4, -4],
              [-4, 4],
              [4, -4],
              [4, 4],
              [-4, 0],
              [4, 0],
              [0, -4],
              [0, 4],
            ];
            if (
              neighborhood.some(
                ([dx, dy]) =>
                  difference(premult(original, x + dx!, referenceY + dy!), expected) > 6,
              )
            )
              continue;
            stable++;
            if (expected[3]! <= 4) clear++;
            else {
              colored++;
              if (expected[3]! < 166) intermediate++;
              colors.add(
                expected
                  .slice(0, 3)
                  .map((v) => Math.round(v / 16))
                  .join(","),
              );
            }
            if (difference(pixel, expected) > 12) errors++;
            if (expected[3]! < 4 && pixel[3]! > 15) unexpected++;
          }
        const stats = {
          side,
          dest,
          kind,
          dpr,
          hem,
          crown,
          stable,
          clear,
          colored,
          intermediate,
          colors: colors.size,
          errors,
          unexpected,
        };
        await mkdir(evidence, { recursive: true });
        await writeFile(evidence + "/" + kind + ".json", JSON.stringify(stats, null, 2));
        await info.attach("independent native samples", {
          body: JSON.stringify(stats),
          contentType: "application/json",
        });
        expect(stable, JSON.stringify(stats)).toBeGreaterThan(1000);
        expect(colored, JSON.stringify(stats)).toBeGreaterThan(kind === "text" ? 150 : 38);
        expect(clear, JSON.stringify(stats)).toBeGreaterThan(160);
        expect(errors / Math.max(1, stable), JSON.stringify(stats)).toBeLessThan(0.012);
        expect(unexpected, JSON.stringify(stats)).toBeLessThanOrEqual(4);
        if (kind === "sticker") expect(colors.size).toBeGreaterThanOrEqual(2);
        if (kind === "catalog" || kind === "png" || kind === "webp")
          expect(intermediate).toBeGreaterThan(12);
        if (kind === "catalog" || kind === "ring" || kind === "sticker" || kind === "text") {
          await writeFile(evidence + "/" + kind + "-original.png", bytes(reference));
          await writeFile(evidence + "/" + kind + "-actual.png", bytes(actual));
        }
      },
    );
  });

test.describe("native sleeve ruler", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 900 } });
  for (const side of ["front", "back"] as const)
    test(
      "numbered " + side + " sleeve matches independent opposite-arm registration",
      async ({ page }, info) => {
        test.setTimeout(90000);
        const dest = side === "front" ? "back" : "front";
        const png = await sharp(fixture).png().toBuffer();
        await page.route("**/prints/print-crown.png", (route) =>
          route.fulfill({ contentType: "image/png", body: png }),
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/en/design-studio");
        await setStudioView(page, side);
        await place(page, "catalog");
        await editSelection(page);
        await setStudioView(page, "both");
        await spin(page, copy.editor.width, 320);
        await spin(page, copy.editor.centerX, 440);
        await spin(page, copy.editor.centerY, 335);
        await page
          .locator(".ds-properties")
          .getByRole("checkbox", { name: copy.seams.toggle, exact: true })
          .check();
        await expect(surface(page, dest).locator("[data-seam-source]")).toHaveCount(1);
        const pixels = await rgba(await snapshot(page, dest));
        const art = await sharp(png).ensureAlpha().raw().toBuffer();
        const mask = async (face: string) =>
          sharp("public/images/design-studio/hoodies/hoodie-black-" + face + ".png")
            .extractChannel("alpha")
            .raw()
            .toBuffer();
        const [a, b] = await Promise.all([mask(side), mask(dest)]);
        // Independent alpha scan. Trace every eighth native row between the visible
        // shoulder root and cuff. Mid-arclength supplies the origin; two samples
        // on either side supply the tangent on each photographed face.
        function arm(mask: Buffer, right: boolean, lo: number, hi: number) {
          const traced: { x: number; y: number; length: number }[] = [];
          for (let y = lo; ; y = Math.min(y + 8, hi)) {
            let x = right ? 1773 : 0;
            while (mask[y * 1774 + x]! < 128) x += right ? -1 : 1;
            if (right) x++;
            const last = traced.at(-1);
            traced.push({
              x,
              y,
              length: last ? last.length + Math.hypot(x - last.x, y - last.y) : 0,
            });
            if (y === hi) break;
          }
          const at = (fraction: number) => {
            const length = fraction * traced.at(-1)!.length,
              i = traced.findIndex((p) => p.length >= length);
            const p = traced[i - 1]!,
              q = traced[i]!,
              t = (length - p.length) / (q.length - p.length);
            return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
          };
          const u = at(0.18),
            v = at(0.82);
          return { ...at(0.5), angle: Math.atan2(v.y - u.y, v.x - u.x) };
        }
        const left = side === "front" ? arm(a, false, 163, 585) : arm(a, false, 153, 648);
        const right = dest === "back" ? arm(b, true, 154, 654) : arm(b, true, 164, 592);
        const angle = right.angle - left.angle,
          c = Math.cos(angle),
          s = Math.sin(angle);
        const read = (x: number, y: number) => {
          const i = 4 * (Math.round(y) * 364 + Math.round(x)),
            alpha = art[i + 3]!;
          return [
            (art[i]! * alpha) / 255,
            (art[i + 1]! * alpha) / 255,
            (art[i + 2]! * alpha) / 255,
            alpha,
          ];
        };
        let stable = 0,
          wrong = 0,
          sum = 0;
        for (let y = 180; y < 600; y += 2)
          for (let x = 1100; x < 1650; x += 2) {
            const u = left.x + (x - right.x) * c + (y - right.y) * s,
              v = left.y - (x - right.x) * s + (y - right.y) * c;
            if (
              u <= 297 ||
              u >= 560 ||
              v <= 210 ||
              v >= 420 ||
              a[Math.round(v) * 1774 + Math.round(u)]! > 8 ||
              b[y * 1774 + x]! < 245
            )
              continue;
            const rx = ((u - 440) * 364) / 320 + 181.5,
              ry = ((v - 335) * 364) / 320 + 183.5;
            if (rx < 8 || rx > 355 || ry < 8 || ry > 359) continue;
            const expected = read(rx, ry);
            if (expected[3]! <= 50) continue;
            let flat = true;
            for (let dy = -5; dy <= 5 && flat; dy++)
              for (let dx = -5; dx <= 5; dx++)
                if (
                  difference(
                    read(
                      rx + ((c * dx + s * dy) * 364) / 320,
                      ry + ((-s * dx + c * dy) * 364) / 320,
                    ),
                    expected,
                  ) > 10
                ) {
                  flat = false;
                  break;
                }
            if (!flat) continue;
            const error = difference(premult(pixels, x, y), expected);
            stable++;
            sum += error;
            if (error > 17) wrong++;
          }
        const stats = { side, stable, wrong, mean: sum / stable };
        await info.attach("independent sleeve ruler", {
          body: JSON.stringify(stats),
          contentType: "application/json",
        });
        expect(stable).toBeGreaterThan(550);
        expect(wrong / stable, JSON.stringify(stats)).toBeLessThan(0.027);
        expect(sum / stable, JSON.stringify(stats)).toBeLessThan(5.5);
        // An actual underarm crossing at the frame's tip can make a small
        // fragment on the paired underarm. It cannot paint the middle chest.
        let misplaced = 0;
        for (let y = 150; y < 550; y++)
          for (let x = 780; x < 1090; x++) if (pixels[4 * (y * 1774 + x) + 3]! > 90) misplaced++;
        expect(misplaced, "ink beyond the measured tangential ends of the sleeve").toBe(0);
      },
    );
});
