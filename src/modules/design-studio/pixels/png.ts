import { inspectRaster, pngChecksum, uploadPolicy } from "../editor/upload-policy";

export const masterLimits = {
  fileBytes: 48 * 1024 ** 2,
  activeBytes: 128 * 1024 ** 2,
  historyBytes: 256 * 1024 ** 2,
  count: 40,
};
export const isMaster = (id: string) => /^master-[a-f0-9]{64}$/.test(id);
export type Raster = { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };

const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(tag: string, data: Uint8Array) {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(tag), 4);
  bytes.set(data, 8);
  view.setUint32(bytes.length - 4, pngChecksum(bytes, 4, bytes.length - 4));
  return bytes;
}

// Straight, unassociated RGBA. No canvas premultiplication round trip on encode.
export async function encodeMaster({ data, width, height }: Raster) {
  if (width * height > uploadPolicy.pixels || data.length !== width * height * 4)
    throw Error("dimensions");
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  let y = 0;
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(queue) {
      const rows = Math.min(32, height - y);
      const block = new Uint8Array(rows * (stride + 1));
      for (let j = 0; j < rows; j++, y++) {
        // Sub prediction, including alpha, improves compression of photographic ramps.
        const dest = j * (stride + 1),
          start = y * stride;
        block[dest] = 1;
        for (let i = 0; i < stride; i++)
          block[dest + 1 + i] = data[start + i]! - (i < 4 ? 0 : data[start + i - 4]!);
      }
      queue.enqueue(block);
      if (y === height) queue.close();
    },
  });
  const compressed = new Uint8Array(
    await new Response(source.pipeThrough(new CompressionStream("deflate"))).arrayBuffer(),
  );
  const file = new Blob(
    [
      signature,
      chunk("IHDR", header),
      chunk("sRGB", new Uint8Array([0])),
      chunk("IDAT", compressed),
      chunk("IEND", new Uint8Array()),
    ],
    { type: "image/png" },
  );
  if (file.size > masterLimits.fileBytes) throw Error("budget");
  return file;
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c,
    pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
// Row-bounded inflation. Reject unexpected bytes, scanline filters or ancillary
// data in the master profile even when all outer archive checksums match.
export async function decodePng(
  raw: ArrayBuffer,
  master: boolean,
  signal?: AbortSignal,
): Promise<Raster | null> {
  const b = new Uint8Array(raw),
    v = new DataView(raw);
  if (b[0] !== 137 && !master) return null;
  const { width, height, mime } = inspectRaster(
    raw,
    master ? masterLimits.fileBytes : uploadPolicy.fileBytes,
  );
  const unsupported = () => {
    if (master) throw Error("Invalid RGBA master");
    return null;
  };
  if (mime !== "image/png" || b[24] !== 8 || b[25] !== 6 || b[26] || b[27] || b[28])
    return unsupported();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let tags = "";
  for (let i = 33; i < raw.byteLength;) {
    const n = v.getUint32(i),
      tag = String.fromCharCode(...b.subarray(i + 4, i + 8));
    if (tag === "IDAT") parts.push(b.subarray(i + 8, i + n + 8));
    else if (tag === "sRGB") {
      if (n !== 1 || (master && b[i + 8] !== 0)) return unsupported();
    } else if (
      tag !== "IEND" &&
      (master || !["tEXt", "pHYs", "tIME", "iTXt", "bKGD"].includes(tag))
    )
      return unsupported();
    if (master) tags += tag;
    if (parts.length > 4096 || tags.length > 12) return unsupported();
    i += n + 12;
  }
  if (master && tags !== "sRGBIDATIEND") return unsupported();
  const reader = new Blob(parts)
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const stride = width * 4,
    data = new Uint8ClampedArray(height * stride);
  let dest = 0,
    col = -1,
    predictor = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      for (let i = 0; i < value.length; i++) {
        if (dest >= data.length) throw Error("Excess PNG data");
        const x = value[i]!;
        if (col < 0) {
          predictor = x;
          if (x > 4 || (master && x !== 1)) throw Error("PNG filter");
          col = 0;
          continue;
        }
        const a = col >= 4 ? data[dest - 4]! : 0;
        const up = dest >= stride ? data[dest - stride]! : 0;
        const c = col >= 4 && dest >= stride ? data[dest - stride - 4]! : 0;
        data[dest++] =
          (x +
            (predictor === 0
              ? 0
              : predictor === 1
                ? a
                : predictor === 2
                  ? up
                  : predictor === 3
                    ? (a + up) >> 1
                    : paeth(a, up, c))) &
          255;
        if (++col === stride) col = -1;
      }
    }
    if (dest !== data.length || col !== -1) throw Error("Incomplete PNG");
    return { data, width, height };
  } finally {
    await reader.cancel().catch(() => {});
  }
}
