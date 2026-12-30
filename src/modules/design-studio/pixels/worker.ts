import { decodePng, encodeMaster, type Raster } from "./png";
import { classify, type Profile, type Matte, type Point } from "./mask";
import { initial, processImage, type Settings } from "./process";

type Job = { id: number } & (
  | { op: "open"; file: Blob; width: number; height: number; master: boolean }
  | { op: "decoded"; image: Raster }
  | { op: "sample"; point: Point; settings: Settings }
  | { op: "mask"; key: number; matte: Matte }
  | { op: "profile"; steps: Settings["steps"] }
  | { op: "guide"; size: number; steps: Settings["steps"] }
  | {
      op: "preview";
      settings: Settings;
      selection?: boolean;
      native: boolean;
      before: boolean;
    }
  | { op: "apply"; settings: Settings }
);
export type Request = Job extends infer J ? (J extends unknown ? Omit<J, "id"> : never) : never;
export type Reply = true | Raster | Blob | Profile | { color: string };

async function decode(file: Blob, width: number, height: number, master: boolean): Promise<Raster> {
  if (file.type === "image/png" || master) {
    const decoded = await decodePng(await file.arrayBuffer(), master);
    if (decoded && decoded.width === width && decoded.height === height) return decoded;
  }
  // Browser color management handles EXIF and tagged input once. Ordinary
  // 8-bit RGBA and all masters use straight samples above to preserve low alpha.
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined")
    throw Error("browserDecode");
  const image = await createImageBitmap(file, {
    imageOrientation: "from-image",
    colorSpaceConversion: "default",
  });
  const canvas = new OffscreenCanvas(width, height);
  try {
    if (image.width !== width || image.height !== height) throw Error("dimensions");
    const ctx = canvas.getContext("2d", { colorSpace: "srgb" });
    if (!ctx) throw Error("decode");
    ctx.drawImage(image, 0, 0);
    return {
      width,
      height,
      data: ctx.getImageData(0, 0, width, height, { colorSpace: "srgb" }).data,
    };
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}
// Alpha weighted box integration. Also covers engines without worker canvases.
export function areaResize(input: Raster, width: number, height: number): Raster {
  const sx = input.width / width,
    sy = input.height / height;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const x0 = x * sx,
        x1 = Math.min(input.width, (x + 1) * sx);
      const y0 = y * sy,
        y1 = Math.min(input.height, (y + 1) * sy);
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = Math.floor(y0); j < y1; j++)
        for (let i = Math.floor(x0); i < x1; i++) {
          const k = 4 * (j * input.width + i);
          const v =
            input.data[k + 3]! *
            (Math.min(x1, i + 1) - Math.max(x0, i)) *
            (Math.min(y1, j + 1) - Math.max(y0, j));
          r += v * input.data[k]!;
          g += v * input.data[k + 1]!;
          b += v * input.data[k + 2]!;
          a += v;
        }
      const k = 4 * (y * width + x);
      if (a) {
        data[k] = r / a;
        data[k + 1] = g / a;
        data[k + 2] = b / a;
        data[k + 3] = a / (sx * sy);
      }
    }
  return { data, width, height };
}
function resize(input: Raster, width: number, height: number): Raster {
  if (typeof OffscreenCanvas === "undefined") return areaResize(input, width, height);
  const src = new OffscreenCanvas(input.width, input.height),
    target = new OffscreenCanvas(width, height);
  try {
    src.getContext("2d")!.putImageData(new ImageData(input.data, input.width, input.height), 0, 0);
    const ctx = target.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, width, height);
    return { width, height, data: ctx.getImageData(0, 0, width, height).data };
  } finally {
    src.width = src.height = target.width = target.height = 0;
  }
}
let source: Raster, proxy: Raster;
const mattes = new Map<number, Matte>();
function preceding(steps: Settings["steps"]) {
  return steps?.length
    ? processImage(source, { ...initial, steps }, 1, undefined, false, mattes)
    : source;
}
async function execute(job: Job): Promise<Reply> {
  switch (job.op) {
    case "decoded":
    case "open": {
      source =
        job.op === "decoded"
          ? job.image
          : await decode(job.file, job.width, job.height, job.master);
      const scale = Math.min(1, 900 / Math.max(source.width, source.height));
      proxy =
        scale === 1
          ? source
          : resize(
              source,
              Math.max(1, Math.round(source.width * scale)),
              Math.max(1, Math.round(source.height * scale)),
            );
      return classify(source);
    }
    case "mask":
      mattes.set(job.key, job.matte);
      return true;
    case "profile":
      return classify(preceding(job.steps));
    case "guide":
      return resize(preceding(job.steps), job.size, job.size);
    case "sample": {
      const x = Math.min(source.width - 1, Math.floor(job.point.x * source.width));
      const y = Math.min(source.height - 1, Math.floor(job.point.y * source.height));
      const i = (y * source.width + x) * 4;
      const data =
        !job.settings.steps?.length &&
        !job.settings.subject &&
        !job.settings.grid &&
        !job.settings.flat &&
        !job.settings.paper &&
        !job.settings.strokes.length
          ? source.data
          : processImage(source, { ...job.settings, key: undefined }, 1, undefined, true, mattes)
              .data;
      if (!data[i + 3]) throw Error("transparent");
      return {
        color:
          "#" +
          Array.from(data.subarray(i, i + 3), (v) => v.toString(16).padStart(2, "0")).join(""),
      };
    }
    case "preview": {
      const input = job.native ? source : proxy;
      if (job.before) return { ...input, data: input.data.slice() };
      return processImage(
        input,
        job.settings,
        Math.max(input.width, input.height) / Math.max(source.width, source.height),
        undefined,
        job.selection,
        mattes,
      );
    }
    case "apply": {
      const image = processImage(source, job.settings, 1, undefined, false, mattes);
      if (!image.data.some((v, i) => source.data[i] !== v)) throw Error("unchanged");
      return encodeMaster(image);
    }
  }
}
const scope = self as unknown as {
  postMessage: (data: unknown, transfer: Transferable[]) => void;
  onmessage: (e: MessageEvent<Job>) => void;
};
scope.onmessage = ({ data }) => {
  void execute(data).then(
    (result) =>
      scope.postMessage(
        { id: data.id, result },
        result !== true && "data" in result ? [result.data.buffer] : [],
      ),
    (e) => scope.postMessage({ id: data.id, error: e instanceof Error ? e.message : "failed" }, []),
  );
};
