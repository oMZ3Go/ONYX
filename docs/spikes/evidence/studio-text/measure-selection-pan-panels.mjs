/* global HTMLCanvasElement, window, document, performance, requestAnimationFrame, console, process */
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const out = {
  browser: browser.version(),
  origin: process.env.ONYX_STUDIO_URL ?? "http://127.0.0.1:3111",
  dpr: 1,
  concurrentProductionRegression: process.env.ONYX_MEASUREMENT_WITH_REGRESSION === "1",
};
const summary = (values) => {
  const v = [...values].sort((a, b) => a - b);
  const n = (p) => v[Math.ceil(p * v.length) - 1];
  return { count: v.length, p50Ms: n(0.5), p95Ms: n(0.95), maxMs: v.at(-1), samplesMs: values };
};
async function mount(v, mobile = false) {
  const page = await browser.newPage({
    viewport: v,
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: 1,
  });
  await page.goto(out.origin + "/en/design-studio");
  await page.locator(".ds-viewport").waitFor();
  await page.evaluate(() => {
    let writes = 0;
    for (const property of ["width", "height"]) {
      const proto = HTMLCanvasElement.prototype,
        d = Object.getOwnPropertyDescriptor(proto, property);
      Object.defineProperty(proto, property, {
        ...d,
        set(n) {
          writes++;
          d.set.call(this, n);
        },
      });
    }
    window.workStats = () => {
      const surface = document.querySelector(".ds-garments .ds-editor-surface");
      return {
        writes,
        revision: +document.querySelector(".ds-page").dataset.documentRevision,
        selection: surface?.dataset.selected,
        transforms: [...surface.querySelectorAll(".ds-object-hit")].map((b) => b.dataset.transform),
        pan: ["panX", "panY"].map((k) => +document.querySelector(".ds-viewport").dataset[k]),
      };
    };
    window.arm = (type, select, attribute, value) => {
      window.completion = new Promise((resolve, reject) => {
        window.addEventListener(
          type,
          () => {
            const start = performance.now();
            const next = () => {
              const n = document.querySelector(select);
              if (n?.getAttribute(attribute) === String(value))
                resolve(Math.round((performance.now() - start) * 10) / 10);
              else if (performance.now() - start > 2500)
                reject(Error("Timed out on " + select + " " + attribute + "=" + value));
              else requestAnimationFrame(next);
            };
            requestAnimationFrame(next);
          },
          { capture: true, once: true },
        );
      });
    };
  });
  return page;
}
async function timed(page, params, fn) {
  await page.evaluate((a) => window.arm(...a), params);
  await fn();
  return page.evaluate(() => window.completion);
}
const surface = ".ds-garments .ds-editor-surface",
  pg = ".ds-page",
  view = ".ds-viewport";
try {
  const desktop = await mount({ width: 1440, height: 960 });
  await desktop
    .locator(".ds-view-control")
    .getByRole("button", { name: "Front", exact: true })
    .click();
  await desktop.locator(".ds-library-add").first().click();
  await desktop.locator("#ds-tool-text").click();
  await desktop.locator(".ds-text-library:visible textarea").fill("ONYX · مُحَمَّد ١٢٣");
  await desktop.locator(".ds-text-add:visible").click();
  const hits = desktop.locator(surface + " .ds-object-hit");
  await hits.nth(1).waitFor();
  const stats = () => desktop.evaluate(() => window.workStats());
  const ids = await hits.evaluateAll((bs) => bs.map((b) => b.dataset.objectId));
  const initial = await stats(),
    sel = [],
    rotate = [],
    pan = [];
  for (let i = 0; i < 24; i++) {
    const id = ids[i % 2];
    await hits.nth(i % 2).focus();
    sel.push(
      await timed(desktop, ["keydown", surface, "data-selected", id], () =>
        desktop.keyboard.press("Enter"),
      ),
    );
  }
  const afterSelection = await stats();
  assert.equal(afterSelection.revision, initial.revision);
  const angle = desktop.getByRole("spinbutton", { name: "Rotation °", exact: true });
  for (let i = 0; i < 16; i++) {
    await angle.fill(i % 2 ? "0" : "15");
    rotate.push(
      await timed(
        desktop,
        ["keydown", pg, "data-document-revision", initial.revision + i + 1],
        () => angle.press("Enter"),
      ),
    );
  }
  const afterRotate = await stats();
  assert.deepEqual(afterRotate.transforms, initial.transforms);
  const bounds = await desktop.locator(view).boundingBox();
  const origin = { x: Math.round(bounds.x + 14), y: Math.round(bounds.y + 60) };
  let maxPanError = 0,
    maxRegistrationError = 0;
  const startBounds = await desktop.locator(surface).boundingBox();
  await desktop.mouse.move(origin.x, origin.y);
  await desktop.mouse.down();
  for (let run = 0; run < 4; run++)
    for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1, 0]) {
      const dx = i * 6,
        dy = i * 3;
      pan.push(
        await timed(desktop, ["pointermove", view, "data-pan-x", initial.pan[0] + dx], () =>
          desktop.mouse.move(origin.x + dx, origin.y + dy),
        ),
      );
      const frame = await desktop.evaluate(() => {
        const v = document.querySelector(".ds-viewport").dataset,
          r = document.querySelector(".ds-garments .ds-editor-surface").getBoundingClientRect();
        return { x: +v.panX, y: +v.panY, left: r.left, top: r.top };
      });
      maxPanError = Math.max(
        maxPanError,
        Math.abs(frame.x - initial.pan[0] - dx),
        Math.abs(frame.y - initial.pan[1] - dy),
      );
      maxRegistrationError = Math.max(
        maxRegistrationError,
        Math.abs(frame.left - startBounds.x - dx),
        Math.abs(frame.top - startBounds.y - dy),
      );
    }
  await desktop.mouse.up();
  const afterPan = await stats();
  assert.equal(afterPan.revision, afterRotate.revision);
  assert.deepEqual(afterPan.pan, initial.pan);
  assert.equal(afterPan.selection, afterRotate.selection);
  out.desktop = {
    viewport: [1440, 960],
    selection: summary(sel),
    rotation: summary(rotate),
    pan: summary(pan),
    maxPanError,
    maxRegistrationError,
    revision: [initial.revision, afterSelection.revision, afterRotate.revision, afterPan.revision],
    backingDimensionWrites: [
      afterSelection.writes - initial.writes,
      afterRotate.writes - afterSelection.writes,
      afterPan.writes - afterRotate.writes,
    ],
    finalTransformsEqualInitial: true,
    selectionRetainedOnPan: true,
  };
  await desktop.close();
  const mobile = await mount({ width: 390, height: 844 }, true);
  await mobile.locator("#ds-toggle-library:visible").tap();
  await mobile.locator("#ds-tool-text").click();
  await mobile.locator(".ds-text-library:visible textarea").fill("ONYX · مُحَمَّد ١٢٣");
  await mobile.locator(".ds-text-add:visible").click();
  await mobile.locator(".ds-sheet-close:visible").tap();
  const initialMobile = await mobile.evaluate(() => window.workStats()),
    opening = [],
    closing = [];
  for (let i = 0; i < 12; i++) {
    const id = i % 2 ? "layers" : "library";
    opening.push(
      await timed(mobile, ["click", pg, "data-panel-open", true], () =>
        mobile.locator("#ds-toggle-" + id + ":visible").tap(),
      ),
    );
    await mobile.locator(".ds-panel-dialog:visible").waitFor();
    closing.push(
      await timed(mobile, ["click", pg, "data-panel-open", false], () =>
        mobile.locator(".ds-sheet-close:visible").tap(),
      ),
    );
  }
  const finalMobile = await mobile.evaluate(() => window.workStats());
  assert.equal(finalMobile.revision, initialMobile.revision);
  assert.equal(finalMobile.selection, initialMobile.selection);
  out.mobile = {
    viewport: [390, 844],
    open: summary(opening),
    close: summary(closing),
    revision: [initialMobile.revision, finalMobile.revision],
    backingDimensionWrites: finalMobile.writes - initialMobile.writes,
    selectionRetained: true,
  };
  const json = JSON.stringify(out, null, 2);
  if (process.argv[2]) await writeFile(process.argv[2], json + "\n");
  else console.log(json);
} finally {
  await browser.close();
}
