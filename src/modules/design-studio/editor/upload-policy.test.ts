import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { inspectRaster, checkFileLabel, uploadPolicy } from "./upload-policy";
const bytes = (buffer: Buffer) => Uint8Array.from(buffer).buffer;
const raster = () =>
  sharp({ create: { width: 12, height: 8, channels: 4, background: "#ffffff80" } });
describe("local raster admission", () => {
  it.each(["png", "jpeg", "webp"] as const)("reads genuine %s dimensions", async (format) => {
    const buffer = await raster().toFormat(format).toBuffer();
    expect(inspectRaster(bytes(buffer))).toEqual({ width: 12, height: 8, mime: "image/" + format });
    expect(() => inspectRaster(bytes(buffer.subarray(0, buffer.length - 4)))).toThrow("invalid");
  });
  it("reads progressive JPEG before native orientation", async () => {
    expect(
      inspectRaster(
        bytes(
          await raster().withMetadata({ orientation: 6 }).jpeg({ progressive: true }).toBuffer(),
        ),
      ),
    ).toMatchObject({ width: 12, height: 8 });
  });
  it("reads lossless WebP dimensions", async () => {
    expect(inspectRaster(bytes(await raster().webp({ lossless: true }).toBuffer()))).toMatchObject({
      width: 12,
      height: 8,
    });
  });
  it.each([
    [8193, 1],
    [4000, 3100],
    [0, 10],
  ])("preflights %ix%i without an image allocation", async (w, h) => {
    const png = await raster().png().toBuffer();
    png.writeUInt32BE(w, 16);
    png.writeUInt32BE(h, 20);
    expect(() => inspectRaster(bytes(png))).toThrow(w ? "dimensions" : "invalid");
  });
  it("rejects APNG and WebP animation before decode", async () => {
    const png = await raster().png().toBuffer();
    const pos = png.indexOf("IDAT") - 4;
    const ac = Buffer.alloc(20);
    ac.writeUInt32BE(8);
    ac.write("acTL", 4);
    expect(() =>
      inspectRaster(bytes(Buffer.concat([png.subarray(0, pos), ac, png.subarray(pos)]))),
    ).toThrow("animated");
    const webp = Buffer.alloc(30);
    webp.write("RIFF");
    webp.writeUInt32LE(22, 4);
    webp.write("WEBPVP8X", 8);
    webp.writeUInt32LE(10, 16);
    webp[20] = 2;
    expect(() => inspectRaster(bytes(webp))).toThrow("animated");
  });
  it("rejects inconsistent declared types while admitting a signature-verified unlabeled mobile file", () => {
    expect(() => checkFileLabel({ name: "design.jpg", type: "image/png" }, "image/png")).toThrow(
      "unsupported",
    );
    expect(() => checkFileLabel({ name: "design.png", type: "image/gif" }, "image/png")).toThrow(
      "unsupported",
    );
    expect(() => checkFileLabel({ name: "photo", type: "" }, "image/jpeg")).not.toThrow();
  });
  it.each(["<svg/>", "GIF89a", "%PDF-1.4", "unknown"])(
    "rejects other signatures %s",
    (signature) => {
      expect(() => inspectRaster(bytes(Buffer.from(signature)))).toThrow("unsupported");
    },
  );
  it("rejects large and empty files before parsing", () => {
    expect(() => inspectRaster(new ArrayBuffer(uploadPolicy.fileBytes + 1))).toThrow("largeFile");
    expect(() => inspectRaster(new ArrayBuffer(0))).toThrow("invalid");
  });
});
