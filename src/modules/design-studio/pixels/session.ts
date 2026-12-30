import type { EditorController } from "../editor/controller";
import type { EditorProject } from "../editor/document";
import { resolveCatalogSource } from "../editor/catalog-assets";
import { activeResources } from "../projects/active-resources";
import { captureProject } from "../projects/project-types";
import { getProjectResource } from "../projects/project-resources";
import { isMaster, type Raster } from "./png";
import type { Request, Reply } from "./worker";
import type { Profile, Matte, Point } from "./mask";
import { changed, type Settings } from "./process";

type Preview = {
  settings: Settings;
  native: boolean;
  selection?: boolean;
  before: boolean;
  ready: (img: Raster) => void;
  error: () => void;
};
type Pending = { resolve: (response: Reply) => void; reject: (e: Error) => void };
export class PixelSession {
  private worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private inference?: Worker;
  private stopInference?: () => void;
  private inferenceJob = 0;
  private abort = new AbortController();
  private next = 0;
  private jobs = new Map<number, Pending>();
  private rendering = false;
  private latest?: Preview;
  private applying = false;
  private failed = false;
  private base: EditorProject;
  private startId: string;
  constructor(
    private controller: EditorController,
    private id: string,
    private pending?: { blob?: Blob },
  ) {
    const { project, activeSide } = controller.getSnapshot();
    this.base = project;
    const o = project.sides[activeSide].objectsById[id]!;
    if (pending) this.startId = id;
    else if (!("assetId" in o)) throw Error("image");
    else this.startId = o.assetId;
    this.worker.onmessage = ({ data }) => {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      if (data.error) job?.reject(Error(data.error));
      else job?.resolve(data.result);
    };
    this.worker.onerror = () => {
      this.failed = true;
      this.rejectAll();
    };
    this.worker.onmessageerror = () => {
      this.failed = true;
      this.rejectAll();
    };
  }
  private request<T extends Reply>(data: Request) {
    return new Promise<Reply>((resolve, reject) => {
      this.abort.signal.throwIfAborted();
      if (this.failed) throw Error("worker");
      const id = ++this.next;
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage(
        { ...data, id },
        data.op === "decoded" ? [data.image.data.buffer] : [],
      );
    }) as Promise<T>;
  }
  private rejectAll() {
    this.jobs.forEach((j) => j.reject(Error("worker")));
    this.jobs.clear();
  }
  dispose() {
    this.abort.abort();
    this.cancelModel();
    this.latest = undefined;
    this.worker.terminate();
    this.rejectAll();
  }
  async open() {
    const record = this.pending
      ? this.controller.previewAsset(this.id)
      : this.base.assets[this.startId]!;
    const file =
      this.pending?.blob ??
      (record.source.kind === "local"
        ? this.controller.uploads.resolve(record.id)?.original
        : await getProjectResource(
            captureProject(this.controller, activeResources()),
            resolveCatalogSource(record),
            this.abort.signal,
          ));
    if (!file || !record.pixels) throw Error("missing");
    try {
      return await this.request<Profile>({
        op: "open",
        file,
        ...record.pixels,
        master: !!this.pending?.blob || isMaster(record.id),
      });
    } catch (e) {
      if (!(e instanceof Error) || e.message !== "browserDecode") throw e;
      // The full upright input can still be decoded by a detached HTML image.
      // Send it once. Processing and PNG encoding always stay on the worker.
      const { width, height } = record.pixels,
        url = URL.createObjectURL(file);
      const img = new Image(),
        canvas = document.createElement("canvas");
      try {
        img.src = url;
        await img.decode();
        this.abort.signal.throwIfAborted();
        if (img.naturalWidth !== width || img.naturalHeight !== height)
          throw Error("dimensions", { cause: e });
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { colorSpace: "srgb" });
        if (!ctx) throw Error("decode", { cause: e });
        ctx.drawImage(img, 0, 0);
        return this.request<Profile>({
          op: "decoded",
          image: { width, height, data: ctx.getImageData(0, 0, width, height).data },
        });
      } finally {
        URL.revokeObjectURL(url);
        img.removeAttribute("src");
        canvas.width = canvas.height = 0;
      }
    }
  }
  sample(point: Point, settings: Settings) {
    return this.request<{ color: string }>({ op: "sample", point, settings });
  }
  preview(args: Preview) {
    this.latest = args;
    if (!this.rendering && !this.applying) void this.drain();
  }
  private async drain() {
    this.rendering = true;
    while (this.latest && !this.applying && !this.abort.signal.aborted) {
      const { settings, selection, before, native, ready, error } = this.latest;
      this.latest = undefined;
      try {
        const p = this.request<Raster>({
          op: "preview",
          settings,
          selection,
          before,
          native,
        });
        const result = await p;
        if (!this.latest && !this.abort.signal.aborted) ready(result);
      } catch {
        if (!this.abort.signal.aborted) error();
      }
    }
    this.rendering = false;
  }
  cancelModel() {
    this.inferenceJob++;
    this.stopInference?.();
    this.inference?.terminate();
    this.inference = undefined;
    this.stopInference = undefined;
  }
  inspect(steps: Settings["steps"]) {
    return this.request<Profile>({ op: "profile", steps });
  }
  async extract(name: "u2netp" | "modnet", steps: Settings["steps"]) {
    this.cancelModel();
    const job = this.inferenceJob;
    const guide = await this.request<Raster>({
      op: "guide",
      steps,
      size: name === "modnet" ? 512 : 320,
    });
    if (job !== this.inferenceJob) throw Error("cancel");
    const w = new Worker("/studio-cutout.js");
    this.inference = w;
    const timeout = setTimeout(() => {
      if (this.inference === w) this.stopInference?.();
    }, 90000);
    try {
      const mask = await new Promise<Matte>((resolve, reject) => {
        this.stopInference = () => reject(Error(job === this.inferenceJob ? "model" : "cancel"));
        w.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data));
        w.onerror = w.onmessageerror = () => reject(Error("model"));
        w.postMessage({ name, guide: guide.data }, [guide.data.buffer]);
      });
      if (job !== this.inferenceJob) throw Error("cancel");
      // Install before publishing a model id. Applying or keeping a step can
      // race an outstanding preview, so preview cannot own this transfer.
      await this.request<true>({ op: "mask", key: job, matte: mask });
      if (job !== this.inferenceJob) throw Error("cancel");
      return job;
    } finally {
      clearTimeout(timeout);
      if (this.inference === w) {
        w.terminate();
        this.inference = undefined;
        this.stopInference = undefined;
      }
    }
  }
  async apply(settings: Settings) {
    if (this.applying) throw Error("busy");
    if (!changed(settings)) return;
    this.applying = true;
    const signal = this.abort.signal;
    const { controller } = this;
    try {
      const blob = await this.request<Blob>({
        op: "apply",
        settings,
      });
      signal.throwIfAborted();
      if (this.pending) return blob;
      const { asset } = await controller.uploads.stageMaster(blob, signal);
      const proposal = controller.proposeMaster(this.id, asset.record.id, this.base);
      if (!proposal) return;
      await preflight(controller, proposal.project, signal);
      proposal.commit();
    } finally {
      this.applying = false;
      controller.uploads.collect();
    }
  }
}

export async function preflight(
  controller: EditorController,
  project: EditorProject,
  signal: AbortSignal,
) {
  const library = controller.uploads.getSnapshot();
  const content = captureProject(controller, activeResources(), project);
  const { checkMasterStorage } = await import("../projects/project-repository");
  const { exportOx } = await import("../projects/project-archive");
  await checkMasterStorage(content, signal);
  // Exact preflight includes every proof, material, font and ZIP header.
  // This creates a disposable Blob locally. It never initiates a download.
  // Budget a maximal UTF-8 project name, including for a future Save As.
  await exportOx(content, "界".repeat(120), undefined, signal);
  signal.throwIfAborted();
  if (controller.uploads.getSnapshot() !== library) throw Error("stale");
}
