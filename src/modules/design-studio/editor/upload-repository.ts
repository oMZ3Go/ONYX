import { decodePng, isMaster, masterLimits } from "../pixels/png";
import type { AssetRecord } from "./document";
import { decodeOriginal, releaseOriginal } from "./decoded-image";
import {
  checkFileLabel,
  displayFileName,
  ImageImportError,
  inspectRaster,
  uploadPolicy,
} from "./upload-policy";

export interface UploadedAsset {
  record: AssetRecord & { pixels: { width: number; height: number } };
  name: string;
  original: Blob;
  url: string;
  thumbnail: string;
}
type Entry = { asset: UploadedAsset; listed: boolean; cost: number };
const empty: readonly UploadedAsset[] = [];

async function thumbnailOf(image: HTMLImageElement) {
  const scale = Math.min(
    1,
    uploadPolicy.thumbnailEdge / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ImageImportError("budget");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new ImageImportError("decode"))),
        "image/png",
      ),
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export class UploadRepository {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private collection: readonly UploadedAsset[] = empty;
  private pending: AbortController | null = null;
  constructor(private isReferenced: (id: string) => boolean) {}
  getSnapshot = () => this.collection;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish() {
    this.collection = [...this.entries.values()]
      .filter((entry) => entry.listed)
      .map((entry) => entry.asset);
    this.listeners.forEach((listener) => listener());
  }
  resolve(id: string) {
    return this.entries.get(id)?.asset;
  }
  get hasAssets() {
    return this.entries.size > 0;
  }
  remove(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.listed = false;
    if (!this.isReferenced(id)) this.release(id, entry.asset);
    this.publish();
  }
  collect() {
    for (const [id, entry] of this.entries) {
      if (!entry.listed && !this.isReferenced(id)) this.release(id, entry.asset);
    }
    // Only hidden entries are collected. The public upload snapshot stays stable.
  }
  private release(id: string, asset: UploadedAsset) {
    this.entries.delete(id);
    releaseOriginal(asset.url);
    URL.revokeObjectURL(asset.url);
    URL.revokeObjectURL(asset.thumbnail);
  }
  dispose() {
    this.pending?.abort();
    for (const [id, entry] of this.entries) this.release(id, entry.asset);
    this.publish();
  }
  async importFile(file: File, signal: AbortSignal, onDecoding?: () => void) {
    return this.ingest(file, signal, false, onDecoding);
  }
  async stageMaster(blob: Blob, signal: AbortSignal) {
    return this.ingest(new File([blob], "master.png", { type: "image/png" }), signal, true);
  }
  private async ingest(file: File, signal: AbortSignal, master: boolean, onDecoding?: () => void) {
    if (this.pending) throw new ImageImportError("budget");
    const pending = new AbortController();
    const abort = () => pending.abort();
    const check = () => {
      if (signal.aborted || pending.signal.aborted) throw new ImageImportError("cancelled");
    };
    check();
    if (!globalThis.crypto?.subtle) throw new ImageImportError("unavailable");
    if (!file.size) throw new ImageImportError("invalid");
    if (file.size > (master ? masterLimits.fileBytes : uploadPolicy.fileBytes))
      throw new ImageImportError("largeFile");
    this.pending = pending;
    signal.addEventListener("abort", abort, { once: true });
    let url: string | undefined, thumbnail: string | undefined;
    try {
      const bytes = await file.arrayBuffer();
      check();
      const info = master ? (await decodePng(bytes, true, signal))! : inspectRaster(bytes);
      const mime = "mime" in info ? info.mime : "image/png";
      checkFileLabel(file, mime);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
      check();
      const id = (master ? "master-" : "local-") + hash;
      const existing = this.entries.get(id);
      if (existing) {
        if (master) return { status: "duplicate" as const, asset: existing.asset };
        const duplicate = existing.listed;
        existing.listed = true;
        this.publish();
        return {
          status: duplicate ? ("duplicate" as const) : ("imported" as const),
          asset: existing.asset,
        };
      }
      // Reserve original bytes, an RGBA decode, and bounded thumbnail raster + PNG.
      const cost = file.size + info.width * info.height * 4 + uploadPolicy.thumbnailEdge ** 2 * 9;
      const pool = [...this.entries.values()].filter((e) => isMaster(e.asset.record.id) === master);
      const total = pool.reduce(
        (sum, e) => sum + (master ? e.asset.original.size : e.cost),
        master ? file.size : cost,
      );
      if (
        master
          ? total > masterLimits.historyBytes
          : pool.length >= uploadPolicy.assets || total > uploadPolicy.projectBytes
      )
        throw new ImageImportError("budget");
      const original = file.slice(0, file.size, mime);
      url = URL.createObjectURL(original);
      onDecoding?.();
      const image = await decodeOriginal(url, pending.signal);
      check();
      const width = image.naturalWidth,
        height = image.naturalHeight;
      // The browser applies EXIF orientation once. Accept swapped axes for oriented rasters.
      if (!(
        (width === info.width && height === info.height) ||
        (width === info.height && height === info.width)
      ))
        throw new ImageImportError("dimensions");
      const preview = await thumbnailOf(image);
      check();
      thumbnail = URL.createObjectURL(preview);
      const asset: UploadedAsset = {
        name: displayFileName(file.name),
        original,
        url,
        thumbnail,
        record: {
          id,
          sha256: hash,
          mime,
          byteLength: file.size,
          pixels: { width, height },
          source: { kind: "local" },
        },
      };
      this.entries.set(id, { asset, listed: !master, cost });
      if (master) releaseOriginal(url);
      url = thumbnail = undefined;
      if (!master) this.publish();
      return { status: "imported" as const, asset };
    } catch (error) {
      check();
      if (error instanceof ImageImportError) throw error;
      throw new ImageImportError("decode");
    } finally {
      if (url) {
        releaseOriginal(url);
        URL.revokeObjectURL(url);
      }
      if (thumbnail) URL.revokeObjectURL(thumbnail);
      signal.removeEventListener("abort", abort);
      this.pending = null;
    }
  }
}
