/** Budgets are shared by the import UI and the project-owned source repository. */
export const uploadPolicy = {
  fileBytes: 12 * 1024 ** 2,
  pixels: 12_000_000,
  edge: 8192,
  projectBytes: 96 * 1024 ** 2,
  assets: 20,
  batch: 8,
  thumbnailEdge: 192,
} as const;

export type ImportIssue =
  | "unsupported"
  | "animated"
  | "invalid"
  | "largeFile"
  | "dimensions"
  | "budget"
  | "decode"
  | "unavailable"
  | "cancelled";
export class ImageImportError extends Error {
  constructor(readonly reason: ImportIssue) {
    super(reason);
  }
}
function reject(reason: ImportIssue): never {
  throw new ImageImportError(reason);
}
type Mime = "image/png" | "image/jpeg" | "image/webp";
export function displayFileName(value: string) {
  return (
    value
      .split(/[\\/]/)
      .pop()
      ?.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "")
      .trim()
      .slice(0, 200) || "Image"
  );
}
export function checkFileLabel(file: Pick<File, "type" | "name">, mime: Mime) {
  const suffix = file.name.match(/\.([^.]+)$/u)?.[1]?.toLowerCase();
  const extensions = {
    "image/png": ["png"],
    "image/jpeg": ["jpeg", "jpg", "jpe"],
    "image/webp": ["webp"],
  };
  if (
    (suffix && !extensions[mime].includes(suffix)) ||
    (file.type && file.type !== "application/octet-stream" && file.type !== mime)
  )
    reject("unsupported");
}
function dimensions(width: number, height: number, mime: Mime) {
  if (!width || !height) reject("invalid");
  if (
    width > uploadPolicy.edge ||
    height > uploadPolicy.edge ||
    width * height > uploadPolicy.pixels
  )
    reject("dimensions");
  return { width, height, mime };
}

/** Inspect the encoded dimensions and animation flags before invoking a raster decoder. */
const pngCrcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});
export function pngChecksum(bytes: Uint8Array, start: number, end: number) {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = pngCrcTable[(crc ^ bytes[i]!) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export function inspectRaster(buffer: ArrayBuffer, byteLimit: number = uploadPolicy.fileBytes) {
  const b = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const tag = (i: number) => String.fromCharCode(...b.subarray(i, i + 4));
  const u32 = (i: number) => view.getUint32(i);
  const le32 = (i: number) => view.getUint32(i, true);
  if (b.length > byteLimit) reject("largeFile");
  if (b.length === 0) reject("invalid");
  if (tag(0) === "\x89PNG") {
    if (b.length < 45 || u32(4) !== 0x0d0a1a0a || u32(8) !== 13 || tag(12) !== "IHDR")
      reject("invalid");
    const result = dimensions(u32(16), u32(20), "image/png");
    let data = false;
    for (let i = 8; i + 12 <= b.length;) {
      const size = u32(i),
        type = tag(i + 4);
      const start = i + 4;
      i += size + 12;
      if (i > b.length) reject("invalid");
      if (type === "acTL" || type === "fcTL" || type === "fdAT") reject("animated");
      if ((type === "IHDR" && start !== 12) || pngChecksum(b, start, i - 4) !== u32(i - 4))
        reject("invalid");
      if (type === "IDAT" && size) data = true;
      if (type === "IEND") {
        if (!data || size || i !== b.length) reject("invalid");
        return result;
      }
    }
    reject("invalid");
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) reject("invalid");
    let frame: ReturnType<typeof dimensions> | undefined;
    for (let i = 2; i + 4 <= b.length;) {
      if (b[i++] !== 0xff) reject("invalid");
      while (b[i] === 0xff) i++;
      const code = b[i++];
      if (i + 2 > b.length) reject("invalid");
      const size = view.getUint16(i);
      if (size < 2 || i + size > b.length) reject("invalid");
      if (code === 0xda && frame) return frame;
      if (code === 0xc0 || code === 0xc1 || code === 0xc2) {
        if (size < 8 || frame) reject("invalid");
        frame = dimensions(view.getUint16(i + 5), view.getUint16(i + 3), "image/jpeg");
      }
      i += size;
    }
    reject("invalid");
  }
  if (tag(0) === "RIFF" && tag(8) === "WEBP") {
    if (b.length < 26 || le32(4) !== b.length - 8) reject("invalid");
    let frame: ReturnType<typeof dimensions> | undefined;
    let canvas: ReturnType<typeof dimensions> | undefined;
    for (let i = 12; i < b.length;) {
      if (i + 8 > b.length) reject("invalid");
      const type = tag(i),
        size = le32(i + 4),
        p = i + 8;
      i = p + size + (size % 2);
      if (i > b.length) reject("invalid");
      if (type === "ANIM" || type === "ANMF") reject("animated");
      if (type === "VP8X") {
        if (size !== 10 || p !== 20) reject("invalid");
        if (b[p]! & 2) reject("animated");
        const le24 = (n: number) => b[n]! + (b[n + 1]! << 8) + (b[n + 2]! << 16);
        canvas = dimensions(1 + le24(p + 4), 1 + le24(p + 7), "image/webp");
      } else if (type === "VP8L") {
        if (size < 5 || b[p] !== 0x2f || frame) reject("invalid");
        const bits = le32(p + 1);
        frame = dimensions(1 + (bits & 16383), 1 + ((bits >>> 14) & 16383), "image/webp");
      } else if (type === "VP8 ") {
        if (size < 10 || b[p + 3] !== 0x9d || b[p + 4] !== 1 || b[p + 5] !== 0x2a || frame)
          reject("invalid");
        frame = dimensions(
          view.getUint16(p + 6, true) & 16383,
          view.getUint16(p + 8, true) & 16383,
          "image/webp",
        );
      }
    }
    if (!frame || (canvas && (canvas.width !== frame.width || canvas.height !== frame.height)))
      reject("invalid");
    return frame;
  }
  reject("unsupported");
}
