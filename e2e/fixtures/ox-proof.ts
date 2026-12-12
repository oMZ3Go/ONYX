import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { crc32 } from "node:zlib";
import sharp from "sharp";
import { expect, type Page } from "../browser-test";
import { projectCopy } from "../../src/modules/design-studio/projects/project-copy";
const copy = projectCopy.en;

// Independent reader for the documented STORE profile. Follow central-directory offsets,
// then read sizes and local headers using Node Buffer, without importing the ONYX codec.
export function unpack(bytes: Buffer) {
  const end = bytes.length - 22;
  expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
  let offset = bytes.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let n = 0; n < bytes.readUInt16LE(end + 10); n++) {
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    expect(bytes.readUInt16LE(offset + 10)).toBe(0);
    const size = bytes.readUInt32LE(offset + 24),
      local = bytes.readUInt32LE(offset + 42);
    const nameLen = bytes.readUInt16LE(offset + 28);
    const name = bytes.toString("utf8", offset + 46, offset + 46 + nameLen);
    expect(files.has(name)).toBe(false);
    expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const body = bytes.subarray(start, start + size);
    expect(crc32(body), name).toBe(bytes.readUInt32LE(offset + 16));
    files.set(name, body);
    offset += 46 + nameLen + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  expect(offset).toBe(end);
  const checksumPath = "integrity/checksums.json";
  const sums = JSON.parse(files.get(checksumPath)!.toString());
  expect(Object.keys(sums).sort()).toEqual(
    [...files.keys()].filter((p) => p !== checksumPath).sort(),
  );
  for (const [path, data] of files) {
    if (path !== checksumPath)
      expect(createHash("sha256").update(data).digest("hex"), path).toBe(sums[path]);
  }
  const manifest = JSON.parse(files.get("manifest.json")!.toString());
  expect(
    manifest.files.map((file: { path: string; bytes: number }) => [file.path, file.bytes]),
  ).toEqual(
    [...files.keys()]
      .filter((path) => path !== checksumPath && path !== "manifest.json")
      .sort()
      .map((path) => [path, files.get(path)!.length]),
  );
  return files;
}

export const raster = (png: Buffer) => sharp(png).ensureAlpha().raw().toBuffer();

export async function verifyPreview(files: Map<string, Buffer>, side: "front" | "back") {
  const [garment, artwork, preview] = await Promise.all([
    raster(
      files.get(`garment/base/${side}.png`) ??
        files.get(`garment/originals/hoodie-black-${side}.png`)!,
    ),
    raster(files.get(`artwork/${side}.png`)!),
    raster(files.get(`previews/${side}.png`)!),
  ]);
  expect([garment.length, artwork.length, preview.length]).toEqual(Array(3).fill(1774 * 887 * 4));
  // PNG stores straight RGBA8. Compare source-over and the decoded preview
  // in the same representable premultiplied RGBA8 space.
  let maxError = 0;
  let exactMismatches = 0;
  for (let i = 0; i < preview.length; i += 4) {
    const artAlpha = artwork[i + 3]!;
    const baseAlpha = garment[i + 3]!;
    const previewAlpha = preview[i + 3]!;
    if (artAlpha === 0 && baseAlpha === 0) {
      if (previewAlpha !== 0) exactMismatches++;
      continue;
    }
    if (artAlpha === 255 || (artAlpha === 0 && baseAlpha === 255)) {
      const source = artAlpha === 255 ? artwork : garment;
      for (let c = 0; c < 4; c++) {
        if (preview[i + c] !== source[i + c]) exactMismatches++;
      }
      continue;
    }
    const a = artAlpha / 255;
    const b = (baseAlpha / 255) * (1 - a);
    maxError = Math.max(maxError, Math.abs((a + b) * 255 - previewAlpha));
    for (let c = 0; c < 3; c++) {
      const expected = Math.round(a * artwork[i + c]! + b * garment[i + c]!);
      const actual = Math.round((previewAlpha * preview[i + c]!) / 255);
      maxError = Math.max(maxError, Math.abs(expected - actual));
    }
  }
  expect(exactMismatches, `${side} transparent and opaque reference pixels`).toBe(0);
  expect(
    maxError,
    `${side} preview reconstructed from separate registered assets`,
  ).toBeLessThanOrEqual(2);
}

export async function savedArea(page: Page) {
  const toggle = page.locator("#ds-tool-saved");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  return page.locator(".ds-project-library:visible");
}
export async function namedSave(page: Page, name: string) {
  await page.locator(".ds-save").click();
  const dialog = page.locator(".ds-project-dialog:modal");
  await dialog.getByRole("textbox").fill(name);
  await dialog.getByRole("button", { name: copy.save, exact: true }).click();
  await expect(page.locator(".ds-save-status")).toHaveText("Saved", { timeout: 30000 });
}
export async function exportFile(page: Page, path: string) {
  const download = page.waitForEvent("download", { timeout: 90000 });
  await (
    await savedArea(page)
  )
    .getByRole("button", { name: copy.export, exact: true })
    .first()
    .click();
  await (await download).saveAs(path);
  return unpack(await readFile(path));
}
