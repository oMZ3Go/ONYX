import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import sharp from "sharp";
import * as decoder from "./decoded-image";
import { UploadRepository } from "./upload-repository";
import { EditorController, HISTORY_LIMIT } from "./controller";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createProject } from "../state";
import { migrateProject } from "./migration";
import { uploadPolicy } from "./upload-policy";

const signal = () => new AbortController().signal;
const image = (w = 12, h = 8) => ({ naturalWidth: w, naturalHeight: h }) as HTMLImageElement;
async function file(color = "red", width = 12, height = 8) {
  const buffer = await sharp({ create: { width, height, channels: 4, background: color } })
    .png()
    .toBuffer();
  return new File([Uint8Array.from(buffer)], "patch.png", { type: "image/png" });
}
beforeEach(() => {
  vi.spyOn(decoder, "decodeOriginal").mockResolvedValue(image());
  vi.spyOn(decoder, "releaseOriginal");
  vi.spyOn(URL, "revokeObjectURL");
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({ drawImage() {} }),
      toBlob: (cb: (blob: Blob) => void) => cb(new Blob(["thumb"])),
    }),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("session source ownership", () => {
  it("preserves original bytes, deduplicates by content, and releases both URLs on removal", async () => {
    const repo = new UploadRepository(() => false);
    const f = await file();
    expect(await repo.importFile(f, signal())).toBe("imported");
    expect(await repo.importFile(f, signal())).toBe("duplicate");
    const [asset] = repo.getSnapshot();
    expect(await asset!.original.arrayBuffer()).toEqual(await f.arrayBuffer());
    expect(asset!.record.source).toEqual({ kind: "local" });
    expect(decoder.decodeOriginal).toHaveBeenCalledTimes(1);
    repo.remove(asset!.record.id);
    expect(repo.resolve(asset!.record.id)).toBeUndefined();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(decoder.releaseOriginal).toHaveBeenCalledWith(asset!.url);
  });
  it("retains a removed source across both sides, duplicate, deletion, undo and redo, then releases after history eviction", async () => {
    const c = new EditorController(
      migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, {
        id: "studio",
        now: new Date().toISOString(),
      }),
      catalog,
    );
    const repo = c.uploads;
    await repo.importFile(await file(), signal());
    const [asset] = repo.getSnapshot(),
      id = asset!.record.id;
    c.addUpload("front", id);
    c.duplicate();
    c.addUpload("back", id);
    expect(Object.keys(c.getSnapshot().project.assets)).toEqual([id]);
    expect(c.getSnapshot().project.sides.front.layerOrder).toHaveLength(2);
    expect(JSON.stringify(c.getSnapshot().project)).not.toMatch(/blob:|base64|objectURL/i);
    repo.remove(id);
    expect(repo.getSnapshot()).toHaveLength(0);
    expect(repo.resolve(id)).toBe(asset);
    expect(() => c.addUpload("back", id)).toThrow();
    c.remove();
    c.history("undo");
    expect(c.getSnapshot().project.sides.back.layerOrder).toHaveLength(1);
    c.history("redo");
    c.setView("front");
    c.select("front", c.getSnapshot().project.sides.front.layerOrder);
    c.remove();
    expect(c.getSnapshot().project.assets[id]).toBeUndefined();
    expect(repo.resolve(id)).toBe(asset);
    c.add("back", "crown");
    for (let n = 0; n < HISTORY_LIMIT + 1; n++) c.numeric("rotationDeg", n + 1);
    expect(repo.resolve(id)).toBeUndefined();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it("restores a removed, referenced collection item without decoding twice", async () => {
    const repo = new UploadRepository(() => true),
      f = await file();
    await repo.importFile(f, signal());
    const asset = repo.getSnapshot()[0]!;
    repo.remove(asset.record.id);
    expect(await repo.importFile(f, signal())).toBe("imported");
    expect(repo.getSnapshot()[0]).toBe(asset);
    repo.dispose();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it("cleans up decode failures and cancels in-flight work without publishing it", async () => {
    const repo = new UploadRepository(() => false);
    const f = await file();
    vi.mocked(decoder.decodeOriginal).mockRejectedValueOnce(new Error("decoder"));
    await expect(repo.importFile(f, signal())).rejects.toThrow("decode");
    const abort = new AbortController();
    vi.mocked(decoder.decodeOriginal).mockImplementationOnce(async () => {
      abort.abort();
      return image();
    });
    await expect(repo.importFile(f, abort.signal)).rejects.toThrow("cancelled");
    expect(repo.hasAssets).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it("reserves a single decoder across overlapping callers and rejects oversize files before reading", async () => {
    const repo = new UploadRepository(() => false);
    const f = await file();
    const first = repo.importFile(f, signal());
    await expect(repo.importFile(f, signal())).rejects.toThrow("budget");
    await first;
    const large = { size: uploadPolicy.fileBytes + 1, arrayBuffer: vi.fn() } as unknown as File;
    await expect(repo.importFile(large, signal())).rejects.toThrow("largeFile");
    expect(large.arrayBuffer).not.toHaveBeenCalled();
    repo.dispose();
  });
  it("enforces aggregate encoded and decoded budget before a third large decode", async () => {
    const repo = new UploadRepository(() => false);
    vi.mocked(decoder.decodeOriginal).mockResolvedValue(image(4000, 3000));
    await repo.importFile(await file("red", 4000, 3000), signal());
    await repo.importFile(await file("blue", 4000, 3000), signal());
    await expect(repo.importFile(await file("green", 4000, 3000), signal())).rejects.toThrow(
      "budget",
    );
    expect(decoder.decodeOriginal).toHaveBeenCalledTimes(2);
    repo.dispose();
  });
});
