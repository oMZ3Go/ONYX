import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { screens } from "./halftone";
import { classify, detectGrid, detectInk } from "./mask";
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

describe("pixel sessions", () => {
  const scene = chart(157, 171, (x, y) =>
    x === 70 && y < 80 && y > 5
      ? [242, 183, 25, 255]
      : y > 78 && y < 160 && x > 30 && x < 119
        ? [74, 49, 21, 255]
        : gray(231),
  );
  it("protects fine connected details, recovers separated parts and guards the exterior", () => {
    const paper = classify(scene).paper!;
    expect(paper).toBeTruthy();
    const cut = processImage(scene, { ...initial, paper });
    expect(pixel(cut, 70, 23)).toEqual(pixel(scene, 70, 23));
    expect(pixel(cut, 45, 144)).toEqual(pixel(scene, 45, 144));
    expect(pixel(cut, 17, 144)[3]).toBe(0);
    const stroke = { diameter: 220, softness: 0, restore: false, points: [{ x: 0.5, y: 0.74 }] };
    const fixed = processImage(scene, {
      ...initial,
      paper,
      strokes: [stroke, { ...stroke, guard: paper, restore: true }],
    });
    expect(pixel(fixed, 52, 124)).toEqual(pixel(scene, 52, 124));
    expect(pixel(fixed, 15, 124)[3]).toBe(0);
    expect(classify(ink).alpha).toBe(true);
  });
  it("shares the contiguous selection for removal, replacement and the mask", () => {
    const art = chart(56, 32, (x) =>
      x === 25 ? [173, 110, 15, 255] : x === 26 ? gray(53) : [125, 10, 10, 73],
    );
    const choose = { ...key, color: "#7d0a0a", tolerance: 30, softness: 14 };
    const selected = processImage(art, { ...initial, key: choose }, 1, undefined, true);
    const remove = processImage(art, { ...initial, key: choose });
    const blue = processImage(art, { ...initial, key: { ...choose, replace: "#1140ff" } });
    expect(pixel(selected, 10, 10)[3]).toBe(73);
    expect(pixel(remove, 10, 10)[3]).toBe(0);
    expect(pixel(blue, 10, 10)).toEqual([17, 64, 255, 73]);
    for (const x of [25, 26, 32]) expect(pixel(blue, x, 10)).toEqual(pixel(art, x, 10));
    const all = processImage(art, {
      ...initial,
      key: { ...choose, connected: false, replace: "#1140ff" },
    });
    expect(pixel(all, 32, 10)).toEqual(pixel(blue, 10, 10));
    expect(pixel(all, 26, 10)).toEqual(gray(53));
  });
  it.each([5, 11, 23, 49])(
    "recognizes %i pixel grids with an offset and artwork over part of the border",
    (tile) => {
      const src = chart(330, 275, (x, y) =>
        x > 40 && x < 122 && y < 124
          ? gray(20)
          : gray((Math.floor((x + 3) / tile) + Math.floor((y + 1) / tile)) % 2 ? 233 : 189),
      );
      const grid = classify(src).grid!;
      expect(grid?.tile).toBe(tile);
      const cut = processImage(src, { ...initial, grid });
      expect(pixel(cut, 24, 150)[3]).toBe(0);
      expect(pixel(cut, 55, 26)[3]).toBe(255);
    },
  );
  it.each(Object.keys(screens) as (keyof typeof screens)[])(
    "keeps the %s screen registered and bounded by existing alpha",
    async (name) => {
      const src = chart(185, 173, (x, y) => [x, y, 93, (x + y) % 256]);
      const options = { ...initial, screen: screens[name] };
      const preview = processImage(src, options);
      const baked = await encodeMaster(processImage(src, options));
      expect(
        (
          await sharp(Buffer.from(await baked.arrayBuffer()))
            .raw()
            .toBuffer()
        ).equals(Buffer.from(preview.data)),
      ).toBe(true);
      const alpha = preview.data.filter((_, i) => i % 4 === 3);
      expect(alpha.every((v, p) => v <= src.data[p * 4 + 3]!)).toBe(true);
      expect(alpha.filter((v) => v === 0).length).toBeGreaterThan(500);
      expect(alpha.some((v) => v > 100)).toBe(true);
    },
  );
});

import { silhouette } from "./distance";
import { rangeFor } from "./range";
describe("source-space operations", () => {
  const colors = [
    [
      [165, 216, 240],
      [193, 232, 248],
    ],
    [
      [10, 16, 30],
      [48, 41, 86],
    ],
    [
      [200, 11, 214],
      [7, 230, 51],
    ],
    [
      [153, 143, 184],
      [162, 152, 193],
    ],
    [
      [126, 22, 121],
      [48, 114, 34],
    ],
  ];
  it.each(colors.map((c, i) => [i, c] as const))(
    "keeps thin ink and removes phase-locked grid %d",
    (_, c) => {
      const source = chart(227, 181, (x, y) =>
        x === 70 || (x > 76 && x < 134 && y > 20 && y < 140)
          ? [201, 35, 18, 255]
          : [...c[(Math.floor((x + 3) / 13) + Math.floor((y + 6) / 13)) & 1]!, 255],
      );
      const grid = classify(source).grid!;
      expect(grid?.tile).toBe(13);
      const result = processImage(source, { ...initial, grid });
      expect(pixel(result, 30, 85)[3]).toBe(0);
      expect(pixel(result, 70, 25)).toEqual([201, 35, 18, 255]);
      expect(pixel(result, 120, 125)).toEqual([201, 35, 18, 255]);
    },
  );
  it("recognizes fractional pitch and compression while keeping an opaque subject", async () => {
    const im = chart(256, 192, (x, y) =>
      x > 80 && x < 140 && y > 42 && y < 135
        ? [182, 43, 22, 255]
        : ((x >> 4) + (y >> 4)) % 2
          ? [61, 85, 110, 255]
          : [170, 194, 228, 255],
    );
    const buffer = await sharp(im.data, { raw: { width: 256, height: 192, channels: 4 } })
      .resize(219)
      .jpeg({ quality: 85 })
      .toBuffer();
    const { data, info } = await sharp(buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const image = { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
    const grid = classify(image).grid!;
    expect(grid).toBeTruthy();
    const cut = processImage(image, { ...initial, grid });
    expect(pixel(cut, 4, 36)[3]).toBe(0);
    expect(pixel(cut, 85, 66)).toEqual(pixel(image, 85, 66));
  });
  it("matches an exhaustive Euclidean search, refreshes the cache after a mask edit", () => {
    const img = chart(32, 27, (x, y) => [255, 80, 40, (x + y * 11) % 23 ? 255 : 0]);
    const first = silhouette(img, true);
    const empty = Array.from(first.mask).flatMap((a, i) => (a === 2 ? [i] : []));
    first.squared.forEach((value, i) =>
      expect(value).toBe(
        Math.min(
          ...empty.map(
            (j) => ((i % 32) - (j % 32)) ** 2 + (Math.floor(i / 32) - Math.floor(j / 32)) ** 2,
          ),
        ),
      ),
    );
    expect(silhouette(img, true)).toBe(first);
    img.data[3] = 255;
    expect(silhouette(img, true).squared[0]).toBeGreaterThan(0);
  });
  it("uses the current ring contour and optional hole, protects the core and detached whisker", () => {
    const img = chart(140, 126, (x, y) => {
      const r = Math.hypot(x - 65, y - 65);
      return [35, 74, 130, (r > 16 && r < 50) || x === 125 ? 255 : 0];
    });
    const screen = { ...screens.fine, mode: "artwork" as const, band: 10 };
    const cut = processImage(img, { ...initial, screen }),
      holes = processImage(img, { ...initial, screen: { ...screen, holes: true } });
    let changed = 0,
      inner = 0,
      errors = 0;
    for (let i = 3; i < cut.data.length; i += 4) {
      const x = (i >> 2) % 140,
        y = Math.floor((i >> 2) / 140),
        r = Math.hypot(x - 65, y - 65);
      if (cut.data[i] !== img.data[i]) {
        changed++;
        if (r < 40 || !img.data[i] || x === 125) errors++;
      }
      if (r < 27 && holes.data[i] !== img.data[i]) inner++;
    }
    expect(changed).toBeGreaterThan(500);
    expect(inner).toBeGreaterThan(60);
    expect(errors).toBe(0);
  });
  it("translates partial alpha once, keeps solid ink and empty space", () => {
    const img = chart(128, 128, (x) => [65, 194, 7, x < 32 ? 0 : x >= 96 ? 255 : 128]);
    const out = processImage(img, { ...initial, screen: { ...screens.fine, mode: "fades" } });
    let on = 0;
    for (let i = 3; i < out.data.length; i += 4) {
      if (img.data[i] === 128) {
        if (out.data[i] === 255) on++;
        else if (out.data[i] !== 0) throw Error("partial dot");
      } else if (out.data[i] !== img.data[i]) throw Error("leak");
    }
    expect(on / 8192).toBeCloseTo(0.5, 1);
  });
  it("stacks red wrap, remove green and gold, respects neutral exclusions and alpha", () => {
    const src = chart(
      6,
      1,
      (x) =>
        [
          [210, 3, 14, 147],
          [194, 10, 3, 255],
          [0, 255, 0, 255],
          [207, 163, 0, 255],
          gray(222),
          gray(100),
        ][x]!,
    );
    const k = { ...key, connected: false };
    const first = {
      ...initial,
      key: { ...k, color: "#de0000", range: rangeFor("#de0000"), replace: "#3355ee" },
    };
    const second = { ...initial, key: { ...k, color: "#00ff00" } };
    const final = { ...initial, key: { ...k, color: "#cfa300", replace: "#ffc120" } };
    const out = processImage(src, { ...final, steps: [first, second] });
    expect(pixel(out, 0, 0)[3]).toBe(147);
    expect(pixel(out, 1, 0)[2]).toBeGreaterThan(180);
    expect(pixel(out, 2, 0)[3]).toBe(0);
    expect(pixel(out, 3, 0)).toEqual([255, 193, 32, 255]);
    expect(pixel(out, 4, 0)).toEqual(gray(222));
    const minus = processImage(src, {
      ...initial,
      key: {
        ...k,
        range: rangeFor("#dddddd"),
        color: "#dddddd",
        include: ["#00ff00"],
        exclude: ["#dedede"],
      },
    });
    expect(pixel(minus, 2, 0)[3]).toBe(0);
    expect(pixel(minus, 4, 0)).toEqual(gray(222));
    expect(pixel(minus, 5, 0)).toEqual(gray(100));
  });
});
