import { editSelection, openTool } from "./studio-panels";
import { setStudioView, toggleStudioSetting } from "./studio-controls";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test, type Page } from "./browser-test";
import en from "../messages/en.json";

const copy = en.designStudio;
const evidence = ".cache/phase-03/decoration-surface";
const screenshotStyle =
  ".ds-selection-box,.ds-selection-recovery,.ds-context-toolbar,.ds-selected-wrap,.ds-object-hit:focus-visible {visibility:hidden!important}";
const surface = (p: Page, side: string) =>
  p.locator('.ds-garments [data-editor-side="' + side + '"]');
const spin = async (p: Page, name: string, value: number) => {
  const el = p.locator(".ds-properties:visible").getByRole("spinbutton", { name, exact: true });
  await el.fill(String(value));
  await el.press("Enter");
};
async function mounted(p: Page, side: "front" | "back") {
  await p.emulateMedia({ reducedMotion: "reduce" });
  const solid = await sharp({
    create: { width: 364, height: 368, channels: 4, background: "#f129aa" },
  })
    .png()
    .toBuffer();
  await p.route("**/prints/print-crown.png", (r) =>
    r.fulfill({ contentType: "image/png", body: solid }),
  );
  await p.goto("/en/design-studio");
  await setStudioView(p, side);
  await openTool(p, "artwork");
  await p.locator(".ds-artwork").first().click();
  await p.locator(".ds-placement .ds-part-field select:visible").selectOption("");
  await p
    .locator(".ds-properties")
    .getByRole("button", { name: copy.properties.add, exact: true })
    .click();
  await editSelection(p);
  await spin(p, copy.editor.width, 840);
  await spin(p, copy.editor.centerY, 170);
}
async function frames(p: Page, side: string, key: string) {
  await mkdir(evidence, { recursive: true });
  const host = surface(p, side),
    box = (await host.boundingBox())!;
  const clip = {
    x: Math.ceil(box.x),
    y: Math.ceil(box.y),
    width: Math.floor(box.width) - 2,
    height: Math.floor(box.height) - 2,
  };
  const changes = await p.locator(".ds-page").getAttribute("data-document-revision");
  const undo = await p.locator(".ds-page").getAttribute("data-undo-count");
  const geometry = await host
    .locator(".ds-object-hit")
    .evaluateAll((es) => es.map((e) => e.getAttribute("data-transform")));
  // At inspection zoom the garment image extends under the stationary tool rails.
  // Preserve their layout while exposing the complete native garment and artwork
  // for this pixel comparison; the Clip button's active/hover ink is editor chrome.
  const garmentOnly =
    screenshotStyle +
    ".ds-editing-rail,.ds-canvas-controls,.ds-workspace-actions,.ds-tool-tooltip{visibility:hidden!important}";
  const shot = async (label: string, hidden = false) => {
    await p.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    const png = await p.screenshot({
      clip,
      scale: "device",
      style: garmentOnly + (hidden ? ".ds-artwork-render{visibility:hidden!important}" : ""),
    });
    await writeFile(evidence + "/" + key + "-" + label + ".png", png);
    return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  };
  const base = await shot("garment", true),
    on = await shot("clipped");
  await toggleStudioSetting(p, "clip");
  const off = await shot("unclipped");
  await toggleStudioSetting(p, "clip");
  expect((await shot("restored")).data.equals(on.data)).toBe(true);
  expect(on.info).toEqual(off.info);
  expect(base.info).toEqual(on.info);
  expect(
    await host
      .locator(".ds-object-hit")
      .evaluateAll((es) => es.map((e) => e.getAttribute("data-transform"))),
  ).toEqual(geometry);
  await expect(p.locator(".ds-page")).toHaveAttribute("data-document-revision", changes!);
  await expect(p.locator(".ds-page")).toHaveAttribute("data-undo-count", undo!);
  const original = await sharp(
    "public/images/design-studio/hoodies/vector/ONYX-Hoodie-" +
      (side === "front" ? "Front" : "Back") +
      ".svg",
  )
    .extractChannel("alpha")
    .raw()
    .toBuffer();
  const { width, height } = on.info,
    stats = {
      interior: 0,
      exterior: 0,
      opening: 0,
      peakInteriorError: 0,
      peakExteriorError: 0,
      peakOpeningError: 0,
    };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dx = Math.floor(
        ((clip.x + ((x + 0.5) * clip.width) / width - box.x) * 1774) / box.width,
      );
      const dy = Math.floor(
        ((clip.y + ((y + 0.5) * clip.height) / height - box.y) * 887) / box.height,
      );
      if (dx < 9 || dy < 9 || dx > 1764 || dy > 877) continue;
      const i = 3 * (y * width + x);
      const delta = (a: Buffer, b: Buffer) =>
        Math.max(...[0, 1, 2].map((c) => Math.abs(a[i + c]! - b[i + c]!)));
      if (delta(off.data, base.data) < 28) continue;
      const neighbors = [-8, 0, 8].flatMap((v) =>
        [-8, 0, 8].map((u) => original[(dy + v) * 1774 + dx + u]!),
      );
      // Independent physical landmarks in the source image. Leave the curved collar boundary
      // out of the interior sample; its antialiasing is checked in native-mask unit tests.
      const opening = side === "front" && dx > 838 && dx < 937 && dy > 65 && dy < 150;
      const outerFabric =
        side === "back" ||
        dy > 225 ||
        dx < 703 ||
        dx > 1070 ||
        (dy > 14 && dy < 20 && dx > 807 && dx < 967);
      if (opening) {
        stats.opening++;
        stats.peakOpeningError = Math.max(stats.peakOpeningError, delta(on.data, base.data));
      } else if (Math.max(...neighbors) < 8) {
        stats.exterior++;
        stats.peakExteriorError = Math.max(stats.peakExteriorError, delta(on.data, base.data));
      } else if (outerFabric && Math.min(...neighbors) > 245) {
        stats.interior++;
        stats.peakInteriorError = Math.max(stats.peakInteriorError, delta(on.data, off.data));
      }
    }
  await writeFile(
    evidence + "/" + key + ".json",
    JSON.stringify({ box, clip, width, height, stats }, null, 2),
  );
  expect(stats.interior).toBeGreaterThan(350);
  expect(stats.exterior).toBeGreaterThan(180);
  if (side === "front") expect(stats.opening).toBeGreaterThan(30);
  expect(stats.peakInteriorError).toBeLessThanOrEqual(2);
  expect(stats.peakExteriorError).toBeLessThanOrEqual(2);
  expect(stats.peakOpeningError).toBeLessThanOrEqual(2);
}
const pattern = (format: "png" | "webp" | "jpeg") => {
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><defs><pattern id="c" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#18ccbb"/><rect width="3.5" height="3.5" fill="#004273"/><rect x="3.5" y="3.5" width="3.5" height="3.5" fill="#004273"/></pattern><linearGradient id="g"><stop stop-color="#1d75ff" stop-opacity="0"/><stop offset="1" stop-color="#1d75ff"/></linearGradient></defs><path d="M0 0h80v60H0z" fill="url(#c)"/><path d="M90 40V8h37v8h-20v24z" fill="#f90"/><path d="M0 60h160v60H0z" fill="url(#g)"/><path d="M0 113L138 3" stroke="white" stroke-width="1"/><text x="92" y="93" font-family="sans-serif" font-size="22">12</text></svg>',
  );
  return sharp(svg).toFormat(format).toBuffer();
};
for (const dpr of [1, 2, 3])
  test.describe("final artwork composite at DPR " + dpr, () => {
    test.use({ deviceScaleFactor: dpr, viewport: { width: 1440, height: 900 } });
    test("hood exclusion, original texture, separate layers and local image alpha", async ({
      page,
    }) => {
      const side = dpr === 2 ? "back" : "front";
      await mounted(page, side);
      await openTool(page, "upload");
      const format = (["png", "jpeg", "webp"] as const)[dpr - 1]!;
      await page.locator(".ds-upload-library:visible input[type=file]").setInputFiles({
        name: "pattern." + format,
        mimeType: "image/" + format,
        buffer: await pattern(format),
      });
      await page.locator(".ds-image-preview:modal .ds-part-field select:visible").selectOption("");
      await page.locator(".ds-image-preview:modal .ds-preview-add").click();
      await editSelection(page);
      await spin(page, copy.editor.width, 640);
      await page.getByRole("button", { name: copy.elementPanel.proportional, exact: true }).click();
      await spin(page, copy.editor.height, 445);
      await spin(page, copy.editor.centerY, 207);
      await spin(page, copy.editor.rotationDeg, 18);
      for (const name of [copy.elementPanel.flipX, copy.elementPanel.flipY])
        await page.getByRole("button", { name, exact: true }).click();
      await spin(page, copy.elementPanel.opacity, 62);
      const hit = surface(page, side).locator(".ds-object-hit");
      await expect(hit).toHaveCount(2);
      if (dpr === 1) {
        await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
        const photo = page.locator(
          '.ds-garments [data-side="front"] img[data-resolution="original"]',
        );
        await expect(photo).toBeVisible();
        await photo.evaluate((image: HTMLImageElement) => image.decode());
      }
      if (dpr === 3) await setStudioView(page, "both");
      await frames(page, side, "dpr-" + dpr + "-" + side);
      if (side === "front") {
        const hits = await surface(page, side).evaluate((g) => {
          const b = g.getBoundingClientRect(),
            isHit = (y: number) =>
              Boolean(
                document
                  .elementFromPoint(b.x + b.width / 2, b.y + (b.height * y) / 887)
                  ?.closest(".ds-object-hit"),
              );
          return [isHit(92), isHit(310)];
        });
        expect(hits).toEqual([false, true]);
      }
    });
  });
test("registered exterior paint survives vertical gutters, diagonal panning and Fit on all views", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mounted(page, "front");
  await spin(page, copy.editor.width, 1470);
  await spin(page, copy.editor.centerY, 445);
  await setStudioView(page, "back");
  await openTool(page, "artwork");
  await page.locator(".ds-artwork").first().click();
  await page.locator(".ds-placement .ds-part-field select:visible").selectOption("");
  await page
    .locator(".ds-properties")
    .getByRole("button", { name: copy.properties.add, exact: true })
    .click();
  await editSelection(page);
  await spin(page, copy.editor.width, 1470);
  const viewport = page.locator(".ds-viewport"),
    hand = page.locator(".ds-hand");
  const snap = async (hidden = false) => {
    await page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    const shot = await page.screenshot({
      scale: "css",
      style: screenshotStyle + (hidden ? ".ds-artwork-render{visibility:hidden!important}" : ""),
    });
    return sharp(shot).removeAlpha().raw().toBuffer();
  };
  const report = [];
  for (const [view, side, dx, dy] of [
    [0, "front", 0, -455],
    [1, "back", 0, 455],
    [2, "front", -160, -455],
    [2, "back", 130, 455],
    [0, "front", 310, 0],
  ] as const) {
    await setStudioView(page, (["front", "back", "both"] as const)[view]!);
    await page.locator(".ds-fit").click();
    if ((await hand.getAttribute("aria-pressed")) !== "true") await hand.click();
    const v = (await viewport.boundingBox())!,
      x = Math.round(v.x + 0.5 * v.width),
      y = Math.round(v.y + (dy < 0 ? 0.86 : 0.16) * v.height);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 9 });
    await page.mouse.up();
    const host = surface(page, side),
      b = (await host.boundingBox())!,
      c = (await host.locator("canvas").boundingBox())!;
    expect(c.y).toBeCloseTo(0, 0);
    expect(c.height).toBeCloseTo(900, 0);
    const rawCoverage = () =>
      host.evaluate((el) => {
        const box = el.getBoundingClientRect(),
          canvas = el.querySelector("canvas")!,
          cb = canvas.getBoundingClientRect();
        const device = canvas
          .getContext("2d")!
          .getImageData(0, 0, canvas.width, canvas.height).data;
        let measured = 0,
          maxError = 0;
        for (let y = 300; y <= 760; y += 8)
          for (let x = 650; x <= 1110; x += 8) {
            const sx = box.x + (x / 1774) * box.width,
              sy = box.y + (y / 887) * box.height;
            if (sx < 2 || sx >= innerWidth - 2 || sy < 2 || sy >= innerHeight - 2) continue;
            const ix = Math.floor(((sx - cb.x) * canvas.width) / cb.width),
              iy = Math.floor(((sy - cb.y) * canvas.height) / cb.height);
            if (ix < 0 || iy < 0 || ix >= canvas.width || iy >= canvas.height)
              throw new Error("Visible garment sample outside backing store");
            const i = 4 * (iy * canvas.width + ix);
            maxError = Math.max(
              maxError,
              ...[241, 41, 170, 255].map((expected, k) => Math.abs(device[i + k]! - expected)),
            );
            measured++;
          }
        return { measured, maxError };
      });
    const rawOn = await rawCoverage();
    const base = await snap(true),
      on = await snap();
    await toggleStudioSetting(page, "clip");
    const off = await snap();
    const rawOff = await rawCoverage();
    expect(rawOn.measured).toBeGreaterThan(100);
    expect(rawOn.maxError).toBe(0);
    expect(rawOff).toEqual(rawOn);
    await toggleStudioSetting(page, "clip");
    // Pointer focus and control glyphs can change while toggling. Compare actual garment
    // pixels, including the visible margins between controls and translucent panels.
    const controls = await page
      .locator(
        ".ds-page button:not(.ds-object-hit,.ds-seam-hit,.ds-transform-handle), .ds-page input, .ds-page [role=tooltip], .ds-camera-controls, .ds-canvas-tools, .ds-workspace-actions, .ds-history, .ds-command-bank, .ds-panel-host",
      )
      .evaluateAll((els) =>
        els
          .map((e) => e.getBoundingClientRect())
          .filter((b) => b.width && b.height)
          .map((b) => ({ l: b.left - 2, r: b.right + 2, t: b.top - 2, b: b.bottom + 2 })),
      );
    let count = 0,
      outside = 0,
      max = 0;
    let peak = { x: 0, y: 0, element: "" };
    for (
      let py = Math.max(1, Math.ceil(b.y + b.height * 0.31));
      py < Math.min(899, b.y + b.height * 0.88);
      py += 2
    )
      for (
        let px = Math.max(1, Math.ceil(b.x + b.width * 0.36));
        px < Math.min(1439, b.x + b.width * 0.64);
        px += 2
      ) {
        if (controls.some((c) => px >= c.l && px <= c.r && py >= c.t && py <= c.b)) continue;
        const i = 3 * (py * 1440 + px);
        if (Math.abs(on[i]! - base[i]!) < 32) continue;
        count++;
        const beyond = dy < 0 ? py < v.y : dy > 0 ? py > v.y + v.height : px > v.x + v.width;
        if (beyond) outside++;
        const error = Math.max(...[0, 1, 2].map((k) => Math.abs(on[i + k]! - off[i + k]!)));
        if (error > max) {
          max = error;
          peak = { x: px, y: py, element: "" };
        }
      }
    peak.element = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest("button")?.outerHTML.slice(0, 150) ??
        String(document.elementFromPoint(x, y)?.className),
      peak,
    );
    report.push({ view, side, dx, dy, count, outside, max, peak, rawOn });
    await mkdir(evidence, { recursive: true });
    await writeFile(evidence + "/panning.json", JSON.stringify(report, null, 2));
    expect(count).toBeGreaterThan(90);
    expect(outside).toBeGreaterThan(8);
    expect(max).toBeLessThanOrEqual(2);
  }
  await page.locator(".ds-fit").click();
  await expect(viewport).toHaveAttribute("data-pan-y", "0");
  await page.locator("#ds-fullscreen").click();
  await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
  const b = (await surface(page, "front").locator("canvas").boundingBox())!;
  expect(b.y).toBeCloseTo(0, 0);
  expect(b.height).toBeCloseTo(900, 0);
  await page.keyboard.press("Escape");
});
test("a wrapped Back hem retains its Front exterior hood pixels and yields its inner opening", async ({
  page,
}) => {
  await mounted(page, "back");
  await spin(page, copy.editor.width, 320);
  await spin(page, copy.editor.centerY, 857);
  await page.getByRole("checkbox", { name: copy.seams.toggle, exact: true }).check();
  await setStudioView(page, "both");
  await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
  const front = surface(page, "front");
  await expect(front.locator("[data-seam-source]")).toHaveAttribute("data-seam-edges", /bottom/);
  const sourceObjects = surface(page, "back").locator(".ds-object-hit");
  await expect(sourceObjects).toHaveCount(1);
  await expect(front.locator(".ds-object-hit")).toHaveCount(0);
  const b = (await front.boundingBox())!;
  const region = {
    x: Math.round(b.x + b.width * 0.5),
    y: Math.round(b.y + b.height * 0.008),
    width: Math.floor(b.width * 0.03),
    height: Math.floor(b.height * 0.11),
  };
  async function probe(hidden = false) {
    const shot = await page.screenshot({
      scale: "css",
      clip: region,
      style: screenshotStyle + (hidden ? ".ds-artwork-render{visibility:hidden!important}" : ""),
    });
    const rgb = await sharp(shot).removeAlpha().raw().toBuffer();
    return [18, 58].map((dy) => {
      const y = Math.floor(b.y + (b.height * dy) / 887) - region.y;
      const i = 3 * (y * region.width + Math.floor(region.width * 0.48));
      return [...rgb.subarray(i, i + 3)];
    });
  }
  const base = await probe(true);
  const on = await probe();
  await toggleStudioSetting(page, "clip");
  const off = await probe();
  expect(off[0]![0]).toBeGreaterThan(190);
  expect(off[1]![0]).toBeGreaterThan(190);
  expect(on[0]).toEqual(off[0]);
  expect(on[1]).toEqual(base[1]);
});

// The narrow outline needs a 3 × 3 solid backing-pixel interior at the fitted
// Both view. Keep the viewport and zoom fixed while doubling its sample density.
const it = test.extend({ deviceScaleFactor: 2 });
it("shaped text, its outline and its shadow keep their registered pixels on the hood and linked flank", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/design-studio");
  await setStudioView(page, "front");
  await openTool(page, "text");
  const lib = page.locator(".ds-text-library:visible");
  const inspector = page.locator(".ds-properties:visible");
  const labels = copy.textTools;
  async function addText() {
    await lib.locator("textarea").fill("MMM\nMMM");
    await page.locator(".ds-text-library:visible .ds-part-field select:visible").selectOption("");
    await lib.locator(".ds-text-add").click();
    await editSelection(page);
    const ink = async (name: string, value: string) => {
      const field = inspector.getByRole("textbox", { name: name + " · HEX", exact: true });
      await field.fill(value);
      await field.press("Enter");
    };
    await spin(page, labels.size, 145);
    const details = inspector.locator(".ds-type-details");
    if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
    await ink(labels.ink, "#ec315a");
    await inspector.getByRole("checkbox", { name: labels.stroke, exact: true }).check();
    await ink(labels.strokeColor, "#12eafd");
    await spin(page, labels.strokeWidth, 12);
    await inspector.getByRole("checkbox", { name: labels.shadow, exact: true }).check();
    await ink(labels.shadowColor, "#e8ee09");
    await spin(page, labels.shadowOpacity, 1);
    await spin(page, labels.offsetX, 24);
    await spin(page, labels.offsetY, 18);
    await spin(page, labels.blur, 2);
  }
  async function setFlankText() {
    await spin(page, labels.strokeWidth, 24);
    await spin(page, labels.offsetX, 46);
    await spin(page, labels.offsetY, 36);
    await spin(page, labels.blur, 0);
    await spin(page, copy.editor.width, 380);
  }
  await addText();
  await spin(page, copy.editor.centerX, 887);
  await spin(page, copy.editor.centerY, 170);
  await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).click();
  // Wait for the registered original before sampling each backdrop.
  const originalHood = page.locator(
    '.ds-garments [data-side="front"] img[data-resolution="original"]',
  );
  await expect(originalHood).toBeVisible();
  await originalHood.evaluate((img: HTMLImageElement) => img.decode());
  await frames(page, "front", "text-hood");
  const count = async (bytes: Buffer) => {
    const data = await sharp(bytes).removeAlpha().raw().toBuffer();
    const stats = { fill: 0, stroke: 0, shadow: 0 };
    for (let i = 0; i < data.length; i += 3) {
      const r = data[i]!,
        g = data[i + 1]!,
        b = data[i + 2]!;
      if (r > 150 && r > g * 2 && b < 150) stats.fill++;
      if (g > 140 && b > 150 && r < 70) stats.stroke++;
      if (r > 150 && g > 150 && b < 65) stats.shadow++;
    }
    return stats;
  };
  const counts = await count(await surface(page, "front").screenshot({ style: screenshotStyle }));
  for (const n of Object.values(counts)) expect(n).toBeGreaterThan(35);
  // Span the photographed torso edge. Some deep overflow also approaches the
  // sleeve and the hem, which have their own physical correspondences.
  await setFlankText();
  await spin(page, copy.editor.centerX, 580);
  await spin(page, copy.editor.centerY, 704);
  await inspector.getByRole("checkbox", { name: copy.seams.toggle, exact: true }).check();
  await setStudioView(page, "both");
  // Enlarge the two independently rasterized faces before comparing individual
  // opaque ink interiors. All source and target positions stay in native units.
  const zoomIn = page.getByRole("button", { name: copy.workspace.zoomIn, exact: true });
  for (let step = 0; step < 3; step++) await zoomIn.click();
  const back = surface(page, "back");
  await expect(back.locator("[data-seam-source]")).toHaveAttribute("data-seam-edges", /left/);
  const linked = await back.screenshot({ style: screenshotStyle });
  const linkCounts = await count(linked);
  for (const n of Object.values(linkCounts)) expect(n).toBeGreaterThan(12);
  const dir = "public/images/design-studio/hoodies/hoodie-black-";
  const alphas = await Promise.all(
    ["front", "back"].map((side) =>
      sharp(dir + side + ".png")
        .extractChannel("alpha")
        .raw()
        .toBuffer(),
    ),
  );
  // V4 was registered to these original photo alpha edges. Its chart transforms
  // carry across to the vector cut, independently checked against all 12 contacts.
  // The previous scanline test kept Y constant even when the paired flank
  // slopes differed, which described a shear instead of the current registration.
  const seam = (mask: Buffer, y: number, sign: number) => {
    let x = 887;
    while (mask[y * 1774 + x]! >= 128) x += sign;
    return sign < 0 ? x + 1 : x;
  };
  const sourcePivot = seam(alphas[0]!, 650, -1),
    targetPivot = seam(alphas[1]!, 650, 1);
  const angle =
    Math.atan2(758 - 520, seam(alphas[1]!, 758, 1) - seam(alphas[1]!, 520, 1)) -
    Math.atan2(768 - 515, seam(alphas[0]!, 768, -1) - seam(alphas[0]!, 515, -1));
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const torsoTarget = (x: number, y: number) => ({
    x: targetPivot + c * (x - sourcePivot) - s * (y - 650),
    y: 650 + s * (x - sourcePivot) + c * (y - 650),
  });
  // Classify probes from the two original photographs, independently of the
  // editor's contact mesh. In the underarm gap the sleeve can be nearer than
  // the torso even when the same scanline exits the torso first.
  function contours(mask: Buffer, sign: number) {
    type Pixel = [number, number];
    const flank: Pixel[] = [],
      other: Pixel[] = [];
    const opaque = (x: number, y: number) => (mask[y * 1774 + x] ?? 0) >= 128;
    for (let y = 1; y < 886; y++) {
      const edge = seam(mask, y, sign);
      for (let x = sign < 0 ? 1 : 888; x < (sign < 0 ? 887 : 1773); x++) {
        if (!opaque(x, y)) continue;
        if (opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1)) continue;
        (y >= 500 && y <= 865 && Math.abs(x - edge) <= 2 ? flank : other).push([x, y]);
      }
    }
    return (x: number, y: number) => {
      const nearest = (points: Pixel[]) => {
        let squared = Infinity;
        for (const [px, py] of points) squared = Math.min(squared, (px - x) ** 2 + (py - y) ** 2);
        return Math.sqrt(squared);
      };
      // Keep the full unambiguous flank. An 8-unit contact sampling interval
      // plus two silhouette texels covers the measured registration uncertainty.
      return nearest(flank) + 10 < nearest(other);
    };
  }
  const frontFlank = contours(alphas[0]!, -1),
    backFlank = contours(alphas[1]!, 1);
  const probes: { x: number; y: number; target: { x: number; y: number } }[] = [];
  for (let y = 570; y < 815; y += 3) {
    const edge = seam(alphas[0]!, y, -1);
    for (let distance = 10; distance <= 100; distance += 3) {
      const x = edge - distance;
      const target = torsoTarget(x, y);
      if (
        alphas[0]![y * 1774 + x]! > 8 ||
        alphas[1]![Math.round(target.y) * 1774 + Math.round(target.x)]! < 245 ||
        !frontFlank(x, y) ||
        !backFlank(target.x, target.y)
      )
        continue;
      probes.push({ x, y, target });
    }
  }
  const flankProbeCount = probes.length;
  // This particular red glyph sample is 77.79 native units from the sleeve
  // and 79.00 from the body. Trace the lower opaque sleeve at 8-pixel column
  // intervals from armpit to cuff: x=575..75 on Front, 1193..1686 on Back.
  // The mid-arclength origins and 18%-82% tangents of those photographed
  // curves pair (502,591) with (1324.33,471.45) on the opposite sleeve.
  probes.push(
    { x: 502, y: 591, target: { x: 1324.33, y: 471.45 } },
    { x: 502, y: 591, target: torsoTarget(502, 591) },
  );
  async function sample(side: "front" | "back") {
    return surface(page, side).evaluate(
      async (el, { probes, source }) => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const host = el.getBoundingClientRect(),
          c = el.querySelector("canvas")!,
          cb = c.getBoundingClientRect(),
          rgba = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        function read(x: number, y: number, dx = 0, dy = 0) {
          const cx =
              Math.floor(((host.x + (host.width * x) / 1774 - cb.x) * c.width) / cb.width) + dx,
            cy =
              Math.floor(((host.y + (host.height * y) / 887 - cb.y) * c.height) / cb.height) + dy;
          const index = cy * c.width + cx;
          return { index, rgba: [...rgba.slice(4 * index, 4 * index + 4)] };
        }
        // Work in backing pixels for the solid-interior stencil. Three native
        // units can land on the very same screen texel on a fitted Both view.
        return {
          grid: {
            backingWidth: c.width,
            backingHeight: c.height,
            canvasWidth: cb.width,
            canvasHeight: cb.height,
            hostWidth: host.width,
            hostHeight: host.height,
            offsetX: host.x - cb.x,
            offsetY: host.y - cb.y,
          },
          pixels: probes.map((p) =>
            source
              ? [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => read(p.x, p.y, dx, dy)))
              : [read(p.target.x, p.target.y)],
          ),
        };
      },
      { probes, source: side === "front" },
    );
  }
  const { grid: wrappedGrid, pixels: targetPixels } = await sample("back");
  await inspector.getByRole("checkbox", { name: copy.seams.toggle, exact: true }).uncheck();
  await toggleStudioSetting(page, "clip");
  await expect(back.locator("[data-seam-source]")).toHaveCount(0);
  const { pixels: originalPixels } = await sample("front");
  // Place the same text natively on the receiving face with the measured photo
  // transform. A rotated glyph is rasterized on a different pixel lattice than
  // the source glyph. This reference matches the receiving angle and sampling
  // grid without using the wrap mapper or any of its clips.
  await openTool(page, "text");
  await lib
    .getByRole("button", { name: `${copy.workspace.back} · ${labels.target}`, exact: true })
    .click();
  await addText();
  await setFlankText();
  const receiverCenter = torsoTarget(580, 704);
  await spin(page, copy.editor.centerX, receiverCenter.x);
  await spin(page, copy.editor.centerY, receiverCenter.y);
  await spin(page, copy.editor.rotationDeg, (angle * 180) / Math.PI);
  await expect(back.locator(".ds-object-hit")).toHaveCount(1);
  await expect(back.locator("[data-seam-source]")).toHaveCount(0);
  const { grid: receiverGrid, pixels: receiverPixels } = await sample("back");
  expect(receiverGrid).toEqual(wrappedGrid);
  const checked = [0, 0, 0];
  const compared = [0, 0, 0];
  const uniqueSource = new Set<number>();
  const uniqueReceiver = new Set<number>();
  let peakReceiverError = 0;
  const palette = [
    [236, 49, 90, 255],
    [18, 234, 253, 255],
    [232, 238, 9, 255],
  ];
  const pixelError = (expected: number[], actual: number[]) =>
    Math.max(...expected.map((color, c) => Math.abs(color - actual[c]!)));
  for (const pixel of originalPixels[flankProbeCount]!) expect(pixel.rgba).toEqual(palette[0]);
  expect(targetPixels[flankProbeCount]![0]!.rgba, "Inner sleeve keeps the original ink").toEqual(
    palette[0],
  );
  expect(
    targetPixels[flankProbeCount + 1]![0]!.rgba[3],
    "The torso cannot duplicate that ink",
  ).toBe(0);
  for (const [k, ink] of palette.entries())
    for (const [i, area] of originalPixels.slice(0, flankProbeCount).entries()) {
      if (area.some(({ rgba }) => pixelError(ink, rgba) > 4)) continue;
      const { index: receiverIndex, rgba: expected } = receiverPixels[i]![0]!;
      const actual = targetPixels[i]![0]!.rgba;
      expect(expected[3], "Native receiving reference retains the ink").toBeGreaterThan(0);
      expect(actual[3], "Wrapped receiving paint retains the ink").toBeGreaterThan(0);
      const pigmentErrors = palette.map((color) => pixelError(color.slice(0, 3), expected));
      expect(pigmentErrors[k], "Native receiving reference retains the same ink color").toBe(
        Math.min(...pigmentErrors),
      );
      const receiverError = pixelError(expected, actual);
      peakReceiverError = Math.max(peakReceiverError, receiverError);
      expect(
        receiverError,
        "Independently paired native flank coordinate " + JSON.stringify(probes[i]),
      ).toBeLessThanOrEqual(8);
      // The unrotated source stencil can cover a solid color where the
      // rotated native receiver samples a glyph or shadow edge. Compare those
      // samples above, but use distinct solid pixels for the opacity floor.
      const sourceIndex = area[4]!.index;
      if (uniqueSource.has(sourceIndex) || uniqueReceiver.has(receiverIndex)) continue;
      uniqueSource.add(sourceIndex);
      uniqueReceiver.add(receiverIndex);
      compared[k]!++;
      if (expected[3]! >= 247) {
        expect(actual[3], "Wrapped opaque pigment retains opacity").toBeGreaterThanOrEqual(247);
        checked[k]!++;
      }
    }
  for (const [k, amount] of checked.entries()) {
    expect(
      amount,
      "Solid fill, stroke and shadow reference probes " + checked.join(","),
    ).toBeGreaterThan(40);
    expect(
      amount / compared[k]!,
      "Native receiver keeps at least 99% of probes opaque",
    ).toBeGreaterThanOrEqual(0.99);
  }
  await writeFile(evidence + "/text-linked.png", linked);
  await writeFile(
    evidence + "/text-effects.json",
    JSON.stringify(
      {
        native: counts,
        linked: linkCounts,
        independentFlankChecks: checked,
        independentFlankComparisons: compared,
        peakReceiverError,
      },
      null,
      2,
    ),
  );
});
