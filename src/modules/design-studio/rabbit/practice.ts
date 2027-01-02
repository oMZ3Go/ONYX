import type { StudioCatalog } from "../types";
import { EditorController, type EditorState } from "../editor/controller";
import { createEditorProject } from "../editor/migration";
import { projectId } from "../editor/document";
import { loadTextFont } from "../editor/text-fonts";
import { defaultTextSettings } from "../editor/text-model";
import { captureProject, type ProjectContent } from "../projects/project-types";
import { prepareProject } from "../projects/project-session";
import { course, type Task } from "./lessons";
import { originalDraft } from "../editor/image-model";

// Separate ownership, history and file repository. No draft ID, storage
// connection, customer blobs or external download are needed for practice.
export class Practice {
  controller: EditorController;
  readonly job = new AbortController();
  file?: Blob;
  saved?: ProjectContent;
  result = "";
  private disposed = false;
  private storageJob?: AbortController;
  record(result: string) {
    this.storageJob?.abort();
    this.storageJob = undefined;
    this.result = result;
  }
  constructor(
    readonly catalog: StudioCatalog,
    productId: string,
    variant: string,
  ) {
    this.controller = new EditorController(
      createEditorProject(catalog, productId, variant, {
        id: projectId(),
        now: new Date().toISOString(),
      }),
      catalog,
    );
    this.controller.setView("front");
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.job.abort();
    this.storageJob?.abort();
    this.controller.uploads.dispose();
    this.saved = undefined;
    this.file = undefined;
  }
  async image() {
    const signal = this.job.signal,
      c = this.controller;
    const response = await fetch("/brand/onyx-logo-light.png", { signal });
    if (!response.ok) throw Error("Sample unavailable");
    const image = await c.uploads.importFile(
      new File([await response.blob()], "ONYX.png", { type: "image/png" }),
      signal,
    );
    signal.throwIfAborted();
    c.addUpload("front", image.asset.record.id);
    c.numeric("width", 310);
    c.numeric("centerX", 765);
    c.numeric("centerY", 390);
  }
  async text() {
    const a = { ...defaultTextSettings("en"), text: "STUDIO" };
    await loadTextFont(a.fontId, a.style, a.text);
    this.job.signal.throwIfAborted();
    this.controller.addText("front", a);
  }
  async replay(at: number, artwork?: string) {
    const { lesson, order } = course[at]!;
    if (["model", "motion", "surfaces", "files", "review", "save"].includes(lesson.id))
      this.controller.addShape("front", "rectangle");
    for (const step of lesson.steps.slice(0, order)) {
      this.job.signal.throwIfAborted();
      await demonstrate(step.task, this, artwork);
    }
    this.result = "";
  }
  async storage(task: "open" | "save" | "import" | "export" | "recovery") {
    this.storageJob?.abort();
    this.storageJob = new AbortController();
    const signal = this.storageJob.signal;
    this.result = "preparing";
    if (task === "save" || !this.saved) this.saved = captureProject(this.controller, new Map());
    if (task === "export" || task === "import") {
      const { exportOx, importOx } = await import("../projects/project-archive");
      const file =
        task === "export" || !this.file
          ? await exportOx(this.saved, "ONYX Practice", undefined, signal)
          : this.file;
      signal.throwIfAborted();
      this.file = file;
      if (task === "import") {
        const loaded = await importOx(file, this.catalog, signal);
        signal.throwIfAborted();
        this.saved = loaded.content;
      }
    }
    if (task === "open" || task === "recovery" || task === "import") {
      const next = await prepareProject(this.saved, this.catalog, signal);
      if (signal.aborted) {
        next.uploads.dispose();
        signal.throwIfAborted();
        return;
      }
      this.controller.uploads.dispose();
      this.controller = next;
    }
    this.result = task;
  }
}
export function selected(state: EditorState) {
  const side = state.activeSide;
  return state.project.sides[side].objectsById[state.selection[side][0] ?? ""];
}
const count = (s: EditorState) =>
  s.project.sides.front.layerOrder.length + s.project.sides.back.layerOrder.length;
const all = (s: EditorState) => Object.values(s.project.sides[s.activeSide].objectsById);
export function accomplished(
  task: Task,
  initial: EditorState,
  state: EditorState,
  practice: Practice,
) {
  const a = selected(initial),
    b = selected(state),
    original = a && state.project.sides[initial.activeSide].objectsById[a.id];
  const moved = a && original && a.transform !== original.transform;
  const t = original?.transform;
  switch (task) {
    case "image":
    case "text":
    case "shape":
    case "sticker":
    case "artwork":
      return all(state).some((o) => o.kind === task);
    case "select":
      return !!b;
    case "deselect":
      return !b;
    case "back":
    case "front":
    case "both":
      return state.view === task;
    case "hood":
      return state.hoodView === "hidden";
    case "rest":
      return state.hoodView !== "hidden";
    case "color":
      return state.project.garment.color !== initial.project.garment.color;
    case "move":
      return (
        moved && Math.hypot(t!.centerX - a.transform.centerX, t!.centerY - a.transform.centerY) > 2
      );
    case "resize":
    case "geometry":
      return (
        moved &&
        Math.max(Math.abs(t!.width - a.transform.width), Math.abs(t!.height - a.transform.height)) >
          1
      );
    case "rotate":
      return moved && Math.abs(t!.rotationDeg - a.transform.rotationDeg) > 0.25;
    case "angle":
      return !!t && Math.abs(t.rotationDeg - 15) < 0.01;
    case "opacity":
      return !!original && Math.abs(original.opacity - 0.6) < 0.005;
    case "undo":
      return (
        !!original &&
        state.redoCount > initial.redoCount &&
        (a!.kind === "artwork"
          ? original.transform.rotationDeg !== a!.transform.rotationDeg
          : original.opacity !== a!.opacity)
      );
    case "redo":
      return (
        !!original &&
        state.redoCount < initial.redoCount &&
        (a!.kind === "artwork"
          ? original.transform.rotationDeg !== a!.transform.rotationDeg
          : original.opacity !== a!.opacity)
      );
    case "duplicate":
      return count(state) > count(initial);
    case "remove":
      return !!a && !original;
    case "align":
      return !!t && Math.abs(t.centerX - 887) < 1;
    case "covered":
      return !!b && state.project.sides[state.activeSide].layerOrder[0] === b.id;
    case "stack":
      return state.selection[state.activeSide].length > 1;
    case "typeTools":
      return (
        a?.kind === "text" &&
        original?.kind === "text" &&
        a.typography?.underline !== original.typography?.underline
      );
    case "order":
      return (
        state.project.sides[state.activeSide].layerOrder.join() !==
        initial.project.sides[initial.activeSide].layerOrder.join()
      );
    case "rename":
      return !!original && original.name !== a!.name;
    case "lock":
    case "hide":
    case "unhide":
      return all(state).some((o) => {
        const prev = initial.project.sides[state.activeSide].objectsById[o.id];
        return (
          prev &&
          (task === "lock"
            ? o.locked && !prev.locked
            : o.visible !== prev.visible && o.visible === (task === "unhide"))
        );
      });
    case "surface":
      return original?.garmentPart?.startsWith("sleeve-");
    case "transfer":
      return (
        state.project.sides.back.layerOrder.length > initial.project.sides.back.layerOrder.length
      );
    case "ink":
      return (
        (original?.kind === "shape" &&
          a?.kind === "shape" &&
          JSON.stringify([a.fill, a.stroke]) !==
            JSON.stringify([original.fill, original.stroke])) ||
        (original?.kind === "sticker" &&
          a?.kind === "sticker" &&
          a.colors.join() !== original.colors.join())
      );
    case "font":
    case "outline":
    case "spacing":
    case "stretch": {
      if (a?.kind !== "text" || original?.kind !== "text") return false;
      const x = a.typography,
        y = original.typography;
      if (task === "font") return a.fontId !== original.fontId;
      if (task === "outline") return y?.noFill;
      if (task === "spacing")
        return a.lineHeight !== original.lineHeight || x?.letterSpacing !== y?.letterSpacing;
      return x?.scaleX !== y?.scaleX || x?.scaleY !== y?.scaleY;
    }
    case "imageTools":
      return (
        !!original &&
        a?.kind === "image" &&
        original.kind === "image" &&
        JSON.stringify([a.imageEdit, a.crop]) !==
          JSON.stringify([original.imageEdit, original.crop])
      );
    case "size":
      return !!state.project.garment.sizeId;
    case "quantity":
      return (state.project.review?.quantity ?? 1) !== (initial.project.review?.quantity ?? 1);
    case "another":
      return !!state.project.review?.otherSizes?.length;
    case "save":
    case "open":
    case "import":
    case "export":
    case "recovery":
    case "orderPreview":
      return practice.result === task;
    default:
      return false;
  }
}
export async function demonstrate(task: Task, p: Practice, artwork?: string) {
  const c = p.controller,
    s = c.getSnapshot(),
    o = selected(s),
    side = s.activeSide,
    doc = s.project.sides[side];
  switch (task) {
    case "image":
      return p.image();
    case "imageTools":
      if (o?.kind === "image") {
        const current = originalDraft(s.project.assets[o.assetId]!.pixels!, o.crop);
        c.editImage(o.id, {
          ...current,
          imageEdit: {
            ...current.imageEdit,
            mask: { type: o.imageEdit?.mask.type === "ellipse" ? "rounded-rectangle" : "ellipse" },
          },
        });
      }
      break;
    case "artwork":
      if (artwork) c.add(side, artwork);
      break;
    case "shape":
      c.addShape(side, "rectangle");
      break;
    case "sticker":
      c.addSticker(side, "afterburn");
      break;
    case "text":
      return p.text();
    case "color":
      c.setHoodieColor(s.project.garment.color === "blue" ? "white" : "blue");
      break;
    case "front":
    case "back":
    case "both":
      c.setView(task);
      break;
    case "deselect":
      c.select(side, []);
      break;
    case "covered":
    case "select":
      if (doc.layerOrder.length) c.select(side, [doc.layerOrder[0]!]);
      break;
    case "move":
      if (o) c.numeric("centerX", Math.abs(o.transform.centerX - 887) > 5 ? 887 : 954);
      break;
    case "resize":
    case "geometry":
      if (o) c.numeric("width", o.transform.width * 0.81);
      break;
    case "rotate":
      if (o) c.numeric("rotationDeg", o.transform.rotationDeg + 18);
      break;
    case "angle":
      c.numeric("rotationDeg", 15);
      break;
    case "opacity":
      c.setOpacity(0.6);
      break;
    case "undo":
    case "redo":
      c.history(task);
      break;
    case "font":
      if (o?.kind === "text") {
        const font = o.fontId === "inter" ? "space-grotesk" : "inter";
        await loadTextFont(font, o.style, o.text);
        p.job.signal.throwIfAborted();
        c.updateText(o.id, { fontId: font });
      }
      break;
    case "outline":
      if (o) c.updateText(o.id, { noFill: true, stroke: { width: 3, color: "#f3e99b" } });
      break;
    case "spacing":
      if (o) c.updateText(o.id, { lineHeight: 1.55, letterSpacing: 6 });
      break;
    case "stretch":
      if (o) c.updateText(o.id, { scaleX: 120 });
      break;
    case "ink":
      if (o?.kind === "sticker")
        c.updateSticker(
          o.id,
          o.colors.map((v, i) => (i ? v : "#7de4df")),
        );
      else c.setSelectionInk("#7de4df");
      break;
    case "duplicate":
      c.duplicate();
      break;
    case "remove":
      c.remove();
      break;
    case "stack":
      c.select(side, doc.layerOrder.slice());
      break;
    case "typeTools":
      if (o?.kind === "text") c.updateText(o.id, { underline: !o.typography?.underline });
      break;
    case "align":
      c.align("center");
      break;
    case "order":
      if (o) c.moveLayer(side, o.id, doc.layerOrder.length - 1);
      break;
    case "rename":
      if (o) c.renameLayer(o.id, "ONYX 01");
      break;
    case "lock":
    case "hide":
    case "unhide": {
      const item = all(s).find(
        (el) => !el.locked && (task === "lock" || el.visible === (task === "hide")),
      );
      if (item) c.flag(item.id, task === "lock" ? "locked" : "visible");
      break;
    }
    case "surface":
      c.setGarmentPart("sleeve-wearer-right");
      break;
    case "transfer":
      c.placeSelection("oppositeCopy", "x", true, "entire");
      break;
    case "hood":
    case "rest":
      c.setHoodView(task === "hood" ? "hidden" : "natural");
      break;
    case "save":
    case "open":
    case "import":
    case "export":
    case "recovery":
      return p.storage(task);
  }
}
