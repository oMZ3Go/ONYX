import { editSelection, openTool } from "./studio-panels";
import { setStudioView } from "./studio-controls";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { test, expect, type Page } from "./browser-test";
import en from "../messages/en.json";

const copy = en.designStudio;
type Side = "front" | "back";
type Point = { x: number; y: number };
const width = 1774,
  height = 887,
  fill = [39, 196, 189],
  accent = [250, 50, 120];
const other = (face: Side): Side => (face === "front" ? "back" : "front");
const garment = (face: Side) =>
  sharp("public/images/design-studio/hoodies/hoodie-black-" + face + ".png")
    .extractChannel("alpha")
    .raw()
    .toBuffer();
const at = (p: Point) => 4 * (Math.round(p.y) * width + Math.round(p.x));
const paint = (data: Buffer, p: Point) => {
  const i = at(p);
  return [...data.subarray(i, i + 4)];
};
const delta = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
const inside = (alpha: Buffer, p: Point) =>
  p.x >= 0 &&
  p.x < width &&
  p.y >= 0 &&
  p.y < height &&
  alpha[Math.round(p.y) * width + Math.round(p.x)]! >= 248;

async function spin(page: Page, label: string, n: number) {
  const field = page
    .locator(".ds-properties:visible")
    .getByRole("spinbutton", { name: label, exact: true });
  await field.fill(String(n));
  await field.press("Enter");
}
async function adjust(page: Page, label: string, value: number) {
  const slider = page
    .locator(".ds-vector-inspector")
    .getByRole("slider", { name: label, exact: true });
  let current = Number(await slider.inputValue());
  const low = Number(await slider.getAttribute("min")),
    high = Number(await slider.getAttribute("max"));
  if (Math.abs(low - value) < Math.abs(current - value)) {
    await slider.press("Home");
    current = low;
  }
  if (Math.abs(high - value) < Math.abs(current - value)) {
    await slider.press("End");
    current = high;
  }
  const steps = Math.round(
    Math.abs(value - current) / Number((await slider.getAttribute("step")) ?? 1),
  );
  for (let i = 0; i < steps; i++) await slider.press(value > current ? "ArrowUp" : "ArrowDown");
  await expect(slider).toHaveValue(String(value));
}
async function ink(page: Page, label: string, value: string) {
  const field = page
    .locator(".ds-vector-inspector")
    .getByRole("textbox", { name: label + " · HEX", exact: true });
  await field.fill(value);
  await field.press("Enter");
}
async function place(page: Page, shape: "circle" | "line" | "star", side: Side) {
  await page.goto("/en/design-studio");
  await setStudioView(page, side);
  await openTool(page, "shapes");
  const library = page.locator(".ds-vector-library:visible");
  await library.getByRole("button", { name: copy.vectors.shapes, exact: true }).click();
  await library.locator('[data-vector-id="' + shape + '"]').click();
  await library.locator(".ds-part-field select:visible").selectOption("");
  await library.locator(".ds-vector-add").click();
  await editSelection(page);
  await setStudioView(page, "both");
  const lock = page
    .locator(".ds-properties")
    .getByRole("button", { name: copy.elementPanel.proportional, exact: true });
  if ((await lock.getAttribute("aria-pressed")) === "true") await lock.click();
  await ink(page, shape === "line" ? copy.vectors.strokeColor : copy.vectors.fillColor, "#27c4bd");
}
async function dimensions(page: Page, w: number, h: number, rotation: number) {
  await spin(page, copy.editor.width, w);
  await spin(page, copy.editor.height, h);
  await spin(page, copy.editor.rotationDeg, rotation);
}
async function move(page: Page, x: number, y: number) {
  await spin(page, copy.editor.centerX, x);
  await spin(page, copy.editor.centerY, y);
}
async function wrap(page: Page, side: Side, edges: RegExp) {
  await page
    .locator(".ds-properties")
    .getByRole("checkbox", { name: copy.seams.toggle, exact: true })
    .check();
  const native = page.locator('.ds-garments [data-editor-side="' + side + '"]');
  const dest = page.locator('.ds-garments [data-editor-side="' + other(side) + '"]');
  await expect(native.locator(".ds-object-hit")).toHaveCount(1);
  await expect(dest.locator(".ds-object-hit")).toHaveCount(0);
  await expect(dest.locator("[data-seam-source]")).toHaveAttribute("data-seam-edges", edges);
}
async function bitmap(page: Page, side: Side, line?: { center: Point; tip: Point }) {
  const png = await page
    .locator('.ds-garments [data-editor-side="' + side + '"]')
    .evaluate(async (el, line) => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const actual = el.querySelector("canvas")!,
        host = el.getBoundingClientRect(),
        box = actual.getBoundingClientRect();
      let canvas = actual;
      if (line) {
        // Independent straight strip at the sampled screen density. The tested
        // cross-sections stop well before its rounded end caps.
        canvas = document.createElement("canvas");
        canvas.width = actual.width;
        canvas.height = actual.height;
        const ctx = canvas.getContext("2d")!;
        const pitch = (host.width * window.devicePixelRatio) / 1774;
        ctx.scale(pitch, pitch);
        ctx.translate(line.center.x, line.center.y);
        ctx.rotate(Math.atan2(line.tip.y - line.center.y, line.tip.x - line.center.x));
        ctx.fillStyle = "#27c4bd";
        const length = (250 * 100) / 124;
        const thickness = (100 * 24) / 124;
        ctx.fillRect(-length / 2, -thickness / 2, length, thickness);
      }
      const registered = document.createElement("canvas");
      registered.width = 1774;
      registered.height = 887;
      registered
        .getContext("2d")!
        .drawImage(
          canvas,
          ((box.x - host.x) * 1774) / host.width,
          ((box.y - host.y) * 887) / host.height,
          (box.width * 1774) / host.width,
          (box.height * 887) / host.height,
        );
      return registered.toDataURL().split(",")[1]!;
    }, line);
  return sharp(Buffer.from(png, "base64")).ensureAlpha().raw().toBuffer();
}
function hemToCrown(a: Buffer, b: Buffer) {
  let hem = 445,
    crown = 0;
  while (a[hem * width + 887]! >= 128) hem++;
  while (b[crown * width + 887]! < 128) crown++;
  return { hem, offset: crown - hem };
}
// Mid-flank origins and tangents come from the two original alpha images.
// Native measurement rows bracket the straight central section on each face.
function flank(side: Side, a: Buffer, b: Buffer, sign = -1) {
  const edge = (mask: Buffer, y: number, sign: number) => {
    let x = 887;
    while (mask[y * width + x]! >= 128) x += sign;
    return sign < 0 ? x + 1 : x;
  };
  const landmarkRows = (face: Side, edgeSign: number) => {
    if (face === "front") return edgeSign < 0 ? [515, 768] : [516, 764];
    return edgeSign < 0 ? [513, 779] : [520, 758];
  };
  const [ay, az] = landmarkRows(side, sign),
    [by, bz] = landmarkRows(other(side), -sign);
  const angle =
    Math.atan2(bz! - by!, edge(b, bz!, -sign) - edge(b, by!, -sign)) -
    Math.atan2(az! - ay!, edge(a, az!, sign) - edge(a, ay!, sign));
  const c = Math.cos(angle),
    s = Math.sin(angle),
    left = edge(a, 650, sign),
    right = edge(b, 650, -sign);
  const map = (p: Point) => ({
    x: right + c * (p.x - left) - s * (p.y - 650),
    y: 650 + s * (p.x - left) + c * (p.y - 650),
  });
  return { left, map };
}
test.use({ deviceScaleFactor: 2, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

for (const side of ["front", "back"] as const) {
  test(
    side +
      ": detaching one corner from the flank preserves the numbered artwork throughout the movement",
    async ({ page }, info) => {
      // The SVG is the editable source. Freeze its raster for the movement
      // oracle so system-font glyphs cannot change which pixels it probes.
      const diagnostic = await readFile("e2e/fixtures/wrap-registration.png");
      await page.route("**/prints/print-crown.png", (route) =>
        route.fulfill({ contentType: "image/png", body: diagnostic }),
      );
      await page.goto("/en/design-studio");
      await setStudioView(page, side);
      await openTool(page, "artwork");
      await page.locator(".ds-artwork").first().click();
      await page.locator(".ds-placement .ds-part-field select:visible").selectOption("");
      await page
        .locator(".ds-properties")
        .getByRole("button", { name: copy.properties.add, exact: true })
        .click();
      await editSelection(page);
      await setStudioView(page, "both");
      const link = page
        .locator(".ds-properties")
        .getByRole("button", { name: copy.elementPanel.proportional, exact: true });
      if ((await link.getAttribute("aria-pressed")) === "true") await link.click();
      await dimensions(page, 260, 230, 0);
      await move(page, 887, 445);
      const centered = await bitmap(page, side);
      // Register the original fixture at its authored document transform. Its
      // available samples must not depend on camera Fit or on the renderer.
      const resized = await sharp(diagnostic).resize(260, 230, { fit: "fill" }).png().toBuffer();
      const reference = await sharp({
        create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .composite([{ input: resized, left: 887 - 130, top: 445 - 115 }])
        .raw()
        .toBuffer();
      const scored = new Map<number, boolean>();
      const interior = (local: Point, expected: number[]) => {
        const key = at(local);
        const cached = scored.get(key);
        if (cached !== undefined) return cached;
        // A four-pixel window covers the independent photo fit and physical
        // pixel footprint. Check every neighbor so a line or numeral between
        // stencil corners cannot be mistaken for part of a solid interior.
        const ramp = expected[3]! > 32 && expected[3]! < 230;
        // The SVG's right half carries a 24%–85% alpha ramp across 130px.
        const slope = ramp ? ((0.85 - 0.24) * 255) / 130 : 0;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const i = at({ x: local.x + dx, y: local.y + dy });
            if (
              Math.abs(reference[i]! - expected[0]!) > 4 ||
              Math.abs(reference[i + 1]! - expected[1]!) > 4 ||
              Math.abs(reference[i + 2]! - expected[2]!) > 4 ||
              Math.abs(reference[i + 3]! - expected[3]! - dx * slope) > 4
            ) {
              scored.set(key, false);
              return false;
            }
          }
        }
        scored.set(key, true);
        return true;
      };
      const sign = side === "front" ? 1 : -1;
      const centerX = side === "front" ? 1322 : 457;
      const centerY = side === "front" ? 714 : 719;
      const targetSide = other(side);
      const [a, b] = await Promise.all([garment(side), garment(targetSide)]);
      const contact = flank(side, a, b, sign);
      const measurements = [];
      let previous: Buffer | undefined;
      for (const dx of [2, 1, 0, -1, -2]) {
        const center = centerX + dx;
        await move(page, center, centerY);
        if (dx === 2) await wrap(page, side, sign > 0 ? /right/ : /left/);
        const rendered = await bitmap(page, targetSide);
        let transitions = 0;
        if (previous) {
          for (let i = 3; i < rendered.length; i += 4)
            if (rendered[i]! > 32 !== previous[i]! > 32) transitions++;
          // A one-pixel translation can reveal the frame perimeter and the
          // fixture's internal alpha edges. Twice the 980px frame perimeter
          // accommodates both faces of a cut; a detached chart changes >38k.
          expect(transitions, "one-pixel silhouette change").toBeLessThan(1960);
        }
        previous = rendered;
        let colored = 0,
          clear = 0,
          wrong = 0,
          sourceWrong = 0,
          translucent = 0;
        const mismatchBins: Record<string, number> = {};
        // At upper rows the free space between the lateral body and the
        // underside of the sleeve is narrow. Lower rows have a wider
        // unambiguous flank. Inspect the whole available straight run.
        // The opposing straight-flank endpoints are at rows 758–779. Below
        // that, the hem corner competes for the same destination. That corner
        // has its own independently sampled star test.
        for (let y = 625; y <= 758; y++) {
          const maxDepth = Math.min(115, Math.floor(40 + (y - 625) * 0.65));
          for (let depth = 12; depth <= maxDepth; depth++) {
            const p = { x: contact.left + sign * depth, y };
            const q = contact.map(p);
            if (!inside(b, q)) continue;
            const local = { x: 887 + p.x - center, y: 445 + p.y - centerY };
            const expected = paint(reference, local);
            if (!interior(local, expected)) continue;
            if (expected[3]! > 32) colored++;
            else clear++;
            if (expected[3]! > 32 && expected[3]! < 230) translucent++;
            if (delta(expected, paint(centered, local)) > 15) sourceWrong++;
            if (delta(expected, paint(rendered, q)) > 15) {
              wrong++;
              const bin = Math.floor(y / 15) * 15 + "/" + Math.floor(depth / 15) * 15;
              mismatchBins[bin] = (mismatchBins[bin] ?? 0) + 1;
            }
          }
        }
        const probes = colored + clear;
        expect(
          colored,
          "painted strata of the numbered fixture, including graduated alpha",
        ).toBeGreaterThan(220);
        if (side === "back") expect(translucent, "transferred alpha ramp").toBeGreaterThan(220);
        expect(sourceWrong / probes, "centered source against fixture").toBeLessThan(0.015);
        expect(
          wrong / probes,
          JSON.stringify({ dx, colored, clear, wrong, mismatchBins }),
        ).toBeLessThan(0.015);
        const cutout = [];
        if (side === "back") {
          // The SVG window occupies x=202…245, y=103…143. These cells and its
          // three painted neighbors land on the opposite torso above the hem.
          const cells = [214, 224, 234].flatMap((x) => [115, 123, 131].map((y) => [x, y, 0]));
          for (const [x, y, alpha] of [
            ...cells,
            [224, 96, 255],
            [224, 152, 255],
            [254, 124, 255],
          ]) {
            const local = { x: ((x! + 0.5) * 260) / 364 - 130, y: ((y! + 0.5) * 230) / 368 - 115 };
            const p = { x: center + local.x, y: centerY + local.y };
            const q = contact.map(p);
            expect(inside(a, p)).toBe(false);
            expect(inside(b, q)).toBe(true);
            expect(paint(reference, { x: 887 + local.x, y: 445 + local.y })[3]).toBe(alpha);
            const actual = paint(rendered, q)[3]!;
            expect(Math.abs(actual - alpha!), JSON.stringify({ dx, x, y, q, actual })).toBeLessThan(
              7,
            );
            cutout.push(actual);
          }
        }
        measurements.push({
          dx,
          colored,
          clear,
          translucent,
          sourceWrong,
          wrong,
          transitions,
          cutout,
        });
      }
      await info.attach("native moving-flank sample counts", {
        body: JSON.stringify(measurements),
        contentType: "application/json",
      });
    },
  );
}

test("a true circle retains its diameter and thick concentric outline on both sides of the hem", async ({
  page,
}, info) => {
  await place(page, "circle", "front");
  await page
    .locator(".ds-vector-inspector")
    .getByRole("checkbox", { name: copy.vectors.stroke, exact: true })
    .check();
  await ink(page, copy.vectors.strokeColor, "#fa3278");
  await adjust(page, copy.vectors.strokeWidth, 16);
  await dimensions(page, 200, 200, 0);
  const [a, b] = await Promise.all([garment("front"), garment("back")]);
  const { hem, offset } = hemToCrown(a, b);
  await move(page, 887, hem);
  await wrap(page, "front", /bottom/);
  const [source, target] = await Promise.all([bitmap(page, "front"), bitmap(page, "back")]);
  const counts = [
    { fill: 0, outline: 0, clear: 0 },
    { fill: 0, outline: 0, clear: 0 },
  ];
  const radii: number[] = [];
  for (let angle = 12; angle < 360; angle += 15) {
    const theta = (angle * Math.PI) / 180;
    let outer = 0;
    for (let r = 6; r <= 112; r++) {
      const p = { x: 887 + r * Math.cos(theta), y: hem + r * Math.sin(theta) };
      if (Math.abs(p.y - hem) < 5) continue;
      const linked = p.y > hem,
        q = linked ? { x: p.x, y: p.y + offset } : p;
      if (!inside(linked ? b : a, q)) continue;
      const pixel = paint(linked ? target : source, q),
        row = counts[linked ? 1 : 0]!;
      if (pixel[3]! >= 128) outer = r;
      const expected = r < 65 ? fill : r >= 80 && r <= 95 ? accent : r >= 106 ? [] : undefined;
      if (!expected) continue;
      if (expected.length) {
        expect(delta(pixel, [...expected, 255]), JSON.stringify({ angle, r, pixel })).toBeLessThan(
          12,
        );
        if (expected === fill) row.fill++;
        else row.outline++;
      } else {
        expect(pixel[3]!).toBeLessThan(7);
        row.clear++;
      }
    }
    // Near-horizontal rays can reach the crop of the narrower hood before
    // reaching the mathematical circle boundary. Inspect only supported rays.
    const end = { x: 887 + 108 * Math.cos(theta), y: hem + 108 * Math.sin(theta) };
    if (
      Math.abs(end.y - hem) > 7 &&
      inside(end.y > hem ? b : a, end.y > hem ? { x: end.x, y: end.y + offset } : end)
    )
      radii.push(outer);
  }
  expect(radii.length).toBeGreaterThan(15);
  for (const r of radii) expect(Math.abs(r - 100)).toBeLessThanOrEqual(3);
  for (const row of counts) {
    expect(row.fill).toBeGreaterThan(100);
    expect(row.outline).toBeGreaterThan(90);
    expect(row.clear).toBeGreaterThan(32);
  }
  await info.attach("native circle rays", {
    body: JSON.stringify({ radii, counts }),
    contentType: "application/json",
  });
});

test("a diagonal stroke retains its measured slope, color and width across the opposing flank", async ({
  page,
}, info) => {
  await place(page, "line", "back");
  await adjust(page, copy.vectors.strokeWidth, 24);
  await dimensions(page, 250, 100, 31);
  const [a, b] = await Promise.all([garment("back"), garment("front")]);
  const registration = flank("back", a, b);
  await move(page, registration.left, 650);
  await wrap(page, "back", /left/);
  const center = { x: registration.left, y: 650 };
  const radians = (31 * Math.PI) / 180;
  const c = Math.cos(radians),
    s = Math.sin(radians);
  const tip = { x: center.x + 90 * c, y: center.y + 90 * s };
  const readings = [];
  for (const zoom of [100, 200]) {
    if (zoom === 200) {
      const increase = page.getByRole("button", { name: copy.workspace.zoomIn, exact: true });
      for (let i = 0; i < 4; i++) await increase.click();
    }
    await expect(page.locator(".ds-viewport")).toHaveAttribute("data-zoom", String(zoom));
    const [source, target, sourceReference, targetReference] = await Promise.all([
      bitmap(page, "back"),
      bitmap(page, "front"),
      bitmap(page, "back", { center, tip }),
      bitmap(page, "front", { center: registration.map(center), tip: registration.map(tip) }),
    ]);
    for (const along of [-82, -62, -42, -22, 22, 42, 62, 82]) {
      const linked = along < 0,
        solid: number[] = [];
      for (let normal = -19; normal <= 19; normal++) {
        const p = { x: center.x + c * along - s * normal, y: center.y + s * along + c * normal };
        const q = linked ? registration.map(p) : p;
        expect(inside(linked ? b : a, q)).toBe(true);
        const pixel = paint(linked ? target : source, q);
        if (pixel[3]! > 128) solid.push(normal);
        if (Math.abs(normal) <= 5) {
          const expected = paint(linked ? targetReference : sourceReference, q);
          expect(
            delta(pixel, expected),
            JSON.stringify({ zoom, along, normal, pixel, expected }),
          ).toBeLessThan(10);
          // The higher camera density also resolves full opacity at every interior probe.
          if (zoom === 200) expect(delta(pixel, [...fill, 255])).toBeLessThan(10);
        }
        if (Math.abs(normal) >= 15) expect(pixel[3]!).toBeLessThan(7);
      }
      const first = solid[0]!,
        last = solid.at(-1)!;
      // 24 stroke units in the 124-unit padded drawing map to a 100px native height.
      expect(Math.abs((first + last) / 2)).toBeLessThanOrEqual(2);
      expect(Math.abs(last - first + 1 - (100 * 24) / 124)).toBeLessThan(3);
      readings.push({ zoom, along, first, last });
    }
  }
  await info.attach("independent stroke cross-sections", {
    body: JSON.stringify(readings),
    contentType: "application/json",
  });
});

test("a rotated asymmetric star keeps its tips, shadow and clear notches across a two-edge corner", async ({
  page,
}, info) => {
  await place(page, "star", "front");
  await dimensions(page, 375, 290, 24);
  const inspector = page.locator(".ds-vector-inspector");
  await inspector.getByRole("checkbox", { name: copy.textTools.shadow, exact: true }).check();
  await ink(page, copy.textTools.shadowColor, "#fa3278");
  await adjust(page, copy.textTools.blur, 0);
  await adjust(page, copy.textTools.offsetX, 15);
  await adjust(page, copy.textTools.offsetY, -8);
  await page
    .locator(".ds-element-actions")
    .getByRole("button", { name: copy.elementPanel.flipX, exact: true })
    .click();
  await move(page, 887, 445);
  const original = await bitmap(page, "front");
  const cx = 660,
    cy = 806;
  await move(page, cx, cy);
  await wrap(page, "front", /(?=.*left)(?=.*bottom)/);
  const [a, b, source, target] = await Promise.all([
    garment("front"),
    garment("back"),
    bitmap(page, "front"),
    bitmap(page, "back"),
  ]);
  const { hem, offset } = hemToCrown(a, b),
    left = flank("front", a, b);
  const counts = Object.fromEntries(
    ["source", "flank", "hem"].map((k) => [
      k,
      { fill: 0, clear: 0, shadow: 0, asymmetric: 0, wrong: 0 },
    ]),
  );
  for (let y = 660; y < 980; y += 2)
    for (let x = 490; x < 880; x += 2) {
      const p = { x, y };
      let contact: string, q: Point;
      if (inside(a, p) && x > 611 && y < hem - 8) {
        contact = "source";
        q = p;
      } else if (x > 505 && x < 573 && y < 765) {
        contact = "flank";
        q = left.map(p);
        if (!inside(b, q)) continue;
      } else if (x > 700 && y > hem + 10) {
        contact = "hem";
        q = { x, y: y + offset };
        if (!inside(b, q)) continue;
      } else continue;
      const ref = { x: 887 + x - cx, y: 445 + y - cy },
        expected = paint(original, ref);
      if (
        [
          [-4, -4],
          [-4, 4],
          [4, -4],
          [4, 4],
          [-4, 0],
          [4, 0],
          [0, -4],
          [0, 4],
        ].some(
          ([dx, dy]) => delta(paint(original, { x: ref.x + dx!, y: ref.y + dy! }), expected) > 5,
        )
      )
        continue;
      const stats = counts[contact]!,
        pixel = paint(contact === "source" ? source : target, q);
      const clear = expected[3]! < 4,
        main = delta(expected, [...fill, 255]) < 6,
        shadow = expected[0]! > 190 && expected[1]! < 100 && expected[3]! > 110;
      if (!clear && !main && !shadow) continue;
      if (clear) stats.clear++;
      else if (main) stats.fill++;
      else stats.shadow++;
      const reflected = paint(original, { x: 1774 - ref.x, y: ref.y });
      if (Math.abs(reflected[3]! - expected[3]!) > 100) stats.asymmetric++;
      if (clear ? pixel[3]! > 10 : delta(pixel, expected) > 12) stats.wrong++;
    }
  for (const [contact, stats] of Object.entries(counts)) {
    expect(stats.fill, contact).toBeGreaterThan(20);
    expect(stats.clear, contact).toBeGreaterThan(60);
    expect(stats.asymmetric, contact).toBeGreaterThan(20);
    expect(
      stats.wrong / (stats.fill + stats.shadow + stats.clear),
      JSON.stringify({ contact, stats }),
    ).toBeLessThan(0.015);
  }
  expect(counts.hem!.shadow + counts.flank!.shadow).toBeGreaterThan(45);
  await info.attach("independent star landmark counts", {
    body: JSON.stringify(counts),
    contentType: "application/json",
  });
});
