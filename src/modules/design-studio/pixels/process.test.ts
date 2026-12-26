import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detectGrid, detectInk } from "./mask";
import { encodeMaster, decodePng, type Raster } from "./png";
import { changed, initial, neutral, processImage } from "./process";

function chart(width: number, height: number, at: (x: number, y: number) => number[]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set(at(x, y), 4 * (x + y * width));
  return { data, width, height };
}
const gray = (v: number) => [v, v, v, 255];
const pixel = (p: Raster, x: number, y: number) =>
  Array.from(p.data.slice((x + p.width * y) * 4, (x + p.width * y) * 4 + 4));
const key = { color: "#ffffff", tolerance: 2, softness: 5, spill: 10, x: 0, y: 0, connected: true };
const ink = chart(41, 41, (x, y) =>
  x === 20 && y === 20 ? [0, 0, 0, 0] : x % 10 === 5 ? gray(0) : gray(255),
);
describe("upright sRGB masters", () => {
  it("encodes the entire straight ramp including RGB under zero and very low alpha", async () => {
    const ramp = chart(256, 64, (x, y) => [255 - x, y * 4, x ^ y, x]);
    const raw = await (await encodeMaster(ramp)).arrayBuffer();
    const bytes = Buffer.from(raw);
    expect(bytes[25]).toBe(6);
    expect(bytes[24]).toBe(8);
    expect(bytes.indexOf("sRGB")).toBe(37);
    expect(bytes.includes("iCCP")).toBe(false);
    expect(bytes.includes("pHYs")).toBe(false);
    const external = await sharp(bytes).raw().toBuffer();
    expect(external.equals(Buffer.from(ramp.data))).toBe(true);
    expect((await decodePng(raw, true))?.data).toEqual(ramp.data);
    bytes[70] = bytes[70]! ^ 2;
    await expect(decodePng(raw, true)).rejects.toThrow();
  });
  it("accepts generic RGBA originals but refuses to trust them as masters", async () => {
    const buffer = await sharp(ink.data, { raw: { width: 41, height: 41, channels: 4 } })
      .png({ adaptiveFiltering: true })
      .toBuffer();
    const raw = Uint8Array.from(buffer).buffer;
    expect((await decodePng(raw, false))?.data).toEqual(ink.data);
    await expect(decodePng(raw, true)).rejects.toThrow();
  });
  it("keeps all controls neutral and rotates colors predictably on successive revisions", () => {
    expect(changed(initial)).toBe(false);
    const first = chart(1, 1, () => [13, 47, 194, 3]);
    const hue = { ...initial, adjust: { ...neutral, hue: 120 } };
    const second = processImage(first, hue);
    expect(pixel(second, 0, 0)).toEqual([194, 13, 47, 3]);
    expect(pixel(processImage(second, hue), 0, 0)).toEqual([47, 194, 13, 3]);
    expect(
      pixel(processImage(first, { ...initial, adjust: { ...neutral, invert: 100 } }), 0, 0),
    ).toEqual([242, 208, 61, 3]);
    expect(pixel(first, 0, 0)).toEqual([13, 47, 194, 3]);
  });
  it("preserves hue across transparent edges under Gaussian blur and sharpening", () => {
    const source = chart(21, 21, (x) => (x === 10 ? [245, 127, 99, 255] : [0, 255, 255, 0]));
    const blur = processImage(source, {
      ...initial,
      adjust: { ...neutral, blur: 2, sharpness: 100 },
    });
    for (let i = 0; i < 21; i++) {
      const p = pixel(blur, i, 10);
      if (p[3]) expect(p.slice(0, 3)).toEqual([245, 127, 99]);
    }
    expect(pixel(blur, 10, 10)[3]).toBeGreaterThan(pixel(blur, 9, 10)[3]!);
  });
  it("floods from the actual chosen region only and respects narrow letter strokes", () => {
    const local = processImage(ink, { ...initial, key });
    expect(pixel(local, 2, 2)[3]).toBe(0);
    expect(pixel(local, 7, 2)[3]).toBe(255);
    const all = processImage(ink, { ...initial, key: { ...key, connected: false } });
    expect(pixel(all, 7, 2)[3]).toBe(0);
    expect(pixel(all, 5, 2)).toEqual(gray(0));
  });
  it("feathers real counters independently of the untrimmed rectangular image", () => {
    const shape = processImage(ink, { ...initial, fade: 5, contour: true });
    const rect = processImage(ink, { ...initial, fade: 5 });
    expect(pixel(shape, 20, 20)[3]).toBe(0);
    expect(pixel(shape, 21, 20)[3]).toBeLessThan(80);
    expect(pixel(rect, 21, 20)[3]).toBe(255);
    expect(pixel(shape, 32, 12)).toEqual(gray(255));
    expect(pixel(rect, 0, 15)[3]).toBeLessThan(32);
  });
  it("restores from input with session undo and does not invent pixels in holes", () => {
    const stroke = {
      diameter: 6,
      softness: 30,
      restore: false,
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    };
    const restore = { ...stroke, restore: true };
    const result = processImage(ink, { ...initial, strokes: [stroke, restore] });
    expect(pixel(processImage(ink, { ...initial, strokes: [stroke] }), 5, 20)[3]).toBe(0);
    expect(pixel(result, 20, 20)[3]).toBe(0);
    expect(pixel(result, 5, 20)).toEqual(gray(0));
  });
  it.each([18, 241])("extracts white ink and subpixel coverage from solid %i", (paper) => {
    const source = chart(80, 80, (x, y) =>
      gray(x > 6 && x < 70 && y > 5 && y < 70 ? (x === 7 ? (255 + paper) / 2 : 255) : paper),
    );
    const flat = detectInk(source)!;
    expect(flat).toBeTruthy();
    const image = processImage(source, { ...initial, flat });
    expect(pixel(image, 5, 14)[3]).toEqual(0);
    expect(pixel(image, 7, 14).slice(0, 3)).toEqual([255, 255, 255]);
    expect(pixel(image, 7, 14)[3]).toBeCloseTo(128, -1);
    expect(pixel(image, 50, 12)).toEqual(gray(255));
  });
  it("treats a model as coverage only, preserving original samples and existing alpha", () => {
    const input = chart(8, 8, () => [56, 89, 13, 80]);
    const result = processImage(input, { ...initial, subject: true }, 1, {
      size: 1,
      values: Float32Array.of(0.25),
      guide: input.data,
    });
    expect(pixel(result, 4, 4)).toEqual([56, 89, 13, 20]);
  });
  const tile = (x: number, y: number) =>
    gray((Math.floor(x / 16) + Math.floor(y / 16)) % 2 ? 250 : 192);
  const opaque = chart(192, 144, (x, y) =>
    x > 50 && x < 142 && y > 45 && y < 100 ? gray(x > 80 && x < 102 ? 250 : 12) : tile(x, y),
  );
  it("rejects real transparency, intentional checker panels, wallpaper and stripes", () => {
    expect(detectGrid(chart(192, 144, tile))).toBeNull();
    expect(
      detectGrid(chart(192, 144, (x, y) => (x > 16 && y > 16 ? tile(x, y) : gray(12)))),
    ).toBeNull();
    expect(detectGrid(chart(192, 144, (x) => tile(x, 0)))).toBeNull();
    expect(detectGrid(chart(192, 144, () => [0, 0, 0, 0]))).toBeNull();
  });
  it.each(["raw", "jpeg", "webp"] as const)(
    "isolates only the border-connected %s checker background",
    async (fmt) => {
      let image = opaque;
      if (fmt !== "raw") {
        const compressed = await sharp(opaque.data, {
          raw: { width: 192, height: 144, channels: 4 },
        })
          .toFormat(fmt, { quality: 39 })
          .toBuffer();
        image = {
          ...opaque,
          data: Uint8ClampedArray.from(await sharp(compressed).ensureAlpha().raw().toBuffer()),
        };
      }
      const grid = detectGrid(image)!;
      expect(grid?.tile).toBe(16);
      const cleaned = processImage(image, { ...initial, grid });
      expect(pixel(cleaned, 8, 8)[3]).toBe(0);
      expect(pixel(cleaned, 24, 8)[3]).toBe(0);
      expect(pixel(cleaned, 90, 68)[3]).toBe(255);
    },
  );
  it("finds a phase-consistent grid inside a closed counter but protects enclosed highlights", () => {
    const source = chart(192, 144, (x, y) => {
      if (x < 21 || x > 160 || y < 21 || y > 122) return tile(x, y);
      if (x > 35 && x < 92 && y > 35 && y < 110) return tile(x, y);
      if (x > 112 && x < 149 && y > 35 && y < 110) return gray(250);
      return gray(0);
    });
    const grid = detectGrid(source)!;
    expect(grid).toBeTruthy();
    const result = processImage(source, { ...initial, grid });
    expect(pixel(result, 53, 52)[3]).toBe(0);
    expect(pixel(result, 67, 52)[3]).toBe(0);
    expect(pixel(result, 117, 52)[3]).toBe(255);
    expect(pixel(result, 98, 52)[3]).toBe(255);
  });
  it("bases effective resolution on the used crop after physical calibration", () => {
    const cropped = 1200,
      cm = 30;
    expect(cropped / (cm / 2.54)).toBeCloseTo(101.6, 6);
  });
});
